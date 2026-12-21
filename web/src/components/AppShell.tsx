/**
 * 手机端 App 外壳（暖白主题）。
 *
 * 结构：
 *   ┌ 顶部（可选，吸顶）┐
 *   │      内容区       │  ← 可滚动
 *   ├ 悬浮主按钮（可选）┤  ← 吸底，在 Tab 之上
 *   ├ 底部 Tab ×3      ┤
 *   └ 安全区留白        ┘
 *
 * 设计约束（手机端）：
 *   - 触摸目标 ≥ 44px
 *   - 正文 15px / 行高 1.7
 *   - 适配 iPhone home 横条：env(safe-area-inset-bottom)
 *   - 不出现横向滚动
 *
 * 主题：客户指定的暖白 + 深咖黑 + 香槟金，令牌在 app-theme.css。
 * 挂载时给 body 加 .sf-light —— 只影响 App，旧品牌页不受影响。
 */
import { useEffect, useState } from 'react';
import { ArrowLeft, ClipboardList, HelpCircle, Plus, Sparkles, Store, User, X } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';

import { Logo } from './Logo';
import { DEFAULT_MESH, type AuraMesh } from '../lib/scent-aura';
import { isDemo, localPreview, setDemo } from '../lib/demo-mode';

const TABS = [
  { path: '/app/make', label: '调香', icon: Sparkles },
  { path: '/app/market', label: '市集', icon: Store },
  { path: '/app/me', label: '我的', icon: User },
];

function isTabActive(path: string, pathname: string): boolean {
  return pathname.startsWith(path)
    || (path === '/app/me' && /^\/app\/(asset|order|orders|topup|shared|perfume|list)(\/|$)/.test(pathname))
    || (path === '/app/make' && (pathname === '/app/sample' || pathname === '/app/quiz'));
}

export interface AppShellProps {
  children: React.ReactNode;
  /** 顶部标题，留空则不显示顶栏。 */
  title?: string;
  /** 顶部左侧返回，默认关闭。 */
  back?: boolean;
  /** 顶栏右侧自定义内容。 */
  action?: React.ReactNode;
  /** 右上角显示「用户调查问卷」入口；done = 已完成（显示金点）。 */
  quiz?: { done?: boolean; onOpen?: () => void };
  /** 是否显示底部 Tab（沉浸式页面可关掉）。 */
  tabs?: boolean;
  /** 右下角悬浮按钮。 */
  fab?: { label: string; to?: string; onClick?: () => void };
  /** 无 Tab 时的顶部样式：透明 / 实底。 */
  variant?: 'default' | 'immersive';
  /** 全屏动态弥散香雾流光色组（不传则使用森境本色晨雾流光）。 */
  mesh?: AuraMesh;
  /**
   * 吸底主按钮。
   * 客户要求：主行动任何时候都能点到，不用往下滑找。
   * 传了这个就不再渲染正文里的主按钮。
   */
  cta?: {
    label: string;
    onClick: () => void;
    disabled?: boolean;
    loading?: boolean;
    hint?: string;
  };
}

export function AppShell({
  children,
  title,
  back,
  action,
  tabs = true,
  fab,
  variant = 'default',
  mesh,
  cta,
  quiz,
}: AppShellProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const [guideOpen, setGuideOpen] = useState(false);
  const activeMesh = mesh ?? DEFAULT_MESH;

  // 让 body 也变成暖白，否则滚动回弹会露出旧的深色底
  useEffect(() => {
    document.body.classList.add('sf-light');

    /*
      清掉支付用的遮罩层。

      支付时要把支付宝的表单渲染出来再提交。老版本把它做成
      position:fixed、全屏白底、挂在 body 上 —— 而它不归 React 管，
      路由切走时不会被清理。

      客户付完款从支付宝回来时页面是**原地恢复**（不重新加载），
      轮询发现已付款 → 跳到作品页 → 作品页正常渲染，
      但白布还盖在最上面，看起来就是整屏空白。
      （实测日志确认：回跳时没有任何页面加载请求。）

      放在 AppShell 里而不是某一个页面里 ——
      这样每个 App 页面挂载时都会清一次，
      不管从哪个入口回来都不会被挡住。
    */
    // 仅清理已知支付遮罩；不得删除其他模块的模态层或隐私提示。
    for (const el of Array.from(document.body.children)) {
      if (el.id === 'sunshine-pay-form' || /^(alipay|payment-overlay)[\w-]*$/i.test(el.id)) el.remove();
    }

    return () => document.body.classList.remove('sf-light');
  }, []);

  return (
    <>
      {/* 全屏动态弥散香雾流光画布（随首页 10 套气味色板平滑联动） */}
      <div
        className="ambient-mesh"
        style={{ backgroundColor: activeMesh.base }}
        aria-hidden="true"
      >
        <span className="ambient-mesh__orb ambient-mesh__orb--1" style={{ background: activeMesh.orb1 }} />
        <span className="ambient-mesh__orb ambient-mesh__orb--2" style={{ background: activeMesh.orb2 }} />
        <span className="ambient-mesh__orb ambient-mesh__orb--3" style={{ background: activeMesh.orb3 }} />
      </div>

      <div className={`app-shell app-shell--${variant} ${cta ? 'has-cta' : ''} ${tabs ? 'has-tabs' : ''}`}>
        {(title || back || action) && (
          <header className="app-bar">
            <div className="app-bar__left">
              {back && (
                <button
                  type="button"
                  className="app-bar__back"
                  onClick={() => navigate(-1)}
                  aria-label="返回"
                >
                  <ArrowLeft size={19} />
                </button>
              )}
              <span className="app-bar__brand">
                <Logo size={32} tone="auto" />
                <span className="app-bar__brand-copy">
                  <span className="app-bar__wordmark">
                    SUNSHINE
                    {isDemo() && !localPreview && (
                      <button
                        type="button"
                        className="v3-demo-tag"
                        title="演示模式：调香在本机完成，不登录、不付款。点击退出演示"
                        onClick={() => {
                          if (window.confirm('当前是演示模式：调香在本机完成，不登录、不付款。\n要退出演示模式吗？')) {
                            setDemo(false); window.location.reload();
                          }
                        }}
                      >DEMO</button>
                    )}
                  </span>
                  {title && <h1 className="app-bar__title">{title}</h1>}
                </span>
              </span>
            </div>
            {/* 电脑端：主导航放进顶栏（手机端隐藏，仍用底部 Tab） */}
            {tabs && (
              <nav className="app-topnav" aria-label="主导航（宽屏）">
                {TABS.map((tab) => {
                  const Icon = tab.icon;
                  const active = isTabActive(tab.path, location.pathname);
                  return (
                    <Link key={tab.path} to={tab.path} className={`app-topnav__item ${active ? 'is-active' : ''}`} aria-current={active ? 'page' : undefined}>
                      <Icon size={16} strokeWidth={active ? 2.2 : 1.8} aria-hidden="true" />
                      {tab.label}
                    </Link>
                  );
                })}
              </nav>
            )}
            {/* 右侧：页面自定义 action 优先；默认展示极简圆形毛玻璃「? 调香指南」按钮 */}
            <div className="app-bar__action v3-bar-actions">
              {quiz && (
                <button
                  type="button"
                  className="v3-quiz-pill"
                  onClick={() => (quiz.onOpen ? quiz.onOpen() : navigate('/app/quiz'))}
                  aria-label={quiz.done ? '用户调查问卷（已完成）' : '用户调查问卷'}
                >
                  <ClipboardList size={15} aria-hidden="true" />
                  用户调查问卷
                  {quiz.done && <i className="v3-quiz-pill__dot" aria-hidden="true" />}
                </button>
              )}
              {action ?? (
                <button
                  type="button"
                  className="app-guide-btn"
                  onClick={() => setGuideOpen(true)}
                  aria-label="调香指南"
                  title="调香指南"
                >
                  <HelpCircle size={17} />
                </button>
              )}
            </div>
          </header>
        )}

      <main className={`app-main ${tabs ? 'app-main--tabbed' : ''}`}>{children}</main>

      {fab && !cta && (
        <button
          type="button"
          className="app-fab"
          aria-label={fab.label}
          onClick={() => (fab.to ? navigate(fab.to) : fab.onClick?.())}
        >
          <Plus size={26} strokeWidth={2.2} />
        </button>
      )}

      {cta && (
        <div className="app-cta">
          {cta.hint && <p className="app-cta__hint">{cta.hint}</p>}
          <button
            type="button"
            className="app-btn app-btn--primary app-btn--block"
            disabled={cta.disabled || cta.loading}
            onClick={cta.onClick}
          >
            {cta.loading && <span className="app-spinner" />}
            {cta.label.includes(' · ¥') ? (
              <>
                <span>{cta.label.split(' · ¥')[0]}</span>
                <span className="app-btn__price">· ¥{cta.label.split(' · ¥')[1]}</span>
              </>
            ) : (
              cta.label
            )}
          </button>
        </div>
      )}

      {tabs && (
        <nav className="app-tabs" aria-label="主导航">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = isTabActive(tab.path, location.pathname);
            return (
              <Link
                key={tab.path}
                to={tab.path}
                className={`app-tab ${active ? 'is-active' : ''}`}
                aria-current={active ? 'page' : undefined}
              >
                <Icon size={21} strokeWidth={active ? 2.2 : 1.8} />
                <span>{tab.label}</span>
              </Link>
            );
          })}
        </nav>
      )}
    </div>

    {/* 轻量三步调香指南弹窗 */}
    {guideOpen && (
      <div
        className="sheet-backdrop"
        role="dialog"
        aria-modal="true"
        aria-label="SUNSHINE 调香指南"
        onClick={() => setGuideOpen(false)}
      >
        <div className="sheet app-guide-sheet" onClick={(e) => e.stopPropagation()}>
          <div className="sheet__handle" aria-hidden="true" />
          <div className="app-guide-sheet__head">
            <div>
              <span className="app-guide-sheet__eyebrow">SUNSHINE · HOW IT WORKS</span>
              <h2>三步，将生活酿成气味</h2>
            </div>
            <button
              type="button"
              className="picker__close"
              onClick={() => setGuideOpen(false)}
              aria-label="关闭指南"
            >
              <X size={17} />
            </button>
          </div>
          <ol className="app-guide-steps">
            <li>
              <span className="app-guide-steps__no">01</span>
              <div>
                <strong>投递生活线索</strong>
                <p>被动式：写一段、传几张照片并各配一句话；主动式：直接说出想要的气味。右上角的用户调查问卷 15 题，也能带进来。</p>
              </div>
            </li>
            <li>
              <span className="app-guide-steps__no">02</span>
              <div>
                <strong>解译 24 维感觉画像</strong>
                <p>系统将文字与画面转译为多维感官坐标，并匹配契合的天然香调意象。</p>
              </div>
            </li>
            <li>
              <span className="app-guide-steps__no">03</span>
              <div>
                <strong>生成专属气味档案</strong>
                <p>收获专属气味名称、气味描述与数字作品档案；读到的每个感觉都写明依据，不对可以修正。个人气味 IP 的解锁规则仍在确认中。</p>
              </div>
            </li>
          </ol>
          <button
            type="button"
            className="app-btn app-btn--primary app-btn--block"
            onClick={() => setGuideOpen(false)}
          >
            知道了，开始创作
          </button>
        </div>
      </div>
    )}
    </>
  );
}

/** 空状态占位。 */
export function AppEmpty({
  icon,
  title,
  note,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  note?: string;
  action?: { label: string; to?: string; onClick?: () => void };
}) {
  const navigate = useNavigate();
  return (
    <div className="app-empty">
      {icon && <div className="app-empty__icon">{icon}</div>}
      <h2>{title}</h2>
      {note && <p>{note}</p>}
      {action && (
        <button
          type="button"
          className="app-btn app-btn--primary"
          onClick={() => (action.to ? navigate(action.to) : action.onClick?.())}
        >
          {action.label}
        </button>
      )}
    </div>
  );
}

/** 加载态。 */
export function AppLoading({ label = '加载中' }: { label?: string }) {
  return (
    <div className="app-loading">
      <span className="app-loading__dot" />
      <span className="app-loading__dot" />
      <span className="app-loading__dot" />
      <p>{label}</p>
    </div>
  );
}

/** 分区标题。 */
export function AppSection({
  title,
  extra,
  children,
}: {
  title: string;
  extra?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="app-section">
      <header className="app-section__head">
        <h2>{title}</h2>
        {extra}
      </header>
      {children}
    </section>
  );
}
