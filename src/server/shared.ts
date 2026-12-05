/**
 * 共享复配配方（产品定义 V1.0 §5.1）—— 多人共同参与、共同拥有的关系资产。
 *
 * 记录：参与者、共同主题、共同情绪、共同经历、各自的感觉线索、配方版本、
 * 参与时间与关系记录、确认情况。
 *
 * 设计取舍
 * --------
 * - 不新增模型调用：参与者只留下文字 + 可选的「想要更强 / 更轻」的方向；
 *   发起人点「生成」时，服务端把所有线索合成一份正文 + 多数一致的显式设定，
 *   前端用这份载荷走**同一条** /api/app/make 链路（同样的幂等、同样的订单与付款）。
 * - 下单与付款由发起人完成；作品资产归发起人账户，参与者通过本项目只读查看
 *   名称、描述与感觉画像（不含配方、证据原文、照片）。
 * - 确认规则：全员确认 / 发起人确认；有新线索进入或重新生成时，确认全部失效。
 * - 解锁「核心个人 IP」的规则尚未由甲方确认，这里只提供计数所需的事实，
 *   不在服务端判定「已解锁」。
 */
import crypto from "node:crypto";
import type { Express, Request, Response } from "express";

import { attachUser, requireUser } from "./auth.js";
import { PersistentMap, transaction } from "./storage.js";
import { getOrder } from "./orders.js";
import { getAsset } from "./assets.js";
import { publicRecord } from "./certificate-store.js";
import { FEELING_DIMENSIONS } from "./creation/contract.js";

type Band = "HIGH" | "MEDIUM" | "LOW";
type ConfirmRule = "all" | "owner";

interface Contribution {
  text: string;
  /** 维度 → 想要的档位（可选，最多 6 个） */
  dims: Record<string, Band>;
  at: string;
}

interface Participant {
  userId: string;
  name: string;
  relation?: string;
  isOwner?: boolean;
  joinedAt: string;
  contribution?: Contribution;
  /** 已确认的版本号 */
  confirmedVersion?: number;
}

export interface SharedProject {
  id: string;
  inviteToken: string;
  title: string;
  theme: string;
  emotion?: string;
  experience?: string;
  ownerId: string;
  confirmRule: ConfirmRule;
  participants: Participant[];
  status: "collecting" | "drafted" | "confirmed";
  /** 第几次生成（每次下单 +1） */
  version: number;
  orderId?: string;
  versions: Array<{ v: number; orderId: string; at: string; contributors: number }>;
  confirmedAt?: string;
  createdAt: string;
  updatedAt: string;
  log: Array<{ at: string; text: string }>;
}

const MIN_CONTRIBUTORS = 2;
const MAX_PARTICIPANTS = 12;
const DIMS = new Set<string>(FEELING_DIMENSIONS);

const projects = new PersistentMap<SharedProject>("shared-projects");

const now = () => new Date().toISOString();
const clip = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");

function touch(p: SharedProject, text: string): SharedProject {
  const at = now();
  return { ...p, updatedAt: at, log: [...p.log, { at, text }].slice(-80) };
}

function contributors(p: SharedProject) {
  return p.participants.filter((x) => x.contribution && (x.contribution.text || Object.keys(x.contribution.dims).length));
}

function isConfirmed(p: SharedProject): boolean {
  if (!p.orderId) return false;
  if (p.confirmRule === "owner") return p.participants.some((x) => x.isOwner && x.confirmedVersion === p.version);
  const list = contributors(p);
  return list.length > 0 && list.every((x) => x.confirmedVersion === p.version);
}

function parseDims(raw: unknown): Record<string, Band> {
  const out: Record<string, Band> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [d, b] of Object.entries(raw as Record<string, unknown>)) {
    const band = String(b).toUpperCase();
    if (DIMS.has(d) && (band === "HIGH" || band === "MEDIUM" || band === "LOW")) out[d] = band as Band;
    if (Object.keys(out).length >= 6) break;
  }
  return out;
}

/** 关联作品：订单确认后才有资产。 */
function linkedAsset(p: SharedProject) {
  if (!p.orderId) return { orderStatus: null as string | null, asset: undefined };
  const order = getOrder(p.orderId);
  const asset = order?.assetId ? getAsset(order.assetId) : undefined;
  return { orderStatus: order?.status ?? null, asset };
}

/** 参与者可见的项目视图。 */
function view(p: SharedProject, viewerId: string) {
  const { orderStatus, asset } = linkedAsset(p);
  const me = p.participants.find((x) => x.userId === viewerId);
  const isOwner = p.ownerId === viewerId;
  return {
    id: p.id,
    title: p.title,
    theme: p.theme,
    emotion: p.emotion ?? null,
    experience: p.experience ?? null,
    confirmRule: p.confirmRule,
    status: p.status,
    version: p.version,
    versions: p.versions,
    isOwner,
    meId: viewerId,
    minContributors: MIN_CONTRIBUTORS,
    contributorsCount: contributors(p).length,
    canGenerate: isOwner && contributors(p).length >= MIN_CONTRIBUTORS,
    myContribution: me?.contribution ?? null,
    iContributed: Boolean(me?.contribution),
    participants: p.participants.map((x) => ({
      // 不暴露其他人的账户 id；仅用于前端区分「我」
      key: crypto.createHash("sha256").update(`${p.id}:${x.userId}`).digest("hex").slice(0, 12),
      isMe: x.userId === viewerId,
      name: x.name,
      relation: x.relation ?? null,
      isOwner: Boolean(x.isOwner),
      joinedAt: x.joinedAt,
      contributed: Boolean(x.contribution),
      contribution: x.contribution ? { text: x.contribution.text, dims: x.contribution.dims, at: x.contribution.at } : null,
      confirmed: p.orderId ? x.confirmedVersion === p.version : false,
    })),
    inviteToken: isOwner ? p.inviteToken : undefined,
    order: p.orderId ? { id: isOwner ? p.orderId : undefined, status: orderStatus } : null,
    asset: asset ? sharedAssetView(asset) : null,
    confirmedAt: p.confirmedAt ?? null,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    log: p.log.slice(-30),
  };
}

/** 参与者可见的共同作品：名称、描述、感觉画像；不含配方、证据原文与照片。 */
function sharedAssetView(asset: NonNullable<ReturnType<typeof getAsset>>) {
  const cert = publicRecord(asset.certificateId);
  return {
    id: asset.id,
    name: asset.name,
    tagline: asset.tagline,
    description: asset.description,
    cover: asset.cover,
    createdAt: asset.createdAt,
    feeling24D: cert?.feeling24D ?? null,
    feelingOrigins: cert?.feelingOrigins ?? null,
    structureSummary: cert?.structureSummary ?? {},
  };
}

/**
 * 合成一份调香载荷：共同主题 + 每位参与者的线索（标注是谁），
 * 显式设定只取多数一致的方向（至少 2 人、且过半），最多 8 个。
 */
export function composeShared(p: SharedProject): { text: string; feelingExplicit: Record<string, Band> } {
  const list = contributors(p);
  const head = [
    `共同创作《${p.title}》。`,
    `共同主题：${p.theme}。`,
    p.emotion ? `共同情绪：${p.emotion}。` : "",
    p.experience ? `共同经历：${p.experience}。` : "",
  ].filter(Boolean).join("");
  const lines = list.map((x) => {
    const who = x.relation ? `${x.name}（${x.relation}）` : x.name;
    return `${who}：${x.contribution!.text || "（没有写文字，只选了方向）"}`;
  });
  const votes: Record<string, Record<Band, number>> = {};
  for (const x of list) {
    for (const [d, b] of Object.entries(x.contribution!.dims)) {
      votes[d] ??= { HIGH: 0, MEDIUM: 0, LOW: 0 };
      votes[d][b] += 1;
    }
  }
  const need = Math.max(2, Math.floor(list.length / 2) + 1);
  const agreed = Object.entries(votes)
    .map(([d, v]) => {
      const [band, n] = (Object.entries(v) as Array<[Band, number]>).sort((a, b) => b[1] - a[1])[0];
      return { d, band, n };
    })
    .filter((x) => x.n >= need)
    .sort((a, b) => b.n - a.n)
    .slice(0, 8);
  return {
    text: [head, ...lines].join("\n").slice(0, 6000),
    feelingExplicit: Object.fromEntries(agreed.map((x) => [x.d, x.band])),
  };
}

function load(req: Request, res: Response): { p: SharedProject; userId: string } | null {
  const userId = (res.locals.user as { id: string }).id;
  const p = projects.get(String(req.params.id));
  if (!p || !p.participants.some((x) => x.userId === userId)) {
    res.status(404).json({ code: "SHARED_NOT_FOUND", error: "找不到这次共同创作" });
    return null;
  }
  return { p, userId };
}

export function sharedProjectsOf(userId: string): SharedProject[] {
  return [...projects.values()].filter((p) => p.participants.some((x) => x.userId === userId));
}

export function registerSharedRoutes(app: Express) {
  // 会话中间件在 app-routes 里按前缀挂载（/api/app、/api/me…），这里要自己挂上。
  app.use("/api/shared", attachUser);

  /** 我参与的共同创作 */
  app.get("/api/shared", requireUser, (_req: Request, res: Response) => {
    const userId = (res.locals.user as { id: string }).id;
    const list = sharedProjectsOf(userId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((p) => {
        const v = view(p, userId);
        return {
          id: v.id, title: v.title, theme: v.theme, status: v.status, version: v.version,
          isOwner: v.isOwner, participantsCount: p.participants.length,
          contributorsCount: v.contributorsCount, iContributed: v.iContributed,
          assetName: v.asset?.name ?? null, feeling24D: v.asset?.feeling24D ?? null,
          updatedAt: v.updatedAt, confirmedAt: v.confirmedAt,
        };
      });
    res.json({ projects: list, minContributors: MIN_CONTRIBUTORS });
  });

  /** 发起 */
  app.post("/api/shared", requireUser, (req: Request, res: Response) => {
    const user = res.locals.user as { id: string; username?: string };
    const title = clip(req.body?.title, 40) || "未命名的共同气味";
    const theme = clip(req.body?.theme, 200);
    if (!theme) return res.status(400).json({ error: "写一句共同的主题，比如「那年夏天的海边」" });
    const name = clip(req.body?.name, 20) || user.username || "发起人";
    const at = now();
    const p: SharedProject = {
      id: `sh_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`,
      inviteToken: crypto.randomBytes(18).toString("base64url"),
      title, theme,
      emotion: clip(req.body?.emotion, 120) || undefined,
      experience: clip(req.body?.experience, 300) || undefined,
      ownerId: user.id,
      confirmRule: req.body?.confirmRule === "owner" ? "owner" : "all",
      participants: [{ userId: user.id, name, relation: clip(req.body?.relation, 20) || undefined, isOwner: true, joinedAt: at }],
      status: "collecting",
      version: 0,
      versions: [],
      createdAt: at, updatedAt: at,
      log: [{ at, text: `${name} 发起了共同创作` }],
    };
    projects.set(p.id, p);
    res.status(201).json({ project: view(p, user.id) });
  });

  /** 邀请预览（需登录，避免邀请链接被匿名枚举内容） */
  app.get("/api/shared/invite/:token", requireUser, (req: Request, res: Response) => {
    const userId = (res.locals.user as { id: string }).id;
    const p = [...projects.values()].find((x) => x.inviteToken === req.params.token);
    if (!p) return res.status(404).json({ code: "INVITE_NOT_FOUND", error: "邀请链接无效或已失效" });
    const owner = p.participants.find((x) => x.isOwner);
    res.json({
      invite: {
        id: p.id, title: p.title, theme: p.theme, emotion: p.emotion ?? null, experience: p.experience ?? null,
        owner: owner?.name ?? "发起人", confirmRule: p.confirmRule,
        participantsCount: p.participants.length,
        joined: p.participants.some((x) => x.userId === userId),
        full: p.participants.length >= MAX_PARTICIPANTS,
      },
    });
  });

  /** 加入 */
  app.post("/api/shared/invite/:token/join", requireUser, (req: Request, res: Response) => {
    const user = res.locals.user as { id: string; username?: string };
    const result = transaction(() => {
      const p = [...projects.values()].find((x) => x.inviteToken === req.params.token);
      if (!p) return { status: 404, body: { code: "INVITE_NOT_FOUND", error: "邀请链接无效或已失效" } };
      if (p.participants.some((x) => x.userId === user.id)) return { status: 200, body: { project: view(p, user.id) } };
      if (p.participants.length >= MAX_PARTICIPANTS) return { status: 409, body: { code: "SHARED_FULL", error: "这次共同创作人数已满" } };
      const name = clip(req.body?.name, 20) || user.username || "参与者";
      let next: SharedProject = {
        ...p,
        participants: [...p.participants, { userId: user.id, name, relation: clip(req.body?.relation, 20) || undefined, joinedAt: now() }],
      };
      next = touch(next, `${name} 加入了共同创作`);
      projects.set(next.id, next);
      return { status: 201, body: { project: view(next, user.id) } };
    });
    res.status(result.status).json(result.body);
  });

  app.get("/api/shared/:id", requireUser, (req: Request, res: Response) => {
    const got = load(req, res);
    if (got) res.json({ project: view(got.p, got.userId) });
  });

  /** 留下 / 更新自己的感觉线索。有新线索进入时，已有确认全部失效。 */
  app.put("/api/shared/:id/contribution", requireUser, (req: Request, res: Response) => {
    const got = load(req, res);
    if (!got) return;
    const text = clip(req.body?.text, 600);
    const dims = parseDims(req.body?.dims);
    if (!text && !Object.keys(dims).length) return res.status(400).json({ error: "写一句，或选一个想要的方向" });
    const me = got.p.participants.find((x) => x.userId === got.userId)!;
    const had = Boolean(me.contribution);
    let next: SharedProject = {
      ...got.p,
      participants: got.p.participants.map((x) => ({
        ...x,
        ...(x.userId === got.userId ? { contribution: { text, dims, at: now() } } : {}),
        confirmedVersion: undefined,
      })),
      status: "collecting",
      confirmedAt: undefined,
    };
    next = touch(next, `${me.name} ${had ? "更新了" : "留下了"}自己的感觉线索${got.p.orderId ? "，需要重新生成并确认" : ""}`);
    projects.set(next.id, next);
    res.json({ project: view(next, got.userId) });
  });

  /** 发起人取合成载荷，用于走标准调香链路（/api/app/make）。 */
  app.get("/api/shared/:id/compose", requireUser, (req: Request, res: Response) => {
    const got = load(req, res);
    if (!got) return;
    if (got.p.ownerId !== got.userId) return res.status(403).json({ error: "只有发起人可以生成" });
    if (contributors(got.p).length < MIN_CONTRIBUTORS) {
      return res.status(409).json({ code: "NOT_ENOUGH_CONTRIBUTORS", error: `至少需要 ${MIN_CONTRIBUTORS} 位参与者留下线索` });
    }
    res.json({ payload: { ...composeShared(got.p), attachments: [] } });
  });

  /** 发起人下单成功后登记订单，生成新版本。 */
  app.post("/api/shared/:id/order", requireUser, (req: Request, res: Response) => {
    const got = load(req, res);
    if (!got) return;
    if (got.p.ownerId !== got.userId) return res.status(403).json({ error: "只有发起人可以生成" });
    const orderId = clip(req.body?.orderId, 80);
    const order = orderId ? getOrder(orderId) : undefined;
    if (!order || order.userId !== got.userId) return res.status(400).json({ code: "ORDER_INVALID", error: "订单不存在" });
    if (got.p.versions.some((v) => v.orderId === orderId)) return res.json({ project: view(got.p, got.userId) });
    const v = got.p.version + 1;
    let next: SharedProject = {
      ...got.p,
      orderId, version: v,
      versions: [...got.p.versions, { v, orderId, at: now(), contributors: contributors(got.p).length }],
      status: "drafted",
      confirmedAt: undefined,
      participants: got.p.participants.map((x) => ({ ...x, confirmedVersion: undefined })),
    };
    next = touch(next, `生成了共同配方 v${v}（${contributors(got.p).length} 位参与者的线索）`);
    projects.set(next.id, next);
    res.json({ project: view(next, got.userId) });
  });

  /** 确认当前版本。作品资产生成（付款确认）后才能确认。 */
  app.post("/api/shared/:id/confirm", requireUser, (req: Request, res: Response) => {
    const got = load(req, res);
    if (!got) return;
    if (got.p.status === "collecting") {
      return res.status(409).json({ code: "VERSION_STALE", error: "有新的线索进入，等发起人重新生成后再确认" });
    }
    const { asset } = linkedAsset(got.p);
    if (!asset) return res.status(409).json({ code: "ASSET_NOT_READY", error: "共同作品还在生成或等待付款确认，完成后才能确认" });
    const me = got.p.participants.find((x) => x.userId === got.userId)!;
    if (got.p.confirmRule === "all" && !me.contribution) {
      return res.status(409).json({ code: "NOT_A_CONTRIBUTOR", error: "先留下你的感觉线索，才能参与确认" });
    }
    let next: SharedProject = {
      ...got.p,
      participants: got.p.participants.map((x) => (x.userId === got.userId ? { ...x, confirmedVersion: got.p.version } : x)),
    };
    next = touch(next, `${me.name} 确认了共同配方 v${got.p.version}`);
    if (isConfirmed(next) && next.status !== "confirmed") {
      next = touch({ ...next, status: "confirmed", confirmedAt: now() }, "共同配方已确认，成为所有参与者共同拥有的气味");
    }
    projects.set(next.id, next);
    res.json({ project: view(next, got.userId) });
  });

  /** 发起人移出参与者 / 参与者自己退出 */
  app.delete("/api/shared/:id/participants/:key", requireUser, (req: Request, res: Response) => {
    const got = load(req, res);
    if (!got) return;
    const target = got.p.participants.find((x) =>
      crypto.createHash("sha256").update(`${got.p.id}:${x.userId}`).digest("hex").slice(0, 12) === req.params.key);
    if (!target || target.isOwner) return res.status(400).json({ error: "不能移出发起人" });
    if (got.p.ownerId !== got.userId && target.userId !== got.userId) return res.status(403).json({ error: "只能移出自己" });
    let next: SharedProject = {
      ...got.p,
      participants: got.p.participants.filter((x) => x.userId !== target.userId).map((x) => ({ ...x, confirmedVersion: undefined })),
      status: "collecting",
      confirmedAt: undefined,
    };
    next = touch(next, target.userId === got.userId ? `${target.name} 退出了` : `${target.name} 已被移出`);
    projects.set(next.id, next);
    res.json({ project: target.userId === got.userId ? null : view(next, got.userId) });
  });
}
