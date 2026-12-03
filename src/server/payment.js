import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { v4 as uuidv4 } from "uuid";
import { AlipaySdk } from "alipay-sdk";
import { requireAdmin } from "./admin-auth.js";
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// Tests can isolate their throwaway orders without changing the production store.
const PAYMENT_FILE = process.env.PAYMENT_FILE?.trim() || path.join(__dirname, "..", "data", "payments.json");
export const PAYMENT_PRODUCTS = [
    { id: "scent-1ml", name: "气味试闻装", detail: "1 ml · 包邮", amountCents: 10, unit: "1 ml", accent: "gold" },
    { id: "scent-2ml", name: "随身感受装", detail: "2 ml · 包邮", amountCents: 20, unit: "2 ml", accent: "green" },
    { id: "scent-3ml", name: "小幅留香装", detail: "3 ml · 包邮", amountCents: 30, unit: "3 ml", accent: "blue" },
    { id: "scent-5ml", name: "完整体验装", detail: "5 ml · 包邮", amountCents: 50, unit: "5 ml", accent: "amber" },
];
let orders = new Map();
let saveTimer = null;
function ensureDataDir() {
    fs.mkdirSync(path.dirname(PAYMENT_FILE), { recursive: true });
}
function env(name) {
    return process.env[name]?.trim() || "";
}
function now() {
    return new Date().toISOString();
}
function amountFromCents(cents) {
    return cents / 100;
}
function money(cents) {
    return `¥${amountFromCents(cents).toFixed(2)}`;
}
function normalizeOrder(value) {
    if (!value || typeof value !== "object")
        return null;
    const raw = value;
    const amountCents = Number.isInteger(raw.amountCents)
        ? Number(raw.amountCents)
        : Math.round(Number(raw.amount || 0) * 100);
    if (!raw.id || !raw.outTradeNo || !raw.productId || !raw.productName || amountCents < 1)
        return null;
    const shipping = raw.shipping && typeof raw.shipping === "object" ? raw.shipping : {};
    return {
        id: String(raw.id),
        outTradeNo: String(raw.outTradeNo),
        productId: String(raw.productId),
        productName: String(raw.productName),
        amountCents,
        status: ["PENDING", "PAYING", "PAID", "CLOSED", "FAILED"].includes(String(raw.status)) ? raw.status : "PENDING",
        fulfillmentStatus: ["AWAITING_PAYMENT", "TO_FULFILL", "SHIPPED", "COMPLETED", "CANCELLED"].includes(String(raw.fulfillmentStatus))
            ? raw.fulfillmentStatus
            : "AWAITING_PAYMENT",
        shipping: {
            recipientName: typeof shipping.recipientName === "string" ? shipping.recipientName : "",
            phone: typeof shipping.phone === "string" ? shipping.phone : "",
            address: typeof shipping.address === "string" ? shipping.address : "",
        },
        createdAt: typeof raw.createdAt === "string" ? raw.createdAt : now(),
        updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : now(),
        recommendationId: typeof raw.recommendationId === "string" ? raw.recommendationId : undefined,
        scentName: typeof raw.scentName === "string" ? raw.scentName : undefined,
        alipayTradeNo: typeof raw.alipayTradeNo === "string" ? raw.alipayTradeNo : undefined,
        paidAt: typeof raw.paidAt === "string" ? raw.paidAt : undefined,
        buyerUserId: typeof raw.buyerUserId === "string" ? raw.buyerUserId : undefined,
        trackingNumber: typeof raw.trackingNumber === "string" ? raw.trackingNumber : undefined,
        shippedAt: typeof raw.shippedAt === "string" ? raw.shippedAt : undefined,
        completedAt: typeof raw.completedAt === "string" ? raw.completedAt : undefined,
        processedNotifyIds: Array.isArray(raw.processedNotifyIds) ? raw.processedNotifyIds.filter((item) => typeof item === "string").slice(-30) : [],
        lastError: typeof raw.lastError === "string" ? raw.lastError : undefined,
    };
}
function loadOrders() {
    try {
        ensureDataDir();
        if (!fs.existsSync(PAYMENT_FILE))
            return;
        const raw = JSON.parse(fs.readFileSync(PAYMENT_FILE, "utf8"));
        const loaded = Object.values(raw)
            .map(normalizeOrder)
            .filter((order) => Boolean(order));
        orders = new Map(loaded.map((order) => [order.id, order]));
    }
    catch (error) {
        console.error("[Payment] Failed to load orders:", error);
    }
}
function saveOrders() {
    if (saveTimer)
        clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
        try {
            ensureDataDir();
            fs.writeFileSync(PAYMENT_FILE, JSON.stringify(Object.fromEntries(orders), null, 2), "utf8");
        }
        catch (error) {
            console.error("[Payment] Failed to persist orders:", error);
        }
    }, 120);
}
loadOrders();
function paymentEnabled() {
    return env("PAYMENT_ENABLED").toLowerCase() === "true";
}
function privateKey() {
    const keyFile = env("ALIPAY_PRIVATE_KEY_FILE");
    if (keyFile) {
        try {
            return fs.readFileSync(keyFile, "utf8").trim();
        }
        catch {
            return "";
        }
    }
    return env("ALIPAY_PRIVATE_KEY");
}
function credentialsConfigured() {
    return Boolean(env("ALIPAY_APP_ID") && privateKey() && env("ALIPAY_PUBLIC_KEY"));
}
function publicBaseUrl() {
    const raw = env("PUBLIC_BASE_URL");
    if (!raw)
        return "";
    try {
        const url = new URL(raw);
        return url.protocol === "https:" ? url.toString().replace(/\/$/, "") : "";
    }
    catch {
        return "";
    }
}
function sellerConfigured() {
    return Boolean(env("ALIPAY_SELLER_ID"));
}
function configured() {
    return paymentEnabled() && credentialsConfigured() && sellerConfigured() && Boolean(publicBaseUrl());
}
function availability() {
    if (!paymentEnabled())
        return { enabled: false, available: false, reason: "支付通道正在进行上线前安全核验。", mode: "unavailable" };
    if (!credentialsConfigured())
        return { enabled: true, available: false, reason: "支付宝商户密钥尚未在服务器完成安全配置。", mode: "not_configured" };
    if (!sellerConfigured())
        return { enabled: true, available: false, reason: "支付宝商户收款方信息尚未配置。", mode: "not_configured" };
    if (!publicBaseUrl())
        return { enabled: true, available: false, reason: "支付回调地址需要是可公网访问的 HTTPS 地址。", mode: "not_configured" };
    return { enabled: true, available: true, reason: "", mode: "ready" };
}
function getSdk() {
    if (!credentialsConfigured())
        return null;
    return new AlipaySdk({
        appId: env("ALIPAY_APP_ID"),
        // Existing applications may retain their original PKCS#1 or PKCS#8 key material.
        // The type is server-only configuration; browser code never receives the key.
        privateKey: privateKey(),
        keyType: env("ALIPAY_PRIVATE_KEY_TYPE").toUpperCase() === "PKCS8" ? "PKCS8" : "PKCS1",
        alipayPublicKey: env("ALIPAY_PUBLIC_KEY"),
        gateway: env("ALIPAY_GATEWAY") || "https://openapi.alipay.com/gateway.do",
        signType: "RSA2",
    });
}
function alipayTimestamp(date = new Date()) {
    const pad = (value) => String(value).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}
function publicUrl(pathname) {
    const base = publicBaseUrl();
    return base ? `${base}${pathname}` : pathname;
}
function productView(product) {
    return { ...product, amount: amountFromCents(product.amountCents), amountText: money(product.amountCents) };
}
function orderView(order) {
    return {
        ...order,
        amount: amountFromCents(order.amountCents),
        amountText: money(order.amountCents),
        paymentConfigured: configured(),
        paymentEnabled: paymentEnabled(),
        shippingFeeText: "包邮",
    };
}
function findOrder(id) {
    return orders.get(id);
}
function findOrderByTradeNo(outTradeNo) {
    if (!outTradeNo)
        return undefined;
    return Array.from(orders.values()).find((order) => order.outTradeNo === outTradeNo);
}
export function listPaymentOrders() {
    return Array.from(orders.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
function updateOrder(order, updates) {
    Object.assign(order, updates, { updatedAt: now() });
    orders.set(order.id, order);
    saveOrders();
    return order;
}
function amountMatches(value, expectedCents) {
    const parsed = Number(value);
    return Number.isFinite(parsed) && Math.round(parsed * 100) === expectedCents;
}
function clean(value, max) {
    return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, max) : "";
}
function parseShipping(value) {
    const data = value && typeof value === "object" ? value : {};
    const recipientName = clean(data.recipientName, 40);
    const phone = clean(data.phone, 30).replace(/[\s-]/g, "");
    const address = clean(data.address, 220);
    if (!recipientName || !phone || !address)
        return null;
    if (!/^(?:\+?86)?1\d{10}$/.test(phone))
        return null;
    return { recipientName, phone, address };
}
function tradeResponse(result) {
    return result?.alipayTradeQueryResponse || result?.alipay_trade_query_response || result;
}
function responseValue(response, camel, snake) {
    return response?.[camel] ?? response?.[snake];
}
async function queryAlipay(order) {
    const state = availability();
    if (!state.available)
        throw new Error(state.reason);
    const sdk = getSdk();
    if (!sdk)
        throw new Error("支付宝尚未配置");
    const result = await sdk.exec("alipay.trade.query", { bizContent: { outTradeNo: order.outTradeNo } });
    const response = tradeResponse(result);
    const code = String(responseValue(response, "code", "code") || "");
    if (code && code !== "10000")
        throw new Error(String(responseValue(response, "subMsg", "sub_msg") || responseValue(response, "msg", "msg") || "支付宝查询失败"));
    const totalAmount = responseValue(response, "totalAmount", "total_amount");
    if (totalAmount !== undefined && !amountMatches(totalAmount, order.amountCents))
        throw new Error("支付宝订单金额与本地订单不一致");
    const sellerId = responseValue(response, "sellerId", "seller_id");
    if (sellerId && sellerId !== env("ALIPAY_SELLER_ID"))
        throw new Error("支付宝收款方与本地配置不一致");
    const status = String(responseValue(response, "tradeStatus", "trade_status") || "");
    if (status === "TRADE_SUCCESS" || status === "TRADE_FINISHED") {
        updateOrder(order, {
            status: "PAID",
            fulfillmentStatus: order.fulfillmentStatus === "AWAITING_PAYMENT" ? "TO_FULFILL" : order.fulfillmentStatus,
            alipayTradeNo: String(responseValue(response, "tradeNo", "trade_no") || order.alipayTradeNo || ""),
            paidAt: order.paidAt || now(),
            buyerUserId: String(responseValue(response, "buyerUserId", "buyer_user_id") || responseValue(response, "buyerOpenId", "buyer_open_id") || order.buyerUserId || ""),
        });
    }
    else if (status === "TRADE_CLOSED" && order.status !== "PAID") {
        updateOrder(order, { status: "CLOSED", fulfillmentStatus: "CANCELLED" });
    }
    return response;
}
function uniqueTradeNo() {
    return `SP${Date.now()}${uuidv4().replace(/-/g, "").slice(0, 12).toUpperCase()}`;
}
export function registerPaymentRoutes(app) {
    app.get("/api/payment/config", (_req, res) => {
        const state = availability();
        res.json({
            configured: state.available,
            enabled: state.enabled,
            available: state.available,
            reason: state.reason,
            credentialsConfigured: credentialsConfigured(),
            sellerConfigured: sellerConfigured(),
            callbackConfigured: Boolean(publicBaseUrl()),
            gateway: env("ALIPAY_GATEWAY") || "production",
            mode: state.mode,
        });
    });
    app.get("/api/payment/catalog", (req, res) => {
        const recommendationId = typeof req.query.recommendation_id === "string" ? req.query.recommendation_id.trim() : "";
        if (!paymentEnabled())
            return res.json({
                products: [],
                currency: "CNY",
                paymentAvailable: false,
                note: "支付宝购买入口已关闭，请使用配方预售流程。",
            });
        res.json({
            products: recommendationId ? PAYMENT_PRODUCTS.map(productView) : [],
            currency: "CNY",
            paymentAvailable: availability().available,
            note: recommendationId ? "演示价格及规格由后台商品目录控制，当前全部包邮。" : "完成气味生成后才会展示规格和价格。",
        });
    });
    app.post("/api/payment/orders", (req, res) => {
        if (!paymentEnabled())
            return res.status(410).json({ error: "支付宝购买入口已关闭，请使用配方预售流程。", code: "PAYMENT_DISABLED" });
        const product = PAYMENT_PRODUCTS.find((item) => item.id === req.body?.productId);
        if (!product)
            return res.status(400).json({ error: "商品不存在" });
        const shipping = parseShipping(req.body?.shipping);
        if (!shipping)
            return res.status(400).json({ error: "请填写有效的收货人、11 位手机号和详细收货地址" });
        const recommendationId = clean(req.body?.recommendationId, 100);
        const scentName = clean(req.body?.scentName, 100);
        if (!recommendationId || !scentName)
            return res.status(400).json({ error: "请先完成一次气味生成" });
        const createdAt = now();
        const order = {
            id: `ord_${uuidv4().replace(/-/g, "")}`,
            outTradeNo: uniqueTradeNo(),
            productId: product.id,
            productName: product.name,
            amountCents: product.amountCents,
            status: "PENDING",
            fulfillmentStatus: "AWAITING_PAYMENT",
            shipping,
            createdAt,
            updatedAt: createdAt,
            recommendationId,
            scentName,
            processedNotifyIds: [],
        };
        orders.set(order.id, order);
        saveOrders();
        return res.status(201).json({ order: orderView(order) });
    });
    app.get("/api/payment/orders/:id", (req, res) => {
        if (!paymentEnabled())
            return res.status(410).json({ error: "支付宝订单查询入口已关闭，请使用订单查询页。", code: "PAYMENT_DISABLED" });
        const order = findOrder(req.params.id);
        if (!order)
            return res.status(404).json({ error: "订单不存在" });
        return res.json({ order: orderView(order) });
    });
    app.post("/api/payment/orders/:id/pay", (req, res) => {
        const state = availability();
        if (!state.available)
            return res.status(503).json({ error: state.reason, code: "PAYMENT_UNAVAILABLE" });
        const order = findOrder(req.params.id);
        if (!order)
            return res.status(404).json({ error: "订单不存在" });
        if (order.status === "PAID")
            return res.status(409).json({ error: "订单已经支付", order: orderView(order) });
        if (order.status === "CLOSED")
            return res.status(409).json({ error: "订单已经关闭，请重新创建订单" });
        const sdk = getSdk();
        if (!sdk)
            return res.status(503).json({ error: "支付宝商户密钥尚未配置", code: "ALIPAY_NOT_CONFIGURED" });
        try {
            const paymentHtml = sdk.pageExecute("alipay.trade.wap.pay", "POST", {
                returnUrl: publicUrl(`/api/payment/return?order_id=${encodeURIComponent(order.id)}`),
                notifyUrl: publicUrl("/api/alipay/notify"),
                timestamp: alipayTimestamp(),
                bizContent: {
                    outTradeNo: order.outTradeNo,
                    totalAmount: amountFromCents(order.amountCents).toFixed(2),
                    subject: clean(`${order.scentName || "阳光调香师"} ${order.productName}`, 120),
                    body: "阳光调香师专属气味体验装",
                    productCode: "QUICK_WAP_WAY",
                    timeoutExpress: "30m",
                    quitUrl: publicUrl(`/pay?order_id=${encodeURIComponent(order.id)}&recommendation_id=${encodeURIComponent(order.recommendationId || "")}`),
                    passbackParams: encodeURIComponent(order.id),
                },
            });
            updateOrder(order, { status: "PAYING", lastError: undefined });
            return res.json({ order: orderView(order), paymentHtml });
        }
        catch (error) {
            updateOrder(order, { status: "FAILED", lastError: error?.message || "生成支付宝表单失败" });
            console.error("[Payment] WAP form failed:", error instanceof Error ? error.message : error);
            return res.status(502).json({ error: "暂时无法创建支付宝支付表单" });
        }
    });
    app.post("/api/payment/orders/:id/query", async (req, res) => {
        if (!paymentEnabled())
            return res.status(410).json({ error: "支付宝订单查询入口已关闭，请使用订单查询页。", code: "PAYMENT_DISABLED" });
        const order = findOrder(req.params.id);
        if (!order)
            return res.status(404).json({ error: "订单不存在" });
        try {
            await queryAlipay(order);
            return res.json({ order: orderView(order) });
        }
        catch (error) {
            return res.status(503).json({ error: error?.message || "暂时无法查询支付宝订单" });
        }
    });
    app.get("/api/payment/return", async (req, res) => {
        const order = findOrder(String(req.query.order_id || ""));
        if (!order)
            return res.status(404).send("订单不存在");
        try {
            await queryAlipay(order);
        }
        catch { /* The asynchronous callback or a later query remains authoritative. */ }
        const redirect = `/pay?order_id=${encodeURIComponent(order.id)}&recommendation_id=${encodeURIComponent(order.recommendationId || "")}&returned=1`;
        return res.redirect(302, redirect);
    });
    app.post("/api/alipay/notify", async (req, res) => {
        const state = availability();
        if (!state.available)
            return res.status(503).send("fail");
        const sdk = getSdk();
        if (!sdk)
            return res.status(503).send("fail");
        try {
            if (!sdk.checkNotifySign(req.body))
                return res.status(400).send("fail");
            const order = findOrderByTradeNo(clean(req.body?.out_trade_no, 80));
            if (!order)
                return res.status(404).send("fail");
            if (String(req.body?.app_id || "") !== env("ALIPAY_APP_ID"))
                return res.status(400).send("fail");
            if (String(req.body?.seller_id || "") !== env("ALIPAY_SELLER_ID"))
                return res.status(400).send("fail");
            if (!amountMatches(req.body?.total_amount, order.amountCents))
                return res.status(400).send("fail");
            const notifyId = clean(req.body?.notify_id, 160);
            if (notifyId && order.processedNotifyIds?.includes(notifyId))
                return res.send("success");
            const tradeStatus = String(req.body?.trade_status || "");
            if (tradeStatus === "TRADE_SUCCESS" || tradeStatus === "TRADE_FINISHED") {
                updateOrder(order, {
                    status: "PAID",
                    fulfillmentStatus: order.fulfillmentStatus === "AWAITING_PAYMENT" ? "TO_FULFILL" : order.fulfillmentStatus,
                    alipayTradeNo: clean(req.body?.trade_no, 80) || order.alipayTradeNo,
                    paidAt: order.paidAt || now(),
                    buyerUserId: clean(req.body?.buyer_open_id || req.body?.buyer_id, 160) || order.buyerUserId,
                    processedNotifyIds: notifyId ? [...(order.processedNotifyIds || []), notifyId].slice(-30) : order.processedNotifyIds,
                });
            }
            else if (tradeStatus === "TRADE_CLOSED" && order.status !== "PAID") {
                updateOrder(order, {
                    status: "CLOSED",
                    fulfillmentStatus: "CANCELLED",
                    processedNotifyIds: notifyId ? [...(order.processedNotifyIds || []), notifyId].slice(-30) : order.processedNotifyIds,
                });
            }
            return res.send("success");
        }
        catch (error) {
            console.error("[Payment] Notify handling failed:", error instanceof Error ? error.message : error);
            return res.status(400).send("fail");
        }
    });
    app.patch("/api/admin/orders/:id/fulfillment", requireAdmin, (req, res) => {
        const order = findOrder(req.params.id);
        if (!order)
            return res.status(404).json({ error: "订单不存在" });
        const nextStatus = String(req.body?.fulfillmentStatus || "");
        if (!["TO_FULFILL", "SHIPPED", "COMPLETED", "CANCELLED"].includes(nextStatus))
            return res.status(400).json({ error: "发货状态无效" });
        if (order.status !== "PAID" && nextStatus !== "CANCELLED")
            return res.status(409).json({ error: "只有已支付订单可以进入发货流程" });
        const trackingNumber = clean(req.body?.trackingNumber, 120);
        if (nextStatus === "SHIPPED" && !trackingNumber)
            return res.status(400).json({ error: "请填写物流单号或发货凭证" });
        const updates = {
            fulfillmentStatus: nextStatus,
            trackingNumber: trackingNumber || undefined,
        };
        if (nextStatus === "SHIPPED" && !order.shippedAt)
            updates.shippedAt = now();
        if (nextStatus === "COMPLETED" && !order.completedAt)
            updates.completedAt = now();
        return res.json({ order: orderView(updateOrder(order, updates)) });
    });
}
