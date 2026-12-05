/**
 * 主题日期选择器：替代浏览器自带的 <input type="date"> 日历弹窗。
 *
 * 暗夜墨绿 + 香槟金；年 / 月 / 日三层可以直接跳（选生日不用一个月一个月往回翻）。
 * 电脑端是贴着输入框的小浮层，手机端变成底部抽屉。
 * 浮层挂在 body 上（portal），不会被卡片的 overflow / 毛玻璃裁掉。
 * 值的格式与原生控件一致：'YYYY-MM-DD'，空字符串表示未选。
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react';

type View = 'day' | 'month' | 'year';

const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
const pad = (n: number) => String(n).padStart(2, '0');
const toStr = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const parse = (s?: string) => {
  const m = s?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? { y: +m[1], m: +m[2] - 1, d: +m[3] } : null;
};
const todayStr = () => { const t = new Date(); return toStr(t.getFullYear(), t.getMonth(), t.getDate()); };

export function formatDateCN(s?: string) {
  const p = parse(s);
  return p ? `${p.y} 年 ${p.m + 1} 月 ${p.d} 日` : '';
}

export function DatePicker({
  value, onChange, min = '1920-01-01', max, placeholder = '选择日期', ariaLabel = '选择日期',
  block = false, align = 'left', up = false, startYear = 1998, startView, className = '', clearable = false,
}: {
  value: string;
  onChange: (v: string) => void;
  min?: string;
  max?: string;
  placeholder?: string;
  ariaLabel?: string;
  /** 撑满父容器宽度 */
  block?: boolean;
  /** 浮层对齐（电脑端） */
  align?: 'left' | 'right';
  /** 浮层往上弹（靠近页面底部时） */
  up?: boolean;
  /** 没有值时，日历先停在哪一年 */
  startYear?: number;
  /** 没有值时先打开哪一层；选生日时从「年」开始更快 */
  startView?: View;
  className?: string;
  clearable?: boolean;
}) {
  const maxStr = max ?? todayStr();
  const lo = parse(min)!; const hi = parse(maxStr)!;
  const cur = parse(value);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>('day');
  const [y, setY] = useState(cur?.y ?? Math.min(startYear, hi.y));
  const [m, setM] = useState(cur?.m ?? 0);
  const popId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const yearsRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<CSSProperties>({ visibility: 'hidden' });

  const openPicker = () => {
    const c = parse(value);
    setY(c?.y ?? Math.min(startYear, hi.y)); setM(c?.m ?? (startView === 'year' ? 0 : hi.m));
    setView(c ? 'day' : (startView ?? 'day'));
    setOpen(true);
  };
  const close = () => setOpen(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open]);

  // 电脑端：贴着触发按钮放；下方放不下就往上翻
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      if (window.innerWidth <= 560) { setPos({}); return; }
      const t = rootRef.current?.getBoundingClientRect(); const pop = popRef.current;
      if (!t || !pop) return;
      const w = pop.offsetWidth; const h = pop.offsetHeight; const gap = 8;
      const below = window.innerHeight - t.bottom - gap; const above = t.top - gap;
      const goUp = (up && above > h) || (below < h && above > below);
      let left = align === 'right' ? t.right - w : t.left;
      left = Math.max(12, Math.min(left, window.innerWidth - w - 12));
      const top = goUp ? Math.max(12, t.top - gap - h) : Math.min(t.bottom + gap, window.innerHeight - h - 12);
      setPos({ top, left });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); };
  }, [open, view, y, m, align, up]);

  // 年份列表打开时，滚到当前年
  useLayoutEffect(() => {
    if (open && view === 'year') yearsRef.current?.querySelector<HTMLElement>('.is-on')?.scrollIntoView({ block: 'center' });
  }, [open, view]);

  const ym = y * 12 + m;
  const canPrev = view === 'day' ? ym > lo.y * 12 + lo.m : view === 'month' ? y > lo.y : false;
  const canNext = view === 'day' ? ym < hi.y * 12 + hi.m : view === 'month' ? y < hi.y : false;
  const step = (dir: 1 | -1) => {
    if (view === 'day') { const n = ym + dir; setY(Math.floor(n / 12)); setM(((n % 12) + 12) % 12); }
    else if (view === 'month') setY(y + dir);
  };

  const pick = (d: number) => { onChange(toStr(y, m, d)); close(); };
  const inRange = (s: string) => s >= toStr(lo.y, lo.m, lo.d) && s <= maxStr;

  const first = new Date(y, m, 1).getDay();
  const days = new Date(y, m + 1, 0).getDate();
  const cells: Array<number | null> = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const today = todayStr();

  const years: number[] = []; for (let v = hi.y; v >= lo.y; v--) years.push(v);

  return (
    <div ref={rootRef} className={`dp ${block ? 'dp--block' : ''} ${align === 'right' ? 'dp--right' : ''} ${up ? 'dp--up' : ''} ${open ? 'is-open' : ''} ${className}`}>
      <button
        type="button" className={`dp__trigger ${value ? '' : 'is-empty'}`}
        aria-label={ariaLabel} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? popId : undefined}
        onClick={() => (open ? close() : openPicker())}
      >
        <CalendarDays size={16} aria-hidden="true" />
        <span>{value ? formatDateCN(value) : placeholder}</span>
        {clearable && value && (
          <i className="dp__clear" role="button" aria-label="清除日期" onClick={(e) => { e.stopPropagation(); onChange(''); }}><X size={13} /></i>
        )}
      </button>

      {open && createPortal(
        <div className="dp-layer">
          <div className="dp__scrim" onClick={close} aria-hidden="true" />
          <div className="dp__pop" id={popId} role="dialog" aria-label={ariaLabel} ref={popRef} style={pos}>
            <div className="dp__head">
              {view !== 'year' && (
                <button type="button" className="dp__nav" onClick={() => step(-1)} disabled={!canPrev} aria-label={view === 'day' ? '上个月' : '上一年'}>
                  <ChevronLeft size={16} />
                </button>
              )}
              <div className="dp__title">
                <button type="button" className={view === 'year' ? 'is-on' : ''} onClick={() => setView(view === 'year' ? 'day' : 'year')}>{y} 年</button>
                {view !== 'year' && (
                  <button type="button" className={view === 'month' ? 'is-on' : ''} onClick={() => setView(view === 'month' ? 'day' : 'month')}>{m + 1} 月</button>
                )}
              </div>
              {view !== 'year' && (
                <button type="button" className="dp__nav" onClick={() => step(1)} disabled={!canNext} aria-label={view === 'day' ? '下个月' : '下一年'}>
                  <ChevronRight size={16} />
                </button>
              )}
            </div>

            {view === 'day' && (
              <>
                <div className="dp__week" aria-hidden="true">{WEEK.map((w) => <span key={w}>{w}</span>)}</div>
                <div className="dp__days" role="grid">
                  {cells.map((d, i) => {
                    if (d == null) return <span key={`x${i}`} className="dp__day is-out" />;
                    const s = toStr(y, m, d);
                    return (
                      <button
                        key={s} type="button" role="gridcell"
                        className={`dp__day ${s === value ? 'is-on' : ''} ${s === today ? 'is-today' : ''}`}
                        disabled={!inRange(s)} aria-selected={s === value} aria-label={formatDateCN(s)}
                        onClick={() => pick(d)}
                      >{d}</button>
                    );
                  })}
                </div>
              </>
            )}

            {view === 'month' && (
              <div className="dp__grid">
                {Array.from({ length: 12 }, (_, i) => {
                  const off = y * 12 + i < lo.y * 12 + lo.m || y * 12 + i > hi.y * 12 + hi.m;
                  return (
                    <button key={i} type="button" className={i === m ? 'is-on' : ''} disabled={off} onClick={() => { setM(i); setView('day'); }}>
                      {i + 1} 月
                    </button>
                  );
                })}
              </div>
            )}

            {view === 'year' && (
              <div className="dp__grid dp__grid--years" ref={yearsRef}>
                {years.map((v) => (
                  <button key={v} type="button" className={v === y ? 'is-on' : ''} onClick={() => { setY(v); if (v === hi.y && m > hi.m) setM(hi.m); if (v === lo.y && m < lo.m) setM(lo.m); setView('month'); }}>
                    {v}
                  </button>
                ))}
              </div>
            )}

            <div className="dp__foot">
              <span>{view === 'year' ? '先选年份' : view === 'month' ? '再选月份' : value ? formatDateCN(value) : '选一天'}</span>
              <span>
                {clearable && value && <button type="button" onClick={() => { onChange(''); close(); }}>清除</button>}
                {' '}
                <button type="button" onClick={close}>完成</button>
              </span>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
