/**
 * 账号路由。
 *
 * 注册只要用户名 + 密码；邮箱在「我的」里可选绑定，只允许 QQ / 163 / Gmail。
 * 会话用 httpOnly cookie，前端拿不到令牌本体。
 */
import crypto from "crypto";
import { ALLOWED_EMAIL_DOMAINS, MAX_ACCOUNTS_PER_PHONE, adjustBalance, clearSession, countByPhone, findByEmail, findById, findByUsername, findUsersByPhone, getDailyRegisterQuota, issueSession, readSession, registerUser, updateUser, userCount, validateBirthday, validateEmail, validatePhone, verifyPassword, } from "./users.js";
import { mailConfigured, maskEmail, registrationBody, sendMail, verificationBody, } from "./mail.js";
import { issueCode, verifyCode } from "./verify-code.js";
import { emailCodeLimit, loginLimit } from './creation/admission.js';
/** 验证码有效期，与 verify-code.ts 保持一致。 */
const CODE_TTL_MINUTES = 10;
// ---------------------------------------------------------------------------
// 4 位图形验证码（SVG，无外部依赖，短 TTL 一次性消费）
// ---------------------------------------------------------------------------
const CAPTCHA_CHARS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const CAPTCHA_TTL_MS = 5 * 60 * 1000;
const captchaStore = new Map();
function pruneCaptchas() {
    const nowMs = Date.now();
    for (const [key, entry] of captchaStore.entries()) {
        if (entry.expiresAt <= nowMs)
            captchaStore.delete(key);
    }
    if (captchaStore.size > 2000) {
        const excess = captchaStore.size - 1500;
        let i = 0;
        for (const key of captchaStore.keys()) {
            captchaStore.delete(key);
            i += 1;
            if (i >= excess)
                break;
        }
    }
}
function randInt(min, max) {
    return min + crypto.randomInt(max - min + 1);
}
function issueSvgCaptcha() {
    pruneCaptchas();
    let answer = "";
    for (let i = 0; i < 4; i += 1) {
        answer += CAPTCHA_CHARS[crypto.randomInt(CAPTCHA_CHARS.length)];
    }
    const captchaId = crypto.randomUUID();
    captchaStore.set(captchaId, { answer, expiresAt: Date.now() + CAPTCHA_TTL_MS });
    const palette = ["#1F4432", "#2C5E46", "#8B6914", "#3D4F45", "#5C4728"];
    const lines = [];
    for (let i = 0; i < 4; i += 1) {
        const x1 = randInt(4, 26);
        const y1 = randInt(6, 38);
        const cx = randInt(42, 86);
        const cy = randInt(4, 40);
        const x2 = randInt(100, 124);
        const y2 = randInt(6, 38);
        const color = palette[randInt(0, palette.length - 1)];
        lines.push(`<path d="M${x1} ${y1} Q${cx} ${cy} ${x2} ${y2}" stroke="${color}" stroke-width="1.2" stroke-opacity="0.28" fill="none"/>`);
    }
    const dots = [];
    for (let i = 0; i < 16; i += 1) {
        const x = randInt(6, 122);
        const y = randInt(5, 39);
        const r = (randInt(8, 16) / 10).toFixed(1);
        const color = palette[randInt(0, palette.length - 1)];
        dots.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="${color}" fill-opacity="0.24"/>`);
    }
    const letters = answer.split("").map((ch, idx) => {
        const x = 19 + idx * 27 + randInt(-3, 3);
        const y = 30 + randInt(-3, 3);
        const rot = randInt(-16, 16);
        const size = randInt(22, 26);
        const color = palette[randInt(0, palette.length - 1)];
        return `<text x="${x}" y="${y}" font-family="Georgia, 'Times New Roman', monospace" font-size="${size}" font-weight="700" fill="${color}" transform="rotate(${rot} ${x} ${y})">${ch}</text>`;
    });
    const svg = [
        `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="44" viewBox="0 0 128 44" role="img" aria-label="图形验证码">`,
        `<rect width="128" height="44" rx="8" fill="#F6F2EA"/>`,
        ...lines,
        ...dots,
        ...letters,
        `</svg>`,
    ].join("");
    return { captchaId, svg, expiresInSeconds: Math.round(CAPTCHA_TTL_MS / 1000) };
}
function verifySvgCaptcha(captchaIdRaw, codeRaw) {
    const captchaId = typeof captchaIdRaw === "string" ? captchaIdRaw.trim() : "";
    const code = typeof codeRaw === "string" ? codeRaw.trim().toUpperCase() : "";
    if (!captchaId || !code) {
        return { ok: false, error: "请先输入 4 位图形验证码" };
    }
    const entry = captchaStore.get(captchaId);
    // 一次性消费，防止重放爆破
    captchaStore.delete(captchaId);
    if (!entry || entry.expiresAt <= Date.now()) {
        return { ok: false, error: "图形验证码已过期，请点击图片刷新" };
    }
    if (entry.answer !== code) {
        return { ok: false, error: "图形验证码不正确，请重新输入" };
    }
    return { ok: true };
}
function nowIso() {
    return new Date().toISOString();
}
/** 日志用的短 id，不要打出完整 userId。 */
function maskId(id) {
    return id.slice(0, 8);
}
/** 对外暴露的用户信息 —— 绝不包含 salt / hash。 */
export function publicUser(user) {
    return {
        id: user.id,
        uid: user.uid,
        username: user.username,
        phone: user.phone ?? null,
        email: user.email ?? null,
        /** 邮箱是否已通过验证码验证。前端据此显示「已验证」标记。 */
        emailVerified: Boolean(user.emailVerifiedAt),
        avatar: user.avatar ?? null,
        birthday: user.birthday ?? null,
        address: user.address ?? null,
        balanceCents: user.balanceCents,
        balance: (user.balanceCents / 100).toFixed(2),
        createdAt: user.createdAt,
    };
}
function isSecure(req) {
    return req.secure || req.header("x-forwarded-proto") === "https";
}
/**
 * 从 cookie 解析当前用户。挂到 res.locals 上供后续中间件使用。
 */
export function attachUser(req, res, next) {
    const userId = readSession(req.header("cookie"));
    res.locals.userId = userId ?? null;
    next();
}
/** 要求已登录。 */
export function requireUser(req, res, next) {
    const userId = res.locals.userId;
    if (!userId) {
        res.status(401).json({ error: "先登录一下", code: "UNAUTHORIZED" });
        return;
    }
    const user = findById(userId);
    if (!user) {
        res.status(401).json({ error: "账号不在了", code: "UNAUTHORIZED" });
        return;
    }
    res.locals.user = user;
    next();
}
export function currentUser(res) {
    return res.locals.user;
}
export function registerAuthRoutes(app) {
    /** 支持的邮箱域名与每日注册名额，前端用来做提示。 */
    app.get("/api/auth/config", (_req, res) => {
        const quota = getDailyRegisterQuota();
        res.json({
            registerMode: "phone_captcha",
            phoneRequired: true,
            maxAccountsPerPhone: MAX_ACCOUNTS_PER_PHONE,
            emailDomains: ALLOWED_EMAIL_DOMAINS,
            usernameRule: "可不填，不填自动生成；2–20 位，支持中文、字母、数字",
            nicknameOptional: true,
            passwordRule: "6–64 位",
            emailRequired: false,
            mailAvailable: mailConfigured(),
            userCount: userCount(),
            ...quota,
        });
    });
    /** 签发 4 位图形验证码（SVG），用于手机号注册防刷。 */
    app.get("/api/auth/captcha", (_req, res) => {
        const captcha = issueSvgCaptcha();
        res.setHeader("Cache-Control", "no-store");
        return res.json(captcha);
    });
    /**
     * 注册（V1.1）：11 位中国大陆手机号 + 4 位图形验证码 + 密码 + 可选中文昵称。
     * 规则：
     *   1. 全站每日限量 5 个体验名额（东八区自然日）；
     *   2. 同一手机号最多注册 2 个体验账号；
     *   3. 图形验证码短 TTL 一次性消费，防机器刷号，同时彻底省去邮箱收码阻力。
     */
    app.post("/api/auth/register", (req, res) => {
        const quota = getDailyRegisterQuota();
        if (quota.remainingRegisterQuota <= 0) {
            return res.status(429).json({
                code: "DAILY_REGISTER_LIMIT_REACHED",
                error: `今日 ${quota.dailyRegisterLimit} 个 AI 调香体验名额已满，明日 0 点开放新名额`,
                ...quota,
            });
        }
        const phoneCheck = validatePhone(req.body?.phone);
        if (!phoneCheck.ok) {
            return res.status(400).json({ error: phoneCheck.error });
        }
        const phone = phoneCheck.value;
        if (countByPhone(phone) >= MAX_ACCOUNTS_PER_PHONE) {
            return res.status(429).json({
                code: "PHONE_ACCOUNT_LIMIT_REACHED",
                error: `该手机号已达到体验账号上限（最多 ${MAX_ACCOUNTS_PER_PHONE} 个），可直接用已有账号登录`,
            });
        }
        const captchaCheck = verifySvgCaptcha(req.body?.captchaId, req.body?.captchaCode);
        if (!captchaCheck.ok) {
            return res.status(400).json({ code: "CAPTCHA_INVALID", error: captchaCheck.error });
        }
        const result = registerUser({
            phone,
            password: req.body?.password,
            passwordConfirmation: req.body?.passwordConfirmation,
            username: req.body?.username,
        });
        if (!result.ok)
            return res.status(400).json({ error: result.error });
        issueSession(res, result.user.id, isSecure(req));
        return res.status(201).json({ user: publicUser(result.user) });
    });
    /**
     * 注册发码。与「绑定邮箱」分开，因为注册时还没有登录态。
     *
     * 这是唯一一个不需要登录就能触发的发信接口 ——
     * 所以限流必须生效（60 秒 1 次、1 小时 5 次都在 verify-code 里）。
     */
    app.post("/api/auth/register/send-code", emailCodeLimit, async (req, res) => {
        const quota = getDailyRegisterQuota();
        if (quota.remainingRegisterQuota <= 0) {
            return res.status(429).json({
                code: "DAILY_REGISTER_LIMIT_REACHED",
                error: `今日 ${quota.dailyRegisterLimit} 个 AI 调香体验名额已满，明日 0 点开放新名额`,
                ...quota,
            });
        }
        const mail = validateEmail(req.body?.email);
        if (!mail.ok)
            return res.status(400).json({ error: mail.error });
        if (!mailConfigured()) {
            return res.status(503).json({ error: "邮件服务暂时不可用，请联系客服" });
        }
        const email = mail.value;
        if (findByEmail(email)) {
            return res.status(409).json({ error: "这个邮箱已经注册过了，直接登录吧" });
        }
        const issued = issueCode(`register:${email}`, "register:owner");
        if (!issued.ok) {
            return res.status(429).json({ error: issued.error, retryAfter: issued.retryAfter });
        }
        const sent = await sendMail({
            to: email,
            subject: "SUNSHINE 注册验证码",
            text: registrationBody(issued.code, CODE_TTL_MINUTES),
        });
        if (!sent.ok)
            return res.status(502).json({ error: sent.reason ?? "发送失败" });
        console.log(`[auth] 注册码已发 ${maskEmail(email)}`);
        return res.json({ ok: true, email, expiresInMinutes: CODE_TTL_MINUTES });
    });
    /**
     * 登录：手机号 + 密码，同时 100% 兼容老的邮箱 / 用户名账号。
     */
    app.post("/api/auth/login", loginLimit, (req, res) => {
        const id = String(req.body?.account ?? req.body?.phone ?? req.body?.email ?? req.body?.username ?? "").trim();
        const password = String(req.body?.password ?? "");
        let matched;
        const phoneUsers = findUsersByPhone(id);
        if (phoneUsers.length > 0) {
            matched = phoneUsers.find((u) => verifyPassword(password, u));
        }
        if (!matched) {
            const fallback = findByEmail(id) ?? findByUsername(id);
            if (fallback && verifyPassword(password, fallback)) {
                matched = fallback;
            }
        }
        // 统一错误文案，避免暴露账号是否存在
        if (!matched) {
            return res.status(401).json({ error: "手机号/账号或密码不正确" });
        }
        issueSession(res, matched.id, isSecure(req));
        return res.json({ user: publicUser(matched) });
    });
    /** 登出。 */
    app.post("/api/auth/logout", (req, res) => {
        clearSession(res);
        return res.status(204).end();
    });
    /** 当前登录状态。 */
    app.get("/api/auth/me", (req, res) => {
        const userId = readSession(req.header("cookie"));
        if (!userId)
            return res.json({ authenticated: false, user: null });
        const user = findById(userId);
        if (!user)
            return res.json({ authenticated: false, user: null });
        return res.json({ authenticated: true, user: publicUser(user) });
    });
    /**
     * 发送邮箱验证码。
     *
     * 两步：先发码 → 再带着码调 /api/me/email/verify 绑定。
     * 之前是填了就绑，没有验证 —— 意味着可以填别人的邮箱。
     */
    app.post("/api/me/email/send-code", attachUser, requireUser, emailCodeLimit, async (req, res) => {
        const check = validateEmail(req.body?.email);
        if (!check.ok)
            return res.status(400).json({ error: check.error });
        if (!mailConfigured()) {
            return res.status(503).json({ error: "邮件服务还没配置，请联系客服" });
        }
        const user = currentUser(res);
        const email = check.value;
        // 已被别人绑定过的邮箱不允许再绑
        const taken = findByEmail(email);
        if (taken && taken.id !== user.id) {
            return res.status(409).json({ error: "这个邮箱已经绑定过别的账号了" });
        }
        const issued = issueCode(email, user.id);
        if (!issued.ok) {
            return res.status(429).json({ error: issued.error, retryAfter: issued.retryAfter });
        }
        const sent = await sendMail({
            to: email,
            subject: "SUNSHINE 验证码",
            text: verificationBody(issued.code, CODE_TTL_MINUTES),
        });
        if (!sent.ok) {
            return res.status(502).json({ error: sent.reason ?? "发送失败" });
        }
        // 日志里脱敏，不写完整邮箱
        console.log(`[mail] 验证码已发 ${maskEmail(email)} (${maskId(user.id)})`);
        return res.json({
            ok: true,
            email,
            expiresInMinutes: CODE_TTL_MINUTES,
            // 只在服务端日志里有；这里绝不返回验证码本身
        });
    });
    /** 校验验证码并完成绑定。 */
    app.post("/api/me/email/verify", attachUser, requireUser, (req, res) => {
        const check = validateEmail(req.body?.email);
        if (!check.ok)
            return res.status(400).json({ error: check.error });
        const user = currentUser(res);
        const email = check.value;
        const result = verifyCode(email, user.id, String(req.body?.code ?? ""));
        if (!result.ok)
            return res.status(400).json({ error: result.error });
        const updated = updateUser(user.id, { email, emailVerifiedAt: nowIso() });
        return res.json({ user: publicUser(updated), verified: true });
    });
    /** 解绑邮箱。 */
    app.delete("/api/me/email", attachUser, requireUser, (_req, res) => {
        const user = currentUser(res);
        const updated = updateUser(user.id, { email: undefined, emailVerifiedAt: undefined });
        return res.json({ user: publicUser(updated) });
    });
    /** 邮件服务是否可用，前端据此决定要不要显示「获取验证码」。 */
    app.get("/api/me/email/status", (_req, res) => {
        res.json({ available: mailConfigured() });
    });
    /** 更新头像、生日与收货地址。 */
    app.patch("/api/me/profile", attachUser, requireUser, (req, res) => {
        const user = currentUser(res);
        const patch = {};
        if (typeof req.body?.avatar === "string") {
            const avatar = req.body.avatar.trim().slice(0, 200);
            patch.avatar = avatar || undefined;
        }
        if (req.body && Object.prototype.hasOwnProperty.call(req.body, "birthday")) {
            const bday = validateBirthday(req.body.birthday);
            if (!bday.ok)
                return res.status(400).json({ error: bday.error });
            patch.birthday = bday.value;
        }
        if (req.body?.address && typeof req.body.address === "object") {
            const a = req.body.address;
            const str = (v, max) => typeof v === "string" ? v.trim().slice(0, max) : "";
            patch.address = {
                receiver: str(a.receiver, 40) || undefined,
                phone: str(a.phone, 30) || undefined,
                detail: str(a.detail, 240) || undefined,
            };
        }
        const updated = updateUser(user.id, patch);
        return res.json({ user: publicUser(updated) });
    });
    /** 我的概览（余额、资产数、订单数由各自模块填充）。 */
    app.get("/api/me/profile", attachUser, requireUser, (_req, res) => {
        const user = currentUser(res);
        return res.json({ user: publicUser(user) });
    });
    /** 我的配方资产。由 app-routes 中的同名路由提供实现。 */
    // （此路由已移至 app-routes.ts，以免与账号模块耦合）
    /** 余额直接调整仅限内部调用（客服确认收款时用 admin 路由）。 */
    app.post("/api/me/balance", attachUser, requireUser, (req, res) => {
        return res.status(403).json({
            error: "余额需由客服确认收款后变更",
            code: "BALANCE_REQUIRES_CONFIRMATION",
        });
    });
}
export { adjustBalance };
