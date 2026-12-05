/**
 * 星盘用的生日从哪来：
 *   用我的生日 —— 直接导入个人资料里的生日（没登录 / 演示时记在这台设备上）；
 *                 还没填过就在这里选一次，登录状态下会顺手存进个人资料。
 *   为别人看   —— 给朋友、家人选香时手动选 TA 的生日，只用这一次，不进你的资料。
 *
 * 作品页「星盘」分页、结果页和市集档案里的星盘卡共用这一套。
 */
import { useState } from 'react';
import { Gift, Loader2, PencilLine, UserRound } from 'lucide-react';

import { useAuth, type UserProfile } from '../lib/auth';
import { DatePicker, formatDateCN } from './DatePicker';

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
  const { user, setUser } = useAuth();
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

/** 「用我的生日 / 为别人看」切换 + 对应的日期选择 */
export function BirthdaySourcePicker({ astro, align = 'left', up = false }: { astro: AstroBirthday; align?: 'left' | 'right'; up?: boolean }) {
  const [editing, setEditing] = useState(false);
  const mine = astro.source === 'mine';
  const where = astro.fromProfile ? '来自个人资料' : astro.loggedIn ? '' : '记在这台设备上';

  return (
    <div className="astro-src__body">
      <div className="astro-src" role="tablist" aria-label="生日来源">
        <button type="button" role="tab" aria-selected={mine} className={mine ? 'is-on' : ''} onClick={() => astro.setSource('mine')}>
          <UserRound size={13} aria-hidden="true" /> 用我的生日
        </button>
        <button type="button" role="tab" aria-selected={!mine} className={!mine ? 'is-on' : ''} onClick={() => astro.setSource('other')}>
          <Gift size={13} aria-hidden="true" /> 为别人看
        </button>
      </div>

      {mine && astro.myBirthday && !editing && (
        <div className="astro-src__mine">
          <UserRound size={15} aria-hidden="true" />
          <span>{formatDateCN(astro.myBirthday)}</span>
          {where && <small>{where}</small>}
          <button type="button" className="astro-src__edit" onClick={() => setEditing(true)} aria-label="修改我的生日">
            {astro.saving ? <Loader2 size={13} className="spin" /> : <PencilLine size={13} />}
          </button>
        </div>
      )}

      {mine && (!astro.myBirthday || editing) && (
        <>
          <DatePicker
            block align={align} up={up} startView="year"
            value={astro.myBirthday} placeholder="选择你的生日" ariaLabel="我的生日"
            onChange={(v) => { void astro.setMine(v); setEditing(false); }}
          />
          <p className="astro-src__note">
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
          <DatePicker
            block align={align} up={up} startView="year" startYear={1990}
            value={astro.other} placeholder="选择 TA 的生日" ariaLabel="TA 的生日"
            onChange={astro.setOther}
          />
          <p className="astro-src__note">给朋友、家人选香时用：只看这一次，不会存进你的资料。</p>
        </>
      )}

      {astro.notice && <p className="astro-src__note astro-src__notice">{astro.notice}</p>}
    </div>
  );
}
