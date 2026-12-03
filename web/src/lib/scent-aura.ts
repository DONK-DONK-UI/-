/**
 * 纯前端三层「实时气味氛围感应」引擎（0 API 成本、100% 即时反馈）
 *
 * 10 套高级低饱和香氛氛围色板：
 *   1. default   · 森境本色（深林绿 + 暖金）
 *   2. mist      · 冷雾雨蓝（深海夜蓝 + 冰雾蓝）
 *   3. forest    · 清透翠森（深翠松绿 + 青金）
 *   4. amber     · 琥珀暖木（深焦糖琥珀 + 琥珀金）
 *   5. pink      · 微醺粉樱（深玫瑰丝绒 + 柔光粉樱）
 *   6. crimson   · 炽烈绯红（深勃艮第红 + 绯红金光）
 *   7. galaxy    · 璀璨银河（深宇陨石蓝灰 + 璀璨液态银白 + 星芒闪烁）
 *   8. twilight  · 星夜暮紫（深星夜靛紫 + 幻紫银光）
 *   9. sunset    · 鎏金落日（深焦金暮橙 + 鎏金日光）
 *  10. porcelain · 冷瓷白月（深冷灰青瓷 + 月白冷光）
 *
 * V3.3 严格匹配与防误触规则：
 *   - 禁用单字「白」「黑」「灰」粗暴匹配，彻底杜绝“白茶/明白”误触变灰；
 *   - 支持最新主动交互标签实时响应（priorityTag），每次点选新场合/环境标签立即平滑变色；
 *   - 取消/叉掉标签后立即回退到基于当前剩余正文与剩余标签动态计算，全空时回落品牌默认「森境本色」。
 */

export type AuraKey =
  | 'default'
  | 'mist'
  | 'forest'
  | 'amber'
  | 'pink'
  | 'crimson'
  | 'galaxy'
  | 'twilight'
  | 'sunset'
  | 'porcelain';

export interface AuraMesh {
  /** 全屏底层主浅雾色 */
  base: string;
  /** 左上大光晕球 */
  orb1: string;
  /** 右下大光晕球 */
  orb2: string;
  /** 中右柔雾光晕球 */
  orb3: string;
}

export interface AuraPalette {
  key: AuraKey;
  /** 右上角状态胶囊展示的氛围名 */
  label: string;
  /** Hero 整卡背景渐变 */
  bgGradient: string;
  /** 大范围径向光晕与圆点颜色（RGB 三元组） */
  glowRgb: string;
  /** 高亮关键词与水滴主线条色 */
  stroke: string;
  /** 辅助装饰线条与光点色 */
  accent: string;
  /** 卡片微光边框色 */
  borderColor: string;
  /** 全屏动态弥散香雾流光背景色组 */
  mesh: AuraMesh;
}

export const AURA_KEYS: AuraKey[] = [
  'default',
  'mist',
  'forest',
  'amber',
  'pink',
  'crimson',
  'galaxy',
  'twilight',
  'sunset',
  'porcelain',
];

export const AURA_PALETTES: Record<AuraKey, AuraPalette> = {
  default: {
    key: 'default',
    label: '森境本色',
    bgGradient: 'linear-gradient(135deg, #132A21 0%, #1B3B2E 52%, #142E24 100%)',
    glowRgb: '216, 179, 106',
    stroke: '#E6C783',
    accent: '#FAF7F0',
    borderColor: 'rgba(216, 179, 106, 0.34)',
    mesh: { base: '#DDE7E0', orb1: '#B8D6C6', orb2: '#EED8B4', orb3: '#C8DFD2' },
  },
  mist: {
    key: 'mist',
    label: '冷雾雨蓝',
    bgGradient: 'linear-gradient(135deg, #0D2638 0%, #184866 52%, #103044 100%)',
    glowRgb: '102, 199, 236',
    stroke: '#8BD8F5',
    accent: '#E8F7FD',
    borderColor: 'rgba(102, 199, 236, 0.40)',
    mesh: { base: '#DCE8F0', orb1: '#B5D9EE', orb2: '#C7E6EE', orb3: '#C2DFF2' },
  },
  forest: {
    key: 'forest',
    label: '清透翠森',
    bgGradient: 'linear-gradient(135deg, #0C2E20 0%, #185A3E 52%, #103D2A 100%)',
    glowRgb: '111, 227, 178',
    stroke: '#8CECC3',
    accent: '#EAFBF3',
    borderColor: 'rgba(111, 227, 178, 0.40)',
    mesh: { base: '#DAE8E0', orb1: '#A8D8BE', orb2: '#E4DFBA', orb3: '#BCE2CC' },
  },
  amber: {
    key: 'amber',
    label: '琥珀暖木',
    bgGradient: 'linear-gradient(135deg, #2B1910 0%, #54301B 52%, #341E12 100%)',
    glowRgb: '236, 169, 90',
    stroke: '#F4C07A',
    accent: '#FFF4E4',
    borderColor: 'rgba(236, 169, 90, 0.42)',
    mesh: { base: '#EAE1D6', orb1: '#EED2AC', orb2: '#E5C4A0', orb3: '#ECD6BC' },
  },
  pink: {
    key: 'pink',
    label: '微醺粉樱',
    bgGradient: 'linear-gradient(135deg, #3B1829 0%, #6E2D4C 52%, #471D32 100%)',
    glowRgb: '248, 168, 200',
    stroke: '#FABBD4',
    accent: '#FFF0F6',
    borderColor: 'rgba(248, 168, 200, 0.42)',
    mesh: { base: '#EFE2E8', orb1: '#F0C6D6', orb2: '#F2D6C8', orb3: '#F0CEDC' },
  },
  crimson: {
    key: 'crimson',
    label: '炽烈绯红',
    bgGradient: 'linear-gradient(135deg, #330E16 0%, #661C2B 52%, #3E111B 100%)',
    glowRgb: '242, 107, 122',
    stroke: '#F7939F',
    accent: '#FFF0F2',
    borderColor: 'rgba(242, 107, 122, 0.42)',
    mesh: { base: '#EFE0E2', orb1: '#EEBCC4', orb2: '#F0CCB4', orb3: '#ECC2CA' },
  },
  galaxy: {
    key: 'galaxy',
    label: '璀璨银河',
    bgGradient: 'linear-gradient(135deg, #131824 0%, #2A3347 52%, #1A202E 100%)',
    glowRgb: '228, 238, 255',
    stroke: '#E4EEFF',
    accent: '#FFFFFF',
    borderColor: 'rgba(228, 238, 255, 0.42)',
    mesh: { base: '#DFE3EE', orb1: '#CFCBEC', orb2: '#C4D5EE', orb3: '#D2D8EC' },
  },
  twilight: {
    key: 'twilight',
    label: '星夜暮紫',
    bgGradient: 'linear-gradient(135deg, #1C1538 0%, #392A6E 52%, #231B45 100%)',
    glowRgb: '192, 168, 255',
    stroke: '#D2C0FF',
    accent: '#F4F0FF',
    borderColor: 'rgba(192, 168, 255, 0.42)',
    mesh: { base: '#E3DFF0', orb1: '#CFC4EE', orb2: '#C4D0F0', orb3: '#D6CCF0' },
  },
  sunset: {
    key: 'sunset',
    label: '鎏金落日',
    bgGradient: 'linear-gradient(135deg, #33200C 0%, #663E14 52%, #3D260E 100%)',
    glowRgb: '247, 198, 94',
    stroke: '#FAD682',
    accent: '#FFF8E8',
    borderColor: 'rgba(247, 198, 94, 0.42)',
    mesh: { base: '#EFE4D3', orb1: '#F4CFA0', orb2: '#F2DC9F', orb3: '#F2D2AA' },
  },
  porcelain: {
    key: 'porcelain',
    label: '冷瓷白月',
    bgGradient: 'linear-gradient(135deg, #1C2426 0%, #354246 52%, #232C2F 100%)',
    glowRgb: '230, 240, 238',
    stroke: '#E6F0EE',
    accent: '#FFFFFF',
    borderColor: 'rgba(230, 240, 238, 0.38)',
    mesh: { base: '#E1E9EA', orb1: '#C8DCDF', orb2: '#DCE5E8', orb3: '#CFE0E2' },
  },
};

export const DEFAULT_MESH: AuraMesh = AURA_PALETTES.default.mesh;

/**
 * 明确颜色词与强意象词（双字及以上完整词优先，严禁单字“白/黑/灰”误触）
 */
const DIRECT_COLOR_TRIGGERS: Array<{ aura: AuraKey; words: string[] }> = [
  { aura: 'galaxy', words: ['银河', '银色', '液态银', '星尘', '极光', '金属', '冰晶', '钻石', '星空'] },
  { aura: 'pink', words: ['玫瑰粉', '粉色', '粉樱', '樱花', '粉红', '粉嫩'] },
  { aura: 'crimson', words: ['勃艮第', '绯红', '酒红', '红玫瑰', '红酒', '晚霞', '火焰', '红色', '正红'] },
  { aura: 'mist', words: ['海蓝', '冰蓝', '蔚蓝', '天蓝', '蓝色'] },
  { aura: 'forest', words: ['翠绿', '墨绿', '森林绿', '绿色', '绿叶', '绿茶', '青苔'] },
  { aura: 'twilight', words: ['靛紫', '暮紫', '薰衣草', '紫色', '淡紫'] },
  { aura: 'sunset', words: ['落日', '日落', '鎏金', '金色', '橙色', '橘色', '落日橘'] },
  { aura: 'porcelain', words: ['冷瓷', '纯白', '雪白', '白衬衫', '月白', '皂感', '极简白'] },
  { aura: 'amber', words: ['琥珀', '焦糖', '棕色', '暖棕'] },
];

/** 文本意象关键词（权重 = 2） */
const TEXT_KEYWORDS: Array<{ aura: AuraKey; words: string[] }> = [
  { aura: 'mist', words: ['海风', '雨天', '雨后', '海洋', '海边', '海岸', '水汽', '雾气', '清晨', '海浪', '溪流', '湖畔', '雨声', '微凉'] },
  { aura: 'forest', words: ['雪松', '森林', '青苔', '苔藓', '草木', '青草', '松木', '柏木', '树荫', '山林', '鼠尾草', '竹林'] },
  { aura: 'amber', words: ['壁炉', '木质', '咖啡', '烟熏', '旧书', '纸页', '油墨', '沉香', '檀木', '檀香', '皮革', '拿铁', '烘焙', '炉火', '冬夜'] },
  { aura: 'pink', words: ['蜜桃', '少女', '初恋', '草莓', '甜软', '棉花糖', '桃花', '柔甜'] },
  { aura: 'crimson', words: ['石榴', '热恋', '辛辣', '玫瑰', '微醺', '炽热', '肉桂', '胡椒'] },
  { aura: 'galaxy', words: ['冷冽', '星河', '宇宙', '月陨', '星芒'] },
  { aura: 'twilight', words: ['星夜', '深夜', '午夜', '月光', '独处', '睡前', '鸢尾', '神秘', '安静', '静谧', '失眠', '麝香'] },
  { aura: 'sunset', words: ['柑橘', '阳光', '桂花', '蜂蜜', '夏日', '暖阳', '黄昏', '夕阳', '金桂', '橙花', '柠檬'] },
  { aura: 'porcelain', words: ['棉麻', '洁净', '棉被', '初雪', '白雪', '极简'] },
];

/** 场合 / 环境 / 灵感标签映射（单个标签精准映射） */
const TAG_TO_AURA: Array<{ aura: AuraKey; tags: string[] }> = [
  { aura: 'mist', tags: ['雨天', '海风', '运动', '毕业那晚的海风'] },
  { aura: 'forest', tags: ['户外', '旅行', '家里', '雨后旧书店', '雨后的旧书店'] },
  { aura: 'amber', tags: ['咖啡馆', '冬天', '办公室', '通勤', '冬夜壁炉', '冬夜壁炉与雪松'] },
  { aura: 'pink', tags: ['约会', '聚会'] },
  { aura: 'sunset', tags: ['晴天', '夏天', '外婆家的桂花'] },
  { aura: 'twilight', tags: ['睡前', '独处', '正式场合'] },
];

export interface PhotoAuraColors {
  glowRgb: string;
  bgGradient: string;
  stroke: string;
  mesh: AuraMesh;
}

export interface ResolvedAura {
  palette: AuraPalette;
  glowRgb: string;
  stroke: string;
  displayLabel: string;
  /** 0.38 ~ 0.49，明显柔和且不刺眼 */
  glowAlpha: number;
  /** 1 ~ 5，水滴星轨微光点数量 */
  orbitDots: number;
  photoBgGradient: string | null;
  fromPhoto: boolean;
  /** 联动全屏动态弥散香雾流光背景 */
  mesh: AuraMesh;
}

function matchTagAura(tag: string): AuraKey | null {
  const clean = tag.trim();
  if (!clean) return null;
  for (const group of TAG_TO_AURA) {
    if (group.tags.includes(clean)) return group.aura;
  }
  return null;
}

function matchDirectColorWord(text: string): AuraKey | null {
  if (!text.trim()) return null;
  let bestPos = -1;
  let bestLen = 0;
  let bestAura: AuraKey | null = null;

  for (const group of DIRECT_COLOR_TRIGGERS) {
    for (const word of group.words) {
      const idx = text.lastIndexOf(word);
      if (idx > bestPos || (idx === bestPos && idx !== -1 && word.length > bestLen)) {
        bestPos = idx;
        bestLen = word.length;
        bestAura = group.aura;
      }
    }
  }
  return bestAura;
}

/**
 * 按当前激活模式内容计算 Hero 实时氛围：
 *   0. 刚点选新标签（priorityTag）→ 立即响应这个刚点击的标签，解决“点第二个不变色”
 *   1. 刚点击灵感卡且未手改（lockedAura）→ 严格锁定该灵感卡色系
 *   2. 正文明确双字颜色词 → 直接锁定，不被旧标签覆盖
 *   3. 正文关键词（权重 2） + 剩余标签（权重 1）综合加权，确保叉掉标签后依据正文稳稳保持对应色
 *   4. 全空时回落品牌默认「森境本色」，绝不出现无故变灰
 */
export function resolveScentAura(params: {
  tags: string[];
  text: string;
  clueTotal: number;
  priorityTag?: string | null;
  lockedAura?: AuraKey | null;
  photoColors?: PhotoAuraColors | null;
}): ResolvedAura {
  const { tags, text, clueTotal, priorityTag, lockedAura, photoColors } = params;
  const trimmed = text.trim();

  let matched: AuraKey | null = null;

  // 0. 最新点选标签实时响应（确保每次新点一个场合或环境标签都能立即丝滑变色）
  if (priorityTag) {
    matched = matchTagAura(priorityTag);
  }

  // 1. 灵感卡显式锁定（点击绿卡→清透翠森、蓝卡→冷雾雨蓝、棕卡→琥珀暖木）
  if (!matched && lockedAura && lockedAura !== 'default') {
    matched = lockedAura;
  }

  // 2. 正文明确双字颜色词直接锁定
  if (!matched && trimmed) {
    matched = matchDirectColorWord(trimmed);
  }

  // 3. 正文意象关键词（权重 2） + 辅助标签（权重 1）加权得分
  if (!matched) {
    const scores = new Map<AuraKey, number>();
    const textHit = new Set<AuraKey>();

    if (trimmed) {
      for (const group of TEXT_KEYWORDS) {
        for (const w of group.words) {
          if (trimmed.includes(w)) {
            scores.set(group.aura, (scores.get(group.aura) ?? 0) + 2);
            textHit.add(group.aura);
          }
        }
      }
    }

    for (const rawTag of tags) {
      const hit = matchTagAura(rawTag);
      if (hit) {
        scores.set(hit, (scores.get(hit) ?? 0) + 1);
      }
    }

    let bestScore = 0;
    let bestAura: AuraKey | null = null;
    for (const [key, score] of scores.entries()) {
      if (
        score > bestScore ||
        (score === bestScore && score > 0 && bestAura && textHit.has(key) && !textHit.has(bestAura))
      ) {
        bestScore = score;
        bestAura = key;
      }
    }
    matched = bestAura;
  }

  const palette = AURA_PALETTES[matched ?? 'default'];

  const textBoost = Math.min(2, Math.floor(trimmed.length / 35));
  const richness = Math.min(5, clueTotal + textBoost);
  const baseAlpha = photoColors ? 0.44 : matched ? 0.40 : 0.32;
  const glowAlpha = Number(Math.min(0.49, baseAlpha + richness * 0.02).toFixed(3));
  const orbitDots = Math.max(1, Math.min(5, 1 + richness));

  return {
    palette,
    glowRgb: photoColors ? photoColors.glowRgb : palette.glowRgb,
    stroke: photoColors ? photoColors.stroke : palette.stroke,
    displayLabel: photoColors ? '照片光感' : palette.label,
    glowAlpha,
    orbitDots,
    photoBgGradient: photoColors ? photoColors.bgGradient : null,
    fromPhoto: Boolean(photoColors),
    mesh: photoColors ? photoColors.mesh : palette.mesh,
  };
}

/**
 * 原生 Canvas 抽色：将上传图片 base64 绘制到 24×24 离屏画布，
 * 生成高质感低明度整卡渐变 + 明亮柔和光晕色（异常时静默兜底返回 null）。
 */
export function extractDominantColors(base64: string): Promise<PhotoAuraColors | null> {
  return new Promise((resolve) => {
    if (!base64 || typeof document === 'undefined') {
      resolve(null);
      return;
    }
    const img = new Image();
    img.onload = () => {
      try {
        const size = 24;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);
        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let count = 0;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3];
          if (a < 120) continue;
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          if (lum < 24 || lum > 240) continue;
          rSum += r;
          gSum += g;
          bSum += b;
          count += 1;
        }
        if (count === 0) {
          resolve(null);
          return;
        }
        const avgR = Math.round(rSum / count);
        const avgG = Math.round(gSum / count);
        const avgB = Math.round(bSum / count);

        const dark = (v: number, factor: number, floor: number) =>
          Math.min(92, Math.max(floor, Math.round(v * factor + floor)));
        const d1 = `rgb(${dark(avgR, 0.22, 14)}, ${dark(avgG, 0.22, 18)}, ${dark(avgB, 0.22, 18)})`;
        const d2 = `rgb(${dark(avgR, 0.38, 22)}, ${dark(avgG, 0.38, 26)}, ${dark(avgB, 0.38, 26)})`;
        const d3 = `rgb(${dark(avgR, 0.26, 16)}, ${dark(avgG, 0.26, 20)}, ${dark(avgB, 0.26, 20)})`;

        const lift = (v: number) => Math.min(244, Math.round(v * 0.68 + 86));
        const lr = lift(avgR);
        const lg = lift(avgG);
        const lb = lift(avgB);

        const pastel = (v: number, mix: number) => Math.min(242, Math.round(v * mix + 236 * (1 - mix)));
        const mesh: AuraMesh = {
          base: `rgb(${pastel(avgR, 0.16)}, ${pastel(avgG, 0.16)}, ${pastel(avgB, 0.16)})`,
          orb1: `rgb(${pastel(avgR, 0.36)}, ${pastel(avgG, 0.36)}, ${pastel(avgB, 0.36)})`,
          orb2: `rgb(${pastel(avgR, 0.24)}, ${pastel(avgG, 0.28)}, ${pastel(avgB, 0.22)})`,
          orb3: `rgb(${pastel(avgR, 0.28)}, ${pastel(avgG, 0.26)}, ${pastel(avgB, 0.30)})`,
        };

        resolve({
          glowRgb: `${lr}, ${lg}, ${lb}`,
          bgGradient: `linear-gradient(135deg, ${d1} 0%, ${d2} 52%, ${d3} 100%)`,
          stroke: `rgb(${Math.min(250, lr + 14)}, ${Math.min(250, lg + 14)}, ${Math.min(250, lb + 14)})`,
          mesh,
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = `data:image/jpeg;base64,${base64}`;
  });
}
