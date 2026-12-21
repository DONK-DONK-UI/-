/**
 * 「正在把感觉转换成气味」全屏过场。
 *
 * 点调香、答完问卷时出现：深林绿底、金色星尘、24 个维度点沿一圈依次点亮，
 * 你写下的词从四周飘向中心的瓶子，下方四步依次打勾。
 *
 *   hold = true：最后一步保持进行中（真实调香，等服务端返回后由页面跳走）
 *   hold = false：走完 minMs 后整圈亮起，再调 onDone（演示、问卷）
 */
import { useEffect, useMemo, useState } from 'react';
import { Check } from 'lucide-react';

import { Logo } from '../Logo';
import type { GenMood } from '../../lib/gen-mood';

export interface GenStep { t: string; d: string }

export const MAKE_STEPS: GenStep[] = [
  { t: '正在感受照片里的光线与色调…', d: '捕捉画面明暗、冷暖与空气里的呼吸感' },
  { t: '正在读懂文字里的情绪留白…', d: '识别你写下的细微停顿与心底真正想留住的' },
  { t: '正在推演 24 维气味坐标…', d: '逐一校准冷暖、清透、干湿与木质等 24 个方向' },
  { t: '正在为你锁定最契合的那一支香…', d: '匹配三阶香调结构，并封存调香师执行档案' },
];

export const QUIZ_STEPS: GenStep[] = [
  { t: '收起你的 15 个选择', d: '包括你自己写下的答案' },
  { t: '对齐 24 个感觉方向', d: '每个选择只给真实的方向投票' },
  { t: '找出想放大与想避开的', d: '偏好，不是性格判断' },
  { t: '生成嗅觉 DNA', d: '可以直接带去调香' },
];

const STARS = Array.from({ length: 24 }, (_, i) => {
  // 固定伪随机，避免每次渲染跳动
  const r = (k: number) => ((Math.sin(i * 97.13 + k * 13.7) + 1) / 2);
  return { left: `${(r(1) * 100).toFixed(2)}%`, top: `${(r(2) * 100).toFixed(2)}%`, size: 1 + r(3) * 2.2, delay: `${(r(4) * 4).toFixed(2)}s`, dur: `${(2.4 + r(5) * 3).toFixed(2)}s` };
});

/** 粒子：每种心情一套，位置固定伪随机 */
const PARTICLES = Array.from({ length: 28 }, (_, i) => {
  const r = (k: number) => ((Math.sin(i * 53.7 + k * 7.31) + 1) / 2);
  return { x: r(1) * 100, s: r(2), d: r(3), delay: -r(4) * 12, drift: (r(5) - 0.5) * 2 };
});

/** 每种心情的「圈」长得不一样：花是五瓣、雪是六角、海是波纹、木是年轮…… */
function radiusAt(key: string | undefined, a: number, seed: number): number {
  switch (key) {
    case 'floral': return 88 + 12 * Math.cos(5 * a);
    case 'snow': { const k = Math.PI / 3; const t = ((a % k) + k) % k - Math.PI / 6; return 100 * Math.cos(Math.PI / 6) / Math.cos(t); }
    case 'sea': return 100 + 6 * Math.sin(8 * a + seed * 6);
    case 'wood': return 100 + 5 * Math.sin(3 * a + seed * 6) + 3 * Math.sin(7 * a);
    case 'night': return 100;
    default: return 100;
  }
}

function ringPath(key: string | undefined, seed: number): string {
  const pts = Array.from({ length: 121 }, (_, i) => {
    const a = (Math.PI * 2 * i) / 120 - Math.PI / 2;
    const r = radiusAt(key, a, seed);
    return `${(120 + Math.cos(a) * r).toFixed(2)} ${(120 + Math.sin(a) * r).toFixed(2)}`;
  });
  return `M${pts.join(' L')}`;
}

/** 舞台中间的点缀：每种心情一套小图形 */
function Motif({ k }: { k?: string }) {
  switch (k) {
    case 'rain':
      return <g className="gen-m gen-m--ripple">{[0, 1, 2].map((i) => <circle key={i} cx="120" cy="120" r="28" style={{ animationDelay: `${i * 1.1}s` }} />)}</g>;
    case 'sea':
      return (
        <g className="gen-m gen-m--waves">
          <path d="M-60 176 Q-45 168 -30 176 T0 176 T30 176 T60 176 T90 176 T120 176 T150 176 T180 176 T210 176 T240 176 T270 176 T300 176" />
          <path d="M-60 188 Q-45 181 -30 188 T0 188 T30 188 T60 188 T90 188 T120 188 T150 188 T180 188 T210 188 T240 188 T270 188 T300 188" />
        </g>
      );
    case 'warm':
      return <g className="gen-m gen-m--hearth"><circle cx="120" cy="120" r="52" /><circle cx="120" cy="120" r="34" /></g>;
    case 'floral':
      return <g className="gen-m gen-m--petals">{[0, 1, 2, 3, 4].map((i) => <ellipse key={i} cx="120" cy="84" rx="15" ry="36" transform={`rotate(${i * 72} 120 120)`} />)}</g>;
    case 'snow':
      return (
        <g className="gen-m gen-m--flake">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <g key={i} transform={`rotate(${i * 60} 120 120)`}>
              <line x1="120" y1="120" x2="120" y2="60" />
              <line x1="120" y1="78" x2="110" y2="68" /><line x1="120" y1="78" x2="130" y2="68" />
            </g>
          ))}
        </g>
      );
    case 'night':
      return (
        <g className="gen-m gen-m--night">
          <path d="M196 30 a18 18 0 1 0 14 30 a14 14 0 1 1 -14 -30z" />
          <polyline points="46,70 70,52 98,60 84,86" /><polyline points="150,186 176,170 196,182" />
        </g>
      );
    case 'dusk':
      return <g className="gen-m gen-m--dusk"><path d="M70 158 A50 50 0 0 1 170 158 Z" /><line x1="20" y1="158" x2="220" y2="158" /></g>;
    case 'bright':
      return <g className="gen-m gen-m--rays">{Array.from({ length: 16 }, (_, i) => <line key={i} x1="120" y1="6" x2="120" y2="-8" transform={`rotate(${i * 22.5} 120 120)`} />)}</g>;
    case 'wood':
      return <g className="gen-m gen-m--rings"><ellipse cx="122" cy="118" rx="62" ry="56" /><ellipse cx="118" cy="121" rx="44" ry="40" /><ellipse cx="121" cy="119" rx="26" ry="23" /></g>;
    case 'forest':
      return (
        <g className="gen-m gen-m--leaves">
          {[[-38, 64], [142, 176], [214, 70]].map(([rot, x], i) => (
            <path key={i} d={`M${x} 120 q14 -22 0 -44 q-14 22 0 44 M${x} 120 l0 -44`} transform={`rotate(${rot} 120 120)`} />
          ))}
        </g>
      );
    default:
      return null;
  }
}

function hexRgb(hex: string): string {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}

export function Generating({
  steps = MAKE_STEPS, title = '正在把感觉转换成气味', eyebrow = 'FEELING → MATERIAL → STRUCTURE → FORMULA',
  words = [], minMs = 5200, hold = false, onDone, foot, onHide, mood, completed = false,
}: {
  steps?: GenStep[];
  title?: string;
  eyebrow?: string;
  words?: string[];
  minMs?: number;
  hold?: boolean;
  completed?: boolean;
  onDone?: () => void;
  foot?: string;
  /** hold 时等得较久，可以收起过场、在后台继续 */
  onHide?: () => void;
  /** 这一次的颜色（按你写的内容选）；不传就是默认森林绿 + 金 */
  mood?: GenMood;
}) {
  const [phase, setStep] = useState(0);
  const step = completed ? steps.length : phase;
  const [bloom, setBloom] = useState(false);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const per = minMs / steps.length;
    const last = hold ? steps.length - 1 : steps.length;
    const timers = Array.from({ length: last }, (_, i) => window.setTimeout(() => setStep(i + 1), per * (i + 1)));
    if (hold && onHide) timers.push(window.setTimeout(() => setSlow(true), minMs + 8000));
    if (!hold) {
      timers.push(window.setTimeout(() => setBloom(true), minMs));
      timers.push(window.setTimeout(() => onDone?.(), minMs + 900));
    }
    return () => timers.forEach(clearTimeout);
    // onDone 由调用方保证稳定；这里只在挂载时排一次时间线
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  const seed = mood?.seed ?? 0;
  const shape = mood?.key;
  const dots = useMemo(() => Array.from({ length: 24 }, (_, i) => {
    const a = (Math.PI * 2 * i) / 24 - Math.PI / 2;
    // 夜：点像星座一样散开；其余沿各自的形状排
    const r = shape === 'night' ? 74 + ((Math.sin(i * 12.9898 + seed * 78.2) + 1) / 2) * 36 : radiusAt(shape, a, seed);
    return { x: 120 + Math.cos(a) * r, y: 120 + Math.sin(a) * r, delay: (i * minMs) / 24 };
  }), [minMs, shape, seed]);
  const ring = useMemo(() => ringPath(shape, seed), [shape, seed]);

  const floating = words.slice(0, 6).map((w, i) => {
    const a = (Math.PI * 2 * i) / Math.max(3, Math.min(6, words.length)) - Math.PI / 3;
    return { w, x: Math.cos(a) * 105, y: Math.sin(a) * 100, delay: 220 + i * 620 };
  });

  const moodStyle = mood ? {
    ['--v3-gold' as string]: mood.accent,
    ['--v3-gold-hi' as string]: mood.accentHi,
    ['--gen-accent-rgb' as string]: hexRgb(mood.accent),
    ['--gen-hi-rgb' as string]: hexRgb(mood.accentHi),
    ['--gen-bg1' as string]: mood.bg[0],
    ['--gen-bg2' as string]: mood.bg[1],
    ['--gen-bg3' as string]: mood.bg[2],
    ['--gen-haze' as string]: mood.haze,
    // 同一种心情也不一样：光晕位置、椭圆倾角、整体起笔方向随描述而变
    ['--gen-gx' as string]: `${(22 + seed * 56).toFixed(1)}%`,
    ['--gen-gy' as string]: `${(18 + ((seed * 7) % 1) * 22).toFixed(1)}%`,
    ['--gen-tilt' as string]: `${(-30 + seed * 60).toFixed(1)}deg`,
    ['--gen-rot' as string]: `${Math.round(seed * 360)}deg`,
  } : undefined;

  return (
    <div
      className={`gen ${completed ? 'is-complete' : ''} ${bloom ? 'is-bloom' : ''} ${mood ? `gen--${mood.key} has-mood` : ''} ${mood?.light ? 'is-light' : ''}`}
      style={moodStyle}
      role="status" aria-live="polite" aria-label={mood?.title ?? title}
    >
      {mood?.secondary && (
        <div className={`gen__fx gen__fx--${mood.secondary} gen__fx--soft`} aria-hidden="true">
          {PARTICLES.slice(18, 22).map((p, i) => (
            <i key={i} style={{ left: `${((p.x + seed * 37) % 100).toFixed(2)}%`, ['--s' as string]: p.s.toFixed(3), ['--d' as string]: p.d.toFixed(3), ['--drift' as string]: p.drift.toFixed(3), animationDelay: `${p.delay.toFixed(2)}s` }} />
          ))}
        </div>
      )}
      {mood && (
        <div className={`gen__fx gen__fx--${mood.particle}`} aria-hidden="true">
          {PARTICLES.slice(0, mood.particle === 'rain' ? 17 : 11).map((p, i) => (
            <i
              key={i}
              style={{
                left: `${((p.x + seed * 61) % 100).toFixed(2)}%`,
                ['--s' as string]: p.s.toFixed(3),
                ['--d' as string]: p.d.toFixed(3),
                ['--drift' as string]: p.drift.toFixed(3),
                animationDelay: `${p.delay.toFixed(2)}s`,
              }}
            />
          ))}
        </div>
      )}
      <div className="gen__stars" aria-hidden="true">
        {STARS.map((s, i) => (
          <i key={i} style={{ left: s.left, top: s.top, width: s.size, height: s.size, animationDelay: s.delay, animationDuration: s.dur }} />
        ))}
      </div>
      <div className="gen__inner">
        <div className="gen__stage" aria-hidden="true">
          <svg viewBox="0 0 240 240" className="gen__orbit">
            {mood && <Motif k={mood.key} />}
            {mood && mood.key !== 'forest'
              ? <path d={ring} pathLength={629} className="gen__ring gen__ring--shape" style={{ animationDuration: `${minMs}ms` }} />
              : <circle cx="120" cy="120" r="100" className="gen__ring" style={{ animationDuration: `${minMs}ms` }} />}
            <circle cx="120" cy="120" r="78" className="gen__ring2" />
            <ellipse cx="120" cy="120" rx="112" ry="38" className="gen__ellipse" />
            {dots.map((d, i) => (
              <circle key={i} cx={d.x} cy={d.y} r={i % 4 === 0 ? 3 : 2} className="gen__dot" style={{ animationDelay: `${d.delay}ms` }} />
            ))}
          </svg>
          {hold && <span className="gen__tracer" />}
          <div className="gen__logo"><Logo size={46} tone={mood?.light ? 'black' : 'white'} /></div>
          {floating.map((f) => (
            <span
              key={f.w}
              className="gen__word"
              style={{ ['--x' as string]: `${f.x}px`, ['--y' as string]: `${f.y}px`, animationDelay: `${f.delay}ms` }}
            >{f.w}</span>
          ))}
        </div>
        <p className="gen__eyebrow">{eyebrow}</p>
        <h2 className="gen__title">{mood?.title ?? title}</h2>
        <ol className="gen__steps">
          {steps.map((s, i) => {
            const state = step > i ? 'done' : step === i ? 'doing' : 'todo';
            return (
              <li key={s.t} className={`gen__step is-${state}`}>
                <span className="gen__badge">{state === 'done' ? <Check size={13} /> : `0${i + 1}`}</span>
                <span>
                  <strong>{s.t}</strong>
                  <small>{s.d}</small>
                </span>
              </li>
            );
          })}
        </ol>
        {foot && <p className="gen__foot">{foot}</p>}
        {hold && onHide && <div className="gen__hide-slot">{slow && !completed && (
          <button type="button" className="gen__hide" onClick={onHide}>这次需要多一点时间 · 收起，在后台继续</button>
        )}</div>}
      </div>
    </div>
  );
}
