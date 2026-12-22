import { randomBytes, createHash } from 'node:crypto';
import { PersistentMap, transaction } from './storage.js';
import { canRedeem, getOrder, updateOrder } from './orders.js';
import { fulfilOrder } from './fulfil.js';
const codes = new PersistentMap('creation-vouchers');
const key = (code) => createHash('sha256').update(code).digest('hex');
export function issueCodes(count) {
    if (!Number.isInteger(count) || count < 1 || count > 100)
        throw Error('INVALID_COUNT');
    return transaction(() => Array.from({ length: count }, () => {
        const raw = randomBytes(10).toString('hex').toUpperCase();
        if (codes.has(key(raw)))
            throw Error('CODE_COLLISION');
        codes.set(key(raw), { suffix: raw.slice(-6), issuedAt: new Date().toISOString() });
        return raw.match(/.{4}/g).join('-');
    }));
}
export function listCodes() {
    return [...codes].map(([id, c]) => ({ id, ...c })).sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
}
export function revokeCode(id) {
    return transaction(() => {
        const c = codes.get(id);
        if (!c || c.usedAt || c.revokedAt)
            return false;
        codes.set(id, { ...c, revokedAt: new Date().toISOString() });
        return true;
    });
}
export function redeemCode(uid, id, input) {
    const raw = typeof input === 'string' && input.length <= 64 ? input.replace(/[\s-]/g, '').toUpperCase() : '';
    return transaction(() => {
        const order = getOrder(id);
        if (!order || order.userId !== uid)
            return { error: '找不到订单' };
        const code = /^[A-F0-9]{20}$/.test(raw) ? codes.get(key(raw)) : undefined;
        if (code?.orderNumber === order.orderNumber && order.confirmedBy === 'voucher')
            return { order };
        if (!canRedeem(order))
            return { error: '此订单已发起支付或状态已变化，请刷新查看' };
        if (!code || code.usedAt || code.revokedAt)
            return { error: '调香码无效、已使用或已作废' };
        const result = fulfilOrder(id, 'voucher');
        if (!result.ok || !result.assetId || result.order?.status !== 'CONFIRMED')
            throw Error('DELIVERY_FAILED');
        const saved = updateOrder(id, { amountCents: 0, voucherOpen: false });
        if (!saved)
            throw Error('ORDER_MISSING');
        codes.set(key(raw), { ...code, usedAt: new Date().toISOString(), orderNumber: order.orderNumber });
        return { order: saved };
    });
}
