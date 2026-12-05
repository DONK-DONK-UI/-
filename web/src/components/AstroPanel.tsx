/**
 * 星盘与五行 —— 作品页里独立的一块。
 *
 *   AstroTeaser：摘要栏里的入口卡（一眼能看到，点开去「星盘」分页）
 *   AstroPanel ：完整解读（星盘 / 五行 / 这支香和你 / 什么时候用）
 *   useAstroBirthday：生日在本机记住；登录后可以存进星盘档案（+15 成长值）
 *
 * 只是换个角度看的意象解读，生日不参与调香。
 */
import { useState } from 'react';
import { ArrowRight, Check, Loader2, Sparkles } from 'lucide-react';

import { useAuth, type UserProfile } from '../lib/auth';
import { buildReverseReading, parseAstroWuxing, type ReverseReading } from '../lib/astro-wuxing';

const LS_KEY = 'sunshine-astro-birthday';
const ELEMENTS = ['木', '火', '土', '金', '水'] as const;

export function useAstroBirthday() {
  const { user, setUser } = useAuth();
  const [local, setLocal] = useState<string>(() => {
    try { return localStorage.getItem(LS_KEY) || ''; } catch { return ''; }
  });
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const birthday = local || user?.birthday || '';

  const change = (v: string) => {
    setLocal(v); setNotice('');
    try { if (v) localStorage.setItem(LS_KEY, v); else localStorage.removeItem(LS_KEY); } catch { /* 私密模式 */ }
  };

  const canSave = Boolean(user && local && local !== user.birthday && parseAstroWuxing(local));
  const save = async () => {
    if (!canSave) return;
    setSaving(true); setNotice('');
    try {
      const r = await fetch('/api/me/profile', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ birthday: local }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.user) { setUser(d.user as UserProfile); setNotice('已存进你的星盘档案（+15 成长值）'); }
      else setNotice(d.error || '没存上，稍后再试');
    } catch { setNotice('网络不太稳，稍后再试'); } finally { setSaving(false); }
  };

  return { birthday, change, canSave, save, saving, notice };
}

/** 小星盘：12 宫刻度 + 五行五点，中心是星座符号 */
function Wheel({ symbol, element, size = 120 }: { symbol?: string; element?: string; size?: number }) {
  return (
    <svg className="astro-wheel" viewBox="0 0 120 120" width={size} height={size} aria-hidden="true">
      <circle cx="60" cy="60" r="56" className="astro-wheel__outer" />
      <circle cx="60" cy="60" r="42" className="astro-wheel__inner" />
      {Array.from({ length: 12 }, (_, i) => (
        <line key={i} x1="60" y1="4" x2="60" y2="12" transform={`rotate(${i * 30} 60 60)`} className="astro-wheel__tick" />
      ))}
      {ELEMENTS.map((el, i) => {
        const a = (Math.PI * 2 * i) / 5 - Math.PI / 2;
        const x = 60 + Math.cos(a) * 42; const y = 60 + Math.sin(a) * 42;
        const on = el === element;
        return (
          <g key={el}>
            <circle cx={x} cy={y} r={on ? 7.5 : 5.5} className={`astro-wheel__el ${on ? 'is-on' : ''}`} />
            <text x={x} y={y + 3} textAnchor="middle" className="astro-wheel__el-t">{el}</text>
          </g>
        );
      })}
      <polygon
        points={ELEMENTS.map((_, i) => { const a = (Math.PI * 2 * i) / 5 - Math.PI / 2; return `${60 + Math.cos(a) * 42},${60 + Math.sin(a) * 42}`; }).join(' ')}
        className="astro-wheel__star"
      />
      <text x="60" y="68" textAnchor="middle" className="astro-wheel__sym">{symbol ?? '✦'}</text>
    </svg>
  );
}

export function AstroTeaser({ reading, onOpen }: { reading: ReverseReading | null; onOpen: () => void }) {
  return (
    <button type="button" className="astro-teaser" onClick={onOpen}>
      <Wheel symbol={reading?.zodiacSymbol} element={reading?.element} size={58} />
      <span className="astro-teaser__copy">
        <small>星盘 · 五行</small>
        <strong>{reading ? reading.headline : '这支香，从星盘和五行看是什么样？'}</strong>
        <em>{reading ? `${reading.zodiacName} · 偏「${reading.element}」` : '填一下生日就能看'}</em>
      </span>
      <ArrowRight size={16} className="astro-teaser__go" aria-hidden="true" />
    </button>
  );
}

export function AstroPanel({
  scentName, scentSignals, astro,
}: {
  scentName?: string;
  scentSignals: string[];
  astro: ReturnType<typeof useAstroBirthday>;
}) {
  const reading = astro.birthday ? buildReverseReading(astro.birthday, scentSignals, scentName) : null;
  const today = new Date().toISOString().slice(0, 10);

  if (!reading) {
    return (
      <section className="astro-panel astro-panel--setup" aria-label="星盘与五行">
        <Wheel size={132} />
        <span className="astro-panel__en">ASTRO · WUXING</span>
        <h3>填上生日，听听星盘和五行怎么读这支香</h3>
        <p className="astro-panel__hint">只用来推算星座和五行，不参与调香。</p>
        <input
          type="date" className="astro-panel__date" value={astro.birthday} max={today}
          onChange={(e) => astro.change(e.target.value)} aria-label="出生日期"
        />
      </section>
    );
  }

  return (
    <section className="astro-panel" aria-label="星盘与五行">
      <div className="astro-panel__head">
        <Wheel symbol={reading.zodiacSymbol} element={reading.element} size={112} />
        <div>
          <span className="astro-panel__en">ASTRO · WUXING</span>
          <h3>{reading.headline}</h3>
          <div className="astro-panel__chips">
            <span>{reading.elementBadge}</span>
            {reading.scentElement && <span>这支香偏「{reading.scentElement}」</span>}
            <span>补位香向 · {reading.scentDirection}</span>
          </div>
        </div>
      </div>
      <dl className="astro-panel__rows">
        <div><dt>星盘</dt><dd>{reading.zodiacLine}</dd></div>
        <div><dt>五行</dt><dd>{reading.elementLine}</dd></div>
        <div><dt>这支香</dt><dd>{reading.relationLine}</dd></div>
      </dl>
      <p className="astro-panel__tip"><Sparkles size={13} aria-hidden="true" /> {reading.tip}</p>
      <div className="astro-panel__foot">
        <label>
          <span>生日</span>
          <input type="date" value={astro.birthday} max={today} onChange={(e) => astro.change(e.target.value)} />
        </label>
        {astro.canSave && (
          <button type="button" className="astro-panel__save" disabled={astro.saving} onClick={() => void astro.save()}>
            {astro.saving ? <Loader2 size={13} className="spin" /> : <Check size={13} />} 存进星盘档案
          </button>
        )}
      </div>
      {astro.notice && <p className="astro-panel__saved">{astro.notice}</p>}
    </section>
  );
}
