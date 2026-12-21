/**
 * 演示模式。
 *
 * 给甲方看效果时，往往没有后端、没有模型、也不想登录付款。
 * 打开演示模式后：调香、预览、问卷都在浏览器里完成，作品存在本机，
 * 页面上会标明「演示」，不会被误认为正式配方。
 *
 * 开启方式（任一）：
 *   - 地址后加 ?demo=1（会记住，?demo=0 关闭）
 *   - 用 `npm run demo` / `npm run build:demo` 启动或打包（--mode demo，默认开启）
 */
const KEY = 'sunshine-demo-mode';

export function initDemoMode(): void {
  try {
    const q = new URLSearchParams(window.location.search).get('demo');
    if (q === '1' || q === '0') localStorage.setItem(KEY, q);
  } catch { /* 隐私模式 */ }
}

// The local fixture server has no order or payment API.
export const localPreview = import.meta.env.MODE === 'local-preview';

export function isDemo(): boolean {
  if (localPreview) return true;
  try {
    const v = localStorage.getItem(KEY);
    if (v === '1') return true;
    if (v === '0') return false;
  } catch { /* 隐私模式 */ }
  return import.meta.env.MODE === 'demo' || import.meta.env.VITE_DEMO === '1';
}

export function setDemo(on: boolean): void {
  try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* 隐私模式 */ }
}
