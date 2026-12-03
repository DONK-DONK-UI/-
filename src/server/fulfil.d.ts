/**
 * 订单交付 —— 确认收款后把配方交给用户。
 *
 * 为什么单独抽出来
 * ----------------
 * 这段逻辑原来写在「后台人工确认」的路由里。改成支付宝自动确认后，
 * 支付回调只把订单标成 CONFIRMED，**忘了建资产** ——
 * 实测结果：钱收了、订单显示已付款，但「我的配方」里是 0。
 *
 * 现在确认收款只有这一条路径。无论钱是客服线下收的还是支付宝回调的，
 * 交付行为完全一致，不会因为入口不同而漏做事。
 *
 * 幂等
 * ----
 * 所有 CONFIRMED 订单均直接返回；充值、资产和订单写入同一个事务。
 * 支付宝的异步通知会重复投递，没有这层保护就会建出重复的配方。
 */
import { type FormulaAsset } from "./assets.js";
import { type AppOrder } from "./orders.js";
export interface PaymentReceipt {
    provider: 'alipay';
    tradeId: string;
    merchantNo: string;
    amountCents: number;
}
export declare function purchaseListedAsset(userId: string, assetId: string): FulfilResult;
export interface FulfilResult {
    ok: boolean;
    error?: string;
    order?: AppOrder;
    /** 新建或转移过来的资产 id。 */
    assetId?: string;
    /**
     * 资产本体（原始对象，不是对外视图）。
     * 对外视图由调用方用它的 publicAsset() 生成 ——
     * 那个函数在 app-routes 里，带上 isOwner 等与观察者相关的字段。
     */
    asset?: FormulaAsset;
    /** A verified payment was recorded but the order needs refund/manual review. */
    settlementRequired?: boolean;
}
export declare function fulfilOrder(orderId: string, confirmedBy: string, receipt?: PaymentReceipt): FulfilResult;
