/**
 * 移动端 App 的路由表。
 *
 * 挂在 /app/* 下。AuthProvider 只包住这一层，
 * 不影响原有页面的行为。
 */
import { ShowcasePage } from '../pages/ShowcasePage';
import { Navigate, Route, Routes } from 'react-router-dom';

import { AuthProvider } from '../lib/auth';
import { SharedDeviceGuard } from '../components/SharedDeviceGuard';
import { MarketSoon } from '../components/ComingSoon';
import { PerfumeOff } from '../pages/FeatureOff';
import { AssetPage } from '../pages/AssetPage';
import { AuthPage } from '../pages/AuthPage';
import { ListAssetPage } from '../pages/ListAssetPage';
import { MakePage } from '../pages/MakePage';
import { MarketPage } from '../pages/MarketPage';
import { MePage } from '../pages/MePage';
import { OrderPage } from '../pages/OrderPage';
import { PerfumePage } from '../pages/PerfumePage';
import { SamplePage } from '../pages/SamplePage';
import { SurveyPage } from '../pages/SurveyPage';
import { SharedDetailPage, SharedJoinPage, SharedListPage } from '../pages/SharedPages';
import { TopupPage } from '../pages/TopupPage';

/**
 * 功能开关。
 *
 * FEATURE_PERFUME  实体制作（实物发货）—— 规划中，入口一律显示「实体制作 · 规划中」。
 *   后端接口与订单模型都已完成并通过验证，只是先不给客户开。
 *   页面代码在 PerfumePage.tsx，改成 true 即恢复。
 *
 * FEATURE_MARKET   市集 —— 规划中。页面本身可进，但只说明现状，
 *   不渲染任何上架/购买入口。
 */
const FEATURE_PERFUME = false;
const FEATURE_MARKET = false;

export function AppRoutesV2() {
  return (
    <AuthProvider>
      <Routes>
        <Route index element={<Navigate to="/app/make" replace />} />
        <Route path="make" element={<MakePage />} />
        <Route path="sample" element={<SamplePage />} />
        {/* 兼容旧问卷链接。 */}
        <Route path="quiz" element={<Navigate to="/app/survey" replace />} />
        {/* V2：共同创作（共享复配配方） */}
        <Route path="shared" element={<SharedListPage />} />
        <Route path="shared/:id" element={<SharedDetailPage />} />
        <Route path="join/:token" element={<SharedJoinPage />} />

        <Route path="me" element={<MePage />} />
        <Route path="login" element={<AuthPage />} />
        <Route path="topup" element={<TopupPage />} />
        <Route path="order/:orderId" element={<OrderPage />} />
        <Route path="show/:token" element={<ShowcasePage />} />
        <Route path="asset/:assetId" element={<AssetPage />} />

        {/* 调查问卷 */}
        <Route path="survey" element={<SurveyPage />} />

        {/* 实体制作：规划中 */}
        <Route path="perfume" element={<PerfumeOff />} />
        <Route
          path="perfume/:assetId"
          element={FEATURE_PERFUME ? <PerfumePage /> : <PerfumeOff />}
        />

        {/* 市集：规划中（页面可进，只说明现状） */}
        <Route path="market" element={<MarketPage />} />
        <Route path="list" element={FEATURE_MARKET ? <ListAssetPage /> : <MarketSoon />} />

        {/*
          兜底必须用绝对路径。
          原来写 to="make"（相对），在 /app/* 下会拼到当前路径后面：
            /app/xxx → /app/xxx/make → /app/xxx/make/make → …
          每一跳都再次命中 * 又重定向一次，形成无限循环。
          实测访问不存在的路径时 URL 会长到几千字符。
        */}
        <Route path="*" element={<Navigate to="/app/make" replace />} />
      </Routes>
      <SharedDeviceGuard />
      {/*
        问卷入口不在这里挂了 —— 它挂在 AppShell 的顶栏右侧。
        悬浮球是固定定位浮层，必然盖住滚动内容，实测会压住线索按钮。
      */}
    </AuthProvider>
  );
}
