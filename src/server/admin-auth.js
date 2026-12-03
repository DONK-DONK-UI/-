import crypto from "crypto";
import { loginLimit } from './creation/admission.js';
const SESSION_COOKIE = "sunshine_admin";
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const MAX_ATTEMPTS = 8;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const attempts = new Map();
function env(name) {
    return process.env[name]?.trim() || "";
}
function adminConfigured() {
    return Boolean(env("ADMIN_PASSWORD") && env("ADMIN_SESSION_SECRET"));
}
function sign(value) {
    return crypto.createHmac("sha256", env("ADMIN_SESSION_SECRET")).update(value).digest("base64url");
}
function parseCookies(header = "") {
    return Object.fromEntries(header.split(";").map((part) => {
        const index = part.indexOf("=");
        if (index < 0)
            return ["", ""];
        try {
            return [part.slice(0, index).trim(), decodeURIComponent(part.slice(index + 1).trim())];
        }
        catch {
            return ['', ''];
        }
    }).filter(([name]) => name));
}
function validSession(req) {
    if (!adminConfigured())
        return false;
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    if (!token)
        return false;
    const [payload, signature] = token.split(".");
    if (!payload || !signature)
        return false;
    const expected = sign(payload);
    const expectedBuffer = Buffer.from(expected);
    const signatureBuffer = Buffer.from(signature);
    if (expectedBuffer.length !== signatureBuffer.length || !crypto.timingSafeEqual(expectedBuffer, signatureBuffer))
        return false;
    try {
        const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
        return typeof data?.expiresAt === "number" && data.expiresAt > Date.now();
    }
    catch {
        return false;
    }
}
function clientKey(req) {
    return req.ip || req.socket.remoteAddress || "unknown";
}
function loginAllowed(req) {
    const key = clientKey(req);
    const record = attempts.get(key);
    if (!record || record.resetAt <= Date.now())
        return true;
    return record.count < MAX_ATTEMPTS;
}
function recordFailure(req) {
    const key = clientKey(req);
    const current = attempts.get(key);
    if (!current || current.resetAt <= Date.now()) {
        attempts.set(key, { count: 1, resetAt: Date.now() + ATTEMPT_WINDOW_MS });
        return;
    }
    current.count += 1;
    attempts.set(key, current);
}
function clearFailures(req) {
    attempts.delete(clientKey(req));
}
function passwordMatches(value) {
    const password = env("ADMIN_PASSWORD");
    if (!password || typeof value !== "string")
        return false;
    const actual = Buffer.from(value);
    const expected = Buffer.from(password);
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}
function sessionCookieValue() {
    const payload = Buffer.from(JSON.stringify({ expiresAt: Date.now() + SESSION_TTL_MS, nonce: crypto.randomBytes(16).toString("base64url") })).toString("base64url");
    return `${payload}.${sign(payload)}`;
}
// The normal domain is served through HTTPS. A temporary direct-IP HTTP entry
// is also supported for filing verification, where a Secure cookie would be
// discarded by browsers before the administrator can complete a session.
function secureCookieFor(req) {
    return req.secure;
}
export function requireAdmin(req, res, next) {
    if (!adminConfigured())
        return res.status(503).json({ error: "后台尚未配置管理员访问凭证", code: "ADMIN_NOT_CONFIGURED" });
    if (!validSession(req))
        return res.status(401).json({ error: "需要管理员登录", code: "ADMIN_AUTH_REQUIRED" });
    return next();
}
export function registerAdminAuthRoutes(app) {
    app.get("/api/admin/session", (req, res) => {
        res.json({ configured: adminConfigured(), authenticated: validSession(req) });
    });
    app.post("/api/admin/session", loginLimit, (req, res) => {
        if (!adminConfigured())
            return res.status(503).json({ error: "请先在服务器配置 ADMIN_PASSWORD 与 ADMIN_SESSION_SECRET", code: "ADMIN_NOT_CONFIGURED" });
        if (!loginAllowed(req))
            return res.status(429).json({ error: "尝试次数过多，请稍后再试" });
        if (!passwordMatches(req.body?.password)) {
            recordFailure(req);
            return res.status(401).json({ error: "登录密码不正确" });
        }
        clearFailures(req);
        res.cookie(SESSION_COOKIE, sessionCookieValue(), {
            httpOnly: true,
            sameSite: "strict",
            secure: secureCookieFor(req),
            maxAge: SESSION_TTL_MS,
            path: "/",
        });
        return res.status(204).end();
    });
    app.delete("/api/admin/session", (req, res) => {
        res.clearCookie(SESSION_COOKIE, { httpOnly: true, sameSite: "strict", secure: secureCookieFor(req), path: "/" });
        res.status(204).end();
    });
}
