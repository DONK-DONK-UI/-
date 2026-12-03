import type { Express } from "express";
export type PaymentStatus = "PENDING" | "PAYING" | "PAID" | "CLOSED" | "FAILED";
export type FulfillmentStatus = "AWAITING_PAYMENT" | "TO_FULFILL" | "SHIPPED" | "COMPLETED" | "CANCELLED";
export interface PaymentProduct {
    id: string;
    name: string;
    detail: string;
    amountCents: number;
    unit: string;
    accent: "gold" | "green" | "blue" | "amber";
}
export interface ShippingAddress {
    recipientName: string;
    phone: string;
    address: string;
}
export interface PaymentOrder {
    id: string;
    outTradeNo: string;
    productId: string;
    productName: string;
    amountCents: number;
    status: PaymentStatus;
    fulfillmentStatus: FulfillmentStatus;
    shipping: ShippingAddress;
    createdAt: string;
    updatedAt: string;
    recommendationId?: string;
    scentName?: string;
    alipayTradeNo?: string;
    paidAt?: string;
    buyerUserId?: string;
    trackingNumber?: string;
    shippedAt?: string;
    completedAt?: string;
    processedNotifyIds?: string[];
    lastError?: string;
}
export declare const PAYMENT_PRODUCTS: PaymentProduct[];
export declare function listPaymentOrders(): PaymentOrder[];
export declare function registerPaymentRoutes(app: Express): void;
