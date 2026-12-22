import type { Interpretation } from "./interpretation.js";
export declare const FORMULA_PRICE_CENTS: number;
export declare const CREATION_PRICE_CENTS: number;
/** 充值档位（分）。客服收款后按此金额入账。 */
export declare const TOPUP_TIERS: {
    id: string;
    amountCents: number;
    label: string;
}[];
/**
 * 实物香水规格。
 *
 * 定价说明：香水油（不含酒精）常温静置 3–5 天即可发货，
 * 不算危险品、好走快递；物料成本约 ¥8–15，加人工与包邮，
 * 49–79 才有毛利。这是起始档，之后可按瓶型扩。
 */
export declare const PERFUME_SPECS: {
    id: string;
    label: string;
    amountCents: number;
    price: string;
    days: string;
    note: string;
}[];
/** 发货阶段的展示文案。 */
export declare const SHIPPING_LABEL: Record<string, string>;
export type OrderKind = "TOPUP" | "FORMULA" | "PERFUME";
export type OrderStatus = "PENDING" | "CONFIRMED" | "CANCELLED" | "EXPIRED";
/**
 * 实物香水订单的发货阶段。
 * 配方单（FORMULA）不走这个 —— 它是数字交付。
 */
export type ShippingStage = "AWAITING" | "MAKING" | "SHIPPED" | "DONE";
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
    /** 有值即已评价。「待评价」= 已付款但没有这个值。 */
    reviewedAt?: string;
    /** 1–5 星。 */
    rating?: number;
    reviewText?: string;
    /** 下单时就已经算好的感觉画像（用于命名与简介）。 */
    feelingProfile?: Array<{
        label: string;
        high: string[];
        low: string[];
        intensity: number;
    }>;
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
    tierId?: string;
}
export declare function createOrder(input: Omit<AppOrder, "id" | "orderNumber" | "createdAt" | "updatedAt" | "status">): AppOrder;
export declare function getOrder(id: string): AppOrder | undefined;
export declare function getOrderByNumber(orderNumber: string): AppOrder | undefined;
export declare function ordersByUser(userId: string): AppOrder[];
export declare function listOrders(): AppOrder[];
export declare function updateOrder(id: string, patch: Partial<AppOrder>): AppOrder | undefined;
export declare function orderStats(): {
    total: number;
    pending: number;
    confirmed: number;
    cancelled: number;
    revenueCents: number;
};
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
export declare function canRedeem(order: AppOrder): boolean;
export declare function orderView(order: AppOrder): {
    id: string;
    orderNumber: string;
    creationJobId: string | null;
    kind: OrderKind;
    status: OrderStatus;
    statusLabel: string;
    /** 前端据此分「待付款 / 已付款 / 待评价」。 */
    paymentStage: string;
    teamCreation: boolean;
    canRedeem: boolean;
    amountCents: number;
    amount: string;
    createdAt: string;
    confirmedAt: string | null;
    paymentResolution: "MANUAL_REVIEW" | null;
    paymentIssue: string | null;
    paymentReceivedAt: string | null;
    sourceText: string | null;
    sourceType: "TEXT" | "IMAGE" | null;
    assetId: string | null;
    identityStatus: "FAILED" | "PENDING" | "READY" | null;
    tierId: string | null;
    note: string | null;
    ready: boolean;
    reviewedAt: string | null;
    rating: number | null;
    reviewText: string | null;
    spec: string | null;
    specLabel: string | null;
    /** 前端用来判断「这一支是不是已经在做了」。 */
    sourceAssetId: string | null;
    shippingStage: ShippingStage | null;
    shippingLabel: string | null;
    carrier: string | null;
    trackingNumber: string | null;
    shippedAt: string | null;
    shippingNote: string | null;
    /** 收货信息只回给本人与客服，不放进公开视图。 */
    shipping: {
        receiver: string;
        phone: string;
        detail: string;
    } | null;
    asset: {
        id: string;
        name: string | null;
    } | null;
};
/** 记一条评价。 */
export declare function reviewOrder(id: string, rating: number, reviewText: string): AppOrder | undefined;
