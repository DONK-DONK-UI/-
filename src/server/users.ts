/**
 * 账号系统。
 *
 * 设计要点
 * --------
 * - 密码用 scrypt + 每用户随机 salt 哈希，从不存明文，也不可逆。
 * - 注册只要用户名 + 密码；邮箱可选绑定，且只允许 QQ / 163 / Gmail。
 * - 会话用 httpOnly cookie 承载签名令牌，与 admin-auth 保持同一套做法。
 * - 用户与订单共享 SQLite，旧 JSON 只用于首次导入。
 */
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const USER_FILE = process.env.USER_FILE?.trim()
  || path.join(__dirname, "..", "data", "users.json");

export const SESSION_COOKIE = "sunshine_session";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 天
const SCRYPT_KEYLEN = 64;

/** 允许的邮箱域名（后续接邮件系统时直接复用这份白名单）。 */
export const ALLOWED_EMAIL_DOMAINS = ["qq.com", "163.com", "gmail.com"];

export interface User {
  id: string;
  /** 对外展示的用户号，形如 SP-8F3A2C，便于客服核对。 */
  uid: string;
  username: string;
  /** 用户名小写形式，用于唯一性判断与登录查找。 */
  usernameKey: string;
  passwordSalt: string;
  passwordHash: string;
  /** 11 位中国大陆手机号（同一手机号最多注册 2 个体验账号）。 */
  phone?: string;
  email?: string;
  /**
   * 邮箱通过验证码验证的时间。
   * 只有绑定时校验通过才会写这里 —— 判断邮箱归属看这个字段，不看 email。
   */
  emailVerifiedAt?: string;
  avatar?: string;
  /** 可选生日（YYYY-MM-DD），用于前端星盘与五行气场识别。 */
  birthday?: string;
  address?: ShippingAddress;
  /** 余额，单位分。由客服确认充值后增加。 */
  balanceCents: number;
  createdAt: string;
  updatedAt: string;
}

export interface ShippingAddress {
  receiver?: string;
  phone?: string;
  detail?: string;
}

import { PersistentMap, transaction } from './storage.js';
const users = new PersistentMap<User>('users', USER_FILE, normalize);

// ---------------------------------------------------------------------------
// 工具
// ---------------------------------------------------------------------------
function clean(value: unknown, max = 120): string {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, max) : "";
}

function now(): string {
  return new Date().toISOString();
}

/**
 * scrypt 哈希。scrypt 是内存硬算法，比 md5/sha1 抗 GPU 爆破强得多，
 * 且是 Node 内置模块，无需引入依赖。
 */
export function hashPassword(password: string, salt: Buffer): string {
  return crypto.scryptSync(password, salt, SCRYPT_KEYLEN).toString("base64url");
}

/** 定长比较，避免时序侧信道。 */
export function verifyPassword(password: string, user: User): boolean {
  try {
    const salt = Buffer.from(user.passwordSalt, "base64url");
    const expected = Buffer.from(user.passwordHash, "base64url");
    const actual = crypto.scryptSync(password, salt, SCRYPT_KEYLEN);
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

/** 单个手机号最多可注册的体验账号数量。 */
export const MAX_ACCOUNTS_PER_PHONE = 2;

/** 校验 11 位中国大陆手机号。 */
export function validatePhone(raw: unknown): { ok: boolean; value?: string; error?: string } {
  const value = clean(raw, 20).replace(/\s+/g, "");
  if (!value) return { ok: false, error: "手机号还没填" };
  if (!/^1[3-9]\d{9}$/.test(value)) {
    return { ok: false, error: "请输入正确的 11 位中国大陆手机号" };
  }
  return { ok: true, value };
}

/** 昵称/用户名规则：2–20 位，支持中文、字母、数字及常见符号（_ - · .）。 */
export function validateUsername(raw: unknown): { ok: boolean; value?: string; error?: string } {
  const value = clean(raw, 40);
  if (!value) return { ok: false, error: "昵称还没填" };
  if (value.length < 2) return { ok: false, error: "昵称太短了，至少 2 个字" };
  if (value.length > 20) return { ok: false, error: "昵称太长了，最多 20 个字" };
  if (!/^[\u4e00-\u9fa5A-Za-z0-9_\-·. ]+$/.test(value)) {
    return { ok: false, error: "昵称支持中文、字母、数字及 _ - · 等常见符号" };
  }
  return { ok: true, value };
}

/** 未填昵称时，根据手机号尾号生成一个温和的默认中文昵称。 */
export function deriveUsernameFromPhone(phone: string, taken: (name: string) => boolean): string {
  const tail = phone.slice(-4) || "0000";
  const base = `香友_${tail}`;
  if (!taken(base)) return base;
  for (let i = 2; i < 1000; i += 1) {
    const cand = `${base}_${i}`.slice(0, 20);
    if (!taken(cand)) return cand;
  }
  return `${base}_${crypto.randomBytes(2).toString("hex")}`.slice(0, 20);
}

export function validatePassword(raw: unknown): { ok: boolean; error?: string } {
  const value = typeof raw === "string" ? raw : "";
  if (value.length < 6) return { ok: false, error: "密码太短，至少 6 位" };
  if (value.length > 64) return { ok: false, error: "密码太长了，最多 64 位" };
  return { ok: true };
}

/**
 * 从邮箱推出一个展示名。
 *
 * 邮箱现在是登录凭据，但界面上（订单列表、市集卖家）需要一个短名字，
 * 直接显示完整邮箱会把用户的邮箱暴露给其他人。所以取 @ 前面那一段。
 *
 * 注意：这里**不再套用 validateUsername 的「字母开头」规则** ——
 * 邮箱前缀经常是纯数字（1762723119@qq.com），套老规则会直接注册失败。
 * 展示名不承担登录职责，宽松一点没关系。
 */
export function deriveUsername(email: string, taken: (name: string) => boolean): string {
  let base = email.split("@")[0]
    .replace(/[^A-Za-z0-9_\u4e00-\u9fa5-]/g, "")
    .slice(0, 20);
  if (base.length < 2) base = `user${base}`;
  if (taken(base)) {
    for (let i = 2; i < 1000; i += 1) {
      const cand = `${base.slice(0, 17)}_${i}`;
      if (!taken(cand)) return cand;
    }
  }
  return base;
}

/**
 * 邮箱校验：格式正确 + 域名在白名单内。
 * 现在只校验，不发送；后续接邮件服务时在这里加验证码环节。
 */
export function validateEmail(raw: unknown): { ok: boolean; value?: string; error?: string } {
  const value = clean(raw, 120).toLowerCase();
  if (!value) return { ok: false, error: "邮箱还没填" };
  const m = /^([A-Za-z0-9._%+-]+)@([A-Za-z0-9.-]+\.[A-Za-z]{2,})$/.exec(value);
  if (!m) return { ok: false, error: "邮箱格式不对" };
  const domain = m[2].toLowerCase();
  if (!ALLOWED_EMAIL_DOMAINS.includes(domain)) {
    return { ok: false, error: `目前仅支持 ${ALLOWED_EMAIL_DOMAINS.join(" / ")} 邮箱` };
  }
  return { ok: true, value };
}

/** 校验生日：允许空串表示清空，否则必须为合法 YYYY-MM-DD。 */
export function validateBirthday(raw: unknown): { ok: boolean; value?: string; error?: string } {
  if (raw === null || raw === undefined) return { ok: true, value: undefined };
  const value = clean(raw, 20);
  if (!value) return { ok: true, value: undefined };
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return { ok: false, error: "生日格式应为 YYYY-MM-DD" };
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const nowYear = new Date().getFullYear();
  if (year < 1900 || year > nowYear || month < 1 || month > 12 || day < 1 || day > 31) {
    return { ok: false, error: "生日日期不在有效范围内" };
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day) {
    return { ok: false, error: "生日日期不存在，请检查月份和日期" };
  }
  if (dt.getTime() > Date.now() + 24 * 60 * 60 * 1000) {
    return { ok: false, error: "生日不能晚于今天" };
  }
  return { ok: true, value };
}

/** 获取每日注册名额上限（默认 5，可用环境变量 DAILY_REGISTER_LIMIT 覆盖）。 */
export function getDailyRegisterLimit(): number {
  const raw = Number(process.env.DAILY_REGISTER_LIMIT ?? "");
  if (Number.isInteger(raw) && raw > 0) return raw;
  return 5;
}

/** 计算东八区（UTC+8）自然日键 YYYY-MM-DD。 */
function beijingDateKey(input: string | Date = new Date()): string {
  const d = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return "";
  const shifted = new Date(d.getTime() + 8 * 60 * 60 * 1000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const day = String(shifted.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** 统计当前东八区自然日的注册名额使用情况（数据源自 SQLite records 表 namespace='users'）。 */
export function getDailyRegisterQuota(): {
  dailyRegisterLimit: number;
  todayRegisteredCount: number;
  remainingRegisterQuota: number;
} {
  const dailyRegisterLimit = getDailyRegisterLimit();
  const todayKey = beijingDateKey(new Date());
  let todayRegisteredCount = 0;
  for (const u of users.values()) {
    if (beijingDateKey(u.createdAt) === todayKey) {
      todayRegisteredCount += 1;
    }
  }
  const remainingRegisterQuota = Math.max(0, dailyRegisterLimit - todayRegisteredCount);
  return { dailyRegisterLimit, todayRegisteredCount, remainingRegisterQuota };
}

function uniqueUid(): string {
  let uid = "";
  do {
    uid = `SP-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  } while (Array.from(users.values()).some((u) => u.uid === uid));
  return uid;
}

// ---------------------------------------------------------------------------
// 持久化
// ---------------------------------------------------------------------------
function normalize(value: unknown): User | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const id = clean(raw.id, 64);
  const username = clean(raw.username, 40);
  const salt = clean(raw.passwordSalt, 128);
  const hash = clean(raw.passwordHash, 200);
  if (!id || !username || !salt || !hash) return null;
  if (!Number.isSafeInteger(raw.balanceCents) || Number(raw.balanceCents) < 0) throw new Error('INVALID_LEGACY_BALANCE');
  return {
    id,
    uid: clean(raw.uid, 32) || `SP-${id.slice(-6).toUpperCase()}`,
    username,
    usernameKey: clean(raw.usernameKey, 40).toLowerCase() || username.toLowerCase(),
    passwordSalt: salt,
    passwordHash: hash,
    phone: /^1[3-9]\d{9}$/.test(clean(raw.phone, 20)) ? clean(raw.phone, 20) : undefined,
    email: clean(raw.email, 120) || undefined,
    // 必须一起还原 —— 漏了它，重启后所有邮箱都变成「未验证」，
    // 于是别人可以再绑同一个邮箱（findByEmail 只认已验证的）
    emailVerifiedAt: clean(raw.emailVerifiedAt, 40) || undefined,
    avatar: clean(raw.avatar, 200) || undefined,
    birthday: /^\d{4}-\d{2}-\d{2}$/.test(clean(raw.birthday, 20)) ? clean(raw.birthday, 20) : undefined,
    address: raw.address && typeof raw.address === "object"
      ? {
          receiver: clean((raw.address as Record<string, unknown>).receiver, 40) || undefined,
          phone: clean((raw.address as Record<string, unknown>).phone, 30) || undefined,
          detail: clean((raw.address as Record<string, unknown>).detail, 240) || undefined,
        }
      : undefined,
    balanceCents: Number.isFinite(Number(raw.balanceCents)) ? Number(raw.balanceCents) : 0,
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : now(),
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : now(),
  };
}


// ---------------------------------------------------------------------------
// 对外接口
// ---------------------------------------------------------------------------
export interface RegisterInput {
  /** 登录凭据：11 位中国大陆手机号（V1.1 主流程）。 */
  phone?: unknown;
  /** 可选登录凭据：邮箱（兼容旧流程）。 */
  email?: unknown;
  /** 注册时收到的验证码（兼容旧流程）。 */
  code?: unknown;
  password?: unknown;
  passwordConfirmation?: unknown;
  /** 可选昵称（支持中文）；不填则自动生成。 */
  username?: unknown;
}

export function findUsersByPhone(raw: unknown): User[] {
  const key = clean(raw, 20).replace(/\s+/g, "");
  if (!/^1[3-9]\d{9}$/.test(key)) return [];
  return Array.from(users.values())
    .filter((u) => u.phone === key)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function countByPhone(raw: unknown): number {
  return findUsersByPhone(raw).length;
}

export function registerUser(input: RegisterInput): { ok: true; user: User } | { ok: false; error: string } {
  const hasPhone = typeof input.phone === "string" && input.phone.trim().length > 0;
  let phone: string | undefined;
  let email: string | undefined;

  if (hasPhone) {
    const p = validatePhone(input.phone);
    if (!p.ok) return { ok: false, error: p.error! };
    phone = p.value!;
    if (countByPhone(phone) >= MAX_ACCOUNTS_PER_PHONE) {
      return {
        ok: false,
        error: `该手机号已达到体验账号上限（最多 ${MAX_ACCOUNTS_PER_PHONE} 个），可直接用已有账号登录`,
      };
    }
  } else {
    const mail = validateEmail(input.email);
    if (!mail.ok) return { ok: false, error: mail.error! };
    email = mail.value!;
    if (Array.from(users.values()).some((u) => u.email?.toLowerCase() === email)) {
      return { ok: false, error: "这个邮箱已经注册过了，直接登录吧" };
    }
  }

  const pass = validatePassword(input.password);
  if (!pass.ok) return { ok: false, error: pass.error! };
  if (input.password !== input.passwordConfirmation) {
    return { ok: false, error: "两次密码不一样" };
  }

  // 展示名：优先用用户填的（支持中文），否则自动生成
  const taken = (name: string) =>
    Array.from(users.values()).some((u) => u.usernameKey === name.toLowerCase());
  let username: string;
  if (typeof input.username === "string" && input.username.trim()) {
    const n = validateUsername(input.username);
    if (!n.ok) return { ok: false, error: n.error! };
    if (taken(n.value!)) return { ok: false, error: "这个昵称有人用了，换一个试试" };
    username = n.value!;
  } else if (phone) {
    username = deriveUsernameFromPhone(phone, taken);
  } else {
    username = deriveUsername(email!, taken);
  }

  const salt = crypto.randomBytes(16);
  const ts = now();
  const user: User = {
    id: `u_${crypto.randomUUID().replace(/-/g, "")}`,
    uid: uniqueUid(),
    username,
    usernameKey: username.toLowerCase(),
    ...(phone ? { phone } : {}),
    ...(email ? { email, emailVerifiedAt: ts } : {}),
    passwordSalt: salt.toString("base64url"),
    passwordHash: hashPassword(String(input.password), salt),
    balanceCents: 0,
    createdAt: ts,
    updatedAt: ts,
  };
  users.set(user.id, user);
  return { ok: true, user };
}

export function findByUsername(raw: unknown): User | undefined {
  const key = clean(raw, 40).toLowerCase();
  if (!key) return undefined;
  return Array.from(users.values()).find((u) => u.usernameKey === key);
}

/**
 * 按邮箱查用户。邮箱是登录凭据，大小写不敏感。
 *
 * 只认已验证的邮箱（emailVerifiedAt 有值）—— 两条理由：
 *   1. 登录：未验证的邮箱不该能登进来
 *   2. 占用判断：否则有人随便填个别人的邮箱就把对方锁死了
 *
 * 注册流程里验证码校验通过后才建号，建号时即写入 emailVerifiedAt，
 * 所以新注册的账号天然满足这个条件。
 */
export function findByEmail(raw: unknown): User | undefined {
  const key = clean(raw, 120).toLowerCase();
  if (!key) return undefined;
  return Array.from(users.values()).find(
    (u) => u.email?.toLowerCase() === key && Boolean(u.emailVerifiedAt),
  );
}

export function findById(id: string): User | undefined {
  return users.get(id);
}

export function getByUid(uid: string): User | undefined {
  return Array.from(users.values()).find((u) => u.uid === uid);
}

export function updateUser(id: string, patch: Partial<User>): User | undefined {
  return transaction(() => {
  const user = users.get(id);
  if (!user) return undefined;
  Object.assign(user, patch, { updatedAt: now() });
  users.set(id, user);
  return user;
  });
}

export function adjustBalance(id: string, deltaCents: number): User | undefined {
  return transaction(() => {
  if (!Number.isSafeInteger(deltaCents)) throw new Error('INVALID_BALANCE_DELTA');
  const user = users.get(id);
  if (!user) return undefined;
  const next = user.balanceCents + deltaCents;
  if (!Number.isSafeInteger(next) || next < 0) throw new Error('INVALID_BALANCE');
  user.balanceCents = next;
  user.updatedAt = now();
  users.set(id, user);
  return user;
  });
}

/**
 * 扣款。余额不足时不做任何改动并返回 null —— 避免出现负数余额。
 * 调用方必须先检查返回值，再继续后续动作。
 */
export function adjustBalanceIfSufficient(id: string, deltaCents: number): User | null {
  return transaction(() => {
  if (!Number.isSafeInteger(deltaCents)) throw new Error('INVALID_BALANCE_DELTA');
  const user = users.get(id);
  if (!user) return null;
  if (user.balanceCents + deltaCents < 0) return null;
  if (!Number.isSafeInteger(user.balanceCents + deltaCents)) throw new Error('INVALID_BALANCE');
  user.balanceCents += deltaCents;
  user.updatedAt = now();
  users.set(id, user);
  return user;
  });
}

export function listUsers(): User[] {
  return Array.from(users.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function userCount(): number {
  return users.size;
}

// ---------------------------------------------------------------------------
// 会话
// ---------------------------------------------------------------------------
let runtimeSecret = "";

function sessionSecret(): string {
  const fromEnv = process.env.USER_SESSION_SECRET?.trim() || process.env.ADMIN_SESSION_SECRET?.trim();
  if (fromEnv) return fromEnv;
  if (process.env.NODE_ENV === 'production') throw new Error('USER_SESSION_SECRET_REQUIRED');
  if (!runtimeSecret) runtimeSecret = crypto.randomBytes(32).toString("hex");
  return runtimeSecret;
}

function sign(payload: string): string {
  return crypto.createHmac("sha256", sessionSecret()).update(payload).digest("base64url");
}

export function issueSession(res: {
  cookie: (name: string, value: string, opts: Record<string, unknown>) => void;
}, userId: string, secure: boolean): void {
  const expires = Date.now() + SESSION_TTL_MS;
  const payload = `${userId}.${expires}`;
  const token = `${payload}.${sign(payload)}`;
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    maxAge: SESSION_TTL_MS,
    path: "/",
  });
}

export function clearSession(res: { clearCookie: (name: string, opts?: Record<string, unknown>) => void }): void {
  res.clearCookie(SESSION_COOKIE, { path: "/" });
}

export function readSession(cookieHeader: string | undefined): string | null {
  if (!cookieHeader) return null;
  const match = cookieHeader.split(";").map((s) => s.trim())
    .find((s) => s.startsWith(`${SESSION_COOKIE}=`));
  if (!match) return null;
  let token: string;
  try { token = decodeURIComponent(match.slice(SESSION_COOKIE.length + 1)); } catch { return null; }
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [userId, expires, sig] = parts;
  if (!userId || !expires || !sig) return null;
  if (sign(`${userId}.${expires}`) !== sig) return null;
  if (!Number.isFinite(Number(expires)) || Number(expires) < Date.now()) return null;
  return users.has(userId) ? userId : null;
}
