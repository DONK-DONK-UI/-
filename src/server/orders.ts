/**
 * 订单系统 —— 人工确认的「假购买」。
 *
 * 流程
 * ----
 *   1. 用户点「开始调香」                → 生成订单号，status = PENDING（待付款）
 *   2. 页面给出客服二维码，用户扫码付款
 *   3. 客服线下收款
 *   4. 客服在管理端点「通过」            → status = CONFIRMED（已付款）
 *   5. 配方进「我的配方」；用户可评价      → reviewedAt 有值即已评价
 *
 * 为什么这样做
 * ------------
 * 真实支付通道（支付宝）已接入但开关关闭。此流程用来打通产品闭环，
 * 后续接真实支付时，只需把「客服点通过」换成「支付回调」。
 *
 * 配方在**下单时**就已经算好并封存，确认后瞬间揭示。
 * 这样避免「付了钱却因为模型抖动拿不到货」的资损风险。
 *
 * 关于余额
 * --------
 * 原设计有「充值余额 → 用余额买配方」。客户要求去掉余额，
 * 改成下单后直接扫码付款，因此订单不再走余额扣款。
 * 余额字段与接口保留（市集交易将来可能用得上），但配方单不再读写它。
 */
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

import type { Interpretation } from "./interpretation.js";
import { normalizeInterpretation } from "./interpretation.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ORDER_FILE = process.env.APP_ORDER_FILE?.trim()
  || path.join(__dirname, "..", "data", "app-orders.json");

/**
 * 市集转让价格，沿用历史配置，单位分。
 *
 * 从环境变量读，默认 500（¥5.00）。
 * 做成可配置是为了两件事：
 *   1. 上线前用 ¥0.01 跑一笔真实支付验证整条链路（改配置即可，不动代码）
 *   2. 以后调价不用重新部署
 *
 * 注意：改价**不影响已下的订单** —— 金额在下单那一刻就写进订单了。
 * 这是刻意的：否则调价会让历史订单金额对不上账。
 */
function priceFromEnv(): number {
  const raw = (process.env.FORMULA_PRICE_CENTS ?? "").trim();
  if (!raw) return 500;
  const n = Number(raw);
  // 只接受正整数分。非法值退回默认 ——
  // 绝不能让配置写错把价格搞成 0 或负数（那等于免费送/倒贴）
  if (!Number.isFinite(n) || n <= 0 || !Number.isInteger(n)) {
    console.warn(`[orders] FORMULA_PRICE_CENTS 值非法(${raw})，回退到 500`);
    return 500;
  }
  return n;
}

export const FORMULA_PRICE_CENTS = priceFromEnv();

// 新建数字作品独立计价，历史订单继续使用下单金额。
const creationPrice = Number(process.env.CREATION_PRICE_CENTS?.trim());
export const CREATION_PRICE_CENTS = Number.isSafeInteger(creationPrice) && creationPrice > 0
  ? creationPrice : 990;

/** 充值档位（分）。客服收款后按此金额入账。 */
export const TOPUP_TIERS = [
  { id: "topup-5", amountCents: 500, label: "¥5" },
  { id: "topup-20", amountCents: 2000, label: "¥20" },
  { id: "topup-50", amountCents: 5000, label: "¥50" },
  { id: "topup-100", amountCents: 10000, label: "¥100" },
];

/**
 * 实物香水规格。
 *
 * 定价说明：香水油（不含酒精）常温静置 3–5 天即可发货，
 * 不算危险品、好走快递；物料成本约 ¥8–15，加人工与包邮，
 * 49–79 才有毛利。这是起始档，之后可按瓶型扩。
 */
export const PERFUME_SPECS = [
  {
    id: "oil-5",
    label: "5ml 滚珠香水油",
    amountCents: 4900,
    price: "49.00",
    days: "3–5 天",
    note: "随身带，不含酒精",
  },
  {
    id: "oil-10",
    label: "10ml 滚珠香水油",
    amountCents: 7900,
    price: "79.00",
    days: "3–5 天",
    note: "用久一点，不含酒精",
  },
];

/** 发货阶段的展示文案。 */
export const SHIPPING_LABEL: Record<string, string> = {
  AWAITING: "待制作",
  MAKING: "制作中",
  SHIPPED: "已发货",
  DONE: "已完成",
};

export type OrderKind = "TOPUP" | "FORMULA" | "PERFUME";
export type OrderStatus = "PENDING" | "CONFIRMED" | "CANCELLED" | "EXPIRED";

/**
 * 实物香水订单的发货阶段。
 * 配方单（FORMULA）不走这个 —— 它是数字交付。
 */
export type ShippingStage =
  | "AWAITING"   // 已付款，待制作
  | "MAKING"     // 制作中（需静置）
  | "SHIPPED"    // 已发货
  | "DONE";      // 已完成

export interface AppOrder {
  id: string;
  orderNumber: string;
  kind: OrderKind;
  status: OrderStatus;
  userId: string;
  amountCents: number;
  /** 同一用户的生成请求去重键；前端 V14 通过 X-Idempotency-Key 传入。 */
  idempotencyKey?: string;
  inputDigest?: string;
  /** 生成任务追溯；不暴露用户原始照片数据。 */
  creationJobId?: string;
  createdAt: string;
  updatedAt: string;
  confirmedAt?: string;
  confirmedBy?: string;
  cancelledAt?: string;
  cancelReason?: string;
  /** Payment arrived after cancellation/expiry and needs manual settlement. */
  paymentResolution?: "MANUAL_REVIEW";
  paymentIssue?: string;
  paymentTradeId?: string;
  paymentReceivedAt?: string;

  // ── 评价 ────────────────────────────────────────────────
  /** 有值即已评价。「待评价」= 已付款但没有这个值。 */
  reviewedAt?: string;
  /** 1–5 星。 */
  rating?: number;
  reviewText?: string;

  // ── FORMULA 专用 ───────────────────────────────────────
  /** 下单时就已经算好的感觉画像（用于命名与简介）。 */
  feelingProfile?: Array<{ label: string; high: string[]; low: string[]; intensity: number }>;
  /** 用户原始输入（文字或图片标记）。 */
  sourceText?: string;
  sourceType?: "TEXT" | "IMAGE";
  /** 下单时冻结的封装凭证编号。 */
  certificateId?: string;
  formulaFingerprint?: string;
  /** 确认后被创建的资产 id。 */
  assetId?: string;
  /** 生成身份的过程状态。 */
  identityStatus?: "PENDING" | "READY" | "FAILED";
  nameCandidates?: string[];
  cardTone?: string;
  teamCreation?: boolean;
  voucherOpen?: boolean;
  tagline?: string;
  description?: string;
  cover?: string;
  note?: string;
  /**
   * 「为什么是这个气味」三件套。
   * 下单时和感受画像一起冻结，交付时原样搬进资产 ——
   * 这样重新打开作品看到的解释和当时付款时是同一份。
   */
  interpretation?: Interpretation;

  // ── PERFUME 专用（实物发货）────────────────────────────
  /** 要做成香水的那支配方资产。 */
  sourceAssetId?: string;
  /** 规格：5ml 滚珠 / 10ml 滚珠。 */
  spec?: string;
  /** 收货信息快照 —— 下单时冻结，之后改地址不影响已下的单。 */
  shipping?: {
    receiver: string;
    phone: string;
    detail: string;
  };
  /** 发货阶段。只有 PERFUME 单用。 */
  shippingStage?: ShippingStage;
  /** 快递公司。 */
  carrier?: string;
  /** 快递单号。客服发货后填，客户端可见。 */
  trackingNumber?: string;
  /** 发货时间。 */
  shippedAt?: string;
  /** 客服给用户的说明或延迟原因。 */
  shippingNote?: string;

  // ── TOPUP 专用 ────────────────────────────────────────
  tierId?: string;
}

import { PersistentMap, transaction } from './storage.js';
const orders = new PersistentMap<AppOrder>('orders', ORDER_FILE, normalize);

function clean(v: unknown, max = 200): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}
function now(): string {
  return new Date().toISOString();
}

function orderNumber(): string {
  const d = new Date();
  const day = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  let candidate = "";
  do {
    candidate = `SO-${day}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  } while (Array.from(orders.values()).some((o) => o.orderNumber === candidate));
  return candidate;
}

function normalize(value: unknown): AppOrder | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const id = clean(raw.id, 64);
  const userId = clean(raw.userId, 64);
  if (!id || !userId) return null;
  if (!['TOPUP','FORMULA','PERFUME'].includes(String(raw.kind))
    || !['PENDING','CONFIRMED','CANCELLED','EXPIRED'].includes(String(raw.status))
    || !clean(raw.orderNumber,40) || !Number.isSafeInteger(raw.amountCents) || (Number(raw.amountCents) <= 0 && !(raw.amountCents === 0 && (raw.teamCreation === true || (raw.confirmedBy === "voucher" && raw.status === "CONFIRMED" && raw.assetId)) && raw.kind === "FORMULA" && raw.creationJobId)))
    throw new Error('INVALID_LEGACY_ORDER');
  const kindRaw = String(raw.kind ?? "");
  const kind: OrderKind = kindRaw === "TOPUP" ? "TOPUP"
    : kindRaw === "PERFUME" ? "PERFUME" : "FORMULA";
  const status = (["PENDING", "CONFIRMED", "CANCELLED", "EXPIRED"] as const)
    .includes(raw.status as "PENDING") ? (raw.status as OrderStatus) : "PENDING";
  const stageRaw = String(raw.shippingStage ?? "");
  const shippingStage = (["AWAITING", "MAKING", "SHIPPED", "DONE"] as const)
    .includes(stageRaw as "AWAITING") ? (stageRaw as ShippingStage) : undefined;
  // 收货信息也要还原 —— 否则重启后已下的单会丢掉地址
  const shipRaw = (raw.shipping ?? {}) as Record<string, unknown>;
  const shipping = (shipRaw.receiver || shipRaw.phone || shipRaw.detail)
    ? {
      receiver: clean(shipRaw.receiver, 40),
      phone: clean(shipRaw.phone, 30),
      detail: clean(shipRaw.detail, 300),
    }
    : undefined;

  return {
    id,
    orderNumber: clean(raw.orderNumber, 40),
    kind,
    status,
    userId,
    amountCents: Number.isFinite(Number(raw.amountCents)) ? Number(raw.amountCents) : 0,
    idempotencyKey: clean(raw.idempotencyKey, 128) || undefined,
    inputDigest: clean(raw.inputDigest, 64) || undefined,
    creationJobId: clean(raw.creationJobId, 80) || undefined,
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : now(),
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : now(),
    confirmedAt: clean(raw.confirmedAt, 40) || undefined,
    confirmedBy: clean(raw.confirmedBy, 40) || undefined,
    cancelledAt: clean(raw.cancelledAt, 40) || undefined,
    cancelReason: clean(raw.cancelReason, 200) || undefined,
    paymentResolution: raw.paymentResolution === "MANUAL_REVIEW" ? "MANUAL_REVIEW" : undefined,
    paymentIssue: clean(raw.paymentIssue, 200) || undefined,
    paymentTradeId: clean(raw.paymentTradeId, 80) || undefined,
    paymentReceivedAt: clean(raw.paymentReceivedAt, 40) || undefined,
    reviewedAt: clean(raw.reviewedAt, 40) || undefined,
    rating: Number.isFinite(Number(raw.rating)) && Number(raw.rating) > 0
      ? Math.min(5, Math.max(1, Math.round(Number(raw.rating)))) : undefined,
    reviewText: clean(raw.reviewText, 500) || undefined,
    feelingProfile: Array.isArray(raw.feelingProfile)
      ? (raw.feelingProfile as AppOrder["feelingProfile"]) : undefined,
    sourceText: clean(raw.sourceText, 1200) || undefined,
    sourceType: raw.sourceType === "IMAGE" ? "IMAGE" : raw.sourceType === "TEXT" ? "TEXT" : undefined,
    certificateId: clean(raw.certificateId, 80) || undefined,
    formulaFingerprint: clean(raw.formulaFingerprint, 80) || undefined,
    assetId: clean(raw.assetId, 80) || undefined,
    identityStatus: (["PENDING", "READY", "FAILED"] as const)
      .includes(raw.identityStatus as "READY") ? (raw.identityStatus as AppOrder["identityStatus"]) : undefined,
    nameCandidates: Array.isArray(raw.nameCandidates)
      ? (raw.nameCandidates as unknown[]).map((x) => String(x)).slice(0, 10) : undefined,
    cardTone: clean(raw.cardTone, 16) || undefined,
    teamCreation: raw.teamCreation === true,
    voucherOpen: raw.voucherOpen === true,
    tagline: clean(raw.tagline, 200) || undefined,
    description: clean(raw.description, 800) || undefined,
    cover: clean(raw.cover, 200) || undefined,
    note: clean(raw.note, 200) || undefined,
    interpretation: normalizeInterpretation(raw.interpretation),
    // ── PERFUME ──
    sourceAssetId: clean(raw.sourceAssetId, 80) || undefined,
    spec: clean(raw.spec, 40) || undefined,
    shipping,
    shippingStage,
    carrier: clean(raw.carrier, 40) || undefined,
    trackingNumber: clean(raw.trackingNumber, 80) || undefined,
    shippedAt: clean(raw.shippedAt, 40) || undefined,
    shippingNote: clean(raw.shippingNote, 300) || undefined,
    tierId: clean(raw.tierId, 40) || undefined,
  };
}


export function createOrder(input: Omit<AppOrder, "id" | "orderNumber" | "createdAt" | "updatedAt" | "status">): AppOrder {
  if (!Number.isSafeInteger(input.amountCents) || (input.amountCents <= 0 && !(input.amountCents === 0 && input.teamCreation && input.kind === "FORMULA" && input.creationJobId && !input.assetId))) throw new Error('INVALID_ORDER_AMOUNT');
  const ts = now();
  const order: AppOrder = {
    ...input,
    id: `ao_${crypto.randomUUID().replace(/-/g, "")}`,
    orderNumber: orderNumber(),
    status: "PENDING",
    createdAt: ts,
    updatedAt: ts,
  };
  orders.set(order.id, order);
  return order;
}

export function getOrder(id: string): AppOrder | undefined {
  return orders.get(id);
}

export function getOrderByNumber(orderNumber: string): AppOrder | undefined {
  return Array.from(orders.values()).find((o) => o.orderNumber === orderNumber);
}

export function ordersByUser(userId: string): AppOrder[] {
  return Array.from(orders.values())
    .filter((o) => o.userId === userId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function listOrders(): AppOrder[] {
  return Array.from(orders.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function updateOrder(id: string, patch: Partial<AppOrder>): AppOrder | undefined {
  return transaction(() => {
  const order = orders.get(id);
  if (!order) return undefined;
  if (patch.status && patch.status !== order.status && order.status !== 'PENDING') throw new Error('ORDER_TERMINAL_STATE');
  if (patch.id && patch.id !== id) throw new Error('ORDER_ID_IMMUTABLE');
  Object.assign(order, patch, { updatedAt: now() });
  orders.set(id, order);
  return order;
  });
}

export function orderStats() {
  const all = listOrders();
  return {
    total: all.length,
    pending: all.filter((o) => o.status === "PENDING").length,
    confirmed: all.filter((o) => o.status === "CONFIRMED").length,
    cancelled: all.filter((o) => o.status === "CANCELLED").length,
    revenueCents: all.filter((o) => o.status === "CONFIRMED")
      .reduce((s, o) => s + o.amountCents, 0),
  };
}

/**
 * 给前端用的视图 —— 不暴露任何配方内容。
 *
 * 客户要的「我的订单」分三档：
 *   待付款  PENDING
 *   已付款  CONFIRMED 且未评价
 *   待评价  CONFIRMED 且未评价  ← 见下
 *
 * 实际分成两组就够（已付款 + 待评价合并会让人困惑），
 * 所以这里给出 paymentStage 供前端分组：
 *   UNPAID   待付款
 *   REVIEW   已付款，待评价
 *   DONE     已付款，已评价
 */
export function canRedeem(order: AppOrder) {
  return order.voucherOpen === true && order.kind === 'FORMULA' && !!order.creationJobId
    && order.status === 'PENDING' && !order.teamCreation && !order.assetId && !order.paymentResolution
    && !order.paymentTradeId && !order.paymentReceivedAt && order.amountCents > 0;
}

export function orderView(order: AppOrder) {
  const reviewed = Boolean(order.reviewedAt);
  const paymentStage = order.paymentResolution === "MANUAL_REVIEW" ? "MANUAL_REVIEW"
    : order.status === "PENDING" ? "UNPAID"
    : order.status === "CONFIRMED" ? (reviewed ? "DONE" : "REVIEW")
      : "CANCELLED";

  // 实物单付完款后还要走制作与发货，文案按阶段给
  const stage = order.kind === "PERFUME" ? (order.shippingStage ?? "AWAITING") : null;
  const statusLabel = order.paymentResolution === "MANUAL_REVIEW" ? "支付待人工处理"
    : order.confirmedBy === "voucher" ? "兑换码免付"
    : order.teamCreation && order.status === "CONFIRMED" ? "团队免付"
    : order.status === "PENDING" ? "待付款"
      : order.status === "CANCELLED" ? "已取消"
      : order.status === "EXPIRED" ? "已过期"
      : order.kind === "PERFUME"
        ? (SHIPPING_LABEL[stage!] ?? "已付款")
        : (reviewed ? "已完成" : "已付款");

  return {
    id: order.id,
    orderNumber: order.orderNumber,
    creationJobId: order.creationJobId ?? null,
    kind: order.kind,
    status: order.status,
    statusLabel,
    /** 前端据此分「待付款 / 已付款 / 待评价」。 */
    paymentStage,
    teamCreation: Boolean(order.teamCreation),
    canRedeem: canRedeem(order),
    amountCents: order.amountCents,
    amount: (order.amountCents / 100).toFixed(2),
    createdAt: order.createdAt,
    confirmedAt: order.confirmedAt ?? null,
    paymentResolution: order.paymentResolution ?? null,
    paymentIssue: order.paymentIssue ?? null,
    paymentReceivedAt: order.paymentReceivedAt ?? null,
    sourceText: order.sourceText ?? null,
    sourceType: order.sourceType ?? null,
    // 确认前不透露名字与简介
    assetId: order.assetId ?? null,
    identityStatus: order.identityStatus ?? null,
    tierId: order.tierId ?? null,
    note: order.note ?? null,
    ready: order.kind === "FORMULA" ? Boolean(order.tagline) : true,
    // ── 评价 ──（实物单收到货才评价，这里不给 REVIEW 状态）
    reviewedAt: order.reviewedAt ?? null,
    rating: order.rating ?? null,
    reviewText: order.reviewText ?? null,
    // ── 实物发货 ──
    spec: order.spec ?? null,
    specLabel: PERFUME_SPECS.find((s) => s.id === order.spec)?.label ?? null,
    /** 前端用来判断「这一支是不是已经在做了」。 */
    sourceAssetId: order.sourceAssetId ?? null,
    shippingStage: stage,
    shippingLabel: stage ? (SHIPPING_LABEL[stage] ?? null) : null,
    carrier: order.carrier ?? null,
    trackingNumber: order.trackingNumber ?? null,
    shippedAt: order.shippedAt ?? null,
    shippingNote: order.shippingNote ?? null,
    /** 收货信息只回给本人与客服，不放进公开视图。 */
    shipping: order.shipping ?? null,
    // 已确认的订单才带出资产信息
    asset: order.status === "CONFIRMED" && order.assetId
      ? { id: order.assetId, name: order.nameCandidates?.[0] ?? null }
      : null,
  };
}

/** 记一条评价。 */
export function reviewOrder(
  id: string,
  rating: number,
  reviewText: string,
): AppOrder | undefined {
  const order = orders.get(id);
  if (!order) return undefined;
  if (order.status !== "CONFIRMED") return undefined;
  order.reviewedAt = now();
  order.rating = Math.min(5, Math.max(1, Math.round(rating)));
  order.reviewText = clean(reviewText, 500) || undefined;
  order.updatedAt = now();
  orders.set(id, order);
  return order;
}
