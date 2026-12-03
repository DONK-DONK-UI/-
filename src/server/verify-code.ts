/**
 * 邮箱验证码。
 *
 * 安全约束（每一条都对应一种攻击）
 * --------------------------------
 *   6 位数字          穷举空间 100 万，配合下面的限流够用
 *   10 分钟过期        限制被盗用窗口
 *   同一邮箱 60 秒 1 次 防刷我们的邮件配额（也是防刷阿里云的费用）
 *   同一邮箱 1 小时 5 次 防止有人拿我们的接口试探
 *   连续错 5 次作废     防暴力猜码 —— 没有这条，6 位码 5 分钟内可穷举
 *   只存哈希           万一内存 dump 泄露，也拿不到可用验证码
 *   不落盘             重启即失效，用户重发即可，避免文件残留
 *
 * 为什么用内存而不是数据库
 * ------------------------
 * 验证码生命周期只有 10 分钟，落盘反而增加「忘记清理」的风险。
 * 单进程部署，内存足够。重启后用户重发一次即可，代价可接受。
 */
import crypto from "crypto";

const CODE_TTL_MS = 10 * 60 * 1000;      // 10 分钟
const RESEND_INTERVAL_MS = 60 * 1000;    // 同邮箱 60 秒一次
const MAX_PER_HOUR = 5;                  // 同邮箱每小时最多 5 次
const MAX_ATTEMPTS = 5;                  // 同一验证码最多试 5 次

interface Entry {
  /** 验证码的 sha256，不存明文。 */
  hash: string;
  /** 发给哪个邮箱（小写）。 */
  email: string;
  /** 发起绑定的用户，防止 A 的验证码被 B 用。 */
  userId: string;
  createdAt: number;
  expiresAt: number;
  attempts: number;
}

const codes = new Map<string, Entry>();
/** 邮箱 → 最近发送时间戳数组，用于限流。 */
const sendLog = new Map<string, number[]>();

function key(email: string): string {
  return email.trim().toLowerCase();
}

function hashCode(code: string): string {
  return crypto.createHash("sha256").update(code).digest("hex");
}

/** 生成 6 位数字码。用 randomInt 而不是 Math.random —— 后者可预测。 */
function newCode(): string {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
}

export interface IssueResult {
  ok: boolean;
  code?: string;
  error?: string;
  /** 还要等多少秒才能重发。 */
  retryAfter?: number;
}

/** 发码前的限流检查。 */
export function checkRateLimit(email: string): { ok: boolean; retryAfter?: number; error?: string } {
  const k = key(email);
  const now = Date.now();
  const times = (sendLog.get(k) ?? []).filter((t) => now - t < 60 * 60 * 1000);

  const last = times[times.length - 1];
  if (last && now - last < RESEND_INTERVAL_MS) {
    const wait = Math.ceil((RESEND_INTERVAL_MS - (now - last)) / 1000);
    return { ok: false, retryAfter: wait, error: `${wait} 秒后才能重发` };
  }
  if (times.length >= MAX_PER_HOUR) {
    return { ok: false, error: "这个邮箱发得太频繁了，过一小时再试" };
  }
  return { ok: true };
}

function recordSend(email: string): void {
  const k = key(email);
  const now = Date.now();
  const times = (sendLog.get(k) ?? []).filter((t) => now - t < 60 * 60 * 1000);
  times.push(now);
  sendLog.set(k, times);
}

/** 生成并记住一个验证码。调用方负责把它发出去。 */
export function issueCode(email: string, userId: string): IssueResult {
  const limit = checkRateLimit(email);
  if (!limit.ok) return { ok: false, error: limit.error, retryAfter: limit.retryAfter };

  const k = key(email);
  const code = newCode();
  const now = Date.now();

  // 同一邮箱只保留一个有效码：重发即作废旧码
  codes.set(k, {
    hash: hashCode(code),
    email: k,
    userId,
    createdAt: now,
    expiresAt: now + CODE_TTL_MS,
    attempts: 0,
  });
  recordSend(k);
  return { ok: true, code };
}

export type VerifyResult =
  | { ok: true }
  | { ok: false; error: string };

/**
 * 校验验证码。
 *
 * 校验成功即删除 —— 一个码只能用一次。
 */
export function verifyCode(email: string, userId: string, input: string): VerifyResult {
  const k = key(email);
  const entry = codes.get(k);

  if (!entry) return { ok: false, error: "请先获取验证码" };
  if (Date.now() > entry.expiresAt) {
    codes.delete(k);
    return { ok: false, error: "验证码过期了，重新获取一个" };
  }
  // 防止 A 用户的验证码被 B 用户拿去绑自己的账号
  if (entry.userId !== userId) {
    return { ok: false, error: "验证码不匹配" };
  }
  if (entry.attempts >= MAX_ATTEMPTS) {
    codes.delete(k);
    return { ok: false, error: "错误次数太多，重新获取一个" };
  }

  const given = String(input ?? "").trim();
  if (!/^\d{6}$/.test(given)) {
    return { ok: false, error: "验证码是 6 位数字" };
  }

  // 定长比较，避免时序侧信道
  const a = Buffer.from(hashCode(given));
  const b = Buffer.from(entry.hash);
  const same = a.length === b.length && crypto.timingSafeEqual(a, b);

  if (!same) {
    entry.attempts += 1;
    const left = MAX_ATTEMPTS - entry.attempts;
    if (left <= 0) {
      codes.delete(k);
      return { ok: false, error: "错误次数太多，重新获取一个" };
    }
    return { ok: false, error: `验证码不对，还能试 ${left} 次` };
  }

  codes.delete(k);
  return { ok: true };
}

/** 清掉过期的，防止内存慢慢涨。 */
export function sweepExpired(): void {
  const now = Date.now();
  for (const [k, v] of codes) {
    if (now > v.expiresAt + 60_000) codes.delete(k);
  }
  for (const [k, times] of sendLog) {
    const fresh = times.filter((t) => now - t < 60 * 60 * 1000);
    if (fresh.length) sendLog.set(k, fresh);
    else sendLog.delete(k);
  }
}

/** 仅供测试与运维查看。 */
export function codeCount(): number {
  return codes.size;
}
