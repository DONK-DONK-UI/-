import type { Request } from "express";

/**
 * Return the address resolved by Express' trusted-proxy configuration.
 *
 * `server/index.ts` trusts only loopback, which is where the production nginx
 * proxy connects. Express then walks the forwarded chain from the proxy side
 * and exposes the first untrusted address as `req.ip`. Route code must use
 * that value instead of reading X-Forwarded-For directly; otherwise a caller
 * can change the first header value and bypass IP-based deduplication.
 */
export function clientIp(req: Request): string {
  const resolved = String(req.ip ?? "").trim();
  if (resolved) return resolved;
  const remote = String(req.socket.remoteAddress ?? "").trim();
  return remote || "unknown";
}
