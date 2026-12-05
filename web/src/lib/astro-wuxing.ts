/**
 * 确定性「生日 → 12 星座 / 五行气场」识别与 4 级个人气味 IP 成长体系。
 * 纯前端确定性计算，不涉及命理断言，仅作审美意象与温和心理安抚解读。
 */

export type WuxingElement = '木' | '火' | '土' | '金' | '水';

export interface ZodiacInfo {
  name: string;
  symbol: string;
  keywords: string;
  temperament: string;
}

export interface WuxingInfo {
  primary: WuxingElement;
  balanceElement: WuxingElement;
  sealTag: string;
  scentDirection: string;
  balanceNote: string;
}

export interface AstroWuxingProfile {
  birthday: string;
  zodiac: ZodiacInfo;
  wuxing: WuxingInfo;
  /** 护照卡烫金印章展示文本，如「天蝎座 · 宜木稳心」 */
  sealText: string;
}

const ZODIAC_TABLE: Array<{
  month: number;
  day: number;
  info: ZodiacInfo;
}> = [
  { month: 1, day: 20, info: { name: '摩羯座', symbol: '♑', keywords: '克制 · 笃定 · 留白', temperament: '习惯把情绪折得很整齐，偏爱有筋骨、不喧哗的香气' } },
  { month: 2, day: 19, info: { name: '水瓶座', symbol: '♒', keywords: '疏离 · 通透 · 灵感', temperament: '对空气感与独特结构敏感，不喜欢被过度甜腻包裹' } },
  { month: 3, day: 21, info: { name: '双鱼座', symbol: '♓', keywords: '柔软 · 共情 · 朦胧', temperament: '容易吸收周遭情绪，需要一缕既轻盈又能托住自己的气场' } },
  { month: 4, day: 20, info: { name: '白羊座', symbol: '♈', keywords: '明快 · 鲜活 · 直率', temperament: '行动力充沛，有时需要微凉或木质的停顿来给节奏降噪' } },
  { month: 5, day: 21, info: { name: '金牛座', symbol: '♉', keywords: '温润 · 质感 · 安定', temperament: '对器物与质地极其挑剔，偏爱耐闻、沉得下来的真实肌理' } },
  { month: 6, day: 22, info: { name: '双子座', symbol: '♊', keywords: '灵动 · 轻盈 · 切换', temperament: '思绪跳跃敏捷，需要层次分明、能在静与动之间衔接的香气' } },
  { month: 7, day: 23, info: { name: '巨蟹座', symbol: '♋', keywords: '细腻 · 贴肤 · 庇护', temperament: '内心柔软敏锐，渴望一方不被打扰、让人卸下防备的呼吸角落' } },
  { month: 8, day: 23, info: { name: '狮子座', symbol: '♌', keywords: '光感 · 笃诚 · 气场', temperament: '习惯站在光里照顾他人，独处时往往需要更克制深沉的安放' } },
  { month: 9, day: 23, info: { name: '处女座', symbol: '♍', keywords: '澄净 · 秩序 · 细微', temperament: '对细节与分寸感要求极高，喜欢干净利落、没有多余杂质的味道' } },
  { month: 10, day: 24, info: { name: '天秤座', symbol: '♎', keywords: '平衡 · 优雅 · 分寸', temperament: '总在替周围找平衡，往往需要一缕只忠于自己的清透锚点' } },
  { month: 11, day: 23, info: { name: '天蝎座', symbol: '♏', keywords: '深邃 · 笃静 · 张力', temperament: '外表冷静克制、内里情绪浓度极高，偏爱有纵深感与暗涌的香调' } },
  { month: 12, day: 22, info: { name: '射手座', symbol: '♐', keywords: '开阔 · 远行 · 自由', temperament: '向往开阔与风的方向，需要既不束缚又能带来归属感的尾韵' } },
];

const WUXING_MAP: Record<WuxingElement, {
  balanceElement: WuxingElement;
  sealTag: string;
  scentDirection: string;
  balanceNote: string;
}> = {
  木: {
    balanceElement: '水',
    sealTag: '宜水润思',
    scentDirection: '海风白茶',
    balanceNote: '木气生发易思虑过密，借一缕「水 · 海风白茶」的清透润泽，让紧绷的神经缓下来。',
  },
  火: {
    balanceElement: '土',
    sealTag: '宜土安神',
    scentDirection: '琥珀大地',
    balanceNote: '火气炽烈易外耗透支，借一缕「土 · 琥珀大地」的温厚沉静，把散落的心神收拢回来。',
  },
  土: {
    balanceElement: '金',
    sealTag: '宜金澄心',
    scentDirection: '冷冽柑橘',
    balanceNote: '土气厚重易积压情绪，借一缕「金 · 冷冽柑橘」的利落微光，拨开沉闷与迟疑。',
  },
  金: {
    balanceElement: '木',
    sealTag: '宜木舒怀',
    scentDirection: '森境木质',
    balanceNote: '金气清冽易过于自持，借一缕「木 · 森境木质」的温润呼吸，替紧绷的理性留出松弛缝隙。',
  },
  水: {
    balanceElement: '木',
    sealTag: '宜木稳心',
    scentDirection: '森境木质',
    balanceNote: '水气流动易随境起伏，借一缕「木 · 森境木质」的扎实根系，稳住当下略显漂浮的节奏。',
  },
};

const ELEMENT_SCENT_DIRECTION: Record<WuxingElement, string> = {
  木: '森境木质',
  火: '暖辛花果',
  土: '琥珀大地',
  金: '冷冽柑橘',
  水: '海风白茶',
};

/** 依据出生年份天干 + 出生月份地支做确定性五行气场映射。 */
function deriveWuxing(year: number, month: number): WuxingElement {
  // 年干五行：甲乙(4,5)木、丙丁(6,7)火、戊己(8,9)土、庚辛(0,1)金、壬癸(2,3)水
  const stemMod = ((year % 10) + 10) % 10;
  const yearElem: WuxingElement =
    stemMod === 4 || stemMod === 5 ? '木'
      : stemMod === 6 || stemMod === 7 ? '火'
        : stemMod === 8 || stemMod === 9 ? '土'
          : stemMod === 0 || stemMod === 1 ? '金'
            : '水';
  // 月令微调：四季旺气与年干交叉，保证确定性且覆盖五类
  const monthElem: WuxingElement =
    month === 2 || month === 3 ? '木'
      : month === 5 || month === 6 ? '火'
        : month === 8 || month === 9 ? '金'
          : month === 11 || month === 12 ? '水'
            : '土';
  return month % 2 === 0 ? yearElem : monthElem;
}

export function parseAstroWuxing(birthday?: string | null): AstroWuxingProfile | null {
  if (!birthday) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthday.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  // 不存在的日期（如 02-31）与未来日期不解读
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day) return null;
  if (dt.getTime() > Date.now() + 24 * 3600 * 1000) return null;

  const idx = month - 1;
  const entry = ZODIAC_TABLE[idx];
  const zodiac = day < entry.day
    ? entry.info
    : ZODIAC_TABLE[month % 12].info;

  const primary = deriveWuxing(year, month);
  const cfg = WUXING_MAP[primary];
  const wuxing: WuxingInfo = {
    primary,
    balanceElement: cfg.balanceElement,
    sealTag: cfg.sealTag,
    scentDirection: cfg.scentDirection,
    balanceNote: cfg.balanceNote,
  };

  return {
    birthday: birthday.trim(),
    zodiac,
    wuxing,
    sealText: `${zodiac.name} · ${wuxing.sealTag}`,
  };
}

export interface ReverseReading {
  headline: string;
  body: string;
  scentDirection: string;
  elementBadge: string;
}

/**
 * 「觉得不太像平时的自己？」反向心理安抚解读。
 */
export function buildReverseReading(
  birthday: string,
  scentSignals: string[],
  scentName?: string,
): ReverseReading | null {
  const profile = parseAstroWuxing(birthday);
  if (!profile) return null;
  const signalsText = scentSignals.filter(Boolean).slice(0, 3).join('、') || '克制、清透、留白';
  const workTitle = scentName ? `「${scentName}」` : '这支香';
  // 只做「换个角度看」的意象解读：配方本身由你的内容决定，生日不参与调香，
  // 文案里不说「因为你的星座/五行，所以这样调」。
  return {
    headline: '和平时的自己不太一样？也许它刚好补上了你平时顾不上的那一面。',
    body: `从星盘和五行的意象看，${profile.zodiac.name}常被形容为「${profile.zodiac.keywords}」，${profile.zodiac.temperament}。五行里，你的主气落在「${profile.wuxing.primary}（${ELEMENT_SCENT_DIRECTION[profile.wuxing.primary]}）」，${profile.wuxing.balanceNote}${workTitle}最突出的是「${signalsText}」，和你习惯的方向未必一致。头一次闻觉得陌生很正常，放在桌边待上一会儿，再决定喜不喜欢。`,
    scentDirection: `${profile.wuxing.balanceElement} · ${profile.wuxing.scentDirection}`,
    elementBadge: `${profile.zodiac.symbol} ${profile.sealText}`,
  };
}

// ---------------------------------------------------------------------------
// 4 级「气味藏家」个人成长体系
// ---------------------------------------------------------------------------

export interface GrowthInput {
  hasBirthday: boolean;
  worksCount: number;
  confirmedOrdersCount: number;
  hasSurvey: boolean;
}

export interface GrowthLevel {
  level: 1 | 2 | 3 | 4;
  code: string;
  title: string;
  minPoints: number;
  maxPoints: number | null;
  perk: string;
}

export const GROWTH_LEVELS: GrowthLevel[] = [
  { level: 1, code: 'Lv.1', title: '闻香初见', minPoints: 0, maxPoints: 49, perk: '开启个人数字气味档案与每日创作记录' },
  { level: 2, code: 'Lv.2', title: '寻味行者', minPoints: 50, maxPoints: 119, perk: '解锁星盘五行深度气味解读' },
  { level: 3, code: 'Lv.3', title: '气味藏家', minPoints: 120, maxPoints: 259, perk: '解锁「个人核心气味 IP」专属资格' },
  { level: 4, code: 'Lv.4', title: '首席主理人', minPoints: 260, maxPoints: null, perk: '解锁线下实体礼盒定制特权' },
];

export interface GrowthStatus {
  points: number;
  current: GrowthLevel;
  next: GrowthLevel | null;
  progressPercent: number;
  pointsToNext: number;
  breakdown: {
    birthday: number;
    works: number;
    orders: number;
    survey: number;
  };
}

export function computeGrowthProfile(input: GrowthInput): GrowthStatus {
  const birthday = input.hasBirthday ? 15 : 0;
  const works = Math.max(0, input.worksCount) * 25;
  const orders = Math.max(0, input.confirmedOrdersCount) * 60;
  const survey = input.hasSurvey ? 20 : 0;
  const points = birthday + works + orders + survey;

  let current = GROWTH_LEVELS[0];
  for (const lv of GROWTH_LEVELS) {
    if (points >= lv.minPoints) current = lv;
  }
  const next = GROWTH_LEVELS.find((lv) => lv.level === current.level + 1) ?? null;

  let progressPercent = 100;
  let pointsToNext = 0;
  if (next) {
    const span = next.minPoints - current.minPoints;
    const gained = points - current.minPoints;
    progressPercent = Math.max(6, Math.min(100, Math.round((gained / span) * 100)));
    pointsToNext = Math.max(0, next.minPoints - points);
  }

  return {
    points,
    current,
    next,
    progressPercent,
    pointsToNext,
    breakdown: { birthday, works, orders, survey },
  };
}
