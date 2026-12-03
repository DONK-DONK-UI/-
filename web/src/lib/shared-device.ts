/**
 * 门店共用平板由运营人员显式启用：首次访问 /app/make?shared=1。
 * 这只是浏览器端辅助防护；门店还需受管浏览器在会话结束时清理站点数据，
 * 并由后端执行会话失效。普通页面参数不能关闭此模式；重置须由运营人员清理站点数据。
 * 切勿将此标志作为身份验证或权限边界。
 */
const FLAG = 'sunshine-shared-device-v1';
const SESSION = 'sunshine-make-tab-session-v2';
const HANDOFF = 'sunshine-make-auth-handoff-v2';
const RESET = 'sunshine-shared-reset-v1';
const BOUND = 'sunshine-shared-bound-reset-v1';
const PENDING_RESET = 'sunshine-shared-reset-pending-v1';
let sharedLatched = false;
let ended = false;
function resetToken(): string { try { return localStorage.getItem(RESET) || ''; } catch { return ''; } }
let documentToken = resetToken();
const uuid = () => typeof crypto !== 'undefined' && crypto.randomUUID
  ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

export function sharedDeviceEnabled(): boolean {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('shared') === '1') sharedLatched = true;
    if (params.get('shared') === '1' && localStorage.getItem(FLAG) !== '1') localStorage.setItem(FLAG, '1');
    sharedLatched ||= localStorage.getItem(FLAG) === '1';
    return sharedLatched;
  } catch { return sharedLatched || new URLSearchParams(window.location.search).get('shared') === '1'; }
}

export function sharedSessionEnded(): boolean {
  return ended || (sharedDeviceEnabled() && (sharedResetPending() || resetToken() !== documentToken));
}

export function sharedResetPending(): boolean {
  if (!sharedDeviceEnabled()) return false;
  try { return Boolean(localStorage.getItem(PENDING_RESET)); } catch { return true; }
}

export function sharedDraftGeneration(): number | undefined {
  if (!sharedDeviceEnabled()) return undefined;
  try { const value = JSON.parse(resetToken()); return Array.isArray(value) && Number.isFinite(value[0]) ? value[0] : 0; }
  catch { return 0; }
}

function clearTabFallbacks(): void {
  for (let index = sessionStorage.length - 1; index >= 0; index -= 1) {
    const key = sessionStorage.key(index);
    if (key?.startsWith('sunshine-make-draft-session-fallback-')) sessionStorage.removeItem(key);
  }
}

/** A reset token also invalidates suspended tabs when they later resume or reload. */
export function beginSharedReset(): string {
  const token = JSON.stringify([Math.max(Date.now(), (sharedDraftGeneration() || 0) + 1), uuid()]);
  localStorage.setItem(PENDING_RESET, token);
  localStorage.setItem(RESET, token);
  ended = true;
  window.dispatchEvent(new Event('sunshine-shared-reset'));
  if (typeof BroadcastChannel !== 'undefined') {
    const channel = new BroadcastChannel('sunshine-shared-reset');
    channel.postMessage(token);
    channel.close();
  }
  return token;
}

export function finishSharedReset(token: string): void {
  if (resetToken() === token) localStorage.removeItem(PENDING_RESET);
}

export function onSharedReset(callback: () => void): () => void {
  const notify = (force = false) => {
    if (sharedDeviceEnabled() && (force || sharedResetPending() || resetToken() !== documentToken)) { ended = true; callback(); }
  };
  const storageChanged = (event: StorageEvent) => {
    if (event.key === RESET) notify();
    else if (event.key === FLAG && event.newValue === '1') notify(true);
  };
  window.addEventListener('storage', storageChanged);
  const localReset = () => notify();
  window.addEventListener('sunshine-shared-reset', localReset);
  const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('sunshine-shared-reset');
  if (channel) channel.onmessage = (event) => { if (event.data === resetToken()) notify(); };
  return () => {
    window.removeEventListener('storage', storageChanged);
    window.removeEventListener('sunshine-shared-reset', localReset);
    channel?.close();
  };
}

let initialization: Promise<void> | undefined;
/** A document lease detects copied sessionStorage before the app reads any draft. */
export function initializeDraftTabSession(): Promise<void> {
  if (initialization) return initialization;
  initialization = (async () => {
    if (sharedDeviceEnabled()) {
      documentToken = resetToken();
      try {
        if (sessionStorage.getItem(BOUND) !== documentToken) {
          clearTabFallbacks(); rotateDraftTabSession();
          sessionStorage.setItem(BOUND, documentToken);
        }
      } catch { rotateDraftTabSession(); }
    }
    window.addEventListener('pageshow', (event) => { if (event.persisted) window.location.reload(); });
    if (!draftTabSession()) return;
    if ('locks' in navigator) {
      await new Promise<void>((resolve) => {
        const claim = () => {
          const id = draftTabSession();
          if (!id) { resolve(); return; }
          void navigator.locks.request(`sunshine-draft-tab:${id}`, { ifAvailable: true }, async (lock) => {
            if (!lock) { clearTabFallbacks(); rotateDraftTabSession(); claim(); return; }
            resolve();
            await new Promise<void>((release) => window.addEventListener('pagehide', () => release(), { once: true }));
          }).catch(() => { rotateDraftTabSession(); resolve(); });
        };
        claim();
      });
    } else if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel('sunshine-draft-tab-claims'), instance = uuid();
      let occupied = false;
      channel.onmessage = ({ data }) => {
        if (data?.kind === 'probe' && data.id === draftTabSession() && data.instance !== instance)
          channel.postMessage({ kind: 'occupied', to: data.instance });
        if (data?.kind === 'occupied' && data.to === instance) occupied = true;
      };
      channel.postMessage({ kind: 'probe', id: draftTabSession(), instance });
      await new Promise<void>((resolve) => window.setTimeout(resolve, 100));
      if (occupied) { clearTabFallbacks(); rotateDraftTabSession(); draftTabSession(); }
      window.addEventListener('pagehide', () => channel.close(), { once: true });
    } else {
      // Browsers without either coordination primitive start a fresh document session.
      clearTabFallbacks(); rotateDraftTabSession(); draftTabSession();
    }
  })();
  return initialization;
}

export function draftTabSession(): string | null {
  try {
    let id = sessionStorage.getItem(SESSION);
    if (!id) {
      id = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      sessionStorage.setItem(SESSION, id);
    }
    return id;
  } catch { return null; }
}

export function markAuthDraftHandoff(): void {
  const id = draftTabSession();
  try { if (id) sessionStorage.setItem(HANDOFF, id); } catch { /* require explicit proof on read */ }
}
export function canClaimAnonymousDraft(sessionId: string | undefined): boolean {
  try { return Boolean(sessionId && sessionId === draftTabSession() && sessionStorage.getItem(HANDOFF) === sessionId); }
  catch { return false; }
}
export function clearAuthDraftHandoff(): void {
  try { sessionStorage.removeItem(HANDOFF); } catch { /* best effort */ }
}
export function rotateDraftTabSession(): void {
  try { sessionStorage.removeItem(SESSION); } catch { /* best effort */ }
  clearAuthDraftHandoff();
}
