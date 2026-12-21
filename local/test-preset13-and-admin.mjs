import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const BASE = 'http://127.0.0.1:3399';

// 1. 确认未鉴权访问 /api/admin/preset-library 会被 401 拦截（防止泄露原料与价格）
const unauth = await fetch(`${BASE}/api/admin/preset-library`);
console.log('未登录访问 /api/admin/preset-library HTTP:', unauth.status);

// 2. 管理员登录并拉取 18 支配方 + 31 瓶真实采购原料
const adminLogin = await fetch(`${BASE}/api/admin/session`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ password: 'local-admin' }),
});
const adminCookie = (adminLogin.headers.get('set-cookie') || '').split(';')[0];
const libRes = await fetch(`${BASE}/api/admin/preset-library`, {
  headers: { Cookie: adminCookie },
});
const lib = await libRes.json();
console.log('管理员访问 /api/admin/preset-library HTTP:', libRes.status, 'presets:', lib.presetCount, 'bottles:', lib.materials?.length, 'unique:', lib.materialsSummary?.unique_scent_count);

// 3. 普通用户登录并实测新香 PRESET-13 空山禅茶
const uLogin = await fetch(`${BASE}/api/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ account: '13911229542', password: 'Password123' }),
});
const uCookie = (uLogin.headers.get('set-cookie') || '').split(';')[0];

const createRes = await fetch(`${BASE}/api/app/creations`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Cookie: uCookie },
  body: JSON.stringify({
    text: '想在西安宿舍书桌摆一瓶像全季禅茶那样安静清苦的茶香，不要甜，晚上复习时能稳住心神。',
    idempotencyKey: `preset13_test_${Date.now()}`,
  }),
});
const cj = await createRes.json();
console.log('提交 PRESET-13 测试:', createRes.status, cj?.creationId || cj?.error);

let creation = null;
for (let i = 0; i < 60; i += 1) {
  await new Promise((r) => setTimeout(r, 2000));
  const poll = await fetch(`${BASE}/api/app/creations/${encodeURIComponent(cj.creationId)}`, {
    headers: { Cookie: uCookie },
  });
  const c = (await poll.json()).creation;
  if (i === 0 || i % 4 === 0 || c?.status === 'READY' || c?.status === 'FAILED') {
    console.log(`轮询 #${i + 1}: status=${c?.status}`, c?.errorCode || '');
  }
  if (c?.status === 'READY' || c?.status === 'FAILED' || c?.status === 'INTERRUPTED') {
    creation = c;
    break;
  }
}

if (!creation || creation.status !== 'READY') {
  console.log('未完成:', JSON.stringify(creation, null, 2));
  process.exit(1);
}

const assetId = creation.response?.order?.assetId;
const assetRes = await fetch(`${BASE}/api/app/assets/${encodeURIComponent(assetId)}`, {
  headers: { Cookie: uCookie },
});
const a = (await assetRes.json()).asset;

// 核对顾客端返回不含原料克数/采购价
const customerStr = JSON.stringify(a);
const leaked = /(MAT-DY-|MAT-NVT-|MAT-WY-|unit_price_cny|weight_g|total_drops)/.test(customerStr);
console.log('顾客端泄露检测 (应为 false):', leaked);

const db = new DatabaseSync(fileURLToPath(new URL('./data/sunshine.sqlite', import.meta.url)), { readOnly: true });
const certRow = db.prepare("SELECT value FROM records WHERE namespace='certificates' AND id=?").get(a.certificateId);
const certObj = certRow ? JSON.parse(certRow.value) : null;
db.close();

console.log('\n========== PRESET-13 实测结果 ==========');
console.log('命中香型:', JSON.stringify(certObj?.sealed?.preset_match));
console.log('封存真实原料配比:', JSON.stringify(certObj?.sealed?.ingredients));
console.log('作品名:', a.name, '| 凭证号:', a.certificateId);
console.log('文案:', a.description);
console.log('前端作品直达:', 'http://localhost:5173/app/asset/' + a.id);
