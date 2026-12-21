/**
 * SUNSHINE 创作草稿本地保存。
 *
 * 不请求服务端：已压缩图片(base64)、已提取的文档文字和表单内容，
 * 与真实 /api/app/make 载荷保持一致，存于同源 IndexedDB。
 * 仅在浏览器本地短期保留；退出账号、提交成功或超过 24h 时删除。
 * 不能使用 localStorage 存图片，否则约 5MB 的配额会使九图恢复失败。
 */
import type { Attachment } from './attachments';
import type { ClueValues } from './clues';
import type { ActiveFields } from '../components/ActiveForm';
import type { ScentMode } from '../components/ModeSwitch';
import { canClaimAnonymousDraft, draftTabSession, clearAuthDraftHandoff, sharedSessionEnded, sharedDraftGeneration } from './shared-device';

const DB = 'sunshine-make-drafts';
const STORE = 'drafts';
const LEGACY_KEY = 'current';
const LEGACY_FALLBACK = 'sunshine-make-draft-session-fallback-v1';
const FALLBACK_PREFIX = 'sunshine-make-draft-session-fallback-v2:';
const EXPIRY_MS = 24 * 60 * 60 * 1000;

export interface MakeDraft {
  version: 1;
  updatedAt: number;
  /** 未登录创作为空；登录后关联用户 ID，避免账号间互相看到草稿。 */
  ownerId: string | null;
  /** 同一浏览器标签的匿名创作标识；不作为账户认证凭证。 */
  sessionId?: string;
  deviceGeneration?: number;
  mode: ScentMode;
  text: string;
  attachments: Attachment[];
  clues: ClueValues;
  active: ActiveFields;
  moreOpen: boolean;
  nowOpen: boolean;
  /** V2 创作入口：写一段 / 气味留影（照片）。主动式仍由 mode 表示。 */
  entry?: 'text' | 'photo';
  /** 15 题用户调查问卷带入的显式设定（维度 → 档位） */
  feelingExplicit?: Record<string, string>;
  quizName?: string;
  quizSummary?: string;
  /** 免费预览后用户逐维修正（维度 → 档位） */
  feelingOverrides?: Record<string, string>;
  /** 气味留影：每张照片的一句话（附件 id → 文字） */
  photoNotes?: Record<string, string>;
}

export type DraftSaveStatus = 'full' | 'partial' | 'failed';
export interface DraftLoadResult { draft: MakeDraft | null; partial: boolean }

function requestResult<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB 请求失败'));
  });
}

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('浏览器不支持本地文件草稿'));
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('打开本地草稿失败'));
    req.onblocked = () => reject(new Error('本地草稿数据库正被占用'));
  });
}

function draftKey(sessionId: string, ownerId: string | null): string {
  return `draft:${JSON.stringify([sessionId, ownerId])}`;
}

async function readIdb(keys: string[]): Promise<(MakeDraft | null)[]> {
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, 'readonly');
    const store = tx.objectStore(STORE);
    return await Promise.all(keys.map(async (key) =>
      (await requestResult(store.get(key))) as MakeDraft | null ?? null));
  } finally { db.close(); }
}

async function putIdb(key: string, draft: MakeDraft): Promise<void> {
  const db = await openDb();
  try {
    if (sharedSessionEnded()) throw new Error('共用设备会话已结束');
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('草稿写入失败'));
      tx.onabort = () => reject(tx.error ?? new Error('草稿存储空间不足'));
      tx.objectStore(STORE).put(draft, key);
    });
  } finally { db.close(); }
}

async function deleteIdbWhere(matches: (key: IDBValidKey, value: MakeDraft | null) => boolean, all = false): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('草稿清除失败'));
      tx.onabort = () => reject(tx.error ?? new Error('草稿清除失败'));
      if (all) { tx.objectStore(STORE).clear(); return; }
      const request = tx.objectStore(STORE).openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        if (matches(cursor.key, cursor.value)) cursor.delete();
        cursor.continue();
      };
    });
  } finally { db.close(); }
}

function setFallback(key: string, draft: MakeDraft): boolean {
  // sessionStorage 容量较小，只兜底文字/线索；绝不假装附件已恢复。
  try {
    sessionStorage.setItem(FALLBACK_PREFIX + key, JSON.stringify({ ...draft, attachments: [] }));
    return true;
  } catch { return false; }
}

function getFallback(key: string): MakeDraft | null {
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? JSON.parse(raw) as MakeDraft : null;
  } catch { return null; }
}

function removeFallback(key: string) {
  try { sessionStorage.removeItem(FALLBACK_PREFIX + key); } catch { /* private mode */ }
}

function fallbackKeys(): string[] {
  const keys: string[] = [];
  for (let i = 0; i < sessionStorage.length; i += 1) {
    const key = sessionStorage.key(i);
    if (key && (key === LEGACY_FALLBACK || key.startsWith(FALLBACK_PREFIX))) keys.push(key);
  }
  return keys;
}

function belongsToSession(key: IDBValidKey, value: MakeDraft | null, sessionId: string): boolean {
  if (typeof key !== 'string') return false;
  if (key === LEGACY_KEY || key === LEGACY_FALLBACK) return value?.sessionId === sessionId;
  const storageKey = key.startsWith(FALLBACK_PREFIX) ? key.slice(FALLBACK_PREFIX.length) : key;
  if (!storageKey.startsWith('draft:')) return false;
  try { return JSON.parse(storageKey.slice(6))[0] === sessionId; } catch { return false; }
}

function valid(d: MakeDraft | null): d is MakeDraft {
  return Boolean(d && d.version === 1 && Number.isFinite(d.updatedAt)
    && Date.now() - d.updatedAt < EXPIRY_MS && d.updatedAt <= Date.now() + 60_000
    && (d.mode === 'passive' || d.mode === 'active')
    && (d.ownerId === null || typeof d.ownerId === 'string')
    && typeof d.text === 'string' && Array.isArray(d.attachments)
    && d.attachments.every((a) => a && typeof a.id === 'string' && typeof a.name === 'string'
      && typeof a.ext === 'string' && Number.isFinite(a.size)
      && ['image', 'sheet', 'doc', 'text', 'other'].includes(a.kind)
      && (a.base64 === undefined || typeof a.base64 === 'string')
      && (a.textContent === undefined || typeof a.textContent === 'string'))
    && d.clues && typeof d.clues === 'object' && !Array.isArray(d.clues)
    && Object.values(d.clues).every((values) => Array.isArray(values)
      && values.every((value) => typeof value === 'string'))
    && d.active && ['description', 'occasion', 'background'].every((key) =>
      typeof d.active[key as keyof ActiveFields] === 'string'));
}

// 串行化：不能让旧的异步写入晚于新写入完成，覆盖最新草稿或成功后的清空。
let queue: Promise<unknown> = Promise.resolve();
let writesBlocked = false;
let generation = 0;
/** 登出/共用设备交接/正式创建订单后，阻止仍挂载组件的异步写回。 */
export function blockDraftWrites(): void { writesBlocked = true; generation += 1; }
export function resumeDraftWrites(): void { if (!sharedSessionEnded()) writesBlocked = false; }
function serialized<T>(task: () => Promise<T>): Promise<T> {
  const next = queue.catch(() => undefined).then(task);
  queue = next.catch(() => undefined);
  return next;
}

export function saveMakeDraft(draft: MakeDraft): Promise<DraftSaveStatus> {
  const sessionId = draftTabSession();
  const atGeneration = generation;
  const blocked = writesBlocked;
  return serialized(async () => {
    if (blocked || writesBlocked || sharedSessionEnded() || generation !== atGeneration || !sessionId
      || draftTabSession() !== sessionId) return 'failed';
    const payload = { ...draft, sessionId, deviceGeneration: sharedDraftGeneration() };
    const key = draftKey(sessionId, draft.ownerId);
    try {
      await putIdb(key, payload);
      removeFallback(key);
      return 'full';
    } catch {
      if (sharedSessionEnded()) return 'failed';
      return setFallback(key, payload) ? 'partial' : 'failed';
    }
  });
}

export function loadMakeDraft(ownerId: string | null = null): Promise<DraftLoadResult> {
  const sessionId = draftTabSession();
  const atGeneration = generation;
  return serialized(async () => {
    const empty = { draft: null, partial: false };
    if (!sessionId || sharedSessionEnded() || generation !== atGeneration) return empty;
    const key = draftKey(sessionId, ownerId);
    const keys = [...new Set([key, draftKey(sessionId, null), LEGACY_KEY])];
    const candidates: (DraftLoadResult & { key: string })[] = [];
    // 同一时间戳优先使用兜底，以免配额失败后恢复到旧的完整版本。
    for (const fallbackKey of [...keys.filter((k) => k !== LEGACY_KEY).map((k) => FALLBACK_PREFIX + k), LEGACY_FALLBACK]) {
      const draft = getFallback(fallbackKey);
      if (valid(draft)) candidates.push({ draft, partial: true,
        key: fallbackKey === LEGACY_FALLBACK ? LEGACY_KEY : fallbackKey.slice(FALLBACK_PREFIX.length) });
    }
    try {
      const records = await readIdb(keys);
      records.forEach((draft, index) => {
        if (valid(draft)) candidates.push({ draft, partial: false, key: keys[index] });
      });
    } catch { /* try fallback */ }
    if (sharedSessionEnded() || generation !== atGeneration || draftTabSession() !== sessionId) return empty;
    const candidate = candidates.filter(({ draft }) => draft?.sessionId === sessionId
      && (draft.ownerId === ownerId || (draft.ownerId === null && ownerId !== null
        && canClaimAnonymousDraft(sessionId))))
      .sort((a, b) => b.draft!.updatedAt - a.draft!.updatedAt)[0];
    if (!candidate?.draft) return empty;
    const value = { ...candidate.draft, ownerId };
    if (candidate.key === key && candidate.draft.ownerId === ownerId) {
      return { draft: value, partial: candidate.partial };
    }
    // 先持久化账号归属再消耗交接标志，允许 StrictMode 或刷新重复恢复。
    let persisted = false;
    if (candidate.partial) persisted = setFallback(key, value);
    else {
      try { await putIdb(key, value); removeFallback(key); persisted = true; }
      catch { persisted = setFallback(key, value); }
    }
    if (generation !== atGeneration || draftTabSession() !== sessionId) return empty;
    if (persisted && ownerId !== null && candidate.draft.ownerId === null) clearAuthDraftHandoff();
    return { draft: value, partial: candidate.partial };
  });
}

export function clearMakeDraft(options: { allSessions?: boolean } = {}): Promise<boolean> {
  const sessionId = draftTabSession();
  const beforeGeneration = sharedDraftGeneration();
  generation += 1;
  return serialized(async () => {
    if (!sessionId && !options.allSessions) return false;
    let cleared = true;
    try {
      for (const key of fallbackKeys()) {
        if (options.allSessions || belongsToSession(key, getFallback(key), sessionId!)) sessionStorage.removeItem(key);
      }
    } catch { cleared = false; }
    try { await deleteIdbWhere((key, value) => options.allSessions
      ? beforeGeneration === undefined || !Number.isFinite(value?.deviceGeneration) || value!.deviceGeneration! < beforeGeneration
      : belongsToSession(key, value, sessionId!)); }
    catch { cleared = false; }
    return cleared;
  });
}
/** 页面常驻时按时清除过期记录；关闭/崩溃后的磁盘清理由下次打开或受管浏览器处理。 */
export function purgeExpiredMakeDraft(): Promise<void> {
  return serialized(async () => {
    try { await deleteIdbWhere((_key, value) => !valid(value)); } catch { /* no storage */ }
    try {
      for (const key of fallbackKeys()) {
        if (!valid(getFallback(key))) sessionStorage.removeItem(key);
      }
    } catch { /* private mode */ }
  });
}
