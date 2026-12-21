/**
 * 文字 → 24 维的本地词典。
 *
 * 用途只有两个：
 *   1. 演示模式（没有后端/模型时）在浏览器里生成一份可信的感觉画像；
 *   2. 用户调查问卷「自定义」选项：把用户自己写的一句话折算成维度投票。
 * 真实调香仍由服务端模型解读，这里不参与正式配方。
 *
 * 维度一律使用真实的 24 维（与 lib/dimensions.ts、后端、管线一致）。
 */
import type { Dimension } from './dimensions';

export interface LexEntry {
  /** 关键词，任一命中即算 */
  keys: string[];
  /** 维度增量 */
  dims: Partial<Record<Dimension, number>>;
  /** 可做作品名的意象词 */
  motif?: string;
  /** 一句话意象，用于「依据」与描述 */
  image: string;
  /** 从内容里读到的感受（创作感受，不是气味画像） */
  feel?: string;
}

const E = (keys: string, dims: string, image: string, motif?: string, feel?: string): LexEntry => ({
  keys: keys.split('/'),
  dims: Object.fromEntries(dims.split(' ').map((p) => { const [d, v] = p.split(':'); return [d, Number(v)]; })),
  image, motif, feel,
});

export const LEXICON: LexEntry[] = [
  // ── 天气 / 光 / 时间
  E('雨后/下过雨/雨停', 'wetness:1.2 freshness:.8 earthiness:.6 coolness:.5 transparency:.3', '雨后的水汽与湿泥土', '雨后'),
  E('下雨/雨天/雨声/梅雨/细雨/小雨/雨', 'wetness:1.1 coolness:.5 calmness:.4 opacity:.3', '细密的雨', '雨声'),
  E('雾/薄雾/晨雾/雾气/朦胧', 'opacity:1.1 wetness:.6 coolness:.4 distance:.4 softness:.3', '一层薄雾', '薄雾'),
  E('阳光/日光/晴天/晴朗/暖阳/太阳/晒', 'brightness:1.1 warmth:.7 dryness:.4 openness:.3', '晒过太阳的温度', '晴光'),
  E('清晨/早晨/黎明/晨光/日出', 'brightness:.7 airiness:.6 freshness:.6 coolness:.3', '清晨的第一道光', '晨光'),
  E('黄昏/傍晚/夕阳/落日/晚霞', 'warmth:.7 softness:.5 distance:.5 sweetness:.2', '傍晚的余温', '黄昏'),
  E('深夜/夜晚/夜里/月光/月亮/星空/星星', 'darkness:.9 calmness:.6 coolness:.4 distance:.4', '夜色', '月下'),
  E('下雪/雪/冬天/冬夜/寒冷/冰', 'coolness:1.1 transparency:.6 calmness:.5 dryness:.3', '清冽的冷空气', '初雪'),
  E('夏天/夏日/盛夏/蝉鸣/汽水', 'brightness:.8 freshness:.6 openness:.5 airiness:.4', '夏天的风', '盛夏'),
  E('春天/春日/新芽/发芽', 'greenness:.9 freshness:.7 floral:.4 airiness:.3', '刚冒头的新芽', '春日'),
  E('秋天/秋日/落叶/枫叶', 'warmth:.6 dryness:.7 woodiness:.5 earthiness:.3', '晒干的落叶', '秋日'),
  E('风/微风/海风/晚风/凉风', 'airiness:.8 openness:.6 coolness:.4 freshness:.3', '吹过来的风', '风'),
  // ── 场所 / 自然
  E('海/海边/大海/海浪/沙滩/礁石', 'openness:1.2 freshness:.7 airiness:.6 coolness:.5 wetness:.4', '咸润开阔的海风', '海风'),
  E('森林/树林/树荫/林间/山林/树', 'greenness:1.1 woodiness:.7 earthiness:.5 coolness:.4 calmness:.4', '树荫下的青叶', '林间'),
  E('草地/青草/草坪/田野/植物/叶子/树叶', 'greenness:1.1 freshness:.6 earthiness:.3', '折断的草茎', '青草'),
  E('山/山顶/徒步/露营/泥土/土地', 'earthiness:1.0 openness:.5 woodiness:.4 dryness:.3', '山里的泥土', '山野'),
  E('小路/街道/巷子/巷口/石板路', 'calmness:.4 earthiness:.4 distance:.3 wetness:.2', '安静的小路', '小径'),
  E('书店/旧书/书页/纸页/图书馆/书房/书', 'dryness:.8 woodiness:.6 calmness:.6 softness:.3 darkness:.3', '泛黄的纸页与旧木书架', '书页'),
  E('咖啡馆/咖啡', 'darkness:.7 richness:.6 warmth:.5 density:.4', '烘焙过的咖啡豆', '咖啡'),
  E('茶/绿茶/白茶/清茶/煮茶', 'transparency:.8 calmness:.7 greenness:.4 dryness:.3', '一杯清茶', '清茶'),
  E('院子/庭院/阳台/花园', 'floral:.6 greenness:.5 openness:.4 warmth:.3', '院子里的风', '庭院'),
  E('家/家里/房间/卧室/被窝/沙发', 'intimacy:1.0 warmth:.7 softness:.6 calmness:.4', '家里的味道', '归处'),
  E('壁炉/炉火/篝火/烟/焚香', 'warmth:1.0 darkness:.6 density:.6 dryness:.5 richness:.4', '燃着的松木与一点烟', '炉火'),
  E('城市/地铁/通勤/办公室/写字楼', 'distance:.6 sharpness:.5 tension:.4 transparency:.3', '城市里干净的空气', '城中'),
  E('旅行/出发/远方/火车/机场', 'openness:.8 distance:.7 airiness:.4 freshness:.3', '远方的风', '远行'),
  // ── 植物 / 食物
  E('桂花/金桂', 'sweetness:1.0 floral:1.0 warmth:.5 softness:.4', '金桂的暖甜', '桂花'),
  E('茉莉/栀子/白花', 'floral:1.1 transparency:.5 softness:.5 sweetness:.3', '一朵白花', '白花'),
  E('玫瑰/花束/鲜花/花开/樱花/花', 'floral:1.1 sweetness:.5 softness:.4 brightness:.3', '新鲜的花瓣', '花信'),
  E('柑橘/橘子/柠檬/橙子/柚子', 'freshness:1.1 brightness:.8 sharpness:.5 sweetness:.3', '剥开的柑橘皮', '柑橘'),
  E('雪松/松木/松针/木头/旧木/木屋', 'woodiness:1.1 dryness:.5 calmness:.4 density:.3', '雪松与旧木', '松木'),
  E('苔藓/青苔', 'greenness:.8 earthiness:.8 wetness:.6 darkness:.3', '石缝里的青苔', '青苔'),
  E('糖/蜂蜜/甜点/蛋糕/奶油/可可/巧克力/糖藕', 'sweetness:1.1 richness:.7 softness:.5 warmth:.4', '温热的甜', '蜜糖'),
  E('香草/琥珀/树脂', 'richness:.9 warmth:.8 density:.6 sweetness:.4', '琥珀色的树脂', '琥珀'),
  E('胡椒/姜/辛香', 'sharpness:.9 warmth:.5 tension:.4', '一点胡椒的锐度', '辛香'),
  E('皮革/皮衣/马鞍', 'density:.8 darkness:.6 tension:.6 intimacy:.3', '旧皮革', '皮革'),
  E('棉被/棉布/毛衣/羊绒/毯子/衬衫', 'softness:1.0 intimacy:.7 warmth:.5 brightness:.2', '晒过的棉布', '棉布'),
  E('丝绸/丝滑/细腻', 'softness:.9 transparency:.4 intimacy:.5', '贴肤的丝绸', '丝缎'),
  // ── 情绪
  E('安静/宁静/平静/静谧/不说话/没有说话/安稳', 'calmness:1.2 softness:.4 tension:-.6', '不必说话的安静', undefined, '安静'),
  E('怀念/想念/回忆/小时候/童年/从前/那年', 'warmth:.5 softness:.5 intimacy:.5 distance:.4', '旧时光', undefined, '怀念'),
  E('外婆/奶奶/外公/爷爷/妈妈/老家', 'intimacy:.9 warmth:.8 softness:.6', '家人身上的温度', undefined, '被照顾'),
  E('朋友/室友/同学/我们/一起', 'intimacy:.6 warmth:.4 brightness:.3', '和朋友并肩', undefined, '陪伴'),
  E('不舍/离别/告别/毕业/散场/再见', 'distance:.8 softness:.5 opacity:.4', '散场时的不舍', undefined, '不舍'),
  E('轻松/轻盈/自由/放空/度假', 'airiness:1.0 openness:.6 tension:-.5', '松开的肩膀', undefined, '轻松'),
  E('温柔/心动/喜欢/拥抱', 'softness:.9 intimacy:.7 warmth:.5', '一个拥抱', undefined, '温柔'),
  E('开心/快乐/笑/欢乐', 'brightness:.8 sweetness:.4 openness:.4', '笑声', undefined, '开心'),
  E('孤独/一个人/独处/独自', 'distance:.9 calmness:.5 coolness:.3', '一个人的时候', undefined, '独处'),
  E('紧张/焦虑/忙碌/加班/压力', 'tension:1.0 sharpness:.5 calmness:-.5', '绷紧的弦', undefined, '紧绷'),
  E('勇敢/坚持/出发/热烈/热情', 'tension:.6 brightness:.5 warmth:.5', '往前走的劲', undefined, '热烈'),
  E('清醒/专注/干净/克制/简单', 'transparency:.9 sharpness:.4 sweetness:-.4', '干净的空气', undefined, '清醒'),
  E('慵懒/午睡/午后/发呆', 'softness:.7 warmth:.5 calmness:.6', '午后的慵懒', undefined, '慵懒'),
  // ── 感官形容
  E('湿/潮湿/湿润/湿湿/水汽', 'wetness:1.0 coolness:.3', '湿润的空气'),
  E('凉/清凉/凉凉/冷/微凉', 'coolness:1.0 freshness:.4', '微凉的空气'),
  E('暖/温暖/暖暖/温热', 'warmth:1.0 softness:.3', '暖意'),
  E('干燥/干爽/晒干', 'dryness:1.0 brightness:.3', '干爽的空气'),
  E('甜/甜甜/香甜', 'sweetness:1.0', '一点甜'),
  E('浓/浓郁/厚重/醇厚', 'density:.9 richness:.8', '浓郁的底子'),
  E('透明/清澈/通透', 'transparency:1.1 airiness:.4', '清澈的水感'),
  E('绿色/青色/嫩绿', 'greenness:.9 freshness:.4', '青绿色'),
  E('明亮/亮/光', 'brightness:.8', '光'),
  E('暗/阴天/昏暗', 'darkness:.7 opacity:.4 calmness:.3', '暗下来的光线'),
];

/** 明确说不要的词：直接把对应方向压轻。 */
const NEGATIONS: Array<{ re: RegExp; dim: Dimension; image: string }> = [
  { re: /不要甜|不甜|别太甜|不要太甜|不喜欢甜/, dim: 'sweetness', image: '你说不要甜' },
  { re: /不要花|不喜欢花香|别太花/, dim: 'floral', image: '你说不要花香' },
  { re: /不要太浓|别太浓|不要浓|淡淡的|清淡/, dim: 'density', image: '你想要清淡一点' },
  { re: /不要烟|不喜欢烟/, dim: 'darkness', image: '你不想要烟熏感' },
];

export interface LexHit {
  entry: LexEntry;
  key: string;
  /** 命中所在的那一小句 */
  clause: string;
}

const NEG_BEFORE = /[不没别无非]$/;

export function lexHits(text: string): LexHit[] {
  const hits: LexHit[] = [];
  const clauses = text.split(/[。！？!?；;，,、\n]/).map((s) => s.trim()).filter(Boolean);
  for (const entry of LEXICON) {
    for (const key of entry.keys) {
      const clause = clauses.find((c) => {
        const i = c.indexOf(key);
        return i >= 0 && !NEG_BEFORE.test(c.slice(Math.max(0, i - 2), i));
      });
      if (clause) { hits.push({ entry, key, clause }); break; }
    }
  }
  // 长词优先：「雨后」命中时，泛泛的「雨」不再重复计分
  return hits.filter((h) => !hits.some((o) => o !== h && o.key.length > h.key.length && o.key.includes(h.key) && o.clause === h.clause));
}

export interface LexScore {
  score: Partial<Record<Dimension, number>>;
  hits: LexHit[];
  negatives: Array<{ dim: Dimension; image: string; clause: string }>;
}

export function scoreText(text: string): LexScore {
  const hits = lexHits(text);
  const score: Partial<Record<Dimension, number>> = {};
  for (const h of hits) {
    for (const [d, v] of Object.entries(h.entry.dims) as Array<[Dimension, number]>) {
      score[d] = (score[d] ?? 0) + v;
    }
  }
  const negatives: LexScore['negatives'] = [];
  for (const n of NEGATIONS) {
    const m = n.re.exec(text);
    if (m) {
      score[n.dim] = Math.min(-1, (score[n.dim] ?? 0) - 1.5);
      negatives.push({ dim: n.dim, image: n.image, clause: m[0] });
    }
  }
  return { score, hits, negatives };
}

/** 动画用：从文字里挑出几个读到的词。 */
export function pickWords(text: string, max = 6): string[] {
  const hits = lexHits(text);
  return [...new Set(hits.map((h) => h.key))].slice(0, max);
}
