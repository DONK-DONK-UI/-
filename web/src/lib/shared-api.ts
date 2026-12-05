/**
 * 共同创作的前端接口 + 生成时走的标准调香链路。
 *
 * 生成共同配方 = 发起人用服务端合成的载荷调用同一个 /api/app/make：
 * 同样的本地挂起标记、同样的幂等键、同样的 202 轮询、同样的订单与付款。
 * 不另开一条「免费生成」的旁路。
 */
import { finishMakeRequest, readPendingMake, reserveMakeRequest } from './make-request';
import type { Feeling24D } from './dimensions';

export interface SharedParticipant {
  key: string;
  isMe: boolean;
  name: string;
  relation: string | null;
  isOwner: boolean;
  joinedAt: string;
  contributed: boolean;
  contribution: { text: string; dims: Record<string, string>; at: string } | null;
  confirmed: boolean;
}

export interface SharedProject {
  id: string;
  title: string;
  theme: string;
  emotion: string | null;
  experience: string | null;
  confirmRule: 'all' | 'owner';
  status: 'collecting' | 'drafted' | 'confirmed';
  version: number;
  versions: Array<{ v: number; orderId: string; at: string; contributors: number }>;
  isOwner: boolean;
  minContributors: number;
  contributorsCount: number;
  canGenerate: boolean;
  myContribution: { text: string; dims: Record<string, string>; at: string } | null;
  iContributed: boolean;
  participants: SharedParticipant[];
  inviteToken?: string;
  order: { id?: string; status: string | null } | null;
  asset: {
    id: string; name: string; tagline: string; description: string; cover: string; createdAt: string;
    feeling24D: Feeling24D | null; feelingOrigins: Record<string, string> | null;
    structureSummary: Record<string, number>;
  } | null;
  confirmedAt: string | null;
  createdAt: string;
  updatedAt: string;
  log: Array<{ at: string; text: string }>;
}

export interface SharedSummary {
  id: string; title: string; theme: string; status: SharedProject['status']; version: number;
  isOwner: boolean; participantsCount: number; contributorsCount: number; iContributed: boolean;
  assetName: string | null; feeling24D: Feeling24D | null; updatedAt: string; confirmedAt: string | null;
}

export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, {
    cache: 'no-store',
    ...init,
    headers: { ...(init?.body ? { 'Content-Type': 'application/json' } : {}), ...(init?.headers ?? {}) },
  });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401) throw Object.assign(new Error('请先登录'), { code: 'UNAUTHORIZED' });
  if (!r.ok) throw Object.assign(new Error(d.error || '请求失败，请稍后再试'), { code: d.code, status: r.status });
  return d as T;
}

export const inviteLink = (token: string) => `${window.location.origin}/app/join/${encodeURIComponent(token)}`;

/**
 * 一步调香下单，返回订单 id。与调香页 doMake 同一套防重复逻辑。
 * 订单结果不确定时抛出 code=ORDER_UNCERTAIN，调用方要引导去「我的」核实。
 */
export async function runMake(userId: string, payload: Record<string, unknown>, onTick?: (s: string) => void): Promise<string> {
  const reservation = await reserveMakeRequest(userId);
  if (!reservation.created) {
    throw Object.assign(new Error('此账号已有待确认的订单请求，请先到「我的」查看订单'), { code: 'ORDER_UNCERTAIN' });
  }
  const requestId = reservation.pending.requestId;
  try {
    const r = await fetch('/api/app/make', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Idempotency-Key': requestId, Prefer: 'respond-async' },
      body: JSON.stringify(payload),
    });
    let d = await r.json().catch(() => ({}));
    if (r.status === 202 && typeof d.creationId === 'string') {
      const deadline = Date.now() + 10 * 60 * 1000;
      let got = false;
      while (Date.now() < deadline) {
        onTick?.('正在读每个人的线索、配这一支…');
        await new Promise((res) => window.setTimeout(res, 2000));
        const res2 = await fetch(`/api/app/creations/${encodeURIComponent(d.creationId)}`, { cache: 'no-store' });
        if (!res2.ok) throw new Error('创作任务状态暂时无法读取，请稍后到「我的」查看订单');
        const c = (await res2.json()).creation;
        if (c?.status === 'READY' && c.response) { d = c.response; got = true; break; }
        if (c?.status === 'FAILED' || c?.status === 'INTERRUPTED') {
          await finishMakeRequest(userId, requestId);
          throw Object.assign(new Error('这次共同配方没有生成成功：可以请大家再多写一点具体的画面或感受，然后重试。'), { code: 'FAILED' });
        }
      }
      if (!got) throw new Error('创作仍在处理中，请到「我的」查看订单状态；确认前请勿重复提交');
    }
    if (!r.ok && r.status !== 202) {
      if ([400, 401, 403, 413, 415, 422, 429].includes(r.status)) {
        await finishMakeRequest(userId, requestId);
        throw Object.assign(new Error(d.error || '这次没有下单成功，请调整内容后重试'), { code: 'FAILED' });
      }
    }
    if (!d.order?.id) throw new Error(d.error || '订单创建结果无法确认，请先查询我的订单');
    await finishMakeRequest(userId, requestId);
    return String(d.order.id);
  } catch (e) {
    if ((e as { code?: string }).code === 'FAILED') throw e;
    let pending = true;
    try { pending = Boolean(await readPendingMake(userId)); } catch { /* keep blocked */ }
    if (pending) {
      throw Object.assign(new Error('服务端可能已经创建订单，但没有收到成功确认。请到「我的」查看订单或联系客服核实；确认前请勿再次生成。'), { code: 'ORDER_UNCERTAIN' });
    }
    throw e;
  }
}
