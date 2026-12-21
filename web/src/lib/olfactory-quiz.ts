/**
 * 15 题用户调查问卷 →「嗅觉 DNA」。
 *
 * 甲方截图：竞品「AI 调香」问卷式 15 题 → 嗅觉 DNA 报告和配方。
 * 这里的落地方式：每个选项只对真实 24 维投票（+1 = 想要更强，-1 = 想要更轻），
 * 不另造一套维度；结果以「你直接告诉我们」（USER_EXPLICIT）提交给同一条调香链路，
 * 并附一段用户能读懂的文字摘要，供模型理解语境。
 *
 * 不是心理测评：结果描述的是「你偏好的气味方向」，不是性格判断。
 */
import { DIM_CN, GROUPS, type Band, type Dimension } from './dimensions';
import { scoreText } from './scent-lexicon';

type Votes = Partial<Record<Dimension, 1 | -1>>;

export interface QuizOption { label: string; votes: Votes; phrase: string }
export interface QuizQuestion { id: string; title: string; hint?: string; options: QuizOption[] }

export const QUIZ: QuizQuestion[] = [
  {
    id: 'morning', title: '理想的早晨，是哪一种？', options: [
      { label: '推开窗，外面是薄雾', votes: { wetness: 1, opacity: 1, coolness: 1 }, phrase: '晨雾' },
      { label: '阳光照进厨房', votes: { brightness: 1, warmth: 1, freshness: 1 }, phrase: '照进厨房的阳光' },
      { label: '雨还没停，窝着不动', votes: { wetness: 1, calmness: 1, intimacy: 1 }, phrase: '没停的雨' },
      { label: '冬天，被窝很暖', votes: { warmth: 1, softness: 1, intimacy: 1 }, phrase: '暖被窝' },
    ],
  },
  {
    id: 'place', title: '最想回到哪里待一下午？', options: [
      { label: '树林深处', votes: { greenness: 1, woodiness: 1, earthiness: 1 }, phrase: '树林' },
      { label: '海边', votes: { openness: 1, airiness: 1, freshness: 1 }, phrase: '海边' },
      { label: '开满花的院子', votes: { floral: 1, brightness: 1, sweetness: 1 }, phrase: '花园' },
      { label: '老房子的书房', votes: { woodiness: 1, darkness: 1, calmness: 1 }, phrase: '老书房' },
    ],
  },
  {
    id: 'weather', title: '最喜欢的天气？', options: [
      { label: '晴，风很干净', votes: { brightness: 1, dryness: 1, transparency: 1 }, phrase: '晴天' },
      { label: '刚下过雨', votes: { wetness: 1, freshness: 1, earthiness: 1 }, phrase: '雨后' },
      { label: '下雪', votes: { coolness: 1, calmness: 1, transparency: 1 }, phrase: '雪天' },
      { label: '阴天，有一点风', votes: { opacity: 1, coolness: 1, distance: 1 }, phrase: '阴天微风' },
    ],
  },
  {
    id: 'season', title: '哪个季节最像你？', options: [
      { label: '春', votes: { greenness: 1, floral: 1, freshness: 1 }, phrase: '春天' },
      { label: '夏', votes: { brightness: 1, airiness: 1, openness: 1 }, phrase: '夏天' },
      { label: '秋', votes: { warmth: 1, dryness: 1, woodiness: 1 }, phrase: '秋天' },
      { label: '冬', votes: { coolness: 1, density: 1, calmness: 1 }, phrase: '冬天' },
    ],
  },
  {
    id: 'fabric', title: '贴身的衣服，你会选？', options: [
      { label: '亚麻', votes: { dryness: 1, airiness: 1, greenness: 1 }, phrase: '亚麻' },
      { label: '丝绸', votes: { softness: 1, transparency: 1, intimacy: 1 }, phrase: '丝绸' },
      { label: '羊绒', votes: { softness: 1, warmth: 1, richness: 1 }, phrase: '羊绒' },
      { label: '旧皮衣', votes: { density: 1, darkness: 1, tension: 1 }, phrase: '旧皮衣' },
    ],
  },
  {
    id: 'drink', title: '下午想喝点什么？', options: [
      { label: '冰柠檬水', votes: { freshness: 1, sharpness: 1, coolness: 1 }, phrase: '柠檬水' },
      { label: '一杯绿茶', votes: { greenness: 1, calmness: 1, transparency: 1 }, phrase: '绿茶' },
      { label: '热可可', votes: { sweetness: 1, warmth: 1, richness: 1 }, phrase: '热可可' },
      { label: '黑咖啡', votes: { darkness: 1, density: 1, dryness: 1 }, phrase: '黑咖啡' },
    ],
  },
  {
    id: 'color', title: '一眼就喜欢的颜色？', options: [
      { label: '透明的白', votes: { transparency: 1, airiness: 1, brightness: 1 }, phrase: '透明白' },
      { label: '嫩绿', votes: { greenness: 1, freshness: 1 }, phrase: '嫩绿' },
      { label: '奶油米色', votes: { softness: 1, warmth: 1, sweetness: 1 }, phrase: '奶油米' },
      { label: '深墨蓝', votes: { darkness: 1, distance: 1, calmness: 1 }, phrase: '墨蓝' },
    ],
  },
  {
    id: 'sweet', title: '对「甜」的接受度？', options: [
      { label: '不要甜', votes: { sweetness: -1, dryness: 1 }, phrase: '不要甜' },
      { label: '一点点就好', votes: {}, phrase: '微甜' },
      { label: '喜欢明显的甜', votes: { sweetness: 1, softness: 1 }, phrase: '明显的甜' },
      { label: '甜而浓', votes: { sweetness: 1, richness: 1, density: 1 }, phrase: '浓甜' },
    ],
  },
  {
    id: 'flower', title: '花香，你怎么看？', options: [
      { label: '不太喜欢花香', votes: { floral: -1 }, phrase: '不要花香' },
      { label: '清淡的白花', votes: { floral: 1, transparency: 1 }, phrase: '清淡白花' },
      { label: '丰盈的玫瑰', votes: { floral: 1, richness: 1 }, phrase: '玫瑰' },
      { label: '路边的野花草', votes: { greenness: 1, earthiness: 1 }, phrase: '野花草' },
    ],
  },
  {
    id: 'distance', title: '希望别人在多近的距离闻到你？', options: [
      { label: '只有贴近才闻得到', votes: { intimacy: 1, density: -1 }, phrase: '贴近才闻到' },
      { label: '一臂之内', votes: { softness: 1 }, phrase: '一臂之内' },
      { label: '进门就能感觉到', votes: { openness: 1, distance: 1 }, phrase: '进门可感' },
      { label: '有存在感，留在空气里', votes: { density: 1, richness: 1 }, phrase: '有存在感' },
    ],
  },
  {
    id: 'state', title: '想让这支香带你进入什么状态？', options: [
      { label: '安静、放松', votes: { calmness: 1, tension: -1 }, phrase: '放松' },
      { label: '清醒、专注', votes: { sharpness: 1, freshness: 1, brightness: 1 }, phrase: '清醒' },
      { label: '被好好抱着', votes: { warmth: 1, softness: 1, intimacy: 1 }, phrase: '被拥抱' },
      { label: '有一点不羁', votes: { tension: 1, darkness: 1 }, phrase: '不羁' },
    ],
  },
  {
    id: 'sound', title: '哪种声音让你安心？', options: [
      { label: '风铃', votes: { airiness: 1, brightness: 1 }, phrase: '风铃' },
      { label: '雨声', votes: { wetness: 1, calmness: 1 }, phrase: '雨声' },
      { label: '壁炉噼啪', votes: { warmth: 1, woodiness: 1, dryness: 1 }, phrase: '壁炉' },
      { label: '深夜的爵士', votes: { darkness: 1, richness: 1, tension: 1 }, phrase: '深夜爵士' },
    ],
  },
  {
    id: 'remembered', title: '希望被人记住的样子？', options: [
      { label: '清爽、干净', votes: { freshness: 1, transparency: 1 }, phrase: '干净' },
      { label: '温柔、亲近', votes: { softness: 1, intimacy: 1, warmth: 1 }, phrase: '温柔' },
      { label: '有点神秘', votes: { opacity: 1, darkness: 1, distance: 1 }, phrase: '神秘' },
      { label: '鲜明、利落', votes: { sharpness: 1, brightness: 1, tension: 1 }, phrase: '利落' },
    ],
  },
  {
    id: 'ground', title: '光脚踩上去最舒服的是？', options: [
      { label: '青草地', votes: { greenness: 1, freshness: 1 }, phrase: '青草地' },
      { label: '湿润的泥土', votes: { earthiness: 1, wetness: 1 }, phrase: '湿泥土' },
      { label: '晒过的细沙', votes: { warmth: 1, dryness: 1, openness: 1 }, phrase: '细沙' },
      { label: '老木地板', votes: { woodiness: 1, calmness: 1 }, phrase: '木地板' },
    ],
  },
  {
    id: 'avoid', title: '最不想要的一种感觉？', hint: '用来排除方向。', options: [
      { label: '太甜太腻', votes: { sweetness: -1 }, phrase: '避开甜腻' },
      { label: '太冲太扎', votes: { sharpness: -1, tension: -1 }, phrase: '避开冲' },
      { label: '太闷太厚', votes: { density: -1, darkness: -1 }, phrase: '避开闷' },
      { label: '太淡没存在感', votes: { airiness: -1 }, phrase: '避开寡淡' },
    ],
  },
];

/**
 * 每题的答案：选项序号，或「自定义」时用户自己写的一句话。
 * 自定义答案会原文写进摘要交给模型，同时按本地词典折算成方向投票。
 */
export type QuizAnswers = Record<string, number | string>;

/** 自定义答案能读出的方向（用于题目下即时提示与计分）。 */
export function customVotes(text: string): Partial<Record<Dimension, 1 | -1>> {
  const { score } = scoreText(text);
  const out: Partial<Record<Dimension, 1 | -1>> = {};
  const ranked = (Object.entries(score) as Array<[Dimension, number]>)
    .filter(([, v]) => Math.abs(v) >= 0.5)
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
    .slice(0, 3);
  for (const [d, v] of ranked) out[d] = v > 0 ? 1 : -1;
  return out;
}

export interface QuizResult {
  /** 提交给后端的显式设定（最多 8 个最明确的维度） */
  explicit: Record<string, Band>;
  /** 嗅觉 DNA 的称呼 */
  name: string;
  /** 一句话描述 */
  line: string;
  /** 提交给模型的文字摘要 */
  summary: string;
  /** 用户自己写的答案（原文） */
  customs: Array<{ question: string; text: string }>;
  likes: string[];
  avoids: string[];
}

const NAMES: Record<string, string> = {
  清透感: '晨光通透型', 鲜活感: '雨后鲜活型', 温度感: '暖阳包裹型',
  质地感: '丝绒质地型', 花色感: '花木叙事型', 情绪感: '静夜沉思型',
};

export function scoreQuiz(answers: QuizAnswers): QuizResult {
  const score: Partial<Record<Dimension, number>> = {};
  const phrases: string[] = [];
  const customs: QuizResult['customs'] = [];
  for (const q of QUIZ) {
    const ans = answers[q.id];
    let votes: Partial<Record<Dimension, number>> | undefined;
    if (typeof ans === 'string') {
      if (!ans.trim()) continue;
      customs.push({ question: q.title, text: ans.trim() });
      phrases.push(`「${ans.trim()}」`);
      votes = customVotes(ans);
    } else {
      const opt = q.options[ans];
      if (!opt) continue;
      phrases.push(opt.phrase);
      votes = opt.votes;
    }
    for (const [d, v] of Object.entries(votes) as Array<[Dimension, number]>) {
      score[d] = (score[d] ?? 0) + v;
    }
  }
  // 想避开的方向（任一题明确说不要）一律带上；想放大的方向按票数补足，总数不超过 8 个，
  // 避免把配方限制得太死。
  const entries = Object.entries(score) as Array<[Dimension, number]>;
  const avoidDims = entries.filter(([, v]) => v < 0).sort((a, b) => a[1] - b[1]);
  const likeDims = entries.filter(([, v]) => v >= 2).sort((a, b) => b[1] - a[1]);
  const explicit: Record<string, Band> = {};
  for (const [d] of avoidDims.slice(0, 4)) explicit[d] = 'LOW';
  for (const [d] of likeDims.slice(0, 8 - Object.keys(explicit).length)) explicit[d] = 'HIGH';

  const likes = (Object.entries(score) as Array<[Dimension, number]>)
    .filter(([, v]) => v >= 2).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([d]) => DIM_CN[d]);
  const avoids = (Object.entries(score) as Array<[Dimension, number]>)
    .filter(([, v]) => v < 0).map(([d]) => DIM_CN[d]);

  // 哪一组得分最高，就用哪一组命名
  const groupScore = GROUPS.map((g) => ({
    label: g.label,
    v: g.dims.reduce((s, d) => s + Math.max(0, score[d] ?? 0), 0) / g.dims.length,
  })).sort((a, b) => b.v - a.v);
  const name = NAMES[groupScore[0]?.label] ?? '自在调和型';

  const line = likes.length
    ? `你偏好${likes.slice(0, 3).join('、')}的气味${avoids.length ? `，不太想要${avoids.slice(0, 2).join('、')}` : ''}。`
    : '你的偏好比较均衡，没有特别想放大的方向。';
  const summary = [
    `用户调查问卷：${phrases.join('、')}。`,
    likes.length ? `偏好：${likes.join('、')}。` : '',
    avoids.length ? `避开：${avoids.join('、')}。` : '',
  ].filter(Boolean).join('');
  return { explicit, name, line, summary, likes, avoids, customs };
}
