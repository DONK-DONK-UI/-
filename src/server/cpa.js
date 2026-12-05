/**
 * CPA 模型调用（Node 侧）。
 *
 * 用于不需要走完整调香链路的轻量任务（如命名、文案）。
 * 需要完整链路（KE 检索 / 数值求解）时仍走 python pipeline-bridge。
 *
 * 注意：该端点只接受 system / user 角色；发 developer 会被上游
 * 判 400 / code 11128。
 */
import fs from "fs";
import os from "os";
import path from "path";
import crypto from "node:crypto";
import { recordModelRequest } from "./creation/model-trace.js";
import { polishCpaOutput } from "./de-ai-polish.js";
const DEFAULT_MODEL = "deepseek-v4.1-flash";
/** 从 dsh 凭证文件读取（本机开发用，服务器上走环境变量）。 */
function readDshKey() {
    try {
        const file = path.join(os.homedir(), ".dsh", ".credentials.yaml");
        if (!fs.existsSync(file))
            return "";
        const text = fs.readFileSync(file, "utf-8");
        const m = /CPA_API_KEY\s*:\s*["']?([A-Za-z0-9_\-.]+)/.exec(text);
        return m ? m[1] : "";
    }
    catch {
        return "";
    }
}
function config() {
    const base = process.env.CPA_BASE_URL?.trim() || '';
    if (base && !base.startsWith('https://') && !(process.env.NODE_ENV !== 'production'
        && process.env.CPA_ALLOW_INSECURE_HTTP === 'true' && /^http:\/\/(localhost|127\.0\.0\.1)(:|\/)/.test(base)))
        throw new Error('CPA_HTTPS_REQUIRED');
    return {
        base: base.replace(/\/+$/, ''),
        key: process.env.CPA_API_KEY?.trim() || '',
        model: process.env.CPA_MODEL?.trim() || DEFAULT_MODEL,
    };
}
/**
 * 备用端点。
 *
 * 为什么需要
 * ----------
 * 主端点是内网中转（192.238.x.x:8317）。它一挂，整条调香链路就全废 ——
 * 实测过一次：TCP 不通，前端点「开始调香」直接 502，作品一篇也生成不出来。
 * 这里给一条可选的备用线路，主端点网络层失败时自动改走它。
 *
 * 默认留空 = 行为与以前完全一致（只有主端点）。
 * 没配置就不启用，不会偷偷换掉客户的链路。
 */
function fallbackConfig() {
    const base = process.env.CPA_FALLBACK_BASE_URL?.trim();
    const key = process.env.CPA_FALLBACK_API_KEY?.trim();
    if (!base || !key)
        return null;
    if (!base.startsWith('https://'))
        throw new Error('CPA_FALLBACK_HTTPS_REQUIRED');
    return {
        base: base.replace(/\/+$/, ""),
        key,
        model: process.env.CPA_FALLBACK_MODEL?.trim() || DEFAULT_MODEL,
    };
}
export function cpaConfigured() {
    const primary = config();
    return Boolean(primary.base && primary.key) || Boolean(fallbackConfig());
}
/**
 * 默认预算。
 *
 * 给得比以前大：deepseek-flash / deepseek-v4-pro 是推理模型，
 * 会先写一段 reasoning_content 再给正文，max_tokens 是两者之和。
 * 沿用旧的 900 / 1500 时正文容易被推理过程吃光，现提升兜底值至 6000。
 */
const DEFAULT_MAX_TOKENS = Number(process.env.CPA_MAX_TOKENS ?? "") || 6000;
/** 这个错误值不值得换端点重试。 */
function worthRetry(message) {
    // 网络层失败 / 超时 / 网关错误 / 对方不认这把 key —— 换条线路都可能好
    if (/CPA_TIMEOUT|fetch failed|ECONN|ENOTFOUND|EHOSTUNREACH|ETIMEDOUT|socket hang up/i.test(message)) {
        return true;
    }
    const http = /CPA_HTTP_(\d+)/.exec(message);
    if (http) {
        const code = Number(http[1]);
        return code >= 500 || code === 401 || code === 403 || code === 429;
    }
    return false;
}
/** 正文空 = 预算被推理吃光；加预算重试就行，换端点不解决。 */
function isBudgetError(message) {
    return message.includes("CPA_EMPTY_CONTENT");
}
async function callOnce(target, prompt, tokens, options) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 90_000);
    try {
        const response = await fetch(`${target.base}/chat/completions`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${target.key}`,
            },
            body: JSON.stringify({
                model: options.model || target.model,
                messages: [
                    { role: "system", content: "你只输出要求的格式，不添加解释。" },
                    { role: "user", content: prompt },
                ],
                max_tokens: tokens,
            }),
            signal: controller.signal,
        });
        if (!response.ok) {
            const detail = await response.text().catch(() => "");
            throw new Error(`CPA_HTTP_${response.status}: ${detail.slice(0, 200)}`);
        }
        const data = (await response.json());
        const choice = data.choices?.[0];
        const text = choice?.message?.content ?? "";
        if (!text.trim()) {
            /*
              推理模型会先写 reasoning_content 再给 content，max_tokens 是两者之和。
              给少了正文就是空的 —— 以前这里抛的是笼统的 CPA_EMPTY_RESPONSE，
              调用方只能降级成模板，表现是「名字突然变土了」，
              真正的原因（预算不够）在日志里看不出来。
            */
            const errMsg = `CPA_EMPTY_CONTENT: finish=${choice?.finish_reason ?? "?"} `
                + `reasoning=${choice?.message?.reasoning_content?.length ?? 0} tokens=${tokens}`;
            console.warn(`[cpa] 模型返回空正文，可能触发 max_tokens 截断或需退回模板 (${options.operation || "other"} / ${options.model || target.model}): ${errMsg}`);
            throw new Error(errMsg);
        }
        const usage = data.usage && typeof data.usage === 'object'
            ? Object.fromEntries(['prompt_tokens', 'completion_tokens', 'total_tokens'].flatMap((key) => {
                const count = data.usage?.[key];
                return Number.isSafeInteger(count) && Number(count) >= 0 ? [[key, Number(count)]] : [];
            })) : undefined;
        return {
            text,
            ...(typeof data.model === 'string' ? { responseModel: data.model } : {}),
            ...(typeof data.id === 'string' ? { responseId: data.id } : {}),
            ...(typeof choice?.finish_reason === 'string' ? { finishReason: choice.finish_reason } : {}),
            ...(usage && Object.keys(usage).length ? { usage } : {}),
        };
    }
    catch (err) {
        if (err instanceof Error && err.name === "AbortError")
            throw new Error("CPA_TIMEOUT");
        throw err;
    }
    finally {
        clearTimeout(timeout);
    }
}
/**
 * 调用模型并返回正文文本。
 *
 * 失败时抛出带错误码的异常，由调用方决定是否降级。
 * 两级容错：预算不够就在同一端点上加预算重试；端点不通才换端点。
 */
export async function cpaCall(prompt, options = {}) {
    const primary = config();
    const fallback = fallbackConfig();
    const targets = primary.key && primary.base ? [primary] : [];
    if (fallback)
        targets.push(fallback);
    if (!targets.length)
        throw new Error("CPA_NOT_CONFIGURED");
    const budget = options.maxTokens ?? DEFAULT_MAX_TOKENS;
    let lastError = new Error("CPA_NOT_CONFIGURED");
    let attemptNumber = 0;
    const promptSha256 = crypto.createHash('sha256').update(prompt, 'utf8').digest('hex');
    for (let i = 0; i < targets.length; i += 1) {
        for (const tokens of [budget, budget * 3]) {
            attemptNumber += 1;
            const attemptedAt = new Date().toISOString();
            const traceBase = {
                stage: options.operation || 'other',
                attemptedAt,
                attempt: attemptNumber,
                serviceHost: new URL(targets[i].base).hostname,
                requestModel: options.model || targets[i].model,
                promptSha256,
                promptCharacters: prompt.length,
                requestParameters: { max_tokens: tokens },
                timeoutSeconds: Math.ceil((options.timeoutMs ?? 90_000) / 1000),
                ...(options.inputDigest ? { inputDigest: options.inputDigest } : {}),
            };
            try {
                const result = await callOnce(targets[i], prompt, tokens, options);
                if (options.taskId)
                    recordModelRequest(options.taskId, {
                        ...traceBase,
                        completedAt: new Date().toISOString(),
                        status: 'SUCCEEDED',
                        ...(result.responseModel ? { responseModel: result.responseModel } : {}),
                        ...(result.responseId ? { responseId: result.responseId } : {}),
                        ...(result.finishReason ? { finishReason: result.finishReason } : {}),
                        ...(result.usage ? { usage: result.usage } : {}),
                    });
                return options.operation === "naming" || options.operation === "description"
                    ? polishCpaOutput(result.text)
                    : result.text;
            }
            catch (err) {
                lastError = err instanceof Error ? err : new Error(String(err));
                const status = /CPA_HTTP_(\d+)/.exec(lastError.message)?.[1];
                if (options.taskId)
                    recordModelRequest(options.taskId, {
                        ...traceBase,
                        completedAt: new Date().toISOString(),
                        status: 'FAILED',
                        errorCode: status ? `CPA_HTTP_${status}`
                            : lastError.message.split(':', 1)[0].replace(/[^A-Z0-9_]/g, '').slice(0, 64) || 'CPA_REQUEST_FAILED',
                    });
                if (isBudgetError(lastError.message) && tokens === budget)
                    continue;
                break;
            }
        }
        const hasNext = i < targets.length - 1;
        if (!hasNext || !worthRetry(lastError.message))
            break;
        console.warn(`[cpa] 端点失败(${lastError.message.slice(0, 80)})，改走下一个`);
    }
    throw lastError;
}
