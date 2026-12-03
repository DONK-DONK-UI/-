/**
 * 阳光调香师 · 品牌 Header
 *
 * 规则（来自品牌系统最终标准）：
 *  - 图形 / 中文 / 英文 三者可独立、可组合
 *  - 桌面端：图形 + 阳光调香师 + 必要时英文辅助
 *  - 小尺寸：仅图形（favicon / 移动端）
 *  - Logo 不拉伸、不裁切、不变形
 */
import { Link, useLocation } from 'react-router-dom';

export function BrandHeader() {
  const location = useLocation();
  const isActive = (path: string) => location.pathname === path;
  return (
    <header className="brand-header">
      <Link to="/" className="brand-header__logo" aria-label="阳光调香师">
        <span className="brand-header__mark">
          <img src="/brand/logo-mark-white.svg" alt="" aria-hidden="true" />
        </span>
        <span className="brand-header__name">
          <span className="brand-header__name-cn">阳光调香师</span>
          <span className="brand-header__name-en">SUNSHINE PERFUME-R</span>
        </span>
      </Link>

      <nav className="brand-header__nav" aria-label="主导航">
        <Link to="/" className={isActive('/') ? 'active' : ''}>首页</Link>
        <Link to="/passive" className={isActive('/passive') ? 'active' : ''}>调香</Link>
      </nav>

      <Link to="/passive" className="brand-header__cta">
        开始调香 <span aria-hidden="true">→</span>
      </Link>
    </header>
  );
}

export function BrandFooter() {
  return (
    <footer className="brand-footer">
      <div className="brand-footer__brand">
        <span className="brand-footer__mark">
          <img src="/brand/logo-mark-white.svg" alt="" aria-hidden="true" />
        </span>
        <span>阳光调香师</span>
      </div>
      <div className="brand-footer__en">SUNSHINE PERFUME-R · 数据 → 香水配方</div>
      <div>© 阳光调香师 · 数据驱动气味生成</div>
    </footer>
  );
}

export function BrandLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="brand-page">
      <div className="brand-page__inner">
        <BrandHeader />
        {children}
        <BrandFooter />
      </div>
    </div>
  );
}
