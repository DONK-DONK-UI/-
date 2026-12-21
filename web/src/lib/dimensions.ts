/**
 * 24 维感觉画像 —— 前端唯一词表。
 *
 * 与 src/server/creation/contract.ts 的 FEELING_DIMENSIONS、
 * pipeline/run.py 的 _FEELING_GROUPS / _CN 严格一致。
 * 页面上只出现中文词和「轻 / 适中 / 强」，不出现英文代码和分数（甲方要求）。
 */

export type Band = 'LOW' | 'MEDIUM' | 'HIGH' | 'UNKNOWN';
export type Feeling24D = Record<string, Band>;

export const DIMENSIONS = [
  'airiness', 'brightness', 'calmness', 'coolness', 'darkness', 'density',
  'distance', 'dryness', 'earthiness', 'floral', 'freshness', 'greenness',
  'intimacy', 'opacity', 'openness', 'richness', 'sharpness', 'softness',
  'sweetness', 'tension', 'transparency', 'warmth', 'wetness', 'woodiness',
] as const;
export type Dimension = typeof DIMENSIONS[number];

export const DIM_CN: Record<Dimension, string> = {
  airiness: '轻盈', transparency: '通透', openness: '开阔', brightness: '明亮',
  freshness: '清新', greenness: '绿意', coolness: '清冷', wetness: '湿润',
  warmth: '温暖', dryness: '干爽', darkness: '暗沉',
  softness: '柔和', sharpness: '锐利', density: '厚重', richness: '丰厚',
  floral: '花香', sweetness: '甜感', earthiness: '泥土', woodiness: '木质',
  calmness: '平静', tension: '张力', intimacy: '贴肤', distance: '距离',
  opacity: '朦胧',
};

export interface DimGroup { label: string; en: string; dims: Dimension[] }

export const GROUPS: DimGroup[] = [
  { label: '清透感', en: 'CLARITY', dims: ['airiness', 'transparency', 'openness', 'brightness'] },
  { label: '鲜活感', en: 'VITALITY', dims: ['freshness', 'greenness', 'coolness', 'wetness'] },
  { label: '温度感', en: 'TEMPERATURE', dims: ['warmth', 'dryness', 'darkness'] },
  { label: '质地感', en: 'TEXTURE', dims: ['softness', 'sharpness', 'density', 'richness'] },
  { label: '花色感', en: 'PALETTE', dims: ['floral', 'sweetness', 'earthiness', 'woodiness'] },
  { label: '情绪感', en: 'MOOD', dims: ['calmness', 'tension', 'intimacy', 'distance', 'opacity'] },
];

export const BAND_CN: Record<Band, string> = {
  HIGH: '强', MEDIUM: '适中', LOW: '轻', UNKNOWN: '未读到',
};

/** 仅用于画图的相对高度，不在页面上以数字出现。 */
export const BAND_LEVEL: Record<Band, number> = { HIGH: 1, MEDIUM: 0.6, LOW: 0.25, UNKNOWN: 0 };

export function isDim(x: string): x is Dimension {
  return (DIMENSIONS as readonly string[]).includes(x);
}

export function bandOf(f: Feeling24D | null | undefined, d: string): Band {
  const v = String(f?.[d] ?? 'UNKNOWN').toUpperCase();
  return (['HIGH', 'MEDIUM', 'LOW'].includes(v) ? v : 'UNKNOWN') as Band;
}

/** 六组的相对强度（雷达图用）：只算读到的维度，读不到的维度不拉低也不抬高。 */
export function groupLevels(f: Feeling24D | null | undefined): Array<{ label: string; value: number; known: number }> {
  return GROUPS.map((g) => {
    const known = g.dims.filter((d) => bandOf(f, d) !== 'UNKNOWN');
    const sum = g.dims.reduce((s, d) => s + BAND_LEVEL[bandOf(f, d)], 0);
    return { label: g.label, value: known.length ? sum / known.length : 0, known: known.length };
  });
}

// 旧作品只保存了强、轻标签，不推断未记录的档位。
export function legacyFeeling(groups?: { label: string; high: string[]; low: string[] }[]): Feeling24D | null {
  const out: Feeling24D = {};
  for (const g of groups ?? []) {
    const group = GROUPS.find(item => item.label === g.label);
    for (const d of group?.dims ?? []) {
      if (g.high?.includes(DIM_CN[d])) out[d] = 'HIGH';
      else if (g.low?.includes(DIM_CN[d])) out[d] = 'LOW';
    }
  }
  return Object.keys(out).length ? out : null;
}

export function knownCount(f: Feeling24D | null | undefined): number {
  return DIMENSIONS.filter((d) => bandOf(f, d) !== 'UNKNOWN').length;
}

/** 突出的维度（HIGH），按词表顺序。 */
export function highDims(f: Feeling24D | null | undefined): Dimension[] {
  return GROUPS.flatMap((g) => g.dims).filter((d) => bandOf(f, d) === 'HIGH');
}

export type Origin = 'MODEL_INFERRED' | 'USER_EXPLICIT' | 'USER_OVERRIDE' | 'UNKNOWN';

export const ORIGIN_CN: Record<Origin, string> = {
  MODEL_INFERRED: '从你的内容里读到',
  USER_EXPLICIT: '你直接告诉我们',
  USER_OVERRIDE: '你修正过',
  UNKNOWN: '没有依据',
};

export function originOf(origins: Record<string, string> | null | undefined, d: string): Origin {
  const v = String(origins?.[d] ?? '');
  return (['MODEL_INFERRED', 'USER_EXPLICIT', 'USER_OVERRIDE'].includes(v) ? v : 'UNKNOWN') as Origin;
}

export interface Evidence {
  dimension: string;
  band: string;
  sourceId: string;
  observation: string;
  evidenceType: 'MODEL_OBSERVATION' | 'TEXT_EXCERPT' | 'USER_SETTING';
  translationRationale?: string;
  effectiveOrigin?: string;
}

/** 来源编号 → 用户能看懂的称呼。 */
export function sourceLabel(sourceId: string, sources?: Array<{ sourceId: string; kind: string; name?: string }>): string {
  if (sourceId === 'TEXT_01') return '你写的文字';
  if (sourceId === 'USER_EXPLICIT') return '你直接设定';
  if (sourceId === 'USER_OVERRIDE') return '你的修正';
  const m = /^(PHOTO|DOC)_(\d{2})$/.exec(sourceId);
  const named = sources?.find((s) => s.sourceId === sourceId)?.name;
  if (m?.[1] === 'PHOTO') return `第 ${Number(m[2])} 张照片`;
  if (m?.[1] === 'DOC') return named ? `文件「${named}」` : `第 ${Number(m[2])} 个文件`;
  return '你的内容';
}

/** 配方结构角色的中文名（只给角色与数量，不给原料身份、编号与占比）。 */
export const ROLE_CN: Record<string, { label: string; hint: string }> = {
  CORE: { label: '核心', hint: '撑起这支香主轴的部分' },
  SUPPORT: { label: '支撑', hint: '把主轴托稳、补足厚度' },
  BRIDGE: { label: '衔接', hint: '让前后几层顺滑过渡' },
  MODIFIER: { label: '修饰', hint: '调整明暗、软硬等细节' },
  TRACE_EFFECT: { label: '点缀', hint: '极少量，带出一点特别的气息' },
  BASE_SUPPORT: { label: '底蕴', hint: '留得最久的那一层' },
};

/** 只保留合法维度与档位。 */
export function cleanFeeling(x: Record<string, string> | null | undefined): Feeling24D {
  const out: Feeling24D = {};
  for (const [k, v] of Object.entries(x ?? {})) {
    const b = String(v).toUpperCase();
    if (isDim(k) && ['HIGH', 'MEDIUM', 'LOW', 'UNKNOWN'].includes(b)) out[k] = b as Band;
  }
  return out;
}
