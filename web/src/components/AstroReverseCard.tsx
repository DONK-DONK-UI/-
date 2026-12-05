/**
 * 结果页互动卡：「觉得这支香不太像平时的自己？听听星盘与五行怎么说」
 * 结合用户生日（星座 + 五行气场）与当前作品香调，给出克制温暖的反向心理安抚解读。
 */
import { useState } from 'react';
import { ChevronDown, ChevronUp, Sparkles } from 'lucide-react';

import { buildReverseReading } from '../lib/astro-wuxing';
import { BirthdaySourcePicker, useAstroBirthday } from './AstroBirthday';

interface AstroReverseCardProps {
  scentName?: string;
  scentSignals: string[];
}

export function AstroReverseCard({ scentName, scentSignals }: AstroReverseCardProps) {
  const [open, setOpen] = useState(false);
  const astro = useAstroBirthday();
  const reading = astro.birthday ? buildReverseReading(astro.birthday, scentSignals, scentName) : null;
  const forOther = astro.source === 'other';

  return (
    <section className="astro-reverse-wrap" aria-label="星盘与五行反向解读">
      <button
        type="button"
        className={`astro-reverse-trigger ${open ? 'is-open' : ''}`}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span className="astro-reverse-trigger__left">
          <Sparkles size={15} className="astro-reverse-trigger__icon" />
          <span>觉得这支香不太像平时的自己？听听星盘与五行怎么说</span>
        </span>
        {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </button>

      {open && (
        <div className="astro-reverse-card">
          {!reading ? (
            <div className="astro-reverse-card__setup">
              <p className="astro-reverse-card__eyebrow">ASTRO &amp; WUXING · 补气场解读</p>
              <h3>{forOther ? '选一下 TA 的生日，看看这支香合不合适' : '用你的生日，听听气场的另一面'}</h3>
              <p className="astro-reverse-card__hint">
                仅用于推算星座与五行的意象解读，不参与调香，也不涉及命理预测。
              </p>
              <div className="astro-reverse-card__picker">
                <BirthdaySourcePicker astro={astro} />
              </div>
            </div>
          ) : (
            <div className="astro-reverse-card__body">
              <div className="astro-reverse-card__top">
                <span className="astro-reverse-card__seal">{reading.elementBadge}</span>
                <span className="astro-reverse-card__dir">补位香向：{reading.scentDirection}</span>
              </div>
              {forOther && <p className="astro-panel__for">为别人看 · 按 TA 的生日</p>}
              <h3 className="astro-reverse-card__headline">{reading.headline}</h3>
              <p className="astro-reverse-card__text">{reading.body}</p>

              <div className="astro-reverse-card__foot">
                <BirthdaySourcePicker astro={astro} up />
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
