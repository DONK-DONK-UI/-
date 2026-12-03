/**
 * 移动端 App 的业务路由：制作、订单、资产、市场。
 *
 * 核心流程
 * --------
 *   POST /api/app/make         下单做配方（免费预览 → 生成 → 返回订单）
 *   GET  /api/app/orders/:id   轮询订单状态
 *   POST /api/admin/.../confirm 客服确认 → 生成资产 + 扣/加余额
 *
 * 免费与付费的边界
 * ----------------
 *   免费：文字/图片 → 感觉画像（客户能看到「这是什么感觉」）
 *   付费：才给出编号、名字、简介与资产归属
 * 配方内容（原料+比例）对客户始终不可见。
 */
import type { Express } from "express";
import { assetByCertificate } from "./assets.js";
import { publicRecord } from "./certificate-store.js";
export declare function registerAppRoutes(app: Express): void;
export { assetByCertificate, publicRecord };
