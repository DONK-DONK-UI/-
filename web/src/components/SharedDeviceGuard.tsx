import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../lib/auth';
import { blockDraftWrites, clearMakeDraft, purgeExpiredMakeDraft } from '../lib/make-draft';
import { beginSharedReset, finishSharedReset, onSharedReset, rotateDraftTabSession, sharedDeviceEnabled, sharedResetPending, sharedSessionEnded } from '../lib/shared-device';

const IDLE_MS = 5 * 60 * 1000;

export function SharedDeviceGuard() {
  const { logout } = useAuth();
  const [shared, setShared] = useState(sharedDeviceEnabled);
  const activityAt = useRef(Date.now());
  const clearing = useRef(false);
  const [locked, setLocked] = useState(sharedResetPending);
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState('上次共用设备清理尚未完成，请先安全退出。');

  const end = useCallback(async () => {
    if (clearing.current) return;
    clearing.current = true;
    setLocked(true); setWorking(true);
    setMessage('正在结束全部标签的使用并清理本地创作…');
    blockDraftWrites();
    try {
      const token = beginSharedReset();
      // Always invalidate the server cookie, including when this tab has stale auth state.
      await logout();
      if (!await clearMakeDraft({ allSessions: true })) throw new Error('浏览器未确认清除全部图片和草稿。');
      rotateDraftTabSession();
      finishSharedReset(token);
      window.location.replace('/app/make?shared=1');
    } catch (error) {
      setMessage(`${error instanceof Error ? error.message : '会话清理失败'} 请先安全退出；仍失败时请联系店员清理站点数据。`);
      clearing.current = false; setWorking(false);
    }
  }, [logout]);

  useEffect(() => onSharedReset(() => {
    setShared(true); setLocked(true);
    setMessage('其他标签已结束本次使用。请安全退出后重新开始。');
    blockDraftWrites();
    void clearMakeDraft({ allSessions: true }).then((ok) => {
      if (!ok) setMessage('本地草稿清理未能确认，请联系店员处理。');
      rotateDraftTabSession();
    });
  }), []);

  useEffect(() => {
    if (!locked) return;
    const elements = Array.from(document.getElementById('root')?.children || [])
      .filter((element): element is HTMLElement => element instanceof HTMLElement && !element.classList.contains('shared-session-lock'));
    const previous = elements.map((element) => element.inert);
    elements.forEach((element) => { element.inert = true; });
    document.querySelector<HTMLButtonElement>('.shared-session-lock button')?.focus();
    return () => elements.forEach((element, index) => { element.inert = previous[index]; });
  }, [locked]);

  useEffect(() => {
    const check = () => {
      void purgeExpiredMakeDraft();
      if (sharedSessionEnded()) {
        setLocked(true); blockDraftWrites();
      } else if (shared && !locked && Date.now() - activityAt.current >= IDLE_MS) void end();
    };
    const interval = window.setInterval(check, 15_000);
    const visible = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', visible);
    const record = () => { if (!clearing.current && !locked) activityAt.current = Date.now(); };
    if (shared) for (const name of ['pointerdown', 'keydown', 'touchstart', 'wheel'] as const) window.addEventListener(name, record, { passive: true });
    return () => {
      window.clearInterval(interval); document.removeEventListener('visibilitychange', visible);
      for (const name of ['pointerdown', 'keydown', 'touchstart', 'wheel'] as const) window.removeEventListener(name, record);
    };
  }, [shared, locked, end]);

  if (!shared) return null;
  return <>
    {!locked && <button type="button" className="shared-session-end" onClick={() => void end()}>结束本次使用</button>}
    {locked && <div className="shared-session-lock" role="alertdialog" aria-modal="true" aria-label="共用设备会话清理">
      <div className="shared-session-lock__panel">
        <h2>本次使用已结束</h2>
        <p>{message}</p>
        <button type="button" className="app-btn app-btn--primary" onClick={() => void end()} disabled={working}>安全退出并重新开始</button>
      </div>
    </div>}
  </>;
}
