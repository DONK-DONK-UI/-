import type { Express } from "express";
export type PresaleStatus = "PENDING_REVIEW" | "EXPIRED" | "RELEASED" | "CANCELLED";
export type ContactType = "email" | "phone";
export interface DeliveryComponent {
    material: string;
    ratio: number;
    role?: string;
}
export interface DeliveryFormula {
    name: string;
    components: DeliveryComponent[];
    instructions: string;
    safetyNotice: string;
}
export interface OriginalFormulaSnapshot {
    formulaId: string;
    displayName: string;
    formulaName: string;
    formulaType: string;
    source: string;
    components: DeliveryComponent[];
    physicalValidation: boolean;
    safetyNotice: string;
}
export interface PresaleOrder {
    id: string;
    orderNumber: string;
    productId: "formula-presale";
    productName: "专属配方预售";
    amountCents: 500;
    status: PresaleStatus;
    contact: string;
    contactType: ContactType;
    passwordSalt: string;
    passwordHash: string;
    recommendationId: string;
    /** 关联的气味凭证编号（新链路）。旧订单可能没有。 */
    certificateId?: string;
    /** 凭证快照 —— 这是交付给客户的东西。不含任何配方内容。 */
    certificateSnapshot?: CertificateSnapshot;
    originalFormulaSnapshot: OriginalFormulaSnapshot;
    formulaSnapshot: DeliveryFormula;
    deliveryCopy: string;
    createdAt: string;
    updatedAt: string;
    expiresAt: string;
    releasedAt?: string;
    releasedBy?: string;
    cancelledAt?: string;
    cancelReason?: string;
}
/**
 * 交付给客户的凭证快照。
 *
 * 产品约定：付款买到的是「这份气味的归属」，不是配方本身。
 * 因此快照里刻意不含原料名与比例 —— 只有编号、指纹和气味画像。
 * 配方始终留在服务端 originalFormulaSnapshot / formulaSnapshot，
 * 仅在 adminView 中可见。
 */
export interface CertificateSnapshot {
    certificateId: string;
    displayCode: string;
    formulaFingerprint: string;
    issuedAt: string;
    materialCount: number;
    inputType: string;
    feelingProfile: Array<{
        label: string;
        high: string[];
        low: string[];
        intensity: number;
    }>;
    structureSummary: Record<string, number>;
}
export declare function listPresaleOrders(): PresaleOrder[];
export declare function registerPresaleRoutes(app: Express): void;
