import fs from "node:fs";
import { AlipaySdk } from "alipay-sdk";
import { transaction } from "./storage.js";
import { getOrder, updateOrder } from "./orders.js";
import { fulfilOrder } from "./fulfil.js";
import { requireUser } from "./auth.js";
import { orderView } from "./orders.js";
import { certificateDeliveryIssue } from './certificate-store.js';
// ── 配置 ──────────────────────────────────────────────────────────
// 一律在调用时读取：ESM 的 import 早于 dotenv.config()，
// 模块顶层缓存会拿到空值（这个坑在 mail.ts 上踩过一次）。
function env(key) {
    return (process.env[key] ?? "").trim();
}
function physicalDeliveryDisabled(order) {
    return Boolean(order?.kind === "PERFUME"
        && env("SUNSHINE_ENABLE_PHYSICAL_DELIVERY").toLowerCase() !== "true");
}
/**
 * 去掉密钥里的换行与 PEM 头尾。
 *
 * 支付宝控制台复制出来的私钥常常带换行，有时还带
 * -----BEGIN/END----- 头尾。SDK 要求纯 base64，
 * 所以这里做一次清洗 —— 注意是「清洗」不是「转换格式」：
 * PKCS#1 保持 PKCS#1，不做任何编解码。
 */
function cleanKey(raw) {
    return raw
        .replace(/-----BEGIN [A-Z ]+-----/g, "")
        .replace(/-----END [A-Z ]+-----/g, "")
        .replace(/[\r\n\s]/g, "");
}
function privateKey() {
    const file = env("ALIPAY_PRIVATE_KEY_FILE");
    if (file) {
        try {
            // 仅用于运维把私钥放独立文件（权限更窄）的场景
            return cleanKey(fs.readFileSync(file, "utf8"));
        }
        catch {
            return "";
        }
    }
    return cleanKey(env("ALIPAY_PRIVATE_KEY"));
}
export function paymentEnabled() {
    return env("PAYMENT_ENABLED").toLowerCase() === "true";
}
export function credentialsReady() {
    return Boolean(env("ALIPAY_APP_ID") && privateKey() && env("ALIPAY_PUBLIC_KEY") && env('ALIPAY_SELLER_ID'));
}
export function publicBaseUrl() {
    const raw = env("PUBLIC_BASE_URL");
    if (!raw)
        return "";
    try {
        const u = new URL(raw);
        return u.protocol === "https:" ? u.toString().replace(/\/$/, "") : "";
    }
    catch {
        return "";
    }
}
/** 支付通道是否可用，以及不可用的原因。 */
export function paymentAvailability() {
    if (!paymentEnabled()) {
        return { available: false, reason: "支付通道尚未开启" };
    }
    if (!credentialsReady()) {
        return { available: false, reason: "支付宝密钥尚未配置" };
    }
    if (!publicBaseUrl()) {
        return { available: false, reason: "回调地址必须是公网 HTTPS" };
    }
    return { available: true, reason: "" };
}
let sdkCache = null;
let sdkKey = "";
function getSdk() {
    if (!credentialsReady())
        return null;
    const appId = env("ALIPAY_APP_ID");
    const key = `${appId}:${privateKey().length}`;
    if (!sdkCache || sdkKey !== key) {
        sdkCache = new AlipaySdk({
            appId,
            privateKey: privateKey(),
            // Node.js 用 PKCS#1；实测确认提供的私钥就是 PKCS#1
            keyType: env("ALIPAY_PRIVATE_KEY_TYPE").toUpperCase() === "PKCS8"
                ? "PKCS8" : "PKCS1",
            alipayPublicKey: cleanKey(env("ALIPAY_PUBLIC_KEY")),
            gateway: env("ALIPAY_GATEWAY") || "https://openapi.alipay.com/gateway.do",
            signType: "RSA2",
        });
        sdkKey = key;
    }
    return sdkCache;
}
/**
 * 时间戳：支付宝要求 `yyyy-MM-dd HH:mm:ss`。
 * 用 toISOString() 会被拒 —— 这是官方文档里点名的坑。
 */
export function alipayTimestamp(date = new Date()) {
    const p = (n) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())} `
        + `${p(date.getHours())}:${p(date.getMinutes())}:${p(date.getSeconds())}`;
}
/** 分 → 元的字符串。支付宝只接受两位小数。 */
function toYuan(cents) {
    return (cents / 100).toFixed(2);
}
/** 元 → 分，用于比对回调金额。 */
function toCents(yuan) {
    const text = String(yuan ?? '').trim();
    if (!/^\d+(\.\d{1,2})?$/.test(text))
        return -1;
    const [whole, decimal = ''] = text.split('.');
    const value = Number(whole) * 100 + Number(decimal.padEnd(2, '0'));
    return Number.isSafeInteger(value) ? value : -1;
}
export function verifyPaymentBinding(order, data, callback = false) {
    const merchantNo = String(data[callback ? 'out_trade_no' : 'outTradeNo'] ?? '');
    const tradeId = String(data[callback ? 'trade_no' : 'tradeNo'] ?? '');
    const amountCents = toCents(data[callback ? 'total_amount' : 'totalAmount']);
    const sellerId = String(data[callback ? 'seller_id' : 'sellerId'] ?? '').trim();
    const expectedSeller = env('ALIPAY_SELLER_ID').trim();
    if (merchantNo !== tradeNoOf(order) || !tradeId || tradeId.length > 80
        || amountCents !== order.amountCents) {
        throw new Error('PAYMENT_ORDER_BINDING_FAILED');
    }
    /*
      收款方校验：只有支付宝真的返回 seller_id 时才比对。
  
      2026-11-04 实测：这个应用（2021007103642499）的 alipay.trade.query 返回体里
      根本没有 seller_id 字段，异步通知也可能不带。原来「必须存在且相等」的写法
      会把每一笔真实支付都判成 PAYMENT_ORDER_BINDING_FAILED —— 钱收了、单永远不确认。
      返回了就严格比对；没返回时，签名 + app_id + 商户订单号 + 金额已足以锁定这笔交易。
    */
    if (sellerId && expectedSeller && sellerId === expectedSeller) {
        console.log(`[pay] 收款方校验通过 seller_id=${sellerId}`);
    }
    if (sellerId && expectedSeller && sellerId !== expectedSeller) {
        console.error(`[pay] 收款方不一致 order=${order.orderNumber} alipay=${sellerId} configured=${expectedSeller}`);
        throw new Error('PAYMENT_SELLER_MISMATCH');
    }
    if (!sellerId)
        console.warn(`[pay] 支付宝未返回 seller_id，跳过收款方比对 ${order.orderNumber}`);
    if (!expectedSeller)
        console.warn('[pay] ALIPAY_SELLER_ID 未配置，跳过收款方比对');
    return { provider: 'alipay', merchantNo, tradeId, amountCents };
}
/**
 * 商户订单号。
 *
 * 用 App 的订单号本身（SO-...）而不是另生成一个 ——
 * 这样客服在支付宝后台看到的单号，和客户在 App 里看到的是同一个，
 * 对账时不用来回换算。
 * 支付宝要求 ≤64 字符、只含字母数字下划线，SO-20260921-ABC123 满足。
 */
function tradeNoOf(order) {
    return order.orderNumber.replace(/[^0-9A-Za-z]/g, "").slice(0, 64);
}
/** 生成支付表单。 */
export function buildPaymentForm(order) {
    if (order.kind === 'FORMULA' && order.assetId)
        throw new Error('MARKET_REQUIRES_ATOMIC_BALANCE_PURCHASE');
    if (order.status !== 'PENDING' || order.paymentResolution)
        throw new Error('ORDER_NOT_PAYABLE');
    if (order.kind === 'FORMULA') {
        const issue = certificateDeliveryIssue(order.certificateId, order.formulaFingerprint);
        if (issue)
            throw new Error(issue);
    }
    const sdk = getSdk();
    if (!sdk)
        throw new Error("支付宝密钥尚未配置");
    const base = publicBaseUrl();
    return sdk.pageExecute("alipay.trade.wap.pay", "GET", {
        returnUrl: `${base}/app/order/${encodeURIComponent(order.id)}?returned=1`,
        notifyUrl: `${base}/api/alipay/app-notify`,
        timestamp: alipayTimestamp(),
        bizContent: {
            outTradeNo: tradeNoOf(order),
            totalAmount: toYuan(order.amountCents),
            subject: `阳光调香师 ${order.kind === "FORMULA" ? "配方" : "订单"}`,
            body: "数据驱动的专属气味",
            productCode: "QUICK_WAP_WAY",
            timeoutExpress: "30m",
            quitUrl: `${base}/app/order/${encodeURIComponent(order.id)}`,
            // 回传订单 id，异步通知里靠它找回本地订单
            passbackParams: encodeURIComponent(order.id),
        },
    });
}
/* ── 支付结果兜底对账 ────────────────────────────────────────────────
   支付宝的异步通知可能丢，用户也可能付完就关页面。
   每 2 分钟扫一遍 5 分钟前仍待付款的订单，用「统一收单交易查询」确认结果，
   避免订单永远卡在待付款（钱收了却没有交付）。 */
let reconciling = false;
// Keep the remaining IDs across ticks so older orders cannot be starved by new ones.
let reconciliationQueue = [];
async function reconcilePendingPayments() {
    if (reconciling)
        return;
    if (!paymentAvailability().available)
        return;
    const sdk = getSdk();
    if (!sdk)
        return;
    reconciling = true;
    try {
        const { listOrders } = await import('./orders.js');
        const now = Date.now();
        const pending = listOrders()
            .filter((order) => order.status === 'PENDING' && !order.paymentResolution
            && now - Date.parse(order.createdAt) > 5 * 60 * 1000);
        const eligible = new Map(pending.map(order => [order.id, order]));
        if (!reconciliationQueue.length)
            reconciliationQueue = [...eligible.keys()];
        for (const id of reconciliationQueue.splice(0, 20)) {
            const order = eligible.get(id);
            if (!order)
                continue;
            try {
                const response = await sdk.exec('alipay.trade.query', { bizContent: { out_trade_no: tradeNoOf(order) } }, { validateSign: true });
                if (String(response?.code ?? '') !== '10000') {
                    if (response?.subCode !== 'ACQ.TRADE_NOT_EXIST') {
                        console.warn('[pay] 对账未取得有效结果', String(response?.code ?? ''), String(response?.subCode ?? ''));
                    }
                    continue;
                }
                const tradeStatus = String(response?.tradeStatus ?? '');
                if (tradeStatus === 'TRADE_SUCCESS' || tradeStatus === 'TRADE_FINISHED') {
                    if (toCents(response.totalAmount) !== order.amountCents) {
                        console.error(`[pay] 对账金额不符 ${order.orderNumber}`);
                        continue;
                    }
                    const result = fulfilOrder(order.id, 'alipay', verifyPaymentBinding(order, response));
                    if (result.ok)
                        console.log(`[pay] 对账补确认 ${order.orderNumber}`);
                    else
                        console.error(`[pay] 对账交付失败 ${order.orderNumber}: ${result.error}`);
                }
                else if (tradeStatus === 'TRADE_CLOSED') {
                    updateOrder(order.id, { status: 'EXPIRED' });
                }
            }
            catch (error) {
                console.error('[pay] 对账查询失败', order.orderNumber, error instanceof Error ? error.message : error);
            }
        }
    }
    catch (error) {
        console.error('[pay] 对账任务失败', error instanceof Error ? error.message : error);
    }
    finally {
        reconciling = false;
    }
}
function startPaymentReconciliation() {
    if (process.env.SUNSHINE_PAY_RECONCILE === 'false')
        return;
    const timer = setInterval(() => { void reconcilePendingPayments(); }, 120 * 1000);
    if (typeof timer.unref === 'function')
        timer.unref();
}
export function registerAppPaymentRoutes(app) {
    startPaymentReconciliation();
    /** 支付通道状态，前端据此决定显不显示「支付宝支付」。 */
    app.get("/api/app/pay/status", (_req, res) => {
        const state = paymentAvailability();
        res.json({
            available: state.available,
            reason: state.reason,
            enabled: paymentEnabled(),
            configured: credentialsReady(),
            callbackReady: Boolean(publicBaseUrl()),
            gateway: env("ALIPAY_GATEWAY").includes("sandbox") ? "sandbox" : "production",
        });
    });
    /**
     * 发起支付：返回带完整签名的支付宝跳转 URL（GET）。
     * 跨浏览器或移动端跳转时不会丢失 POST 参数，避免 openapi.alipay.com 白屏。
     */
    app.post("/api/app/orders/:id/pay", requireUser, async (req, res) => {
        const order = getOrder(req.params.id);
        if (!order)
            return res.status(404).json({ error: "订单不存在" });
        const user = res.locals.user;
        if (order.userId !== user.id)
            return res.status(404).json({ error: "订单不存在" });
        if (physicalDeliveryDisabled(order)) {
            return res.status(503).json({ code: "PHYSICAL_DELIVERY_DISABLED", error: "实体交付尚未开放" });
        }
        if (order.kind === 'FORMULA' && order.assetId && order.status !== 'CONFIRMED') {
            return res.status(409).json({ code: "MARKET_REQUIRES_ATOMIC_BALANCE_PURCHASE", error: "市集资产必须使用余额原子购买" });
        }
        const state = paymentAvailability();
        if (!state.available) {
            return res.status(503).json({ error: state.reason, code: "PAYMENT_UNAVAILABLE" });
        }
        if (order.status === "CONFIRMED") {
            return res.status(409).json({ error: "这一单已经付过了" });
        }
        if (order.status !== "PENDING") {
            return res.status(409).json({ error: "订单已取消，重新下一单吧" });
        }
        if (order.paymentResolution)
            return res.status(409).json({ code: 'PAYMENT_MANUAL_REVIEW_REQUIRED' });
        if (order.kind === 'FORMULA') {
            const issue = certificateDeliveryIssue(order.certificateId, order.formulaFingerprint);
            if (issue)
                return res.status(409).json({ code: issue, error: '作品凭证不完整，请联系客服核对' });
        }
        try {
            const paymentUrl = transaction(() => {
                const current = getOrder(order.id);
                if (!current || current.status !== 'PENDING' || current.paymentResolution)
                    return null;
                const url = buildPaymentForm(current);
                if (current.voucherOpen)
                    updateOrder(current.id, { voucherOpen: false });
                return url;
            });
            if (!paymentUrl)
                return res.status(409).json({ error: '订单状态已变化，请刷新' });
            return res.json({ paymentUrl, url: paymentUrl });
        }
        catch (err) {
            const detail = err instanceof Error ? err.message : String(err);
            console.error("[pay] 生成支付链接失败:", detail);
            return res.status(502).json({ error: "暂时无法创建支付，稍后再试" });
        }
    });
    /**
     * 主动查单：客户付完回到页面时调一次，比等异步通知快。
     *
     * 同步跳转本身不可信，但「主动调支付宝查询接口」是可信的 ——
     * 查询结果直接来自支付宝服务端，而且我们验过签名。
     */
    app.post("/api/app/orders/:id/pay-query", requireUser, async (req, res) => {
        const order = getOrder(req.params.id);
        if (!order)
            return res.status(404).json({ error: "订单不存在" });
        const user = res.locals.user;
        if (order.userId !== user.id)
            return res.status(404).json({ error: "订单不存在" });
        if (physicalDeliveryDisabled(order)) {
            return res.status(503).json({ code: "PHYSICAL_DELIVERY_DISABLED", error: "实体交付尚未开放" });
        }
        if (order.kind === 'FORMULA' && order.assetId && order.status !== 'CONFIRMED') {
            return res.status(409).json({ code: "MARKET_REQUIRES_ATOMIC_BALANCE_PURCHASE", error: "市集资产必须使用余额原子购买" });
        }
        if (!paymentAvailability().available)
            return res.status(503).json({ code: 'PAYMENT_UNAVAILABLE' });
        if (order.status === "CONFIRMED") {
            return res.json({ order: orderView(order), alreadyPaid: true });
        }
        const sdk = getSdk();
        if (!sdk)
            return res.status(503).json({ error: "支付宝尚未配置" });
        try {
            const result = await sdk.exec("alipay.trade.query", {
                bizContent: { out_trade_no: tradeNoOf(order) },
            }, { validateSign: true });
            const r = result;
            const code = String(r.code ?? "");
            if (code !== "10000") {
                if (r.subCode === 'ACQ.TRADE_NOT_EXIST') {
                    return res.json({ order: orderView(order), paid: false, tradeStatus: 'TRADE_NOT_EXIST' });
                }
                console.warn('[pay] 查单未取得有效结果', code, String(r.subCode ?? ''));
                return res.status(502).json({ code: 'PAYMENT_QUERY_UNKNOWN', error: '暂时无法确认支付结果，请勿重复付款' });
            }
            const tradeStatus = String(r.tradeStatus ?? "");
            if (tradeStatus === "TRADE_SUCCESS" || tradeStatus === "TRADE_FINISHED") {
                // 金额必须一致 —— 防止有人用 0.01 元的订单骗过校验
                if (toCents(r.totalAmount) !== order.amountCents) {
                    console.error(`[pay] 金额不符: 本地 ${order.amountCents} 支付宝 ${r.totalAmount}`);
                    return res.status(400).json({ error: "支付金额与订单不符，请联系客服" });
                }
                // 同样走统一交付入口，与异步通知保持一致
                const result = fulfilOrder(order.id, "alipay", verifyPaymentBinding(order, r));
                if (!result.ok) {
                    console.error(`[pay] 交付失败 ${order.orderNumber}: ${result.error}`);
                    return res.status(500).json({ error: "交付失败，请联系客服" });
                }
                return res.json({ order: result.order ? orderView(result.order) : null, paid: true,
                    settlementRequired: Boolean(result.settlementRequired), tradeStatus });
            }
            return res.json({ order: orderView(order), paid: false, tradeStatus });
        }
        catch (err) {
            const detail = err instanceof Error ? err.message : String(err);
            console.error("[pay] 查单失败:", detail);
            return res.status(502).json({ error: "查询支付结果失败，请稍后刷新" });
        }
    });
    /**
     * 异步通知 —— 支付结果的**权威来源**。
     *
     * 必须按顺序做这四件事，少一件都可能被伪造通知骗过：
     *   1. 验签（确认来自支付宝）
     *   2. 比对 app_id（确认是发给我们的应用）
     *   3. 比对金额（确认付的是这个订单的价）
     *   4. 幂等（同一 notify_id 重复投递只处理一次）
     *
     * 返回纯文本 "success"，否则支付宝会重试。
     */
    app.post("/api/alipay/app-notify", async (req, res) => {
        const callbackOrderId = decodeURIComponent(String(req.body?.passback_params ?? ""));
        const callbackTradeNo = String(req.body?.out_trade_no ?? "");
        let callbackOrder = callbackOrderId ? getOrder(callbackOrderId) : undefined;
        if (!callbackOrder && callbackTradeNo) {
            const { listOrders } = await import("./orders.js");
            callbackOrder = listOrders().find((item) => tradeNoOf(item) === callbackTradeNo);
        }
        if (physicalDeliveryDisabled(callbackOrder)) {
            return res.status(503).json({ code: "PHYSICAL_DELIVERY_DISABLED", error: "实体交付尚未开放" });
        }
        if (!paymentAvailability().available)
            return res.status(503).send('fail');
        const sdk = getSdk();
        if (!sdk)
            return res.status(503).send("fail");
        try {
            // 1) 验签
            if (!sdk.checkNotifySignV2(req.body)) {
                console.error("[pay] 异步通知验签失败");
                return res.status(400).send("fail");
            }
            // 2) app_id
            if (String(req.body?.app_id ?? "") !== env("ALIPAY_APP_ID")) {
                console.error("[pay] 通知的 app_id 不匹配");
                return res.status(400).send("fail");
            }
            // 找回本地订单：优先用 passbackParams，退回用订单号全表找
            const orderId = decodeURIComponent(String(req.body?.passback_params ?? ""));
            const tradeNo = String(req.body?.out_trade_no ?? "");
            let order = orderId ? getOrder(orderId) : undefined;
            if (orderId && !order)
                return res.status(400).send('fail');
            if (!order) {
                const { listOrders } = await import("./orders.js");
                order = listOrders().find((o) => tradeNoOf(o) === tradeNo);
            }
            if (!order) {
                console.error(`[pay] 通知找不到对应订单: ${tradeNo}`);
                return res.status(404).send("fail");
            }
            // 3) 金额
            if (toCents(req.body?.total_amount) !== order.amountCents) {
                console.error(`[pay] 通知金额不符: 本地 ${order.amountCents} 通知 ${req.body?.total_amount}`);
                return res.status(400).send("fail");
            }
            const tradeStatus = String(req.body?.trade_status ?? "");
            const alipayTradeNo = String(req.body?.trade_no ?? "").slice(0, 80);
            const receipt = verifyPaymentBinding(order, req.body, true);
            // 4) 幂等：已确认的订单直接返回 success，不重复处理
            if (order.status === "CONFIRMED" && !['TRADE_SUCCESS', 'TRADE_FINISHED'].includes(tradeStatus))
                return res.send('success');
            if (tradeStatus === "TRADE_SUCCESS" || tradeStatus === "TRADE_FINISHED") {
                /*
                  走统一的交付入口。
        
                  之前这里只写 updateOrder(status: CONFIRMED) ——
                  结果钱收了、订单显示已付款，但没有建资产，
                  「我的配方」里是 0。交付逻辑必须只有一条路径。
                */
                const result = fulfilOrder(order.id, "alipay", receipt);
                if (!result.ok) {
                    console.error(`[pay] 交付失败 ${order.orderNumber}: ${result.error}`);
                    // 返回 fail 让支付宝重试 —— 钱已收到，必须把货交出去
                    return res.status(500).send("fail");
                }
                if (result.settlementRequired) {
                    console.warn(`[pay] 收款已记录，需人工退款或对账 ${order.orderNumber} issue=${result.order?.paymentIssue}`);
                }
                else {
                    console.log(`[pay] 订单已支付并交付 ${order.orderNumber} `
                        + `trade_no=${alipayTradeNo} asset=${result.assetId ?? "(无)"}`);
                }
            }
            else if (tradeStatus === "TRADE_CLOSED" && order.status === 'PENDING' && !order.paymentResolution) {
                updateOrder(order.id, {
                    status: "CANCELLED",
                    cancelledAt: new Date().toISOString(),
                    cancelReason: "支付宝交易关闭",
                });
            }
            return res.send("success");
        }
        catch (err) {
            console.error("[pay] 处理异步通知失败:", err instanceof Error ? err.message : err);
            return res.status(400).send("fail");
        }
    });
}
