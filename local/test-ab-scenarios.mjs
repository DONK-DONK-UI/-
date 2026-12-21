import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const BASE = 'http://127.0.0.1:3399';

// 等待 3399 就绪
for (let i = 0; i < 15; i += 1) {
  try {
    const r = await fetch(`${BASE}/api/engine/health`, { cache: 'no-store' });
    const j = await r.json();
    if (j.ok) {
      console.log('ENGINE_HEALTH:', JSON.stringify(j.cpa));
      break;
    }
  } catch {
    await new Promise((res) => setTimeout(res, 1000));
  }
}

const login = await fetch(`${BASE}/api/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ account: '13911229542', password: 'Password123' }),
});
const cookie = (login.headers.get('set-cookie') || '').split(';')[0];

const SCENARIOS = [
  {
    label: '场景 A（西安细雨+四级+项目卡壳）',
    text: '风裹着细雨漫过西安的街道，天阴沉沉的，黑得特别早。四级单词背得断断续续，项目里卡着的难题也没头绪，有点烦。',
  },
  {
    label: '场景 B（西安冬天宿舍暖气足+半夜写代码）',
    text: '西安冬天宿舍暖气开太足，半夜写代码写得头昏脑涨，只想屋里空气清净一点。',
  },
];

for (const sc of SCENARIOS) {
  console.log(`\n==================== ${sc.label} ====================`);
  const createRes = await fetch(`${BASE}/api/app/creations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({
      text: sc.text,
      idempotencyKey: `ab_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    }),
  });
  const cj = await createRes.json();
  if (!cj.creationId) {
    console.log('提交失败:', createRes.status, cj);
    continue;
  }

  let creation = null;
  for (let i = 0; i < 60; i += 1) {
    await new Promise((r) => setTimeout(r, 2000));
    const poll = await fetch(`${BASE}/api/app/creations/${encodeURIComponent(cj.creationId)}`, {
      headers: { Cookie: cookie },
    });
    const c = (await poll.json()).creation;
    if (c?.status === 'READY' || c?.status === 'FAILED' || c?.status === 'INTERRUPTED') {
      creation = c;
      break;
    }
  }

  if (!creation || creation.status !== 'READY') {
    console.log('未完成:', creation?.status, creation?.errorCode);
    continue;
  }

  const assetId = creation.response?.order?.assetId;
  const assetRes = await fetch(`${BASE}/api/app/assets/${encodeURIComponent(assetId)}`, {
    headers: { Cookie: cookie },
  });
  const a = (await assetRes.json()).asset;

  const db = new DatabaseSync(fileURLToPath(new URL('./data/sunshine.sqlite', import.meta.url)), { readOnly: true });
  const certRow = db.prepare("SELECT value FROM records WHERE namespace='certificates' AND id=?").get(a.certificateId);
  const presetMatch = certRow ? JSON.parse(certRow.value)?.sealed?.preset_match : null;
  db.close();

  console.log('命中香型:', JSON.stringify(presetMatch));
  console.log('作品名:', a.name, '| 凭证号:', a.certificateId);
  console.log('Tagline:', a.tagline);
  console.log(`story (字数=${(a.description || '').length}):\n` + a.description);
  console.log('interpretation:\n' + JSON.stringify(a.interpretation, null, 2));
  console.log('本地链接: http://localhost:5173/app/asset/' + a.id);
}
