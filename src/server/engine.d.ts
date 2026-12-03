/**
 * 真实链路路由：文字/图片 → 感觉 → 原料 → 架构 → 配方（服务端封存）。
 *
 * 产品约定（重要）
 * ----------------
 * 对外只交付「凭证」—— 编号 + 气味画像 + 配方指纹。
 * 原料名与比例属于资产保密部分，不随凭证返回。
 * 完整的配方内容仅通过 disclosure="full" 在内部/管理端取用。
 *
 * 与 scent.ts 的档案体验版并存：
 *   /api/scent/*    档案匹配（archive-simulation）
 *   /api/engine/*   真实推理链路（林缘 473 画像 + 配比求解）
 */
import type { Express } from "express";
import { type CertificatePublic } from "./certificate-store.js";
/**
 * 从 Python 返回的完整结果里抽出「可公开的凭证」与「必须封存的配方」。
 *
 * 这个函数是唯一的拆分点 —— 之后所有对外响应都只走 certificate，
 * sealed 只能传给 certificate-store。
 */
export interface SealedFormula {
    ingredients: Array<{
        materialId: string;
        name: string;
        percentage: number;
        role?: string;
    }>;
    totalPercentage: number;
    designIntent: string;
}
/**
 * 导出给 app-routes 复用。
 *
 * 之前 App 的下单流程只把 certificateId 与指纹存进订单，8 个原料与配比
 * 用完就丢了 —— 导致「制作成香水」无料可下。现在下单时也会调用这里，
 * 把 sealed 落盘到 certificate-store。
 */
export declare function splitCertificate(out: Record<string, any>): {
    certificate: CertificatePublic;
    sealed: SealedFormula;
    executionAudit?: Record<string, unknown>;
} | null;
export declare function registerEngineRoutes(app: Express): void;
