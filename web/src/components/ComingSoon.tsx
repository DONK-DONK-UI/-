/**
 * 敬请期待 —— 未开放功能的占位页。
 *
 * 用于「市集」与「做成香水」两处：功能确实要做，但还没做。
 *
 * 分寸把握（来自设计评审的两条意见）：
 *   - 不写「这一块还没做完」这种工程自述，用户不关心我们的进度
 *   - 主按钮是把用户带回能用的地方，不能做成「点了就能用」的样子
 */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, BellRing, Check } from 'lucide-react';

import { Logo } from './Logo';

export interface ComingSoonProps {
  title: string;
  /** 一句话说明这是什么。 */
  lede: string;
  /** 计划提供的能力，逐条列出。 */
  points: string[];
  /** 给用户的下一步（按钮文案 + 去处）。 */
  action: { label: string; to: string };
}

export function ComingSoon({ title, lede, points, action }: ComingSoonProps) {
  const navigate = useNavigate();
  const [notified, setNotified] = useState(false);

  return (
    <div className="soon">
      <header className="soon__bar">
        <button type="button" className="soon__back" onClick={() => navigate(-1)} aria-label="返回">
          <ArrowLeft size={18} />
        </button>
        <span className="soon__brand"><Logo size={19} tone="auto" />{title}</span>
      </header>

      <div className="soon__body">
        <span className="soon__tag">
          <BellRing size={13} /> 敬请期待
        </span>

        <h1>{title}</h1>
        <p className="soon__lede">{lede}</p>

        <ul className="soon__list">
          {points.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>

        <button
          type="button"
          className={`soon__notify ${notified ? 'is-done' : ''}`}
          onClick={() => setNotified(true)}
          disabled={notified}
        >
          {notified ? (
            <>
              <Check size={15} /> 上线后第一时间告诉你
            </>
          ) : (
            <>
              <BellRing size={15} /> 上线后通知我
            </>
          )}
        </button>

        <button
          type="button"
          className="app-btn app-btn--ghost app-btn--block soon__action"
          onClick={() => navigate(action.to, { replace: true })}
        >
          {action.label}
        </button>
      </div>
    </div>
  );
}

/**
 * 市集占位。
 *
 * 客户要求：市集降低优先级、隐藏配方转手 / 余额买下 / 转手记录
 * 这些未开放功能。所以这里不再罗列「即将支持」，只说明现状，
 * 并把用户带回能用的地方。
 */
export function MarketSoon() {
  return (
    <ComingSoon
      title="市集"
      lede="市集还在规划中。先把想留下的感觉，变成自己的作品。"
      points={['开放后可以在这里处理自己的香配方。']}
      action={{ label: '回到创作', to: '/app/make' }}
    />
  );
}

/** 实体制作占位（规划中）。 */
export function PerfumeSoon() {
  return (
    <ComingSoon
      title="实体制作"
      lede="实体制作还在规划中。开放后可以把作品做成实物，寄到你手上。"
      points={['具体用什么载体和产品形式，开放时再定。']}
      action={{ label: '回我的作品', to: '/app/me' }}
    />
  );
}
