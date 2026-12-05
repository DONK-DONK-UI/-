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
  /** 浅色底（晴光、初雪）：文字与图形换成深色 */
  light?: boolean;
  /** 过场标题（按心情写的一句话） */
  title: string;
  /** 0–1，由描述文字算出的变化种子：同一种心情，不同的话也长得不一样 */
  seed?: number;
  /** 第二强的心情的粒子，少量混进来 */
  secondary?: GenParticle;
}

export const GEN_MOODS: Record<string, GenMood> = {
  forest: { key: 'forest', label: '林间绿', bg: ['#1B3D30', '#18362B', '#0F241C'], accent: '#C8A45D', accentHi: '#E9D3A1', haze: '64, 112, 88', particle: 'fireflies', title: '从林间收一点绿意' },
  rain: { key: 'rain', label: '雨雾青', bg: ['#2A3B44', '#1F2E36', '#121D23'], accent: '#9FC0CF', accentHi: '#DCEBF2', haze: '96, 140, 160', particle: 'rain', title: '把那场雨，慢慢收进瓶里' },
  sea: { key: 'sea', label: '海风蓝', bg: ['#174257', '#103346', '#0A2130'], accent: '#7FCFDF', accentHi: '#D3F1F6', haze: '58, 150, 176', particle: 'bubbles', title: '先让海风吹进来' },
  warm: { key: 'warm', label: '暖金', bg: ['#4A2F19', '#382313', '#22150B'], accent: '#E3B26B', accentHi: '#F7DDB0', haze: '196, 128, 60', particle: 'embers', title: '把那份暖，一点点煨进香里' },
  floral: { key: 'floral', label: '花信粉', bg: ['#4A2A3A', '#3A1F2D', '#24131C'], accent: '#E9A9BC', accentHi: '#F8DCE4', haze: '196, 110, 140', particle: 'petals', title: '等花香一层一层开' },
  snow: { key: 'snow', label: '初雪白', light: true, bg: ['#F4F7FB', '#E2EAF3', '#C9D6E6'], accent: '#6A8DB8', accentHi: '#33557F', haze: '150, 178, 214', particle: 'snow', title: '把冷冽的空气封存起来' },
  night: { key: 'night', label: '夜色紫', bg: ['#22244A', '#181A38', '#0D0E22'], accent: '#C3B5EE', accentHi: '#ECE6FF', haze: '110, 96, 190', particle: 'stars', title: '在夜色里慢慢调' },
  dusk: { key: 'dusk', label: '黄昏橘', bg: ['#7A4430', '#4A2740', '#1C1228'], accent: '#F2B183', accentHi: '#FCE2CF', haze: '226, 128, 92', particle: 'embers', title: '留住傍晚的余温' },
  bright: { key: 'bright', label: '晴光金', light: true, bg: ['#FBF5E2', '#F2E6C3', '#E3CF96'], accent: '#C2912E', accentHi: '#7E5A12', haze: '230, 196, 110', particle: 'motes', title: '把阳光装进瓶子' },
  wood: { key: 'wood', label: '木质褐', bg: ['#38342E', '#29261F', '#161411'], accent: '#C8B596', accentHi: '#EDE2CC', haze: '130, 116, 94', particle: 'motes', title: '让木头的气息慢慢沉下来' },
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

const GENERIC_TITLE = '正在把感觉转换成气味';

/** 同一种心情准备几句标题，按描述挑一句，避免每次都一样 */
const TITLES: Record<string, string[]> = {
  forest: ['从林间收一点绿意', '让树荫先落下来', '把那片绿，慢慢收进瓶里'],
  rain: ['把那场雨，慢慢收进瓶里', '等雨声安静下来', '收集雨后的水汽'],
  sea: ['先让海风吹进来', '把海的声音装进瓶子', '等潮水退一退，再慢慢调'],
  warm: ['把那份暖，一点点煨进香里', '让炉火再旺一点', '把熟悉的温度留下来'],
  floral: ['等花香一层一层开', '把花开的那一刻留住', '让花瓣慢慢落进瓶里'],
  snow: ['把冷冽的空气封存起来', '让雪先下一会儿', '留住那一口干净的冷'],
  night: ['在夜色里慢慢调', '借一点月光', '等星星一颗颗亮起来'],
  dusk: ['留住傍晚的余温', '趁天还没黑透', '把晚霞收进瓶子'],
  bright: ['把阳光装进瓶子', '让光再亮一点', '收集晒过太阳的空气'],
  wood: ['让木头的气息慢慢沉下来', '翻开那本旧书', '让木纹一圈圈展开'],
};

function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 1000) / 1000;
}

export function resolveGenMood(text: string, aura?: { key?: AuraKey; fromPhoto?: boolean; glowRgb?: string }): GenMood {
  const base = pickMood(text, aura);
  const seed = hashSeed(text || base.mood.key);
  const list = TITLES[base.mood.key] ?? [base.mood.title];
  const title = base.matched ? list[Math.floor(seed * list.length) % list.length] : GENERIC_TITLE;
  return { ...base.mood, title, seed, secondary: base.secondary };
}

function pickMood(text: string, aura?: { key?: AuraKey; fromPhoto?: boolean; glowRgb?: string }): { mood: GenMood; matched: boolean; secondary?: GenParticle } {
  const src = text.trim();
  const scores: Record<string, number> = {};
  if (src) {
    const { score } = scoreText(src);
    for (const [mood, w] of Object.entries(WEIGHTS)) {
      scores[mood] = Object.entries(w).reduce((s, [d, k]) => s + Math.max(0, score[d as Dimension] ?? 0) * (k ?? 0), 0);
    }
    for (const [re, mood, add] of CUES) if (re.test(src)) scores[mood] = (scores[mood] ?? 0) + add;
  }
  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const [best, second] = ranked;
  if (best && best[1] >= 1.2) {
    const sec = second && second[1] >= 1 && GEN_MOODS[second[0]].particle !== GEN_MOODS[best[0]].particle
      ? GEN_MOODS[second[0]].particle : undefined;
    return { mood: GEN_MOODS[best[0]], matched: true, secondary: sec };
  }
  if (aura?.fromPhoto && aura.glowRgb) {
    const m = moodFromRgb(aura.glowRgb);
    if (m) return { mood: GEN_MOODS[m], matched: true };
  }
  const m = aura?.key ? AURA_TO_MOOD[aura.key] : undefined;
  return { mood: GEN_MOODS[m ?? 'forest'], matched: Boolean(m) };
}
