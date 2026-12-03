/**
 * 心情 · 滑动变阻器
 *
 * 把「心情」从单选标签改成多条情绪轴 —— 每条轴两端是对立的情绪，
 * 中间是中间态，用滑动的方式连续调节。
 *
 * 为什么用轴而不是标签：
 *   标签只能表达「我选了松弛」，轴能表达「我有多松弛、同时有多愉悦」。
 *   调香需要的是强度和方向，不只是类别。
 *
 * 轴的设计对应调香用得上的情绪维度（与 24 维气味本体论呼应）：
 *   愉悦度 → 甜/苦、明/暗
 *   精力   → 跳跃感 / 沉稳感
 *   温度   → 暖调 / 凉感
 *   张力   → 收束 / 释放
 *   亲近感 → 贴肤 / 疏远
 */
import { RotateCcw } from 'lucide-react';

export interface MoodAxis {
  id: string;
  label: string;
  /** 左端（低值）情绪词。 */
  left: string;
  /** 右端（高值）情绪词。 */
  right: string;
}

/**
 * 轴的设计对应调香用得上的情绪维度（与 24 维气味本体论呼应）。
 * 两端词本身就是最好的说明 —— 之前给每条轴挂一句「影响…」，
 * 实测读起来像标签串且占高度，已去掉。
 */
export const MOOD_AXES: MoodAxis[] = [
  { id: 'valence', label: '愉悦度', left: '低落', right: '愉悦' },
  { id: 'arousal', label: '精力', left: '平静', right: '兴奋' },
  { id: 'warmth', label: '温度', left: '清冷', right: '温暖' },
  { id: 'tension', label: '张力', left: '松弛', right: '紧绷' },
  { id: 'intimacy', label: '亲近感', left: '疏离', right: '亲密' },
];

export type MoodValues = Record<string, number>;

/** 全部归中。 */
export const MOOD_CENTER: MoodValues = Object.fromEntries(
  MOOD_AXES.map((a) => [a.id, 50]),
);

/** 离中心多远才算「有倾向」。 */
const NEUTRAL = 12;
/** 超过这个偏移就加「很」，否则加「偏」。 */
const STRONG = 30;

/**
 * 把滑块值转成情绪词。
 *
 * 只输出偏离中心的轴 —— 回到中间就是「这条轴没想法」，不写出来，
 * 免得输入框里堆一堆「适中」，反而稀释了真正的倾向。
 */
export function moodWords(v: MoodValues): string[] {
  const out: string[] = [];
  for (const a of MOOD_AXES) {
    const val = v[a.id] ?? 50;
    const d = val - 50;
    if (Math.abs(d) <= NEUTRAL) continue;
    const word = d < 0 ? a.left : a.right;
    out.push(Math.abs(d) >= STRONG ? word : `偏${word}`);
  }
  return out;
}

/** 拼成写进输入框的那一行。 */
export function moodLine(v: MoodValues): string {
  const w = moodWords(v);
  return `心情：${w.length ? w.join('、') : '平静'}`;
}

/** 是否动过任何一条轴。 */
export function moodTouched(v: MoodValues): boolean {
  return MOOD_AXES.some((a) => Math.abs((v[a.id] ?? 50) - 50) > NEUTRAL);
}

/**
 * 从已有的行反解回滑块位置。
 * 只认「偏X」「很X」「X」三种写法，认不出就归中。
 */
export function parseMood(line: string): MoodValues {
  const out: MoodValues = { ...MOOD_CENTER };
  if (!line) return out;
  for (const a of MOOD_AXES) {
    for (const [word, dir] of [[a.left, -1], [a.right, 1]] as const) {
      // 很X → 强；偏X → 弱；裸词 → 中等偏强
      if (new RegExp(`很${word}`).test(line)) out[a.id] = 50 + dir * 38;
      else if (new RegExp(`偏${word}`).test(line)) out[a.id] = 50 + dir * 22;
      else if (line.includes(word)) out[a.id] = 50 + dir * 30;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------

function Axis({
  axis,
  value,
  onChange,
  disabled,
}: {
  axis: MoodAxis;
  value: number;
  onChange: (v: number) => void;
  disabled?: boolean;
}) {
  const offset = value - 50;
  const touched = Math.abs(offset) > NEUTRAL;
  const word = offset === 0 ? null : (offset < 0 ? axis.left : axis.right);

  /**
   * 填充从中点出发，不是从最左端。
   *
   * 这是一条**双向轴** —— 原点在中间，往左往右是两个相反的语义。
   * 若按「左端填到滑块」画（进度条写法），拖到右边会被读成
   * 「100% 愉悦」，而实际表达的是「从中点向右偏了一点」。
   * 所以只填 [50, value] 这一段，方向本身就是信息。
   */
  const from = Math.min(50, value);
  const to = Math.max(50, value);
  const fill = `linear-gradient(to right,
    #E4DCD0 0%, #E4DCD0 ${from}%,
    var(--sf-gold) ${from}%, var(--sf-gold) ${to}%,
    #E4DCD0 ${to}%, #E4DCD0 100%)`;

  return (
    <div className={`mood-axis ${touched ? 'is-touched' : ''}`}>
      <div className="mood-axis__head">
        {/* 轴名后面本来跟着「影响明暗与甜苦」这类说明。
            实测读起来像标签串，且 5 条轴各挂一句太吵 —— 已去掉，
            两端词本身已经说明了这条轴管什么。 */}
        <span className="mood-axis__label">{axis.label}</span>
        <span className="mood-axis__value">
          {touched ? (
            <>
              {Math.abs(offset) >= STRONG ? '' : '偏'}<strong>{word}</strong>
            </>
          ) : (
            <em>未设</em>
          )}
        </span>
      </div>

      <div className="mood-axis__row">
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(Number(e.target.value))}
          aria-label={`${axis.label}：${axis.left}到${axis.right}`}
          aria-valuetext={touched ? word ?? '' : '中间'}
          style={{ '--track': fill } as React.CSSProperties}
        />
      </div>

      {/* 两端词放在轨道下方，避免与滑块抢位置，也让视线不必来回跳 */}
      <div className="mood-axis__ends">
        <span className={offset < -NEUTRAL ? 'is-active' : ''}>{axis.left}</span>
        <span className="mood-axis__mid">中</span>
        <span className={offset > NEUTRAL ? 'is-active' : ''}>{axis.right}</span>
      </div>
    </div>
  );
}

export function MoodSliders({
  value,
  onChange,
  disabled,
}: {
  value: MoodValues;
  onChange: (v: MoodValues) => void;
  disabled?: boolean;
}) {
  const set = (id: string) => (v: number) => onChange({ ...value, [id]: v });
  const words = moodWords(value);

  return (
    <div className="mood-sliders">
      <p className="mood-sliders__lede">
        往哪边滑，就偏哪边的情绪。放中间表示没感觉。
      </p>

      {MOOD_AXES.map((a) => (
        <Axis
          key={a.id}
          axis={a}
          value={value[a.id] ?? 50}
          onChange={set(a.id)}
          disabled={disabled}
        />
      ))}

      {/* 归中 + 实时预览并排：5 条轴已经很高，这里省一行是一行 */}
      <div className="mood-sliders__foot">
        <button
          type="button"
          className="mood-reset"
          onClick={() => onChange({ ...MOOD_CENTER })}
          disabled={disabled || !moodTouched(value)}
        >
          <RotateCcw size={13} /> 归中
        </button>
        <p className="mood-preview">
          <span>会写成</span>
          <strong>{moodLine(value)}</strong>
        </p>
      </div>
    </div>
  );
}
