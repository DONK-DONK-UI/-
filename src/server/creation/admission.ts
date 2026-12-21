/** Shared SQLite rate buckets cover the API and workers on the same host. */
import type { Request, Response, NextFunction } from 'express';
import { consumeRate, database, transaction } from '../storage.js';

function quota(value: string | undefined, fallback: number) {
  const n = Number(value?.trim() || fallback);
  return Number.isSafeInteger(n) && n >= 0 ? n : fallback;
}

export class ModelLimitError extends Error {
  constructor(readonly code: string, readonly seconds: number, message: string) {
    super(message);
  }
  respond(res: Response) {
    res.setHeader('Retry-After', String(this.seconds));
    return res.status(429).json({ ok: false, code: this.code, error: this.message, retryAfter: this.seconds });
  }
}

// Both routes require authentication. A shared network must not share one account's allowance.
// Throwing inside the transaction rolls back all counters if either allowance is exhausted.
export function reserveModelCall(kind: 'preview' | 'creation', userId: string) {
  const preview = kind === 'preview';
  const personal = preview ? quota(process.env.SUNSHINE_PREVIEW_PER_15_MIN, 5)
    : quota(process.env.SUNSHINE_CREATION_PER_15_MIN, 15);
  const global = quota(process.env.SUNSHINE_MODEL_PER_15_MIN, 100);
  transaction(() => {
    const buckets: [string, number, string, string][] = [
      [kind + ':user:' + userId, personal, preview ? 'PREVIEW_RATE_LIMITED' : 'CREATION_RATE_LIMITED',
        preview ? '免费预览次数已用完，可直接开始调香，或稍后再预览' : '本账号调香次数较多'],
      ['model:global', global, 'MODEL_BUSY', '当前调香请求较多'],
    ];
    for (const [key, limit, code, message] of buckets) {
      if (!consumeRate(key, limit)) {
        const row = database.prepare('SELECT expires_at FROM rate_buckets WHERE key=?').get(key);
        const seconds = Math.max(1, Math.ceil((row.expires_at - Date.now()) / 1000));
        throw new ModelLimitError(code, seconds, message + '，请在 ' + seconds + ' 秒后重试。');
      }
    }
  });
}

export function previewLimit(_req: Request, res: Response, next: NextFunction): void {
  try { reserveModelCall('preview', res.locals.userId); }
  catch (error) {
    if (error instanceof ModelLimitError) { error.respond(res); return; }
    return next(error);
  }
  next();
}

export function loginLimit(req: Request, res: Response, next: NextFunction): void {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const identity = String(req.body?.email || req.body?.username || '').trim().toLowerCase().slice(0,120);
  if (!consumeRate(`login:ip:${ip}`, 30) || (identity && !consumeRate(`login:identity:${identity}`, 10))) {
    res.setHeader('Retry-After', '900');
    res.status(429).json({ code: 'LOGIN_RATE_LIMITED', error: '请稍后重试' }); return;
  }
  next();
}

/** Registration and account-binding code delivery limits share host-wide buckets. */
export function emailCodeLimit(req: Request, res: Response, next: NextFunction): void {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const ipLimitRaw = Number(process.env.SUNSHINE_EMAIL_CODE_IP_PER_HOUR || 20);
  const globalLimitRaw = Number(process.env.SUNSHINE_EMAIL_CODE_GLOBAL_PER_HOUR || 200);
  const ipLimit = Number.isSafeInteger(ipLimitRaw) && ipLimitRaw >= 0 ? ipLimitRaw : 20;
  const globalLimit = Number.isSafeInteger(globalLimitRaw) && globalLimitRaw >= 0 ? globalLimitRaw : 200;
  if (!consumeRate(`email-code:ip:${ip}`, ipLimit, 3_600_000)
    || !consumeRate('email-code:global', globalLimit, 3_600_000)) {
    res.setHeader('Retry-After', '3600');
    res.status(429).json({ code: 'EMAIL_CODE_RATE_LIMITED', error: '验证码请求过于频繁，请稍后再试' }); return;
  }
  next();
}
/** 数字研究凭证不构成实体安全/可制作许可。生产默认关闭。 */
export function physicalDeliveryAllowed(boundary: unknown): boolean {
  if (process.env.SUNSHINE_ENABLE_PHYSICAL_DELIVERY !== 'true') return false;
  if (!boundary || typeof boundary !== 'object') return false;
  const b = boundary as Record<string, unknown>;
  return b.productionEligible === true && b.safetyStatus === 'APPROVED'
    && b.supplierResolution === 'VERIFIED' && b.physicalValidation === 'PASSED';
}
