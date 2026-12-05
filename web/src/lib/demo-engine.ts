/**
 * 演示调香引擎（只在演示模式下使用）。
 *
 * 不调用后端和模型：在浏览器里把文字、照片、照片下的一句话、问卷设定与修正
 * 折算成真实的 24 维感觉画像，再生成作品名、描述、逐维依据与气味结构，
 * 产出与正式作品同样形状的数据，交给同一个作品页展示。
 *
 * 只用于演示效果；作品页会标明「演示生成」，不产生配方。
 */
import type { Work } from '../pages/AssetPage';
import {
  DIMENSIONS, DIM_CN, GROUPS, type Band, type Dimension, type Evidence, type Feeling24D,
} from './dimensions';
import { scoreText, type LexHit } from './scent-lexicon';
import { matchPresetByFeeling, type PresetMatchResult } from './preset-scents';

export interface DemoPhoto { base64: string; note?: string; name?: string }
export interface DemoInput {
  text: string;
  photos: DemoPhoto[];
  explicit?: Record<string, string>;
  overrides?: Record<string, string>;
}

export interface DemoPreview {
  feeling24D: Feeling24D;
  feelingOrigins: Record<string, string>;
  dimensionEvidence: Evidence[];
  inputSources: Array<{ sourceId: string; kind: string; name?: string }>;
}

type Score = Partial<Record<Dimension, number>>;
interface Ev { dim: Dimension; w: number; sourceId: string; observation: string; why: string; type: Evidence['evidenceType'] }

// ---------------------------------------------------------------------------
// 照片：读光、色、饱和度
// ---------------------------------------------------------------------------

interface PhotoRead { score: Score; observation: string; words: string[]; why: Partial<Record<Dimension, string>> }

function readPhoto(base64: string): Promise<PhotoRead | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const n = 36;
        const cv = document.createElement('canvas');
        cv.width = n; cv.height = n;
        const ctx = cv.getContext('2d');
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0, n, n);
        const px = ctx.getImageData(0, 0, n, n).data;
        let L = 0; let S = 0; let green = 0; let blue = 0; let warm = 0; let wsum = 0;
        for (let i = 0; i < px.length; i += 4) {
          const r = px[i] / 255; const g = px[i + 1] / 255; const b = px[i + 2] / 255;
          const max = Math.max(r, g, b); const min = Math.min(r, g, b);
          const l = (max + min) / 2;
          const s = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
          let h = 0;
          if (max !== min) {
            if (max === r) h = ((g - b) / (max - min)) % 6;
            else if (max === g) h = (b - r) / (max - min) + 2;
            else h = (r - g) / (max - min) + 4;
            h = (h * 60 + 360) % 360;
          }
          L += l; S += s;
          const w = s;
          wsum += w;
          if (h >= 70 && h < 165) green += w;
          else if (h >= 165 && h < 260) blue += w;
          else if (h < 60 || h >= 330) warm += w;
        }
        const count = px.length / 4;
        L /= count; S /= count;
        const share = (x: number) => (wsum > 0 ? x / wsum : 0);
        const g = share(green); const bl = share(blue); const wa = share(warm);
        const score: Score = {};
        const why: PhotoRead['why'] = {};
        const add = (d: Dimension, v: number, reason: string) => { score[d] = (score[d] ?? 0) + v; if (!why[d]) why[d] = reason; };
        const words: string[] = [];
        let hue = '中性色';
        if (g >= bl && g >= wa && g > 0.28) { hue = '青绿'; words.push('青绿'); add('greenness', 1.1, '画面里大面积的青绿'); add('freshness', 0.6, '青绿色调带来的鲜活'); }
        else if (bl >= wa && bl > 0.28) { hue = '蓝灰'; words.push('蓝调'); add('coolness', 0.9, '偏冷的蓝色调'); add('transparency', 0.5, '蓝色带来的通透'); add(L > 0.5 ? 'openness' : 'distance', 0.6, L > 0.5 ? '明亮的蓝，像开阔的天' : '暗下来的蓝，有距离感'); }
        else if (wa > 0.28) { hue = '暖橙'; words.push('暖色'); add('warmth', 1.0, '暖橙色的光'); if (L > 0.5) add('sweetness', 0.4, '明亮的暖色'); }
        let light = '光线适中';
        if (L > 0.62) { light = '光线明亮'; words.push('明亮'); add('brightness', 1.0, '画面整体很亮'); add('airiness', 0.5, '亮而轻的画面'); }
        else if (L < 0.36) { light = '光线偏暗'; words.push('暗调'); add('darkness', 1.0, '画面整体偏暗'); add('density', 0.4, '暗部压得比较重'); add('calmness', 0.3, '暗下来的画面很安静'); }
        let sat = '色彩适中';
        if (S < 0.2) { sat = '色彩很淡'; add('calmness', 0.5, '低饱和的画面很安静'); add('opacity', 0.5, '淡淡的、像隔着一层雾'); add('softness', 0.4, '颜色很柔'); }
        else if (S > 0.5) { sat = '色彩浓烈'; add('richness', 0.5, '浓烈的颜色'); add('tension', 0.4, '高饱和带来的张力'); }
        resolve({ score, observation: `画面以${hue}为主，${light}，${sat}。`, words, why });
      } catch { resolve(null); }
    };
    img.onerror = () => resolve(null);
    img.src = `data:image/jpeg;base64,${base64}`;
  });
}

// ---------------------------------------------------------------------------
// 画像
// ---------------------------------------------------------------------------

const PAIRS: Array<[Dimension, Dimension]> = [
  ['coolness', 'warmth'], ['wetness', 'dryness'], ['brightness', 'darkness'], ['airiness', 'density'],
  ['calmness', 'tension'], ['intimacy', 'distance'], ['transparency', 'opacity'], ['softness', 'sharpness'],
];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function bandFor(v: number): Band {
  if (v >= 1.2) return 'HIGH';
  if (v >= 0.55) return 'MEDIUM';
  if (v > 0.15) return 'LOW';
  if (v <= -0.5) return 'LOW';
  return 'UNKNOWN';
}

interface Analysis extends DemoPreview {
  score: Score;
  hits: LexHit[];
  photoWords: string[];
  photoObs: string[];
}

async function analyse(input: DemoInput, withOverrides: boolean): Promise<Analysis> {
  const score: Score = {};
  const evs: Ev[] = [];
  const sources: DemoPreview['inputSources'] = [];
  const text = input.text.trim();

  const addText = (t: string, sourceId: string) => {
    const r = scoreText(t);
    for (const [d, v] of Object.entries(r.score) as Array<[Dimension, number]>) score[d] = (score[d] ?? 0) + v;
    for (const h of r.hits) {
      for (const [d, v] of Object.entries(h.entry.dims) as Array<[Dimension, number]>) {
        if (v <= 0) continue;
        evs.push({
          dim: d, w: v, sourceId, observation: h.clause.slice(0, 40), type: 'TEXT_EXCERPT',
          why: `「${h.key}」让人想到${h.entry.image}，落到「${DIM_CN[d]}」。`,
        });
      }
    }
    for (const n of r.negatives) {
      evs.push({ dim: n.dim, w: 2, sourceId, observation: n.clause, type: 'TEXT_EXCERPT', why: `${n.image}，这个方向收轻。` });
    }
    return r.hits;
  };

  const hits: LexHit[] = [];
  if (text) { sources.push({ sourceId: 'TEXT_01', kind: 'TEXT' }); hits.push(...addText(text, 'TEXT_01')); }

  const photoWords: string[] = [];
  const photoObs: string[] = [];
  for (let i = 0; i < input.photos.length && i < 9; i++) {
    const p = input.photos[i];
    const sourceId = `PHOTO_${String(i + 1).padStart(2, '0')}`;
    sources.push({ sourceId, kind: 'PHOTO', name: p.name });
    const read = await readPhoto(p.base64);
    if (read) {
      photoWords.push(...read.words);
      photoObs.push(read.observation);
      for (const [d, v] of Object.entries(read.score) as Array<[Dimension, number]>) {
        score[d] = (score[d] ?? 0) + v * 0.9;
        evs.push({ dim: d, w: v, sourceId, observation: read.observation, type: 'MODEL_OBSERVATION', why: `${read.why[d] ?? '画面的整体气质'}，对应「${DIM_CN[d]}」。` });
      }
    }
    if (p.note?.trim()) hits.push(...addText(p.note.trim(), sourceId));
  }

  // 1) 从内容读到的
  const f: Feeling24D = {};
  const origins: Record<string, string> = {};
  for (const d of DIMENSIONS) {
    const b = bandFor(score[d] ?? 0);
    f[d] = b;
    origins[d] = b === 'UNKNOWN' ? 'UNKNOWN' : 'MODEL_INFERRED';
  }
  // 至少两个突出方向；突出方向不超过 7 个，避免画像失焦
  const ranked = (Object.entries(score) as Array<[Dimension, number]>).sort((a, b) => b[1] - a[1]);
  if (!ranked.some(([d]) => f[d] === 'HIGH')) ranked.filter(([, v]) => v > 0).slice(0, 2).forEach(([d]) => { f[d] = 'HIGH'; origins[d] = 'MODEL_INFERRED'; });
  ranked.filter(([d]) => f[d] === 'HIGH').slice(7).forEach(([d]) => { f[d] = 'MEDIUM'; });
  // 2) 相对方向：一边很强，另一边自然收轻
  const inferred: Ev[] = [];
  for (const [a, b] of PAIRS) {
    for (const [x, y] of [[a, b], [b, a]] as Array<[Dimension, Dimension]>) {
      if (f[x] === 'HIGH' && f[y] === 'UNKNOWN') {
        f[y] = 'LOW'; origins[y] = 'MODEL_INFERRED';
        inferred.push({ dim: y, w: 0.5, sourceId: evs.find((e) => e.dim === x)?.sourceId ?? 'TEXT_01', observation: `「${DIM_CN[x]}」很突出`, type: 'MODEL_OBSERVATION', why: `与「${DIM_CN[x]}」相对，这个方向自然收轻。` });
      }
    }
  }
  // 3) 你直接告诉我们的（问卷）
  for (const [d, v] of Object.entries(input.explicit ?? {})) {
    if (!(DIMENSIONS as readonly string[]).includes(d)) continue;
    f[d] = v as Band; origins[d] = 'USER_EXPLICIT';
  }
  // 4) 你修正过的
  if (withOverrides) {
    for (const [d, v] of Object.entries(input.overrides ?? {})) {
      if (!(DIMENSIONS as readonly string[]).includes(d)) continue;
      f[d] = v as Band; origins[d] = 'USER_OVERRIDE';
    }
  }

  // 证据：每个读到的方向取最有力的一条
  const best = new Map<Dimension, Ev>();
  for (const e of [...evs, ...inferred]) {
    const cur = best.get(e.dim);
    if (!cur || e.w > cur.w) best.set(e.dim, e);
  }
  // 每张照片至少留下一条依据：取它最有力的方向（不覆盖另一张照片的依据）
  for (const src of sources.filter((x) => x.kind === 'PHOTO')) {
    if ([...best.values()].some((e) => e.sourceId === src.sourceId)) continue;
    const mine = evs.filter((e) => e.sourceId === src.sourceId && e.type === 'MODEL_OBSERVATION' && origins[e.dim] === 'MODEL_INFERRED')
      .sort((x, y) => y.w - x.w)
      .find((e) => !best.get(e.dim)?.sourceId.startsWith('PHOTO_'));
    if (mine) best.set(mine.dim, mine);
  }
  const order = GROUPS.flatMap((g) => g.dims);
  const dimensionEvidence: Evidence[] = [];
  for (const d of order) {
    const o = origins[d];
    if (o === 'USER_EXPLICIT') {
      dimensionEvidence.push({ dimension: d, band: f[d], sourceId: 'USER_EXPLICIT', observation: `你在嗅觉问卷里选择了「${DIM_CN[d]}」${f[d] === 'LOW' ? '轻一点' : '更强'}`, evidenceType: 'USER_SETTING' });
    } else if (o === 'USER_OVERRIDE') {
      dimensionEvidence.push({ dimension: d, band: f[d], sourceId: 'USER_OVERRIDE', observation: `你把「${DIM_CN[d]}」改成了${f[d] === 'HIGH' ? '更强' : f[d] === 'LOW' ? '更轻' : '适中'}`, evidenceType: 'USER_SETTING' });
    } else if (o === 'MODEL_INFERRED') {
      const e = best.get(d);
      if (e) dimensionEvidence.push({ dimension: d, band: f[d], sourceId: e.sourceId, observation: e.observation, evidenceType: e.type, translationRationale: e.why });
    }
  }
  // 突出的方向排在前面
  const rank = (b: string) => (b === 'HIGH' ? 0 : b === 'MEDIUM' ? 1 : 2);
  dimensionEvidence.sort((a, b) => rank(a.band) - rank(b.band));

  return { feeling24D: f, feelingOrigins: origins, dimensionEvidence, inputSources: sources, score, hits, photoWords, photoObs };
}

export async function demoPreview(input: DemoInput): Promise<DemoPreview> {
  const a = await analyse(input, false);
  return { feeling24D: a.feeling24D, feelingOrigins: a.feelingOrigins, dimensionEvidence: a.dimensionEvidence, inputSources: a.inputSources };
}

// ---------------------------------------------------------------------------
// 作品：名字、描述、结构
// ---------------------------------------------------------------------------

const LAYER_TOP: Dimension[] = ['freshness', 'coolness', 'brightness', 'airiness', 'transparency', 'openness', 'sharpness', 'greenness'];
const LAYER_HEART: Dimension[] = ['floral', 'sweetness', 'softness', 'wetness', 'calmness', 'intimacy', 'opacity'];
const LAYER_BASE: Dimension[] = ['woodiness', 'earthiness', 'warmth', 'density', 'richness', 'darkness', 'dryness', 'tension', 'distance'];

const IMAGE: Record<Dimension, string> = {
  freshness: '柑橘皮里的一点汁水', coolness: '微凉的空气', brightness: '晒过太阳的白棉布', airiness: '轻得像风的白麝香',
  transparency: '清水般的茶感', openness: '开阔的风', sharpness: '一点胡椒的锐度', greenness: '折断的青草茎',
  floral: '一朵刚开的白花', sweetness: '微甜的花蜜', softness: '柔软的麝香', wetness: '被雨水打湿的叶子',
  calmness: '安静的茶香', intimacy: '贴近皮肤的暖意', opacity: '一层薄雾',
  woodiness: '干净的雪松木', earthiness: '湿润的泥土', warmth: '暖起来的琥珀', density: '沉下去的树脂',
  richness: '丰厚的香草', darkness: '夜色里的焚香', dryness: '晒干的纸页', tension: '皮革的一点张力', distance: '远处吹来的风',
};

const NAME_SUFFIX: Record<string, string[]> = {
  清透感: ['{m}之光', '透明的{m}', '{m}来信'],
  鲜活感: ['{m}小径', '{m}未干', '{m}初醒'],
  温度感: ['{m}余温', '暖{m}', '{m}炉边'],
  质地感: ['{m}织语', '{m}絮', '软{m}'],
  花色感: ['{m}花信', '{m}庭院', '{m}与蜜'],
  情绪感: ['{m}不语', '{m}静处', '{m}回声'],
};
const GROUP_MOTIF: Record<string, string> = {
  清透感: '晨光', 鲜活感: '青叶', 温度感: '暖阳', 质地感: '棉絮', 花色感: '花园', 情绪感: '静夜',
};
const TAGLINES: Record<string, string[]> = {
  清透感: ['光从{m}里穿过去，什么都变得很轻。', '把{m}那一刻的透明，留在手腕上。'],
  鲜活感: ['{m}，空气里还留着一点凉。', '像刚走进{m}，整个人被洗了一遍。'],
  温度感: ['{m}的温度，慢慢落在皮肤上。', '一点{m}的暖，够撑过一个长长的下午。'],
  质地感: ['摸得到的柔软，像{m}贴着皮肤。', '{m}一样细密，越靠近越清楚。'],
  花色感: ['{m}开了，甜得很克制。', '把{m}的那一阵香，折起来带走。'],
  情绪感: ['{m}里，谁也不必开口。', '有些安静，只有{m}记得。'],
};
const GROUP_COLORS: Record<string, [string, string]> = {
  清透感: ['#DCE6E8', '#9FB8C2'], 鲜活感: ['#2F5D46', '#A9C9B0'], 温度感: ['#7A4A2A', '#E3B47E'],
  质地感: ['#5B4B5E', '#D6C6CF'], 花色感: ['#8A5A64', '#EBC8BD'], 情绪感: ['#18232F', '#6F8196'],
};

function dominantGroups(f: Feeling24D, score: Score): string[] {
  const lv = (b: string) => (b === 'HIGH' ? 1 : b === 'MEDIUM' ? 0.55 : b === 'LOW' ? 0.1 : 0);
  return GROUPS
    .map((g) => ({ g: g.label, v: g.dims.reduce((s, d) => s + lv(f[d]) + Math.max(0, score[d] ?? 0) * 0.05, 0) / g.dims.length }))
    .sort((a, b) => b.v - a.v)
    .map((x) => x.g);
}

function imagesFor(f: Feeling24D, layer: Dimension[], n: number): string[] {
  const hi = layer.filter((d) => f[d] === 'HIGH');
  const mid = layer.filter((d) => f[d] === 'MEDIUM');
  return [...hi, ...mid].slice(0, n).map((d) => IMAGE[d]);
}

function coverSvg(name: string, groups: string[], seed: number): string {
  const [a, b] = GROUP_COLORS[groups[0]] ?? GROUP_COLORS['鲜活感'];
  const [, c] = GROUP_COLORS[groups[1]] ?? GROUP_COLORS['清透感'];
  const rings = Array.from({ length: 5 }, (_, i) => {
    const r = 90 + i * 46 + (seed % 17);
    return `<circle cx="${560 + (seed % 60)}" cy="${300 + (seed % 40)}" r="${r}" fill="none" stroke="#C8A45D" stroke-opacity="${(0.36 - i * 0.06).toFixed(2)}" stroke-width="1"/>`;
  }).join('');
  const dots = Array.from({ length: 24 }, (_, i) => {
    const ang = (Math.PI * 2 * i) / 24;
    const R = 150;
    return `<circle cx="${(560 + Math.cos(ang) * R).toFixed(1)}" cy="${(300 + Math.sin(ang) * R).toFixed(1)}" r="${i % 3 === 0 ? 2.6 : 1.4}" fill="#F4E7C8" fill-opacity="${i % 3 === 0 ? 0.9 : 0.5}"/>`;
  }).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset=".62" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient><radialGradient id="l" cx=".72" cy=".42" r=".6"><stop offset="0" stop-color="#FFF6E0" stop-opacity=".55"/><stop offset="1" stop-color="#FFF6E0" stop-opacity="0"/></radialGradient></defs><rect width="800" height="600" fill="url(#g)"/><rect width="800" height="600" fill="url(#l)"/>${rings}${dots}<text x="60" y="540" font-family="Songti SC,serif" font-size="22" letter-spacing="6" fill="#FFFFFF" fill-opacity=".55">${name.replace(/[<&>]/g, '')}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export async function demoCompose(input: DemoInput): Promise<Work> {
  const a = await analyse(input, true);
  const f = a.feeling24D;
  const seed = hash(`${input.text}|${input.photos.length}|${JSON.stringify(input.explicit ?? {})}|${JSON.stringify(input.overrides ?? {})}`);
  const groups = dominantGroups(f, a.score);
  const g0 = groups[0];

  // 作品名：取最有分量的意象词
  const motifHit = [...a.hits].filter((h) => h.entry.motif)
    .sort((x, y) => Object.values(y.entry.dims).reduce((s, v) => s + Math.max(0, v ?? 0), 0) - Object.values(x.entry.dims).reduce((s, v) => s + Math.max(0, v ?? 0), 0))[0];
  const motif = motifHit?.entry.motif ?? a.photoWords[0] ?? GROUP_MOTIF[g0] ?? '此刻';
  const pick = <T,>(arr: T[], k = 0) => arr[(seed + k) % arr.length];
  const name = pick(NAME_SUFFIX[g0] ?? ['{m}']).replace('{m}', motif);
  const tagline = pick(TAGLINES[g0] ?? ['把{m}留下来。'], 3).replace('{m}', motif);

  // 描述：开场 → 主体 → 收尾
  const top = imagesFor(f, LAYER_TOP, 2);
  const heart = imagesFor(f, LAYER_HEART, 2);
  const base = imagesFor(f, LAYER_BASE, 2);
  const feels = [...new Set(a.hits.map((h) => h.entry.feel).filter(Boolean) as string[])];
  const parts = [
    top.length ? `最先到的是${top.join('与')}` : '一开场很轻',
    heart.length ? `随后${heart.join('和')}慢慢铺开` : '中段保持克制',
    base.length ? `最后落在${base.join('与')}上` : '收尾干净、不拖沓',
  ];
  const closing = feels.length
    ? `像把那份${feels.slice(0, 2).join('、')}轻轻收进瓶子里。`
    : `像把「${motif}」那一刻收进瓶子里。`;
  const description = `${parts.join('，')}。${closing}`;

  const quoteHit = a.hits.slice().sort((x, y) => y.clause.length - x.clause.length)[0];
  const highs = GROUPS.flatMap((g) => g.dims).filter((d) => f[d] === 'HIGH');
  const sensory = highs.slice(0, 4).map((d) => DIM_CN[d]);
  const feelingWords = [...feels, ...sensory].slice(0, 6);
  const interpretation = {
    feelings: feelingWords.length ? feelingWords : ['平静'],
    quote: quoteHit?.clause ?? '',
    source: feels.length
      ? `你写下的是一段关于${feels.slice(0, 2).join('与')}的时刻${a.photoObs.length ? `，照片里${a.photoObs[0].replace(/^画面/, '').replace(/。$/, '')}` : ''}。`
      : a.photoObs.length ? `你的照片：${a.photoObs[0]}` : '你给出的线索不多，SUNSHINE 按你的偏好与线索做了平衡。',
    translation: `于是这支香把${sensory.slice(0, 2).join('、') || '整体的平衡'}放在前面，用${[...top, ...base].slice(0, 2).join('和') || '干净的木质'}托住那份${feels[0] ?? motif}。`,
    generatedBy: 'template' as const,
  };

  // 结构：只给层次与数量
  const pickDims = (layer: Dimension[], n: number) => layer.filter((d) => f[d] === 'HIGH' || f[d] === 'MEDIUM').slice(0, n);
  const materialRoles = [
    { role: 'CORE', participation: 'PRIMARY', supportsDimensions: highs.slice(0, 2) },
    { role: 'CORE', participation: 'PRIMARY', supportsDimensions: highs.slice(2, 4) },
    { role: 'SUPPORT', participation: 'SECONDARY', supportsDimensions: pickDims(LAYER_HEART, 2) },
    { role: 'SUPPORT', participation: 'SECONDARY', supportsDimensions: pickDims(LAYER_TOP, 2) },
    { role: 'BRIDGE', participation: 'SECONDARY', supportsDimensions: pickDims(LAYER_HEART, 1) },
    { role: 'MODIFIER', participation: 'TRACE', supportsDimensions: pickDims(LAYER_TOP, 1) },
    { role: 'BASE_SUPPORT', participation: 'SECONDARY', supportsDimensions: pickDims(LAYER_BASE, 2) },
    { role: 'BASE_SUPPORT', participation: 'SECONDARY', supportsDimensions: pickDims(LAYER_BASE, 3).slice(2) },
  ];
  const structureSummary: Record<string, number> = {};
  for (const m of materialRoles) structureSummary[m.role] = (structureSummary[m.role] ?? 0) + 1;
  if (f.sharpness === 'HIGH' || f.brightness === 'HIGH') structureSummary.TRACE_EFFECT = 1;

  // 照片做封面；太大或没有照片时，用画像色生成一张
  const firstPhoto = input.photos[0]?.base64;
  const cover = firstPhoto && firstPhoto.length < 420_000 ? `data:image/jpeg;base64,${firstPhoto}` : coverSvg(name, groups, seed);

  const now = new Date();
  const p2 = (n: number) => String(n).padStart(2, '0');
  const code = (seed % 0xffff).toString(16).toUpperCase().padStart(4, '0');
  const sourceText = [input.text.trim(), ...input.photos.map((p, i) => (p.note?.trim() ? `第 ${i + 1} 张照片：${p.note.trim()}` : ''))]
    .filter(Boolean).join('\n') || null;

  const matchedRes: PresetMatchResult = matchPresetByFeeling(f, input.text);
  const matchedPreset = matchedRes.matchStatus === 'MATCHED' ? matchedRes.preset : matchedRes.nearestPreset;
  return {
    id: `demo_${Date.now().toString(36)}${code.toLowerCase()}`,
    name: `${name} · ${matchedPreset.name}`,
    tagline,
    description,
    cover,
    certificateId: `DEMO-${matchedPreset.preset_id}-${code}`,
    fingerprint: `${seed.toString(16).padStart(8, '0')}${hash(name).toString(16).padStart(8, '0')}`,
    feelingProfile: [],
    interpretation,
    sourceText,
    createdAt: now.toISOString(),
    isOwner: false,
    feeling24D: f,
    feelingOrigins: a.feelingOrigins,
    dimensionEvidence: a.dimensionEvidence,
    inputSources: a.inputSources,
    materialRoles,
    structureSummary,
    evidence_refs: matchedPreset.evidence_refs,
    evidenceStatus: 'DEMO',
  };
}

// ---------------------------------------------------------------------------
// 本机保存
// ---------------------------------------------------------------------------

const STORE = 'sunshine-demo-works-v1';

export function listDemoWorks(): Work[] {
  try { return JSON.parse(localStorage.getItem(STORE) || '[]') as Work[]; } catch { return []; }
}

export function getDemoWork(id: string): Work | null {
  return listDemoWorks().find((w) => w.id === id) ?? null;
}

export function saveDemoWork(w: Work): void {
  const list = [w, ...listDemoWorks().filter((x) => x.id !== w.id)].slice(0, 12);
  for (let n = list.length; n > 0; n--) {
    try { localStorage.setItem(STORE, JSON.stringify(list.slice(0, n))); return; } catch { /* 空间不够就少存几件 */ }
  }
  // 连一件都存不下（照片太大）：换成生成封面再试一次
  try {
    localStorage.setItem(STORE, JSON.stringify([{ ...w, cover: coverSvg(w.name, ['鲜活感', '清透感'], 7) }]));
  } catch { /* 放弃保存，页面仍可通过内存展示 */ }
}

/** 本次会话里刚生成、但可能没存进 localStorage 的作品 */
const memory = new Map<string, Work>();
export function rememberDemoWork(w: Work): void { memory.set(w.id, w); saveDemoWork(w); }
export function readDemoWork(id: string): Work | null { return memory.get(id) ?? getDemoWork(id); }
