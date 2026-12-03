/**
 * App 订单的支付宝支付。
 *
 * 与 payment.ts 的关系
 * --------------------
 * payment.ts 是早先为「品牌页」写的一套独立订单+支付（商品目录制）。
 * 这里复用的是它的**支付宝能力**（SDK 配置、加签、验签规则），
 * 但订单本身用 App 的 AppOrder —— 两套订单模型不混在一起。
 *
 * 所以这个文件的职责是：
 *   把 AppOrder ↔ 支付宝 之间的适配写清楚，支付核心逻辑保持单一来源。
 *
 * 关键约定（来自支付宝官方文档与 SDK 类型定义）
 * --------------------------------------------
 *   · 页面跳转类 API 必须用 pageExecute()，不能用 exec()
 *     exec() 返回 JSON，拿不到支付表单 —— 这是最常见的集成错误
 *   · 金额单位：支付宝用「元」的字符串（两位小数），本地存「分」
 *   · 时间戳格式必须是 yyyy-MM-dd HH:mm:ss，不能用 ISO
 *   · 异步通知必须先验签，再比对 app_id / seller_id / 金额
 *   · 同步跳转（return_url）结果不可信，只用于给用户看个页面
 */
import type { Express } from "express";
import { type AppOrder } from "./orders.js";
export declare function paymentEnabled(): boolean;
export declare function credentialsReady(): boolean;
export declare function publicBaseUrl(): string;
/** 支付通道是否可用，以及不可用的原因。 */
export declare function paymentAvailability(): {
    available: boolean;
    reason: string;
};
/**
 * 时间戳：支付宝要求 `yyyy-MM-dd HH:mm:ss`。
 * 用 toISOString() 会被拒 —— 这是官方文档里点名的坑。
 */
export declare function alipayTimestamp(date?: Date): string;
export declare function verifyPaymentBinding(order: AppOrder, data: Record<string, unknown>, callback?: boolean): {
    provider: "alipay";
    merchantNo: string;
    tradeId: string;
    amountCents: number;
};
/** 生成支付表单。 */
export declare function buildPaymentForm(order: AppOrder): string;
export declare function registerAppPaymentRoutes(app: Express): void;
