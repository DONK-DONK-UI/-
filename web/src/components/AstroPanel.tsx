/**
 * 星盘与五行 —— 作品页里独立的一块。
 *
 *   AstroTeaser：摘要栏里的入口卡（一眼能看到，点开去「星盘」分页）
 *   AstroPanel ：完整解读（星盘 / 五行 / 这支香和你 / 什么时候用）
 *   生日来源：用我的生日（导入个人资料）/ 为别人看（手动选），见 AstroBirthday
 *
 * 只是换个角度看的意象解读，生日不参与调香。
 */
import { ArrowRight, Sparkles } from 'lucide-react';

import { buildReverseReading, type ReverseReading } from '../lib/astro-wuxing';
import { BirthdaySourcePicker, useAstroBirthday, type AstroBirthday } from './AstroBirthday';

export { useAstroBirthday };

const ELEMENTS = ['木', '火', '土', '金', '水'] as const;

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
  astro: AstroBirthday;
}) {
  const reading = astro.birthday ? buildReverseReading(astro.birthday, scentSignals, scentName) : null;
  const forOther = astro.source === 'other';

  if (!reading) {
    return (
      <section className="astro-panel astro-panel--setup" aria-label="星盘与五行">
        <Wheel size={132} />
        <span className="astro-panel__en">ASTRO · WUXING</span>
        <h3>{forOther ? '选一下 TA 的生日，看看这支香合不合适' : '听听星盘和五行怎么读这支香'}</h3>
        <p className="astro-panel__hint">只用来推算星座和五行，不参与调香。</p>
        <BirthdaySourcePicker astro={astro} />
      </section>
    );
  }

  return (
    <section className="astro-panel" aria-label="星盘与五行">
      <div className="astro-panel__head">
        <Wheel symbol={reading.zodiacSymbol} element={reading.element} size={112} />
        <div>
          <span className="astro-panel__en">ASTRO · WUXING</span>
          {forOther && <p className="astro-panel__for">为别人看 · 按 TA 的生日</p>}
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
        <BirthdaySourcePicker astro={astro} up />
      </div>
    </section>
  );
}
