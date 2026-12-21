import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const BASE = 'http://127.0.0.1:3399';
const TRACE_FILE = new URL('./data/deai-trace.jsonl', import.meta.url);

// 等待 3399 就绪
for (let i = 0; i < 15; i += 1) {
  try {
    const r = await fetch(`${BASE}/api/engine/health`, { cache: 'no-store' });
    const j = await r.json();
    if (j.ok) {
      console.log('HEALTH:', JSON.stringify(j.cpa));
      break;
    }
  } catch {
    await new Promise((res) => setTimeout(res, 1000));
  }
}

// 登录本地测试账号
const login = await fetch(`${BASE}/api/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ account: '13911229542', password: 'Password123' }),
});
const cookie = (login.headers.get('set-cookie') || '').split(';')[0];

const promptText = '风裹着细雨漫过西安的街道，天阴沉沉的，黑得特别早。四级单词背得断断续续，项目里卡着的难题反复琢磨好多遍也没有头绪，好多事堆在一块，像一团理不清的线。常常觉得疲惫，盼着能早点做出成果，但也清楚不能急躁，沉下心来，一点点往前推进。';
const createRes = await fetch(`${BASE}/api/app/creations`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Cookie: cookie },
  body: JSON.stringify({
    text: promptText,
    idempotencyKey: `xian_rain_${Date.now()}`,
  }),
});
const createJson = await createRes.json();
console.log('提交创作:', createRes.status, createJson?.creationId || createJson?.error);

let creation = null;
for (let i = 0; i < 60; i += 1) {
  await new Promise((r) => setTimeout(r, 2000));
  const poll = await fetch(`${BASE}/api/app/creations/${encodeURIComponent(createJson.creationId)}`, {
    headers: { Cookie: cookie },
  });
  const pj = await poll.json();
  const c = pj.creation;
  const st = c?.status;
  if (i === 0 || i % 4 === 0 || st === 'READY' || st === 'FAILED' || st === 'INTERRUPTED') {
    console.log(`轮询 #${i + 1}: status=${st}`, c?.errorCode || '');
  }
  if (st === 'READY' || st === 'FAILED' || st === 'INTERRUPTED') {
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
  headers: { Cookie: cookie },
});
const a = (await assetRes.json()).asset;

const db = new DatabaseSync(fileURLToPath(new URL('./data/sunshine.sqlite', import.meta.url)), { readOnly: true });
const certRow = db.prepare("SELECT value FROM records WHERE namespace='certificates' AND id=?").get(a.certificateId);
const presetMatch = certRow ? JSON.parse(certRow.value)?.sealed?.preset_match : null;
db.close();

console.log('\n========== 命中香型 ==========');
console.log(JSON.stringify(presetMatch));
console.log('作品名:', a.name, '| 凭证号:', a.certificateId);
console.log('前端直达链接: http://localhost:5173/app/asset/' + a.id);

console.log('\n========== DeepSeek 原始输出 vs de-ai-polish 清洗后对比 ==========');
if (fs.existsSync(TRACE_FILE)) {
  const lines = fs.readFileSync(TRACE_FILE, 'utf-8').trim().split(/\r?\n/).filter(Boolean);
  lines.forEach((ln, idx) => {
    const rec = JSON.parse(ln);
    console.log(`\n--- 调用 #${idx + 1} ---`);
    console.log('[DeepSeek 原始]:', rec.before);
    console.log('[清洗后最终]:', rec.after);
  });
}

console.log('\n========== 最终入库展示字段 ==========');
console.log('Tagline:', a.tagline);
console.log('Story (description):\n' + a.description);
console.log('Interpretation:\n' + JSON.stringify(a.interpretation, null, 2));
