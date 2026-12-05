/**
 * 调香过场的「这一次的颜色」。
 *
 * 过场的结构不变（星尘、24 个点、飘进来的词、四步），
 * 只是底色、点亮的光、飘落的粒子会跟着你写下的内容换：
 * 写雨就是雨雾青和斜雨丝，写桂花和外婆家就是暖金和上升的微光，写海就是海蓝和气泡……
 *
 * 判断顺序：本地意象词典（与演示调香同一份）→ 调香页顶部氛围色（含照片主色）→ 默认森林绿。
 * 只影响过场画面，不参与调香。
 */
import { scoreText } from './scent-lexicon';
import type { Dimension } from './dimensions';
import type { AuraKey } from './scent-aura';

export type GenParticle = 'stars' | 'rain' | 'bubbles' | 'embers' | 'petals' | 'snow' | 'fireflies' | 'motes';

export interface GenMood {
  key: string;
  /** 给人看的颜色名 */
  label: string;
  /** 背景三段：顶 / 中 / 底 */
  bg: [string, string, string];
  /** 主光（替代金色） */
  accent: string;
  /** 高光 */
  accentHi: string;
  /** 底部雾光 rgb */
  haze: string;
  particle: GenParticle;
}

export const GEN_MOODS: Record<string, GenMood> = {
  forest: { key: 'forest', label: '林间绿', bg: ['#1B3D30', '#18362B', '#0F241C'], accent: '#C8A45D', accentHi: '#E9D3A1', haze: '64, 112, 88', particle: 'fireflies' },
  rain: { key: 'rain', label: '雨雾青', bg: ['#2A3B44', '#1F2E36', '#121D23'], accent: '#9FC0CF', accentHi: '#DCEBF2', haze: '96, 140, 160', particle: 'rain' },
  sea: { key: 'sea', label: '海风蓝', bg: ['#174257', '#103346', '#0A2130'], accent: '#7FCFDF', accentHi: '#D3F1F6', haze: '58, 150, 176', particle: 'bubbles' },
  warm: { key: 'warm', label: '暖金', bg: ['#4A2F19', '#382313', '#22150B'], accent: '#E3B26B', accentHi: '#F7DDB0', haze: '196, 128, 60', particle: 'embers' },
  floral: { key: 'floral', label: '花信粉', bg: ['#4A2A3A', '#3A1F2D', '#24131C'], accent: '#E9A9BC', accentHi: '#F8DCE4', haze: '196, 110, 140', particle: 'petals' },
  snow: { key: 'snow', label: '初雪白', bg: ['#26364F', '#1C2A40', '#111A2A'], accent: '#C9DCF2', accentHi: '#F1F7FF', haze: '140, 168, 210', particle: 'snow' },
  night: { key: 'night', label: '夜色紫', bg: ['#22244A', '#181A38', '#0D0E22'], accent: '#C3B5EE', accentHi: '#ECE6FF', haze: '110, 96, 190', particle: 'stars' },
  dusk: { key: 'dusk', label: '黄昏橘', bg: ['#4D2C2A', '#3A201F', '#211212'], accent: '#F0B08A', accentHi: '#FBE0CC', haze: '214, 120, 86', particle: 'embers' },
  bright: { key: 'bright', label: '晴光金', bg: ['#33401F', '#283318', '#18200E'], accent: '#EED36F', accentHi: '#FBF0C2', haze: '190, 176, 70', particle: 'motes' },
  wood: { key: 'wood', label: '木质褐', bg: ['#3A2E22', '#2C2219', '#1A140E'], accent: '#CFA676', accentHi: '#EED8B8', haze: '150, 112, 72', particle: 'motes' },
};

/** 每种颜色看哪些维度（权重） */
const WEIGHTS: Record<string, Partial<Record<Dimension, number>>> = {
  rain: { wetness: 1.2, opacity: 0.6, coolness: 0.3 },
  sea: { openness: 1, airiness: 0.5, wetness: 0.3 },
  warm: { warmth: 1, intimacy: 0.7, sweetness: 0.6, softness: 0.3 },
  floral: { floral: 1.3, sweetness: 0.3 },
  snow: { coolness: 1, transparency: 0.6 },
  night: { darkness: 1, distance: 0.5, calmness: 0.3 },
  dusk: { distance: 0.5, warmth: 0.5, softness: 0.3 },
  bright: { brightness: 1, freshness: 0.5 },
  wood: { woodiness: 1, dryness: 0.6, density: 0.3, richness: 0.3 },
  forest: { greenness: 1.1, earthiness: 0.5, freshness: 0.3 },
};

/** 一眼就能定调的词，直接加分 */
const CUES: Array<[RegExp, string, number]> = [
  [/海|浪|沙滩|潮/, 'sea', 2.4],
  [/雨|雾|梅雨/, 'rain', 2],
  [/雪|冬|冰|寒/, 'snow', 2.4],
  [/花|樱|茉莉|栀子|玫瑰|桂/, 'floral', 1.2],
  [/夜|月|星/, 'night', 1.6],
  [/黄昏|傍晚|夕阳|落日|晚霞/, 'dusk', 2.6],
  [/阳光|晴|夏|柑橘|柠檬|橙/, 'bright', 1.4],
  [/炉|壁炉|篝火|外婆|奶奶|家|棉被|被窝|毛衣/, 'warm', 1.4],
  [/书|木|雪松|咖啡/, 'wood', 1.2],
  [/森林|树|草|苔|山/, 'forest', 1.4],
];

const AURA_TO_MOOD: Partial<Record<AuraKey, string>> = {
  mist: 'rain', forest: 'forest', amber: 'warm', pink: 'floral', crimson: 'dusk',
  galaxy: 'night', twilight: 'night', sunset: 'dusk', porcelain: 'snow',
};

function moodFromRgb(rgb: string): string | null {
  const [r, g, b] = rgb.split(',').map((x) => Number(x.trim()) / 255);
  if ([r, g, b].some((x) => Number.isNaN(x))) return null;
  const max = Math.max(r, g, b); const min = Math.min(r, g, b);
  if (max - min < 0.08) return max > 0.7 ? 'snow' : 'night';
  let h = 0;
  if (max === r) h = ((g - b) / (max - min)) % 6;
  else if (max === g) h = (b - r) / (max - min) + 2;
  else h = (r - g) / (max - min) + 4;
  h = (h * 60 + 360) % 360;
  if (h < 20 || h >= 330) return 'floral';
  if (h < 45) return 'dusk';
  if (h < 65) return 'warm';
  if (h < 90) return 'bright';
  if (h < 165) return 'forest';
  if (h < 200) return 'sea';
  if (h < 250) return 'rain';
  return 'night';
}

export function resolveGenMood(text: string, aura?: { key?: AuraKey; fromPhoto?: boolean; glowRgb?: string }): GenMood {
  const src = text.trim();
  const scores: Record<string, number> = {};
  if (src) {
    const { score } = scoreText(src);
    for (const [mood, w] of Object.entries(WEIGHTS)) {
      scores[mood] = Object.entries(w).reduce((s, [d, k]) => s + Math.max(0, score[d as Dimension] ?? 0) * (k ?? 0), 0);
    }
    for (const [re, mood, add] of CUES) if (re.test(src)) scores[mood] = (scores[mood] ?? 0) + add;
  }
  const best = Object.entries(scores).sort((a, b) => b[1] - a[1])[0];
  if (best && best[1] >= 1.2) return GEN_MOODS[best[0]];
  if (aura?.fromPhoto && aura.glowRgb) {
    const m = moodFromRgb(aura.glowRgb);
    if (m) return GEN_MOODS[m];
  }
  const m = aura?.key ? AURA_TO_MOOD[aura.key] : undefined;
  return GEN_MOODS[m ?? 'forest'];
}
