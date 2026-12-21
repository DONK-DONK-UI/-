/**
 * 星盘用的生日从哪来：
 *   用我的生日 —— 直接导入个人资料里的生日（没登录 / 演示时记在这台设备上）；
 *                 还没填过就在这里选一次，登录状态下会顺手存进个人资料（+15 成长值）。
 *   为别人看   —— 给朋友、家人选香时手动选 TA 的生日，只用这一次，不进你的资料。
 *
 * 作品页「星盘」分页、结果页和市集档案里的星盘卡共用这一套。
 */
import { useState, type CSSProperties } from 'react';
import { CalendarDays, Gift, Loader2, PencilLine, UserRound } from 'lucide-react';

import { useAuth, type UserProfile } from '../lib/auth';
import { BirthdayTripletPicker, formatBirthdayCN } from './BirthdayTripletPicker';

const MY_KEY = 'sunshine-my-birthday';
/** 旧版本把手动填的生日存在这里，当作「我的生日」迁移过来 */
const OLD_KEY = 'sunshine-astro-birthday';
const OTHER_KEY = 'sunshine-astro-other-birthday';

export type BirthdaySource = 'mine' | 'other';

const read = (store: 'local' | 'session', k: string) => {
  try { return (store === 'local' ? localStorage : sessionStorage).getItem(k) || ''; } catch { return ''; }
};
const write = (store: 'local' | 'session', k: string, v: string) => {
  try { const s = store === 'local' ? localStorage : sessionStorage; if (v) s.setItem(k, v); else s.removeItem(k); } catch { /* 私密模式 */ }
};

export function useAstroBirthday() {
  const { user, setUser, refresh } = useAuth();
  const [localMine, setLocalMine] = useState(() => read('local', MY_KEY) || read('local', OLD_KEY));
  const [other, setOtherState] = useState(() => read('session', OTHER_KEY));
  const [source, setSource] = useState<BirthdaySource>('mine');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  const fromProfile = Boolean(user?.birthday);
  const myBirthday = user?.birthday || localMine;
  const birthday = source === 'mine' ? myBirthday : other;

  const setMine = async (v: string) => {
    setNotice('');
    if (!v) return;
    setLocalMine(v); write('local', MY_KEY, v);
    if (!user || v === user.birthday) return;
    setSaving(true);
    try {
      const r = await fetch('/api/me/profile', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ birthday: v }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.user) {
        setUser(d.user as UserProfile);
        void refresh();
        setNotice(fromProfile ? '个人资料里的生日已更新' : '已存进你的个人资料（+15 成长值）');
      } else setNotice(d.error || '没存进资料，这次先按这个日期看');
    } catch { setNotice('网络不太稳，这次先按这个日期看'); } finally { setSaving(false); }
  };

  const setOther = (v: string) => { setNotice(''); setOtherState(v); write('session', OTHER_KEY, v); };

  return {
    source, setSource: (s: BirthdaySource) => { setNotice(''); setSource(s); },
    birthday, myBirthday, fromProfile, loggedIn: Boolean(user),
    setMine, other, setOther, saving, notice,
  };
}

export type AstroBirthday = ReturnType<typeof useAstroBirthday>;

const tabPillStyle = (active: boolean): CSSProperties => ({
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
  padding: '8px 14px',
  borderRadius: 999,
  fontSize: 13,
  fontWeight: 600,
  cursor: 'pointer',
  transition: 'all 160ms ease',
  border: active
    ? '1px solid rgba(200, 164, 93, 0.72)'
    : '1px solid rgba(31, 68, 50, 0.2)',
  background: active
    ? 'linear-gradient(135deg, rgba(24, 58, 43, 0.94) 0%, rgba(36, 82, 61, 0.92) 100%)'
    : 'rgba(255, 253, 249, 0.78)',
  color: active ? '#FAF6EC' : '#1F4432',
  boxShadow: active ? '0 6px 16px rgba(24, 58, 43, 0.16)' : 'none',
});

const actionPillStyle: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 8,
  width: '100%',
  minHeight: 42,
  padding: '9px 16px',
  borderRadius: 999,
  fontSize: 13.5,
  fontWeight: 600,
  cursor: 'pointer',
  border: '1px solid rgba(200, 164, 93, 0.75)',
  background: 'linear-gradient(135deg, rgba(24, 58, 43, 0.92) 0%, rgba(36, 82, 61, 0.88) 100%)',
  color: '#FAF6EC',
  boxShadow: '0 8px 18px rgba(24, 58, 43, 0.14)',
  backdropFilter: 'blur(8px)',
};

/** 「用我的生日 / 为别人看」切换 + 三列联动年月日选择器 */
export function BirthdaySourcePicker({ astro }: { astro: AstroBirthday; align?: 'left' | 'right'; up?: boolean }) {
  const [editing, setEditing] = useState(false);
  const [draftMine, setDraftMine] = useState(astro.myBirthday || '');
  const [draftOther, setDraftOther] = useState(astro.other || '');
  const mine = astro.source === 'mine';
  const where = astro.fromProfile ? '来自个人资料' : astro.loggedIn ? '' : '记在这台设备上';

  const openEditor = () => {
    setDraftMine(astro.myBirthday || '');
    setDraftOther(astro.other || '');
    setEditing(true);
  };

  return (
    <div className="astro-src__body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div
        className="astro-src"
        role="tablist"
        aria-label="生日来源"
        style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={mine}
          className={mine ? 'is-on' : ''}
          style={tabPillStyle(mine)}
          onClick={() => { astro.setSource('mine'); setEditing(false); }}
        >
          <UserRound size={13} aria-hidden="true" /> 用我的生日
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={!mine}
          className={!mine ? 'is-on' : ''}
          style={tabPillStyle(!mine)}
          onClick={() => { astro.setSource('other'); setEditing(!astro.other); setDraftOther(astro.other || ''); }}
        >
          <Gift size={13} aria-hidden="true" /> 为别人看
        </button>
      </div>

      {mine && astro.myBirthday && !editing && (
        <div
          className="astro-src__mine"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
            padding: '10px 14px',
            borderRadius: 12,
            background: 'rgba(255, 253, 249, 0.85)',
            border: '1px solid rgba(31, 68, 50, 0.14)',
            color: '#1F4432',
            fontSize: 13.5,
          }}
        >
          <UserRound size={15} aria-hidden="true" />
          <strong>{formatBirthdayCN(astro.myBirthday)}</strong>
          {where && <small style={{ color: '#6E685E' }}>{where}</small>}
          <button
            type="button"
            className="astro-src__edit"
            onClick={openEditor}
            aria-label="修改我的生日"
            style={{
              marginLeft: 'auto',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              padding: '4px 10px',
              borderRadius: 999,
              border: '1px solid rgba(31, 68, 50, 0.2)',
              background: '#F6F2EA',
              color: '#1F4432',
              fontSize: 12,
              cursor: 'pointer',
            }}
          >
            {astro.saving ? <Loader2 size={13} className="spin" /> : <PencilLine size={13} />}
            <span>修改</span>
          </button>
        </div>
      )}

      {mine && (!astro.myBirthday || editing) && (
        <>
          {!editing && !astro.myBirthday ? (
            <button type="button" style={actionPillStyle} onClick={openEditor}>
              <CalendarDays size={15} color="#E6C783" />
              <span>选择你的生日</span>
            </button>
          ) : (
            <BirthdayTripletPicker
              value={draftMine}
              onChange={setDraftMine}
              confirmLabel="确认并推算解读"
              busy={astro.saving}
              tone="card"
              onConfirm={(v) => {
                void astro.setMine(v);
                setEditing(false);
              }}
              onCancel={astro.myBirthday ? () => setEditing(false) : undefined}
            />
          )}
          <p className="astro-src__note" style={{ margin: 0, fontSize: 12.5, color: '#5A544A' }}>
            {astro.myBirthday
              ? (astro.loggedIn ? '改完会同步到个人资料。' : '改完会记在这台设备上。')
              : astro.loggedIn
                ? '个人资料里还没有生日。选好后会存进资料（+15 成长值），以后直接导入。'
                : '还没有记过你的生日。选好后记在这台设备上，下次直接用；登录后可以存进个人资料。'}
          </p>
        </>
      )}

      {!mine && (
        <>
          {astro.other && !editing ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                flexWrap: 'wrap',
                padding: '10px 14px',
                borderRadius: 12,
                background: 'rgba(255, 253, 249, 0.85)',
                border: '1px solid rgba(31, 68, 50, 0.14)',
                color: '#1F4432',
                fontSize: 13.5,
              }}
            >
              <Gift size={15} aria-hidden="true" />
              <strong>{formatBirthdayCN(astro.other)}</strong>
              <button
                type="button"
                onClick={() => { setDraftOther(astro.other); setEditing(true); }}
                style={{
                  marginLeft: 'auto',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '4px 10px',
                  borderRadius: 999,
                  border: '1px solid rgba(31, 68, 50, 0.2)',
                  background: '#F6F2EA',
                  color: '#1F4432',
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                <PencilLine size={13} />
                <span>换个日期</span>
              </button>
            </div>
          ) : (
            <BirthdayTripletPicker
              value={draftOther}
              onChange={setDraftOther}
              confirmLabel="确认并查看 TA 的解读"
              tone="card"
              onConfirm={(v) => {
                astro.setOther(v);
                setEditing(false);
              }}
              onCancel={astro.other ? () => setEditing(false) : undefined}
            />
          )}
          <p className="astro-src__note" style={{ margin: 0, fontSize: 12.5, color: '#5A544A' }}>
            给朋友、家人选香时用：只看这一次，不会存进你的资料。
          </p>
        </>
      )}

      {astro.notice && (
        <p className="astro-src__note astro-src__notice" style={{ margin: 0, fontSize: 12.5, color: '#1F4432', fontWeight: 600 }}>
          {astro.notice}
        </p>
      )}
    </div>
  );
}
