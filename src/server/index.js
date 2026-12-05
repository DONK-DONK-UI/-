import 'dotenv/config';
import 'express-async-errors';
import express from "express";
import { query, unstable_v2_createSession, unstable_v2_authenticate } from "@tencent-ai/agent-sdk";
import { v4 as uuidv4 } from "uuid";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { exec } from "child_process";
import { promisify } from "util";
import dotenv from "dotenv";
import * as db from "./db.js";
import { registerAdminAuthRoutes, requireAdmin } from "./admin-auth.js";
import { registerScentRoutes } from "./scent.js";
import { registerEngineRoutes } from "./engine.js";
import { registerAuthRoutes } from "./auth.js";
import { registerAppRoutes } from "./app-routes.js";
import { registerSharedRoutes } from "./shared.js";
import { registerAppPaymentRoutes } from "./app-payment.js";
import { database } from "./storage.js";
import { checkPipelineHealth } from "./pipeline-bridge.js";
import { workerReady } from './creation/worker-status.js';
dotenv.config();
const execAsync = promisify(exec);
const pendingPermissions = new Map();
// 权限请求超时时间（5分钟）
const PERMISSION_TIMEOUT = 5 * 60 * 1000;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();
// Nginx is the only trusted reverse proxy. Its config must overwrite, not
// append/pass through, client-supplied X-Forwarded-For with $remote_addr.
// This keeps req.ip useful for throttling and anonymous survey deduplication.
app.set("trust proxy", "loopback");
const PORT = process.env.PORT || 3000;
// Middleware
/* 附件上限提到 50MB 后，base64 会膨胀 33%，请求体可能到 70MB。
   前端已把图片压到 ~1MB 再发，这里给足余量兜底。 */
app.use(express.json({ limit: "80mb" }));
app.use(express.urlencoded({ extended: false }));
// 缓存可用模型列表
let cachedModels = [];
const defaultModel = "claude-sonnet-4";
// 健康检查
app.get("/api/health", (req, res) => {
    res.json({ status: "ok", timestamp: new Date().toISOString() });
});
/** Readiness is separate from liveness and may return 503 when dependencies are unavailable. */
let readinessEngineCheck;
let readinessCheckedAt = 0;
let readinessPending = false;
function readinessEngine() {
    if (!readinessEngineCheck || (!readinessPending && Date.now() - readinessCheckedAt > 10_000)) {
        readinessPending = true;
        readinessEngineCheck = checkPipelineHealth().finally(() => {
            readinessCheckedAt = Date.now();
            readinessPending = false;
        });
    }
    return readinessEngineCheck;
}
app.get(["/api/ready", "/api/readiness"], async (_req, res) => {
    let databaseReady = false;
    let persistenceReady = true;
    let creationWorkerReady = false;
    try {
        database.prepare("SELECT 1 AS ok").get();
        const persistence = db.getPersistenceStatus?.();
        persistenceReady = persistence?.ok ?? true;
        databaseReady = true;
        creationWorkerReady = workerReady();
    }
    catch (error) {
        console.error("[readiness] database check failed:", error instanceof Error ? error.message : error);
    }
    const engine = await readinessEngine();
    const ready = databaseReady && persistenceReady && engine.ok && creationWorkerReady;
    return res.status(ready ? 200 : 503).json({
        status: ready ? "ready" : "not_ready",
        checks: { database: databaseReady, persistence: persistenceReady, engine: engine.ok, worker: creationWorkerReady },
        engine,
        timestamp: new Date().toISOString(),
    });
});
// 支付模块独立于 Agent 会话与推理链路，支付宝密钥仅从服务端环境变量读取。
registerAdminAuthRoutes(app);
// 历史 Agent 开发接口包含凭证写入、会话与执行工具能力；生产环境不能匿名访问。
app.use([
    "/api/check-login", "/api/save-env-config", "/api/models",
    "/api/sessions", "/api/permission-response", "/api/chat",
], requireAdmin);
// Retired commerce routes must not be reopened by PAYMENT_ENABLED.
app.use(['/api/payment', '/api/payments', '/api/presale', '/api/alipay/notify', '/api/catalog', '/api/orders'], (_req, res) => res.status(410).json({ code: 'LEGACY_COMMERCE_RETIRED' }));
// 历史模拟气味匹配绝不在正式站点与真实 Python 引擎并行暴露。
if (process.env.SUNSHINE_ENABLE_LEGACY_SCENT === "true" && process.env.NODE_ENV !== "production") {
    registerScentRoutes(app);
}
// 真实推理链路（林缘画像 + 配比求解），与档案体验版并存
registerEngineRoutes(app);
// 账号系统（移动端 App 需要）
registerAuthRoutes(app);
// 移动端 App 业务：制作、订单、资产、市场
registerAppRoutes(app);
registerSharedRoutes(app);
// App 订单的支付宝支付（手机网站支付）
registerAppPaymentRoutes(app);
// 检查 CodeBuddy CLI 登录状态
app.get("/api/check-login", async (req, res) => {
    const response = {
        isLoggedIn: false,
        envConfigured: false,
        cliConfigured: false,
        envVars: {},
    };
    // 1. 检查环境变量
    const apiKey = process.env.CODEBUDDY_API_KEY;
    const authToken = process.env.CODEBUDDY_AUTH_TOKEN;
    const internetEnv = process.env.CODEBUDDY_INTERNET_ENVIRONMENT;
    const baseUrl = process.env.CODEBUDDY_BASE_URL;
    if (apiKey || authToken) {
        response.envConfigured = true;
        // 脱敏显示
        if (apiKey) {
            response.envVars.apiKey = apiKey.slice(0, 8) + '****' + apiKey.slice(-4);
            response.apiKey = response.envVars.apiKey;
        }
        if (authToken) {
            response.envVars.authToken = authToken.slice(0, 8) + '****' + authToken.slice(-4);
        }
        if (internetEnv) {
            response.envVars.internetEnv = internetEnv;
        }
        if (baseUrl) {
            response.envVars.baseUrl = baseUrl;
        }
    }
    // 2. 使用 unstable_v2_authenticate 检查登录状态（更可靠）
    try {
        let needsLogin = false;
        const result = await unstable_v2_authenticate({
            environment: 'external',
            onAuthUrl: async (authState) => {
                // 如果执行到这个回调，说明未登录
                needsLogin = true;
                console.log('[Check Login] 需要登录，认证 URL:', authState.authUrl);
                // 将认证 URL 返回给前端（如果需要）
                response.error = '未登录，请先登录 CodeBuddy CLI';
            }
        });
        // 如果没有触发 onAuthUrl 回调，说明已登录
        if (!needsLogin && result?.userinfo) {
            response.isLoggedIn = true;
            response.cliConfigured = true;
            // 判断登录方式
            if (response.envConfigured) {
                response.method = 'env';
            }
            else {
                response.method = 'cli';
            }
            console.log('[Check Login] 已登录用户:', result.userinfo.userName);
        }
        else if (!needsLogin) {
            // result 存在但没有 userinfo，仍然认为已登录
            response.isLoggedIn = true;
            response.cliConfigured = true;
            response.method = response.envConfigured ? 'env' : 'cli';
        }
    }
    catch (error) {
        console.error("[Check Login] SDK Error:", error);
        // 如果有环境变量配置，仍然认为是登录状态
        if (response.envConfigured) {
            response.isLoggedIn = true;
            response.method = 'env';
        }
        else {
            response.error = error?.message || String(error);
            response.method = 'none';
        }
    }
    res.json(response);
});
// 保存环境变量配置
app.post("/api/save-env-config", (req, res) => {
    const { apiKey, authToken, internetEnv, baseUrl } = req.body;
    if (!apiKey && !authToken) {
        return res.status(400).json({ error: '请至少配置 API Key 或 Auth Token' });
    }
    const configuredVars = [];
    // 设置环境变量（仅在当前进程有效）
    if (apiKey) {
        process.env.CODEBUDDY_API_KEY = apiKey;
        configuredVars.push('CODEBUDDY_API_KEY');
    }
    if (authToken) {
        process.env.CODEBUDDY_AUTH_TOKEN = authToken;
        configuredVars.push('CODEBUDDY_AUTH_TOKEN');
    }
    if (internetEnv) {
        process.env.CODEBUDDY_INTERNET_ENVIRONMENT = internetEnv;
        configuredVars.push('CODEBUDDY_INTERNET_ENVIRONMENT');
    }
    if (baseUrl) {
        process.env.CODEBUDDY_BASE_URL = baseUrl;
        configuredVars.push('CODEBUDDY_BASE_URL');
    }
    // 清除模型缓存，以便重新获取
    cachedModels = [];
    res.json({
        success: true,
        message: `已设置: ${configuredVars.join(', ')}`,
        note: '环境变量仅在当前服务器进程有效，重启后需要重新设置'
    });
});
// 获取可用模型列表
app.get("/api/models", async (req, res) => {
    try {
        if (cachedModels.length === 0) {
            console.log("[Models] Creating session to fetch available models...");
            const session = await unstable_v2_createSession({
                cwd: process.cwd()
            });
            console.log("[Models] Session created, calling getAvailableModels()...");
            const models = await session.getAvailableModels();
            console.log("[Models] Got", models.length, "models");
            if (models && Array.isArray(models)) {
                cachedModels = models;
            }
        }
        res.json({
            models: cachedModels.length > 0 ? cachedModels : [
                { modelId: "claude-sonnet-4", name: "Claude Sonnet 4" }
            ],
            defaultModel
        });
    }
    catch (error) {
        console.error("[Models] Error:", error);
        res.json({
            models: [
                { modelId: "claude-sonnet-4", name: "Claude Sonnet 4" },
                { modelId: "claude-opus-4", name: "Claude Opus 4" }
            ],
            defaultModel,
            error: error?.message || String(error)
        });
    }
});
// ============= 会话 API =============
// 获取所有会话（包含消息数量）
app.get("/api/sessions", (req, res) => {
    try {
        const sessions = db.getAllSessions();
        const sessionsWithMessages = sessions.map(session => {
            const messages = db.getMessagesBySession(session.id);
            return {
                ...session,
                messageCount: messages.length
            };
        });
        res.json({ sessions: sessionsWithMessages });
    }
    catch (error) {
        console.error("[Sessions] Error:", error);
        res.status(500).json({ error: error?.message || "获取会话失败" });
    }
});
// 获取单个会话及其消息
app.get("/api/sessions/:sessionId", (req, res) => {
    try {
        const { sessionId } = req.params;
        const session = db.getSession(sessionId);
        if (!session) {
            return res.status(404).json({ error: "会话不存在" });
        }
        const messages = db.getMessagesBySession(sessionId);
        // 解析 tool_calls JSON
        const parsedMessages = messages.map(msg => ({
            ...msg,
            tool_calls: msg.tool_calls ? JSON.parse(msg.tool_calls) : null
        }));
        res.json({ session, messages: parsedMessages });
    }
    catch (error) {
        console.error("[Session] Error:", error);
        res.status(500).json({ error: error?.message || "获取会话失败" });
    }
});
// 创建新会话
app.post("/api/sessions", (req, res) => {
    try {
        const { model = defaultModel, title = "新对话" } = req.body;
        const now = new Date().toISOString();
        const session = db.createSession({
            id: uuidv4(),
            title,
            model,
            sdk_session_id: null,
            created_at: now,
            updated_at: now
        });
        res.json({ session });
    }
    catch (error) {
        console.error("[Create Session] Error:", error);
        res.status(500).json({ error: error?.message || "创建会话失败" });
    }
});
// 更新会话
app.patch("/api/sessions/:sessionId", (req, res) => {
    try {
        const { sessionId } = req.params;
        const { title, model } = req.body;
        const success = db.updateSession(sessionId, { title, model });
        if (!success) {
            return res.status(404).json({ error: "会话不存在" });
        }
        res.json({ success: true });
    }
    catch (error) {
        console.error("[Update Session] Error:", error);
        res.status(500).json({ error: error?.message || "更新会话失败" });
    }
});
// 删除会话
app.delete("/api/sessions/:sessionId", (req, res) => {
    try {
        const { sessionId } = req.params;
        const success = db.deleteSession(sessionId);
        if (!success) {
            return res.status(404).json({ error: "会话不存在" });
        }
        res.json({ success: true });
    }
    catch (error) {
        console.error("[Delete Session] Error:", error);
        res.status(500).json({ error: error?.message || "删除会话失败" });
    }
});
// ============= 聊天 API =============
// 权限响应 API
app.post("/api/permission-response", (req, res) => {
    const { requestId, behavior, message } = req.body;
    console.log(`[Permission] Response received: requestId=${requestId}, behavior=${behavior}`);
    const pending = pendingPermissions.get(requestId);
    if (!pending) {
        console.log(`[Permission] Request not found: ${requestId}`);
        return res.status(404).json({ error: "权限请求不存在或已超时" });
    }
    // 清除请求
    pendingPermissions.delete(requestId);
    if (behavior === 'allow') {
        pending.resolve({
            behavior: 'allow',
            updatedInput: pending.input
        });
    }
    else {
        pending.resolve({
            behavior: 'deny',
            message: message || '用户拒绝了此操作'
        });
    }
    res.json({ success: true });
});
// 发送消息并获取流式响应
app.post("/api/chat", async (req, res) => {
    const { sessionId, message, model, systemPrompt, cwd, permissionMode } = req.body;
    // 请求日志
    console.log(`\n[Chat] ========== 新请求 ==========`);
    console.log(`[Chat] SessionId: ${sessionId}`);
    console.log(`[Chat] Model: ${model}`);
    console.log(`[Chat] Message: ${message?.slice(0, 100)}${message?.length > 100 ? '...' : ''}`);
    console.log(`[Chat] CWD: ${cwd || 'default'}`);
    if (!message) {
        console.log(`[Chat] 错误: 消息为空`);
        return res.status(400).json({ error: "消息不能为空" });
    }
    // 获取或创建会话
    let session = sessionId ? db.getSession(sessionId) : null;
    const now = new Date().toISOString();
    if (!session) {
        // 创建新会话
        console.log(`[Chat] 创建新会话`);
        session = db.createSession({
            id: sessionId || uuidv4(),
            title: message.slice(0, 30) + (message.length > 30 ? '...' : ''),
            model: model || defaultModel,
            sdk_session_id: null, // 稍后从 SDK 获取
            created_at: now,
            updated_at: now
        });
    }
    else {
        console.log(`[Chat] 使用现有会话, SDK Session: ${session.sdk_session_id || 'none'}`);
    }
    const selectedModel = model || session.model;
    // 获取 SDK session ID（用于恢复对话）
    const sdkSessionId = session.sdk_session_id;
    // 创建用户消息 ID 和助手消息 ID
    const userMessageId = uuidv4();
    const assistantMessageId = uuidv4();
    // 保存用户消息到数据库
    try {
        db.createMessage({
            id: userMessageId,
            session_id: session.id,
            role: 'user',
            content: message,
            model: null,
            created_at: now,
            tool_calls: null
        });
        console.log(`[Chat] 用户消息已保存: ${userMessageId}`);
    }
    catch (dbError) {
        console.error(`[Chat] 保存用户消息失败:`, dbError);
        return res.status(500).json({ error: "保存消息失败", detail: dbError?.message });
    }
    // 设置 SSE 头
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    // 默认系统提示词：Data-to-Scent Formula Agent（从 prompts/ 目录读取，前后端共用单一来源）
    let defaultSystemPrompt = "你是一个专业的AI助手，善于帮助用户解决各种问题。请用简洁清晰的方式回答问题。";
    try {
        const promptPath = path.join(__dirname, "..", "prompts", "data-to-scent-system-prompt.md");
        if (fs.existsSync(promptPath)) {
            defaultSystemPrompt = fs.readFileSync(promptPath, "utf-8");
        }
    }
    catch (e) {
        console.error("[Chat] 读取默认系统提示词失败，使用内置兜底:", e);
    }
    // 工作目录：优先使用请求中的 cwd，否则使用当前目录
    const workingDir = cwd || process.cwd();
    try {
        console.log(`[Chat] 调用 SDK query...`);
        console.log(`[Chat] - Model: ${selectedModel}`);
        console.log(`[Chat] - Resume: ${sdkSessionId || 'none'}`);
        console.log(`[Chat] - CWD: ${workingDir}`);
        console.log(`[Chat] - PermissionMode: ${permissionMode || 'default'}`);
        // 创建 canUseTool 回调
        const canUseTool = async (toolName, input, options) => {
            console.log(`[Permission] Tool request: ${toolName}`);
            console.log(`[Permission] Input:`, JSON.stringify(input, null, 2));
            // bypassPermissions 模式直接放行
            if (permissionMode === 'bypassPermissions') {
                console.log(`[Permission] Bypassing permissions for ${toolName}`);
                return { behavior: 'allow', updatedInput: input };
            }
            // 创建权限请求
            const requestId = uuidv4();
            const permissionRequest = {
                requestId,
                toolUseId: options.toolUseID,
                toolName,
                input,
                sessionId: session.id,
                timestamp: Date.now()
            };
            // 发送权限请求到前端
            res.write(`data: ${JSON.stringify({
                type: "permission_request",
                ...permissionRequest
            })}\n\n`);
            // 创建 Promise 等待用户响应
            return new Promise((resolve, reject) => {
                const pending = {
                    resolve,
                    reject,
                    toolName,
                    input,
                    sessionId: session.id,
                    timestamp: Date.now()
                };
                pendingPermissions.set(requestId, pending);
                // 设置超时
                setTimeout(() => {
                    if (pendingPermissions.has(requestId)) {
                        pendingPermissions.delete(requestId);
                        console.log(`[Permission] Request timeout: ${requestId}`);
                        resolve({
                            behavior: 'deny',
                            message: '权限请求超时'
                        });
                    }
                }, PERMISSION_TIMEOUT);
            });
        };
        // 使用 Query API 发送消息
        // 如果有 sdk_session_id，使用 resume 恢复对话上下文
        const stream = query({
            prompt: message,
            options: {
                cwd: workingDir,
                model: selectedModel,
                maxTurns: 10,
                systemPrompt: systemPrompt || defaultSystemPrompt,
                permissionMode: permissionMode || 'default',
                canUseTool,
                ...(sdkSessionId ? { resume: sdkSessionId } : {}) // 使用 resume 恢复对话
            }
        });
        let fullResponse = "";
        let toolCalls = [];
        let newSdkSessionId = null; // 用于存储 SDK 返回的 session_id
        // 发送会话ID和消息ID
        res.write(`data: ${JSON.stringify({
            type: "init",
            sessionId: session.id,
            userMessageId,
            assistantMessageId,
            model: selectedModel
        })}\n\n`);
        // 当前正在执行的工具 ID（用于匹配 tool_result）
        let currentToolId = null;
        // 处理流式响应
        for await (const msg of stream) {
            console.log("[Stream] Message type:", msg.type, msg);
            // 处理 system 消息，获取 SDK 的 session_id
            if (msg.type === "system" && msg.subtype === "init") {
                newSdkSessionId = msg.session_id;
                console.log(`[Stream] Got SDK session_id: ${newSdkSessionId}`);
                // 保存 SDK session_id 到数据库（如果是新的）
                if (newSdkSessionId && newSdkSessionId !== sdkSessionId) {
                    db.updateSession(session.id, { sdk_session_id: newSdkSessionId });
                    console.log(`[Stream] Saved SDK session_id to database`);
                }
            }
            else if (msg.type === "assistant") {
                const content = msg.message.content;
                if (typeof content === "string") {
                    fullResponse += content;
                    res.write(`data: ${JSON.stringify({ type: "text", content })}\n\n`);
                }
                else if (Array.isArray(content)) {
                    for (const block of content) {
                        if (block.type === "text") {
                            fullResponse += block.text;
                            res.write(`data: ${JSON.stringify({ type: "text", content: block.text })}\n\n`);
                        }
                        else if (block.type === "tool_use") {
                            currentToolId = block.id || uuidv4();
                            const toolInput = block.input || {};
                            console.log(`[Stream] Tool use: id=${currentToolId}, name=${block.name}`);
                            console.log(`[Stream] Tool input:`, JSON.stringify(toolInput, null, 2));
                            const toolCall = {
                                id: currentToolId,
                                name: block.name,
                                input: toolInput,
                                status: "running"
                            };
                            toolCalls.push(toolCall);
                            res.write(`data: ${JSON.stringify({
                                type: "tool",
                                id: toolCall.id,
                                name: toolCall.name,
                                input: toolCall.input,
                                status: toolCall.status
                            })}\n\n`);
                        }
                    }
                }
            }
            else if (msg.type === "tool_result") {
                // 处理工具结果（独立的消息类型）
                const msgAny = msg;
                const toolId = msgAny.tool_use_id || currentToolId;
                const isError = msgAny.is_error || false;
                const content = msgAny.content;
                console.log(`[Stream] Tool result: tool_use_id=${toolId}, is_error=${isError}`);
                console.log(`[Stream] Tool result content type:`, typeof content);
                console.log(`[Stream] Tool result content:`, typeof content === 'string' ? content.slice(0, 500) : JSON.stringify(content, null, 2)?.slice(0, 500));
                const tool = toolCalls.find(t => t.id === toolId) || toolCalls[toolCalls.length - 1];
                if (tool) {
                    tool.status = isError ? "error" : "completed";
                    tool.isError = isError;
                    tool.result = typeof content === 'string'
                        ? content
                        : JSON.stringify(content);
                    res.write(`data: ${JSON.stringify({
                        type: "tool_result",
                        toolId: tool.id,
                        content: tool.result,
                        isError: isError
                    })}\n\n`);
                }
                currentToolId = null;
            }
            else if (msg.type === "result") {
                // 完成时确保所有工具都标记为完成
                toolCalls.forEach(tool => {
                    if (tool.status === "running") {
                        tool.status = "completed";
                        res.write(`data: ${JSON.stringify({ type: "tool_result", toolId: tool.id, content: tool.result || "已完成" })}\n\n`);
                    }
                });
                const resultMessage = msg;
                res.write(`data: ${JSON.stringify({ type: "done", duration: resultMessage.duration, cost: resultMessage.cost })}\n\n`);
            }
        }
        // 保存助手消息到数据库
        db.createMessage({
            id: assistantMessageId,
            session_id: session.id,
            role: 'assistant',
            content: fullResponse,
            model: selectedModel,
            created_at: new Date().toISOString(),
            tool_calls: toolCalls.length > 0 ? JSON.stringify(toolCalls) : null
        });
        // 更新会话标题（如果是第一条消息）
        const messages = db.getMessagesBySession(session.id);
        if (messages.length <= 2) {
            db.updateSession(session.id, {
                title: message.slice(0, 30) + (message.length > 30 ? '...' : ''),
                model: selectedModel
            });
        }
        console.log(`[Chat] 请求完成 ✓`);
        res.end();
    }
    catch (error) {
        console.error(`\n[Chat] ========== 错误 ==========`);
        console.error(`[Chat] Error Name:`, error?.name);
        console.error(`[Chat] Error Message:`, error?.message);
        console.error(`[Chat] Error Code:`, error?.code);
        console.error(`[Chat] Error Stack:`, error?.stack);
        console.error(`[Chat] Full Error:`, JSON.stringify(error, null, 2));
        const errorMessage = error?.message || "处理请求时发生错误";
        res.write(`data: ${JSON.stringify({ type: "error", message: errorMessage })}\n\n`);
        res.end();
    }
});
// 生产模式（Electron 打包）：由后端直接提供前端静态文件
const distPath = path.join(__dirname, "..", "dist");
if (process.env.NODE_ENV === "production" && fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    /**
     * SPA 兜底。
     *
     * 必须同时接受 GET 和 POST —— 支付宝手机网站支付的 return_url
     * 是**用 POST 跳回来**的。原来只写了 app.get("*")，
     * 结果客户付完款跳回来是 404「Cannot POST /app/order/...」，
     * 页面一片空白。实测复现过。
     *
     * POST 的 body 已经在 express.urlencoded 里解析过了，
     * 这里只是把前端页面发回去，让 React 接管路由。
     */
    const spaFallback = (req, res, next) => {
        if (req.path.startsWith("/api"))
            return next();
        res.sendFile(path.join(distPath, "index.html"));
    };
    app.get("*", spaFallback);
    app.post("*", spaFallback);
}
// 启动服务器
app.use((error, _req, res, _next) => {
    console.error('[api] request failed', error instanceof Error ? error.message : 'unknown');
    if (res.headersSent)
        return;
    const code = error instanceof Error ? error.message : '';
    const conflicts = ['ORDER_TERMINAL_STATE', 'ORDER_NOT_PENDING', 'ASSET_NO_LONGER_AVAILABLE', 'ORIGINAL_IMMUTABLE',
        'PHYSICAL_DELIVERY_NOT_APPROVED', 'MARKET_REQUIRES_ATOMIC_BALANCE_PURCHASE',
        'CERTIFICATE_NOT_FOUND', 'CERTIFICATE_INVALID', 'CERTIFICATE_ORDER_MISMATCH', 'PAYMENT_RECEIPT_CONFLICT',
        'PAYMENT_MANUAL_REVIEW_REQUIRED'];
    if (code === 'INSUFFICIENT_BALANCE') {
        res.status(402).json({ code });
        return;
    }
    if (conflicts.includes(code)) {
        res.status(409).json({ code });
        return;
    }
    if (code === 'ORIGINAL_STORAGE_LIMIT') {
        res.status(413).json({ code });
        return;
    }
    if (code === 'SOURCE_NOT_FOUND') {
        res.status(404).json({ code });
        return;
    }
    res.status(503).json({ code: 'SERVICE_UNAVAILABLE', error: '服务暂时不可用，请稍后重试' });
});
app.listen(Number(PORT), process.env.HOST || '127.0.0.1', () => {
    console.log(`
╔════════════════════════════════════════════╗
║                                            ║
║     ◉ API 服务器已启动                      ║
║                                            ║
║     地址: http://localhost:${PORT}            ║
║     数据库: SQLite (data/chat.db)          ║
║                                            ║
╚════════════════════════════════════════════╝
  `);
});
