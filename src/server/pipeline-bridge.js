/**
 * 调香链路 Python 桥。
 *
 * Python 侧保留为独立进程，通过 stdin/stdout 传 JSON —— 不改动任何已验证的
 * 知识与数值模块（KE / 桥 / 配比 / 林缘），避免重写引入语义偏差。
 *
 * 用法：
 *   const out = await runPipeline({ op: "pipeline", text: "..." });
 */
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
/** Python 解释器：允许用环境变量覆盖（服务器上通常是 python3）。 */
const PYTHON = process.env.SUNSHINE_PYTHON || (process.platform === "win32" ? "python" : "python3");
/** 入口脚本位置。 */
const RUNNER = process.env.SUNSHINE_RUNNER || path.join(__dirname, "..", "pipeline", "run.py");
/** 单次调用超时（感觉解译要访问模型，给足时间）。 */
const TIMEOUT_MS = Number(process.env.SUNSHINE_TIMEOUT_MS || 240000);
const PIPELINE_URL = process.env.SUNSHINE_PIPELINE_URL?.trim() || "";
const PIPELINE_TOKEN = process.env.SUNSHINE_PIPELINE_TOKEN?.trim() || "";
function configuredPipelineUrl() {
    if (!PIPELINE_URL)
        return null;
    let url;
    try {
        url = new URL(PIPELINE_URL);
    }
    catch {
        throw new Error("PIPELINE_URL_INVALID");
    }
    const loopback = url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "::1";
    if (url.protocol !== "https:" && !loopback)
        throw new Error("PIPELINE_URL_HTTPS_REQUIRED");
    return url;
}
async function runPipelineOverHttp(payload, url) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
        const response = await fetch(url, {
            method: "POST",
            headers: {
                "content-type": "application/json",
                ...(PIPELINE_TOKEN ? { authorization: `Bearer ${PIPELINE_TOKEN}` } : {}),
            },
            body: JSON.stringify(payload),
            signal: controller.signal,
        });
        const body = (await response.text()).trim();
        if (body.length > 8 * 1024 * 1024)
            return { ok: false, error: "PIPELINE_OUTPUT_LIMIT" };
        let parsed;
        try {
            parsed = JSON.parse(body);
        }
        catch {
            return { ok: false, error: `BAD_JSON_FROM_PIPELINE_HTTP (status ${response.status})` };
        }
        if (!response.ok && parsed.ok !== false)
            return { ok: false, error: `PIPELINE_HTTP_${response.status}` };
        return parsed;
    }
    catch (error) {
        if (error instanceof Error && error.name === "AbortError")
            return { ok: false, error: `TIMEOUT after ${TIMEOUT_MS}ms` };
        return { ok: false, error: `PIPELINE_HTTP_ERROR: ${error instanceof Error ? error.message : String(error)}` };
    }
    finally {
        clearTimeout(timer);
    }
}
/**
 * 调用 Python 链路。永远 resolve —— 失败时返回 { ok:false, error }，
 * 由路由层决定 HTTP 状态码，避免未捕获异常打挂请求。
 */
export function runPipeline(payload) {
    const httpUrl = configuredPipelineUrl();
    if (httpUrl)
        return runPipelineOverHttp(payload, httpUrl);
    return new Promise((resolve) => {
        let child;
        try {
            child = spawn(PYTHON, [RUNNER], {
                stdio: ["pipe", "pipe", "pipe"],
                env: {
                    ...process.env,
                    // 强制子进程 UTF-8。Windows 下被管道捕获时 Python 默认用本地代码页
                    // （中文系统为 gbk），会让中文输出变成 GBK 字节，Node 按 UTF-8 解码
                    // 就会得到乱码。run.py 自身也做了 reconfigure 兜底。
                    PYTHONIOENCODING: process.env.PYTHONIOENCODING || "utf-8",
                    PYTHONUTF8: process.env.PYTHONUTF8 || "1",
                },
            });
        }
        catch (err) {
            resolve({
                ok: false,
                error: `SPAWN_FAILED: ${err instanceof Error ? err.message : String(err)}`,
            });
            return;
        }
        let stdout = "";
        let stderr = "";
        let settled = false;
        const finish = (value) => {
            if (settled)
                return;
            settled = true;
            clearTimeout(timer);
            resolve(value);
        };
        const timer = setTimeout(() => {
            child.kill();
            finish({ ok: false, error: `TIMEOUT after ${TIMEOUT_MS}ms` });
        }, TIMEOUT_MS);
        child.stdout.on("data", (d) => {
            stdout += d.toString('utf8');
            if (stdout.length > 8 * 1024 * 1024) {
                child.kill();
                finish({ ok: false, error: 'PIPELINE_OUTPUT_LIMIT' });
            }
        });
        child.stderr.on("data", (d) => { stderr = (stderr + d.toString('utf8')).slice(-8192); });
        child.stdin.on('error', () => { child.kill(); finish({ ok: false, error: 'PIPELINE_INPUT_CLOSED' }); });
        child.on("error", (err) => {
            finish({
                ok: false,
                error: `SPAWN_ERROR: ${err.message}. 请确认已安装 Python 且 pipeline/run.py 存在。`,
            });
        });
        child.on("close", (code) => {
            const text = stdout.trim();
            if (!text) {
                finish({
                    ok: false,
                    error: `EMPTY_OUTPUT (exit ${code})`,
                    stderr: stderr.slice(0, 800),
                });
                return;
            }
            // runner 约定：始终输出一行合法 JSON，即使失败
            const lastLine = text.split(/\r?\n/).filter(Boolean).pop();
            try {
                const parsed = JSON.parse(lastLine);
                if (stderr.trim())
                    parsed.stderr = stderr.slice(0, 800);
                finish(parsed);
            }
            catch {
                finish({
                    ok: false,
                    error: `BAD_JSON_FROM_PYTHON (exit ${code})`,
                    stderr: (stderr || text).slice(0, 800),
                });
            }
        });
        child.stdin.write(JSON.stringify(payload));
        child.stdin.end();
    });
}
/** 便捷封装：文字 → 感觉 → 原料 → 架构 → 配方。 */
export function runFullPipeline(text, options = {}) {
    return runPipeline({ op: "pipeline", text, ...options });
}
/** 自检：确认各 Python 模块可加载。 */
export function checkPipelineHealth() {
    return runPipeline({ op: "health" });
}
