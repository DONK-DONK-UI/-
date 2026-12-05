/**
 * 结果页互动卡：「觉得这支香不太像平时的自己？听听星盘与五行怎么说」
 * 结合用户生日（星座 + 五行气场）与当前作品香调，给出克制温暖的反向心理安抚解读。
 */
import { useState } from 'react';
import { Check, ChevronDown, ChevronUp, Loader2, Sparkles } from 'lucide-react';

import { useAuth, type UserProfile } from '../lib/auth';
import { buildReverseReading } from '../lib/astro-wuxing';

interface AstroReverseCardProps {
  scentName?: string;
  scentSignals: string[];
}

export function AstroReverseCard({ scentName, scentSignals }: AstroReverseCardProps) {
  const { user, setUser } = useAuth();
  const [open, setOpen] = useState(false);
  const [localBirthday, setLocalBirthday] = useState(user?.birthday ?? '');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');

  const activeBirthday = localBirthday || user?.birthday || '';
  const reading = activeBirthday
    ? buildReverseReading(activeBirthday, scentSignals, scentName)
    : null;

  const syncBirthday = async () => {
    if (!user || !localBirthday) return;
    setSaving(true);
    setSavedNotice('');
    try {
      const r = await fetch('/api/me/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ birthday: localBirthday }),
      });
      const d = await r.json();
      if (r.ok && d.user) {
        setUser(d.user as UserProfile);
        setSavedNotice('已同步到你的星盘档案（+15 成长值）');
      }
    } catch {
      // 忽略网络瞬断，不影响当前解读展示
    } finally {
      setSaving(false);
    }
  };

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
              <h3>填一下你的出生日期，马上听听气场的另一面</h3>
              <p className="astro-reverse-card__hint">
                仅用于推算星座与五行的意象解读，不参与调香，也不涉及命理预测。
              </p>
              <div className="astro-reverse-card__picker">
                <input
                  type="date"
                  value={localBirthday}
                  max={new Date().toISOString().slice(0, 10)}
                  onChange={(e) => {
                    setLocalBirthday(e.target.value);
                    setSavedNotice('');
                  }}
                  aria-label="选择出生日期"
                />
              </div>
            </div>
          ) : (
            <div className="astro-reverse-card__body">
              <div className="astro-reverse-card__top">
                <span className="astro-reverse-card__seal">{reading.elementBadge}</span>
                <span className="astro-reverse-card__dir">补位香向：{reading.scentDirection}</span>
              </div>
              <h3 className="astro-reverse-card__headline">{reading.headline}</h3>
              <p className="astro-reverse-card__text">{reading.body}</p>
              <p className="astro-reverse-card__hint">这是一种换个角度看的意象解读：配方由你写下的内容与照片决定，生日不参与调香。</p>

              <div className="astro-reverse-card__foot">
                <label className="astro-reverse-card__date-inline">
                  <span>生日</span>
                  <input
                    type="date"
                    value={activeBirthday}
                    max={new Date().toISOString().slice(0, 10)}
                    onChange={(e) => {
                      setLocalBirthday(e.target.value);
                      setSavedNotice('');
                    }}
                  />
                </label>

                {user && localBirthday && localBirthday !== user.birthday && (
                  <button
                    type="button"
                    className="astro-reverse-card__save"
                    disabled={saving}
                    onClick={() => void syncBirthday()}
                  >
                    {saving ? <Loader2 size={13} className="spin" /> : <Check size={13} />}
                    保存到星盘档案
                  </button>
                )}
              </div>
              {savedNotice && <p className="astro-reverse-card__saved">{savedNotice}</p>}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
