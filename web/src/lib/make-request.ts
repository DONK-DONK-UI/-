export interface PendingMakeRequest { userId: string; requestId: string; at: number }
const DB = 'sunshine-make-requests';
const STORE = 'pending';
const LEGACY = 'sunshine-make-uncertain-order-v1';
/** 本地挂起记录的保留时长：超过就当过期清掉，客户可以直接重新下单，不用联系客服。 */
const PENDING_TTL_MS = 10 * 60 * 1e3;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('本地订单记录被占用'));
  });
}

/** An IndexedDB transaction atomically reserves one in-flight request per account across tabs. */
async function update<T>(userId: string, change: (pending: PendingMakeRequest | null, store: IDBObjectStore) => T): Promise<T> {
  let legacy: PendingMakeRequest | null = null;
  try {
    const value = JSON.parse(sessionStorage.getItem(LEGACY) || 'null');
    if (value?.userId === userId) legacy = {
      userId, requestId: typeof value.requestId === 'string' ? value.requestId : crypto.randomUUID(),
      at: Number.isFinite(value.at) ? value.at : Date.now(),
    };
  } catch { /* legacy storage unavailable */ }
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite'), store = tx.objectStore(STORE);
      let result: T;
      tx.oncomplete = () => {
        if (legacy) { try { sessionStorage.removeItem(LEGACY); } catch { /* best effort */ } }
        resolve(result);
      };
      tx.onabort = tx.onerror = () => reject(tx.error || new Error('无法确认本地订单状态'));
      const request = store.get(userId);
      request.onsuccess = () => {
        let pending = request.result || legacy;
        // 过期的挂起记录（或没有时间戳的脏数据）直接清掉，视为「没有挂起的请求」
        if (pending && (!Number.isFinite(pending.at) || Date.now() - pending.at > PENDING_TTL_MS)) {
          store.delete(userId);
          pending = null;
        }
        if (pending && !request.result) store.put(pending, userId);
        result = change(pending, store);
      };
    });
  } finally { db.close(); }
}

export function readPendingMake(userId: string): Promise<PendingMakeRequest | null> {
  return update(userId, (pending) => pending);
}
export function reserveMakeRequest(userId: string): Promise<{ created: boolean; pending: PendingMakeRequest }> {
  return update(userId, (pending, store) => {
    if (pending) return { created: false, pending };
    const next = { userId, requestId: crypto.randomUUID(), at: Date.now() };
    store.put(next, userId);
    return { created: true, pending: next };
  });
}
export function finishMakeRequest(userId: string, requestId: string): Promise<void> {
  return update(userId, (pending, store) => {
    if (pending?.requestId === requestId) store.delete(userId);
  });
}
