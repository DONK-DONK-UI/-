/**
 * V2 报告组件：编号衬线章节 + 六组雷达 + 24 维档位条 + 逐维证据 + 修正面板。
 *
 * 融合两版之所长：
 *   - 仓库版：暖白/深咖/香槟金令牌、诗意描述、术语点开解释、不展示代码与分数
 *   - 重构版：编号章节结构、逐维依据、可修正、版本可追溯
 * 页面上只出现中文词和「轻 / 适中 / 强」；档位高度只用于画图。
 */
import { useState, type ReactNode } from 'react';
import { X } from 'lucide-react';

import {
  BAND_CN, BAND_LEVEL, DIM_CN, GROUPS, ORIGIN_CN, bandOf, groupLevels, originOf, sourceLabel,
  type Band, type Dimension, type Evidence, type Feeling24D,
} from '../../lib/dimensions';
import { glossOf } from '../../lib/feeling-glossary';

export function SsSection({
  no, title, en, aside, children, id,
}: { no: string; title: string; en?: string; aside?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section className="ss-section" id={id} aria-labelledby={id ? `${id}-t` : undefined}>
      <header className="ss-section__head">
        <span className="ss-section__no" aria-hidden="true">{no}</span>
        <div className="ss-section__titles">
          {en && <span className="ss-section__en">{en}</span>}
          <h2 id={id ? `${id}-t` : undefined}>{title}</h2>
        </div>
        {aside && <div className="ss-section__aside">{aside}</div>}
      </header>
      <div className="ss-section__body">{children}</div>
    </section>
  );
}

/** 待产品确认的规则，统一用这个标记，避免被误读成已上线规则。 */
export function PendingBadge({ children = '演示规则 · 待产品确认' }: { children?: ReactNode }) {
  return <span className="ss-pending">{children}</span>;
}

export function FeelingRadar({ feeling, summary, compare, size = 220, label = '六组感觉强度' }: {
  feeling?: Feeling24D | null;
  summary?: ReturnType<typeof groupLevels>;
  /** 第二层（如：共同配方里的另一位参与者、修正前），虚线显示 */
  compare?: Feeling24D | null;
  size?: number;
  label?: string;
}) {
  const levels = summary ?? groupLevels(feeling);
  const cmp = compare ? groupLevels(compare) : null;
  const c = size / 2;
  const compact = size <= 120;
  const r = size / 2 - (compact ? 7 : 32);
  // 统一显示刻度。轻档约占 28%，中档约占 60%，强档到外圈；不改变原始画像。
  const radius = (l: (typeof levels)[number]) => {
    if (!l.known) return 0.04;
    const t = Math.max(0, Math.min(1, (l.value - 0.25) / 0.75));
    return 0.28 + 0.72 * t * t * (3 - 2 * t);
  };
  const pt = (i: number, v: number) => {
    const a = (Math.PI * 2 * i) / levels.length - Math.PI / 2;
    return [c + Math.cos(a) * r * v, c + Math.sin(a) * r * v] as const;
  };
  const poly = (vals: number[]) => vals.map((v, i) => pt(i, Math.max(0.04, v)).join(',')).join(' ');
  return (
    <figure className="ss-radar" aria-label={label}>
      <svg viewBox={`0 0 ${size} ${size}`} width="100%" role="img" aria-hidden="true">
        {[0.33, 0.66, 1].map((k) => (
          <polygon key={k} points={poly(levels.map(() => k))} className="ss-radar__ring" />
        ))}
        {levels.map((_, i) => {
          const [x, y] = pt(i, 1);
          return <line key={i} x1={c} y1={c} x2={x} y2={y} className="ss-radar__axis" />;
        })}
        {cmp && <polygon points={poly(cmp.map(radius))} className="ss-radar__cmp" />}
        <polygon points={poly(levels.map(radius))} className="ss-radar__area" />
        {levels.map((l, i) => {
          if (!l.known) return null;
          const [x, y] = pt(i, radius(l));
          return <circle key={l.label} cx={x} cy={y} r={2.6} className="ss-radar__dot" />;
        })}
        {levels.map((l, i) => {
          if (compact) return null;
          const [x, y] = pt(i, 1 + 17 / r);
          return (
            <text key={l.label} x={x} y={y} textAnchor="middle" dominantBaseline="middle"
              className={`ss-radar__label ${l.known ? '' : 'is-empty'}`}>{l.label}</text>
          );
        })}
      </svg>
      <figcaption className="sr-only">
        {levels.map((l) => `${l.label}${l.known ? '' : '（未读到）'}`).join('，')}
      </figcaption>
    </figure>
  );
}

/** 三段档位条：轻 / 适中 / 强，未读到为空。 */
export function BandMeter({ band }: { band: Band }) {
  const filled = band === 'HIGH' ? 3 : band === 'MEDIUM' ? 2 : band === 'LOW' ? 1 : 0;
  return (
    <span className={`ss-meter ss-meter--${band.toLowerCase()}`} aria-label={BAND_CN[band]}>
      {[1, 2, 3].map((i) => <i key={i} className={i <= filled ? 'is-on' : ''} />)}
    </span>
  );
}

/**
 * 24 维按六组展开。
 * onPick 存在时每一行可点，用于修正；否则点开看术语解释。
 */
export function GroupBands({
  feeling, origins, onPick, changed, compact,
}: {
  feeling: Feeling24D | null | undefined;
  origins?: Record<string, string> | null;
  onPick?: (d: Dimension) => void;
  changed?: Partial<Record<string, Band>>;
  compact?: boolean;
}) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className={`ss-groups ${compact ? 'is-compact' : ''}`}>
      {GROUPS.map((g) => (
        <div key={g.label} className="ss-group">
          <div className="ss-group__head">
            <strong>{g.label}</strong>
            <span>{g.en}</span>
          </div>
          <ul>
            {g.dims.map((d) => {
              const band = (changed?.[d] as Band | undefined) ?? bandOf(feeling, d);
              const origin = changed?.[d] ? 'USER_OVERRIDE' : originOf(origins, d);
              const word = DIM_CN[d];
              return (
                <li key={d}>
                  <button
                    type="button"
                    className={`ss-dim ${band === 'UNKNOWN' ? 'is-unknown' : ''} ${changed?.[d] ? 'is-changed' : ''}`}
                    onClick={() => (onPick ? onPick(d) : setOpen(open === d ? null : d))}
                    aria-expanded={onPick ? undefined : open === d}
                    aria-label={`${word}：${BAND_CN[band]}${origins || changed ? `，${ORIGIN_CN[origin]}` : ''}${onPick ? '，点击修正' : '，点击看解释'}`}
                  >
                    <span className="ss-dim__word">{word}</span>
                    {(origins || changed) && origin !== 'MODEL_INFERRED' && origin !== 'UNKNOWN' && (
                      <em className={`ss-origin ss-origin--${origin.toLowerCase()}`}>
                        {origin === 'USER_OVERRIDE' ? '已修正' : '你设定'}
                      </em>
                    )}
                    <BandMeter band={band} />
                    <span className="ss-dim__band">{BAND_CN[band]}</span>
                  </button>
                  {!onPick && open === d && <p className="ss-dim__gloss">{glossOf(word)}</p>}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** 修正面板：选「强 / 适中 / 轻 / 不要这个方向」，或撤销修正。 */
export function CorrectionSheet({
  dim, current, original, onSet, onReset, onClose,
}: {
  dim: Dimension;
  current: Band;
  original: Band;
  onSet: (b: Band) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const word = DIM_CN[dim];
  const choices: Array<{ band: Band; label: string; hint: string }> = [
    { band: 'HIGH', label: '更强一些', hint: `让「${word}」成为明显的特点` },
    { band: 'MEDIUM', label: '适中', hint: '有，但不抢戏' },
    { band: 'LOW', label: '轻一点 / 不要', hint: '这个方向收得很轻' },
  ];
  return (
    <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label={`修正「${word}」`} onClick={onClose}>
      <div className="sheet ss-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet__handle" aria-hidden="true" />
        <div className="ss-sheet__head">
          <div>
            <span className="ss-section__en">CORRECTION</span>
            <h3>「{word}」不太对？</h3>
          </div>
          <button type="button" className="picker__close" onClick={onClose} aria-label="关闭"><X size={18} /></button>
        </div>
        <p className="ss-sheet__gloss">{glossOf(word)}</p>
        <p className="ss-sheet__now">
          SUNSHINE 读到的是：<strong>{BAND_CN[original]}</strong>
          {current !== original && <> · 你改成了 <strong>{BAND_CN[current]}</strong></>}
        </p>
        <div className="ss-sheet__choices">
          {choices.map((c) => (
            <button
              key={c.band}
              type="button"
              className={`ss-choice ${current === c.band ? 'is-on' : ''}`}
              onClick={() => onSet(c.band)}
              aria-pressed={current === c.band}
            >
              <BandMeter band={c.band} />
              <span><strong>{c.label}</strong><small>{c.hint}</small></span>
            </button>
          ))}
        </div>
        {current !== original && (
          <button type="button" className="app-btn app-btn--ghost app-btn--block" onClick={onReset}>
            恢复 SUNSHINE 读到的
          </button>
        )}
        <p className="ss-sheet__note">修正只影响这一支的创作方向，会在作品里标为「你修正过」。</p>
      </div>
    </div>
  );
}

/** 逐维依据：每条写清楚来自哪份内容、读到了什么、为什么对应这个感觉。 */
export function EvidenceList({
  evidence, sources, limit = 8,
}: {
  evidence: Evidence[];
  sources?: Array<{ sourceId: string; kind: string; name?: string }>;
  limit?: number;
}) {
  const [all, setAll] = useState(false);
  const usable = evidence.filter((e) => e.observation && DIM_CN[e.dimension as Dimension]);
  if (!usable.length) return null;
  const shown = all ? usable : usable.slice(0, limit);
  return (
    <div className="ss-evidence">
      <ol>
        {shown.map((e, i) => (
          <li key={`${e.dimension}-${e.sourceId}-${i}`}>
            <div className="ss-evidence__top">
              <strong>{DIM_CN[e.dimension as Dimension]}</strong>
              <BandMeter band={bandOf({ x: e.band as Band }, 'x')} />
              <span className="ss-evidence__src">{sourceLabel(e.sourceId, sources)}</span>
            </div>
            <p className="ss-evidence__obs">
              {e.evidenceType === 'TEXT_EXCERPT' ? `“${e.observation}”` : e.observation}
            </p>
            {e.translationRationale && <p className="ss-evidence__why">{e.translationRationale}</p>}
          </li>
        ))}
      </ol>
      {usable.length > limit && (
        <button type="button" className="work-explain" onClick={() => setAll((v) => !v)} aria-expanded={all}>
          {all ? '收起' : `展开全部 ${usable.length} 条依据`}
        </button>
      )}
    </div>
  );
}

/** 档位强度只给画图；这里导出给需要「相对高度」的地方复用。 */
export { BAND_LEVEL };
