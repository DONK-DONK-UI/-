/**
 * 调香模式切换 —— 被动式 / 主动式。
 *
 * 两个模式的区别**只在输入方式**：
 *   被动式：给感受、给图、给线索，由系统去判断该用什么调子
 *   主动式：直接点名要什么（自由描述 / 环境背景）
 * 后面的链路完全一样 —— 都汇成一段文字交给同一套调香流程。
 *
 * 视觉：灰底容器 + 白色滑块，滑块带过渡动画。
 */
import type { LucideIcon } from 'lucide-react';

export type ScentMode = 'passive' | 'active';

export interface ModeDef {
  id: ScentMode;
  label: string;
  /** 一句话说明这个模式怎么用。 */
  hint: string;
  icon: LucideIcon;
}

export function ModeSwitch({
  modes,
  value,
  onChange,
}: {
  modes: ModeDef[];
  value: ScentMode;
  onChange: (m: ScentMode) => void;
}) {
  const index = Math.max(0, modes.findIndex((m) => m.id === value));

  return (
    <div className="mode-switch" role="tablist" aria-label="调香模式">
      {/* 滑块：跟着选中项平移 */}
      <span
        className="mode-switch__thumb"
        style={{
          width: `calc((100% - 8px) / ${modes.length})`,
          transform: `translateX(calc(${index} * 100%))`,
        }}
        aria-hidden="true"
      />
      {modes.map((m) => {
        const Icon = m.icon;
        const on = m.id === value;
        return (
          <button
            key={m.id}
            type="button"
            role="tab"
            aria-selected={on}
            className={`mode-switch__item ${on ? 'is-on' : ''}`}
            onClick={() => onChange(m.id)}
          >
            <Icon size={15} />
            <span>{m.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** 模式说明条 —— 切换后显示，告诉用户这个模式怎么用。 */
export function ModeHint({ text }: { text: string }) {
  if (!text.trim()) return null;
  return <p className="mode-hint">{text}</p>;
}
