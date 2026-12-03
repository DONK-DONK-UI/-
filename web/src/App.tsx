import { Navigate, Route, Routes } from 'react-router-dom';

import { AdminPage } from './pages/AdminPage';
import { AppAdminPage } from './pages/AppAdminPage';
import { AnalysisPage } from './pages/AnalysisPage';
import { CertificatePage } from './pages/CertificatePage';
import { FormulaInputPage } from './pages/FormulaInputPage';
import { HomePage } from './pages/HomePage';
import { PassiveInputPage } from './pages/PassiveInputPage';
import { PaymentPage } from './pages/PaymentPage';
import { OrdersPage } from './pages/OrdersPage';
import { RequirementInputPage } from './pages/RequirementInputPage';
import { ScentResultPage } from './pages/ScentResultPage';
import { SurveyAdminPage } from './pages/SurveyAdminPage';
import { BrandLayout } from './components/BrandHeader';
import { AppRoutesV2 } from './app/AppRoutesV2';

function App() {
  return (
    <Routes>
      {/* ── 移动端 App（主打入口）──────────────────────── */}
      <Route path="/app/*" element={<AppRoutesV2 />} />

      {/*
        /admin 现在指向 App 订单后台。

        原来的 AdminPage 接的是 presale 那套预售接口，
        但线上 data/presale-orders.json 已经不存在，
        打开永远是空的 —— 客服看不到 App 的真实订单。
        旧页面挪到 /admin/legacy 保留，不再作为入口。
      */}
      <Route path="/admin" element={<AppAdminPage />} />
      <Route path="/admin/legacy" element={<BrandLayout><AdminPage /></BrandLayout>} />
      <Route path="/admin/survey" element={<SurveyAdminPage />} />

      {/* ── 原有页面（全部保留，互不影响）──────────────── */}
      {/*
        根路径直接进 App。
        原来的品牌首页（HomePage）客户反馈用不上了，已下线；
        组件保留在 src/pages/HomePage.tsx，需要时可以在 /home 挂回来。
      */}
      <Route path="/" element={<Navigate to="/app" replace />} />
      <Route path="/home" element={<HomePage />} />
      <Route path="/passive" element={<BrandLayout><PassiveInputPage /></BrandLayout>} />
      <Route path="/requirement" element={<BrandLayout><RequirementInputPage /></BrandLayout>} />
      <Route path="/formula" element={<BrandLayout><FormulaInputPage /></BrandLayout>} />
      <Route path="/analysis/:jobId" element={<AnalysisPage />} />
      <Route path="/result/:recommendationId" element={<BrandLayout><ScentResultPage /></BrandLayout>} />
      <Route path="/certificate/:certificateId" element={<BrandLayout><CertificatePage /></BrandLayout>} />
      <Route path="/pay" element={<PaymentPage />} />
      <Route path="/orders" element={<OrdersPage />} />
      <Route path="/settings" element={<Navigate to="/admin" replace />} />
      <Route path="/chat/*" element={<Navigate to="/" replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default App;
