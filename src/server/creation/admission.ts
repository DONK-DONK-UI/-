/** Shared SQLite rate buckets cover the API and workers on the same host. */
import type { Request, Response, NextFunction } from 'express';
import { consumeRate } from '../storage.js';
export function previewLimit(req: Request, res: Response, next: NextFunction): void {
  const max = Number(process.env.SUNSHINE_PREVIEW_PER_15_MIN || 5);
  const limit = Number.isInteger(max) && max >= 0 ? max : 5;
  const key = req.ip || req.socket.remoteAddress || 'unknown';
  const uid = String(res.locals.userId || 'anonymous');
  const configuredGlobal = Number(process.env.SUNSHINE_MODEL_PER_15_MIN || 100);
  const globalLimit = Number.isSafeInteger(configuredGlobal) && configuredGlobal >= 0 ? configuredGlobal : 100;
  if (!consumeRate(`preview:ip:${key}`, limit) || !consumeRate(`preview:user:${uid === 'anonymous' ? key : uid}`, limit)
    || !consumeRate('model:global', globalLimit)) {
    res.setHeader('Retry-After', '900');
    res.status(429).json({ code: 'PREVIEW_RATE_LIMITED', error: '预览次数较多，请稍后再试' }); return;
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
