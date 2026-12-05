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

export interface GenStep { t: string; d: string }

export const MAKE_STEPS: GenStep[] = [
  { t: '读取内容', d: '文字、照片与你确认的生活线索' },
  { t: '解译感觉画像', d: '24 个感觉方向逐一判断，并留下依据' },
  { t: '嗅觉与原料匹配', d: '只在已核验、可获取的原料中挑选' },
  { t: '安排气味结构', d: '开场、主体、收尾，封存执行级配方' },
];

export const QUIZ_STEPS: GenStep[] = [
  { t: '收起你的 15 个选择', d: '包括你自己写下的答案' },
  { t: '对齐 24 个感觉方向', d: '每个选择只给真实的方向投票' },
  { t: '找出想放大与想避开的', d: '偏好，不是性格判断' },
  { t: '生成嗅觉 DNA', d: '可以直接带去调香' },
];

const STARS = Array.from({ length: 46 }, (_, i) => {
  // 固定伪随机，避免每次渲染跳动
  const r = (k: number) => ((Math.sin(i * 97.13 + k * 13.7) + 1) / 2);
  return { left: `${(r(1) * 100).toFixed(2)}%`, top: `${(r(2) * 100).toFixed(2)}%`, size: 1 + r(3) * 2.2, delay: `${(r(4) * 4).toFixed(2)}s`, dur: `${(2.4 + r(5) * 3).toFixed(2)}s` };
});

export function Generating({
  steps = MAKE_STEPS, title = '正在把感觉转换成气味', eyebrow = 'FEELING → MATERIAL → STRUCTURE → FORMULA',
  words = [], minMs = 5200, hold = false, onDone, foot, onHide,
}: {
  steps?: GenStep[];
  title?: string;
  eyebrow?: string;
  words?: string[];
  minMs?: number;
  hold?: boolean;
  onDone?: () => void;
  foot?: string;
  /** hold 时等得较久，可以收起过场、在后台继续 */
  onHide?: () => void;
}) {
  const [step, setStep] = useState(0);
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

  const dots = useMemo(() => Array.from({ length: 24 }, (_, i) => {
    const a = (Math.PI * 2 * i) / 24 - Math.PI / 2;
    return { x: 120 + Math.cos(a) * 100, y: 120 + Math.sin(a) * 100, delay: (i * minMs * 0.62) / 24 };
  }), [minMs]);

  const floating = words.slice(0, 6).map((w, i) => {
    const a = (Math.PI * 2 * i) / Math.max(3, Math.min(6, words.length)) - Math.PI / 3;
    return { w, x: Math.cos(a) * 118, y: Math.sin(a) * 112, delay: 300 + i * 420 };
  });

  return (
    <div className={`gen ${bloom ? 'is-bloom' : ''}`} role="status" aria-live="polite" aria-label={title}>
      <div className="gen__stars" aria-hidden="true">
        {STARS.map((s, i) => (
          <i key={i} style={{ left: s.left, top: s.top, width: s.size, height: s.size, animationDelay: s.delay, animationDuration: s.dur }} />
        ))}
      </div>
      <div className="gen__inner">
        <div className="gen__stage" aria-hidden="true">
          <svg viewBox="0 0 240 240" className="gen__orbit">
            <circle cx="120" cy="120" r="100" className="gen__ring" style={{ animationDuration: `${minMs}ms` }} />
            <circle cx="120" cy="120" r="78" className="gen__ring2" />
            <ellipse cx="120" cy="120" rx="112" ry="38" className="gen__ellipse" />
            {dots.map((d, i) => (
              <circle key={i} cx={d.x} cy={d.y} r={i % 4 === 0 ? 3 : 2} className="gen__dot" style={{ animationDelay: `${d.delay}ms` }} />
            ))}
          </svg>
          <div className="gen__logo"><Logo size={46} tone="white" /></div>
          {floating.map((f) => (
            <span
              key={f.w}
              className="gen__word"
              style={{ ['--x' as string]: `${f.x}px`, ['--y' as string]: `${f.y}px`, animationDelay: `${f.delay}ms` }}
            >{f.w}</span>
          ))}
        </div>
        <p className="gen__eyebrow">{eyebrow}</p>
        <h2 className="gen__title">{title}</h2>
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
        {slow && onHide && (
          <button type="button" className="gen__hide" onClick={onHide}>这次需要多一点时间 · 收起，在后台继续</button>
        )}
      </div>
    </div>
  );
}
