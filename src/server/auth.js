import { ALLOWED_EMAIL_DOMAINS, adjustBalance, clearSession, findById, findByUsername, getDailyRegisterQuota, issueSession, readSession, registerUser, updateUser, userCount, validateBirthday, validateEmail, verifyPassword, } from "./users.js";
import { findByEmail } from "./users.js";
import { mailConfigured, maskEmail, registrationBody, sendMail, verificationBody, } from "./mail.js";
import { issueCode, verifyCode } from "./verify-code.js";
import { emailCodeLimit, loginLimit } from './creation/admission.js';
/** 验证码有效期，与 verify-code.ts 保持一致。 */
const CODE_TTL_MINUTES = 10;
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
            emailDomains: ALLOWED_EMAIL_DOMAINS,
            /** 现在用邮箱注册，用户名只是可选的展示名。 */
            usernameRule: "可不填，不填就从邮箱取；3–20 位，字母开头",
            nicknameOptional: true,
            passwordRule: "6–64 位",
            emailRequired: true,
            mailAvailable: mailConfigured(),
            userCount: userCount(),
            ...quota,
        });
    });
    /**
     * 注册：邮箱 + 验证码 + 密码。
     *
     * 验证码在注册这一步就必须对 —— 客户要求「注册时必须验证」。
     * 好处：
     *   1. 邮箱真实可用（以后找回密码、发货通知都靠它）
     *   2. 防止有人拿别人的邮箱注册
     *   3. 注册完即 emailVerified，不用再走一遍绑定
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
        const mail = validateEmail(req.body?.email);
        if (!mail.ok)
            return res.status(400).json({ error: mail.error });
        if (!mailConfigured()) {
            return res.status(503).json({ error: "邮件服务暂时不可用，请联系客服" });
        }
        const email = mail.value;
        // 已被注册的邮箱直接拦掉，不必浪费一次验证码校验
        if (findByEmail(email)) {
            return res.status(409).json({ error: "这个邮箱已经注册过了，直接登录吧" });
        }
        // 注册码与绑定码共用一套校验实现，但用独立的命名空间，
        // 避免「绑定邮箱时发的码」被拿去注册
        const check = verifyCode(`register:${email}`, "register:owner", String(req.body?.code ?? ""));
        if (!check.ok)
            return res.status(400).json({ error: check.error });
        const result = registerUser({
            email,
            code: req.body?.code,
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
     * 登录：邮箱 + 密码。
     *
     * 兼容用用户名登录 —— 老账号是用户名注册的，直接改会让他们登不进来。
     */
    app.post("/api/auth/login", loginLimit, (req, res) => {
        const id = String(req.body?.email ?? req.body?.username ?? "").trim();
        // 先按邮箱找，再退回用户名
        const user = findByEmail(id) ?? findByUsername(id);
        // 统一错误文案，避免暴露「这个邮箱注册没注册」
        if (!user || !verifyPassword(String(req.body?.password ?? ""), user)) {
            return res.status(401).json({ error: "邮箱或密码不正确" });
        }
        issueSession(res, user.id, isSecure(req));
        return res.json({ user: publicUser(user) });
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
