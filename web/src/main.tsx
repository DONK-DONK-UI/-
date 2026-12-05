import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { initializeDraftTabSession } from './lib/shared-device';
import 'tdesign-react/esm/style/index.js';
import './index.css';
import './styles/brand.css';
import './styles/app-theme.css';
import './styles/app-logo.css';
import './styles/app.css';
import './styles/app-auth.css';
import './styles/app-pages.css';
import './styles/app-soon.css';
import './styles/app-clues.css';
import './styles/app-work.css';
import './styles/app-modes.css';
import './styles/app-mood.css';
import './styles/app-admin.css';
import './styles/app-me.css';
import './styles/app-formula.css';
import './styles/app-perfume.css';
import './styles/app-survey.css';
import './styles/app-survey-admin.css';
import './styles/app-v12-refresh.css';
import './styles/app-unified.css';
import './styles/app-v2.css';
import './styles/app-v3.css';
import './styles/app-dark-luxury.css';
import './styles/app-v4.css';
import './styles/app-v5-dark.css';
import { initDemoMode } from './lib/demo-mode';

initDemoMode();

// 设置页面标题 / SEO / Favicon
document.title = '阳光调香师 · SUNSHINE';
document.documentElement.lang = 'zh-CN';

function setMeta(name: string, content: string) {
  let el = document.querySelector(`meta[name="${name}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute('name', name);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}
function setOg(prop: string, content: string) {
  let el = document.querySelector(`meta[property="${prop}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute('property', prop);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}
const desc = '将文字、照片与生活线索转化为数字气味作品，保存创作记录与气味画像。';
setMeta('description', desc);
// App 是暖白底；顶栏跟页面同色，否则手机下拉时会闪一条深色。
setMeta('theme-color', '#F8F7F4');
setOg('og:title', '阳光调香师 · SUNSHINE');
setOg('og:description', desc);
setOg('og:type', 'website');
setOg('og:site_name', '阳光调香师');

void initializeDraftTabSession().then(() => ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
)).catch(() => ReactDOM.createRoot(document.getElementById('root')!).render(
  <main role="alert" style={{ maxWidth: 520, margin: '64px auto', padding: 24 }}>
    <h1>无法安全初始化本地会话</h1>
    <p>请允许浏览器使用本站存储后重试。共用设备请联系店员处理。</p>
    <button type="button" onClick={() => window.location.reload()}>重新加载</button>
  </main>,
));
