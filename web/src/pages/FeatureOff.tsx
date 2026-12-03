/**
 * 功能暂未开启 —— 功能入口存在，但暂不开放。
 *
 * 与「敬请期待」的区别（tone）：
 *   敬请期待  偏预告 —— 「这是我们要做的，列给你看」
 *   暂未开启  偏事实 —— 「这里有个功能，现在不能用」
 * 客户目前要的是后者：入口留着，点进来明确告知未开放。
 *
 * 刻意不写「敬请期待」这四个字，也不列计划清单 ——
 * 那会让人以为快要上线了，反而天天来问。
 */
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Lock } from 'lucide-react';

import { Logo } from '../components/Logo';

export interface FeatureOffProps {
  /** 页面标题，与入口按钮文案一致。 */
  title: string;
  /** 一句话说明这是什么功能。 */
  lede: string;
  /** 返回按钮。 */
  action: { label: string; to: string };
}

export function FeatureOff({ title, lede, action }: FeatureOffProps) {
  const navigate = useNavigate();

  return (
    <div className="soon">
      <header className="soon__bar">
        <button type="button" className="soon__back" onClick={() => navigate(-1)} aria-label="返回">
          <ArrowLeft size={18} />
        </button>
        <span className="soon__brand"><Logo size={19} tone="auto" />{title}</span>
      </header>

      <div className="soon__body soon__body--off">
        <span className="soon__icon">
          <Lock size={26} />
        </span>

        <h1>功能暂未开启</h1>
        <p className="soon__lede">{lede}</p>

        <button
          type="button"
          className="app-btn app-btn--primary app-btn--block soon__action"
          onClick={() => navigate(action.to, { replace: true })}
        >
          {action.label}
        </button>
      </div>
    </div>
  );
}

/**
 * 实体制作（实物发货）：规划中。
 *
 * 客户口径：实体制作可以采用不同载体和产品形式，不限定为香水；
 * 入口统一显示「实体制作 · 规划中」。
 */
export function PerfumeOff() {
  return (
    <FeatureOff
      title="实体制作"
      lede="实体制作还在规划中。开放后可以把作品做成实物，用哪种载体到时候再选。"
      action={{ label: '回我的作品', to: '/app/me' }}
    />
  );
}
