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
import { createAsset, getAsset, transferAsset } from "./assets.js";
import { adjustBalance, adjustBalanceIfSufficient, findById } from "./users.js";
import { createOrder, FORMULA_PRICE_CENTS, getOrder, updateOrder } from "./orders.js";
import { database, transaction } from './storage.js';
import { publicRecord, certificateDeliveryIssue } from './certificate-store.js';
import { physicalDeliveryAllowed } from './creation/admission.js';
export function purchaseListedAsset(userId, assetId) {
    return transaction(() => {
        const asset = getAsset(assetId);
        if (!asset?.listingId || asset.ownerId === userId)
            throw new Error('ASSET_NO_LONGER_AVAILABLE');
        const order = createOrder({ kind: 'FORMULA', userId, amountCents: FORMULA_PRICE_CENTS,
            assetId, certificateId: asset.certificateId, formulaFingerprint: asset.fingerprint,
            nameCandidates: [asset.name], tagline: asset.tagline, description: asset.description,
            cover: asset.cover, identityStatus: 'READY', note: `待转移自 ${asset.ownerId}` });
        return fulfilOrder(order.id, 'balance');
    });
}
export function fulfilOrder(orderId, confirmedBy, receipt) {
    return transaction(() => {
        const order = getOrder(orderId);
        if (!order)
            return { ok: false, error: "订单不存在" };
        if (confirmedBy === 'alipay' && !receipt)
            throw new Error('PAYMENT_RECEIPT_REQUIRED');
        if (receipt) {
            if (!receipt.tradeId || receipt.merchantNo !== order.orderNumber.replace(/[^0-9A-Za-z]/g, '').slice(0, 64)
                || receipt.amountCents !== order.amountCents)
                throw new Error('PAYMENT_ORDER_MISMATCH');
            const prior = database.prepare('SELECT * FROM payment_receipts WHERE order_id=? OR (provider=? AND trade_id=?)')
                .all(orderId, receipt.provider, receipt.tradeId);
            if (prior.some((r) => r.order_id !== orderId || r.trade_id !== receipt.tradeId
                || r.merchant_no !== receipt.merchantNo || r.amount_cents !== receipt.amountCents))
                throw new Error('PAYMENT_RECEIPT_CONFLICT');
            database.prepare('INSERT OR IGNORE INTO payment_receipts VALUES(?,?,?,?,?)')
                .run(receipt.provider, receipt.tradeId, orderId, receipt.merchantNo, receipt.amountCents);
        }
        // 已交付过：直接返回，不重复建资产（异步通知会重复投递）
        if (order.status === "CONFIRMED") {
            return { ok: true, order, assetId: order.assetId };
        }
        const requireReview = (issue) => {
            if (!receipt)
                throw new Error(issue);
            if (order.paymentResolution === 'MANUAL_REVIEW')
                return { ok: true, order, settlementRequired: true };
            const updated = updateOrder(order.id, {
                paymentResolution: 'MANUAL_REVIEW', paymentIssue: issue,
                paymentTradeId: receipt.tradeId, paymentReceivedAt: new Date().toISOString(),
            });
            return { ok: true, order: updated, settlementRequired: true };
        };
        if (order.paymentResolution === 'MANUAL_REVIEW') {
            return requireReview('PAYMENT_MANUAL_REVIEW_REQUIRED');
        }
        if ((order.status === 'CANCELLED' || order.status === 'EXPIRED') && receipt) {
            return requireReview(order.status === 'CANCELLED' ? 'PAYMENT_AFTER_CANCELLATION' : 'PAYMENT_AFTER_EXPIRY');
        }
        if (order.status !== 'PENDING')
            throw new Error('ORDER_NOT_PENDING');
        // An old payment form can still be paid after its route is retired. Keep
        // the verified receipt without transferring an asset or charging balance.
        if (receipt && order.kind === 'FORMULA' && order.assetId)
            return requireReview('LEGACY_MARKET_PAYMENT');
        const user = findById(order.userId);
        if (!user)
            return requireReview('ORDER_USER_NOT_FOUND');
        const ts = new Date().toISOString();
        // ── 充值单：入账即可 ──
        if (order.kind === "TOPUP") {
            adjustBalance(user.id, order.amountCents);
            const updated = updateOrder(order.id, {
                status: "CONFIRMED",
                confirmedAt: ts,
                confirmedBy,
            });
            return { ok: true, order: updated };
        }
        // ── 实物单（做成香水）：本身没新资产，收款后进入制作队列 ──
        if (order.kind === "PERFUME") {
            const source = getAsset(order.sourceAssetId ?? '');
            if (!source || !physicalDeliveryAllowed(publicRecord(source.certificateId)?.boundary)) {
                return requireReview('PHYSICAL_DELIVERY_NOT_APPROVED');
            }
            const updated = updateOrder(order.id, {
                status: "CONFIRMED",
                confirmedAt: ts,
                confirmedBy,
                shippingStage: order.shippingStage ?? "AWAITING",
            });
            return { ok: true, order: updated, assetId: order.sourceAssetId };
        }
        // ── 配方单 ──
        // 市场购买：转移既有资产的所有权
        if (order.assetId) {
            const asset = getAsset(order.assetId);
            if (!asset || !asset.listingId || asset.ownerId === user.id
                || order.note !== `待转移自 ${asset.ownerId}`)
                throw new Error('ASSET_NO_LONGER_AVAILABLE');
            if (confirmedBy !== 'balance')
                throw new Error('MARKET_REQUIRES_ATOMIC_BALANCE_PURCHASE');
            if (!findById(asset.ownerId))
                throw new Error('SELLER_NOT_FOUND');
            if (!adjustBalanceIfSufficient(user.id, -order.amountCents))
                throw new Error('INSUFFICIENT_BALANCE');
            adjustBalance(asset.ownerId, order.amountCents);
            transferAsset(asset.id, user.id);
            const updated = updateOrder(order.id, {
                status: "CONFIRMED",
                confirmedAt: ts,
                confirmedBy,
            });
            return { ok: true, order: updated, assetId: asset.id, asset: getAsset(asset.id) };
        }
        // 自己做配方：创建资产。
        // nameCandidates 存的是候选名，createAsset 挑第一个并保证全局唯一。
        const certificateIssue = certificateDeliveryIssue(order.certificateId, order.formulaFingerprint);
        if (certificateIssue)
            return requireReview(certificateIssue);
        const certificate = publicRecord(order.certificateId);
        const asset = createAsset({
            ownerId: user.id,
            certificateId: order.certificateId ?? "",
            fingerprint: certificate.formulaFingerprint,
            nameCandidates: order.nameCandidates ?? ["无名配方"],
            cardTone: order.cardTone,
            tagline: order.tagline ?? "",
            description: order.description ?? "",
            feelingProfile: order.feelingProfile ?? [],
            interpretation: order.interpretation,
            sourceText: order.sourceText,
            cover: order.cover,
        });
        const updated = updateOrder(order.id, {
            status: "CONFIRMED",
            confirmedAt: ts,
            confirmedBy,
            assetId: asset.id,
        });
        return { ok: true, order: updated, assetId: asset.id, asset };
    });
}
