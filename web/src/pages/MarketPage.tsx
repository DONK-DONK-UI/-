/**
 * 气味市集 · 灵感展厅（Phase 4 视觉与交互升级）
 *
 * 100% 纯前端展示与跳转联动，不改动后端接口与路由结构：
 *   1. 顶部深林绿杂志感展厅头图（含「灵感展厅 · 实体市集筹备中」轻徽章）
 *   2. 横向香调筛选条（真实过滤下方作品）
 *   3. 双列杂志风「气味作品画廊」（6 款丝绒渐变 + 纤细 SVG 纹样示范作品，点击弹出气味档案详情抽屉）
 *   4. 底部专题「经典香材风味志」（6 张横向可滑香材卡片，点击一键带入首页调香台）
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, ChevronLeft, ChevronRight, Sparkles, X } from 'lucide-react';

import { AppShell } from '../components/AppShell';
import { AstroReverseCard } from '../components/AstroReverseCard';
import { FeelingRadar } from '../components/v2/ScentReport';
import { rememberDemoWork } from '../lib/demo-engine';
import type { AuraKey } from '../lib/scent-aura';
import { PRESET_SCENTS_PUBLIC, type NoteCategory, type PresetScentPublic } from '../lib/preset-scents';

const CATEGORIES: NoteCategory[] = ['全部', '木质调', '茶香调', '柑橘水生', '花果调', '琥珀焚香'];

interface MarketSpecimen {
  id: string;
  code: string;
  title: string;
  category: Exclude<NoteCategory, '全部'>;
  aura: AuraKey;
  gradient: string;
  accent: string;
  svgKind: 'drop' | 'wave' | 'ember' | 'blossom' | 'tea' | 'moon';
  coreNotes: string;
  excerpt: string;
  story: string;
  pyramid: {
    top: string;
    heart: string;
    base: string;
  };
  moods: string[];
  promptText: string;
}

const MARKET_WORKS: MarketSpecimen[] = [
  {
    id: 'old-bookstore',
    code: 'NO. 01',
    title: '雨后旧书店',
    category: '木质调',
    aura: 'forest',
    gradient: 'linear-gradient(145deg, #0C2E20 0%, #185A3E 54%, #103D2A 100%)',
    accent: '#8CECC3',
    svgKind: 'drop',
    coreNotes: '雪松 · 旧纸 · 青苔',
    excerpt: '潮湿石板路与泛黄纸页的安静时刻',
    story: '梅雨季傍晚推开巷口旧书店的木门，门外石板路的湿气跟着进来，混着泛黄书页、一点油墨和雪松书架的干木味。窗外雨声细密，店里安静得能听见翻页声。',
    pyramid: {
      top: '雨后青苔 · 佛手柑 · 微凉水汽',
      heart: '泛黄纸页 · 淡淡油墨 · 白茶',
      base: '雪松木 · 岩兰草 · 干燥檀香',
    },
    moods: ['沉静', '书卷气', '雨后松木'],
    promptText: '梅雨季的傍晚推开巷口旧书店的木门，潮湿的石板路气息混着泛黄纸页、淡淡油墨与雪松书架香，窗外雨声细密，心里格外安静。',
  },
  {
    id: 'sea-breeze',
    code: 'NO. 02',
    title: '毕业那晚的海风',
    category: '柑橘水生',
    aura: 'mist',
    gradient: 'linear-gradient(145deg, #0D2638 0%, #184866 54%, #103044 100%)',
    accent: '#8BD8F5',
    svgKind: 'wave',
    coreNotes: '柑橘 · 海盐 · 白茶',
    excerpt: '咸润晚风与橘色路灯下的轻盈不舍',
    story: '六月毕业饭散场，和几个朋友沿着海边走到半夜。微凉带咸的风吹透白衬衫，远处亮着橘色路灯，空气里有青橘皮和白茶的干净回甘，有点不舍，人却很松快。',
    pyramid: {
      top: '青皮柑橘 · 海盐微风 · 柠檬叶',
      heart: '清透白茶 · 鼠尾草 · 晚风露气',
      base: '浮木 · 洁净麝香 · 龙涎香',
    },
    moods: ['清爽', '少年感', '微咸海风'],
    promptText: '六月毕业聚餐散场后，和朋友沿着海岸线走到深夜。咸润微凉的海风拂过白衬衫，远处有橘色路灯和淡淡柑橘白茶的清甜，既不舍又轻盈。',
  },
  {
    id: 'winter-fireplace',
    code: 'NO. 03',
    title: '冬夜壁炉',
    category: '琥珀焚香',
    aura: 'amber',
    gradient: 'linear-gradient(145deg, #2B1910 0%, #54301B 54%, #341E12 100%)',
    accent: '#F4C07A',
    svgKind: 'ember',
    coreNotes: '烟熏木 · 琥珀 · 沉香',
    excerpt: '松木噼啪作响的微醺木质暖意',
    story: '下雪的夜里待在山间木屋，壁炉里的老松木烧得噼啪响，烟熏木味混着一点焦糖和暖琥珀散开。窗外冷得干净，屋里暖得踏实。',
    pyramid: {
      top: '粉红胡椒 · 烤松针 · 微辛肉桂',
      heart: '壁炉烟熏木 · 沉香 · 烘焙咖啡豆',
      base: '暖琥珀 · 乌木 · 丝绒香草',
    },
    moods: ['温暖包裹', '微醺木火', '冬夜壁炉'],
    promptText: '下雪的冬夜窝在木屋里，壁炉里的松木噼啪作响，带着微醺的烟熏木质与琥珀暖意，窗外是清冽干净的冷空气。',
  },
  {
    id: 'osmanthus-breeze',
    code: 'NO. 04',
    title: '晚风与桂花',
    category: '花果调',
    aura: 'sunset',
    gradient: 'linear-gradient(145deg, #33200C 0%, #663E14 54%, #3D260E 100%)',
    accent: '#FAD682',
    svgKind: 'blossom',
    coreNotes: '金桂 · 蜂蜜 · 乌龙',
    excerpt: '推开小院木门时扑面而来的秋日暖甜',
    story: '秋分前后回到外婆的小院，刚推开木门便撞进满树金桂的蜜杏甜暖中，廊下晒着刚洗好的棉被，屋里正慢火煮着乌龙清茶，温柔而笃定。',
    pyramid: {
      top: '秋橘皮 · 蜜杏 · 晚风清露',
      heart: '金桂花 · 炭焙乌龙 · 栀子花蕊',
      base: '暖蜂蜜 · 绒面革 · 淡木麝香',
    },
    moods: ['秋日暖甜', '治愈归属', '温柔花茶'],
    promptText: '秋分前后回到外婆的小院，刚推开木门就闻到满树金桂的暖甜，廊下晒着刚洗好的棉被，屋里正慢火煮着乌龙清茶，温柔又安心。',
  },
  {
    id: 'white-tea-room',
    code: 'NO. 05',
    title: '静谧白茶室',
    category: '茶香调',
    aura: 'twilight',
    gradient: 'linear-gradient(145deg, #1C1538 0%, #392A6E 54%, #231B45 100%)',
    accent: '#D2C0FF',
    svgKind: 'tea',
    coreNotes: '白茶 · 鸢尾 · 麝香',
    excerpt: '雨幕微暗时独自沏一壶清茶的沉静',
    story: '夜色微垂的书房里只亮一盏暖灯，热水注入白毫银针的瞬间，清透茶烟与柔粉鸢尾缓缓升腾，留下一抹像棉麻衬衫般克制干净的余香。',
    pyramid: {
      top: '白毫银针 · 绿佛手柑 · 露水',
      heart: '鸢尾根 · 紫罗兰叶 · 清透茶烟',
      base: '白麝香 · 浅色雪松 · 绒棉',
    },
    moods: ['独处冥想', '克制茶气', '月下清雅'],
    promptText: '夜色微暗的安静书房里独自沏一壶白茶，清透的茶烟混着柔和鸢尾与干净棉麻的气息，克制、沉静又让人彻底放松。',
  },
  {
    id: 'rose-evening',
    code: 'NO. 06',
    title: '微醺玫瑰夜',
    category: '花果调',
    aura: 'pink',
    gradient: 'linear-gradient(145deg, #3B1829 0%, #6E2D4C 54%, #471D32 100%)',
    accent: '#FABBD4',
    svgKind: 'moon',
    coreNotes: '玫瑰 · 蜜桃 · 香槟',
    excerpt: '灯火摇曳间克制而温柔的浪漫余韵',
    story: '微凉的夜里碰了一杯起泡香槟，先是清甜的白桃气，风一吹过来又带着湿漉漉的玫瑰和一点羊绒木暖意。不腻人，也不张扬，凑近才闻得出后劲。',
    pyramid: {
      top: '起泡香槟 · 粉红蜜桃 · 荔枝',
      heart: '带露玫瑰 · 牡丹 · 柔光粉樱',
      base: '浅琥珀 · 羊绒木 · 贴肤麝香',
    },
    moods: ['浪漫微醺', '丝绒玫瑰', '轻熟温柔'],
    promptText: '微凉的约会夜晚，杯中起泡香槟混着清甜白桃与带露玫瑰的温柔花香，灯火摇曳，克制、微醺又让人念念不忘。',
  },
];

interface IngredientCard {
  id: string;
  cn: string;
  en: string;
  category: Exclude<NoteCategory, '全部'>;
  aura: AuraKey;
  desc: string;
  promptText: string;
  icon: 'cedar' | 'tea' | 'bergamot' | 'vetiver' | 'osmanthus' | 'amber';
}

const CLASSIC_INGREDIENTS: IngredientCard[] = [
  {
    id: 'cedar',
    cn: '雪松',
    en: 'Cedar',
    category: '木质调',
    aura: 'forest',
    desc: '雨后木屋般的干燥清冽，沉稳留香',
    promptText: '想要以雪松为主调的干净木质香，像雨后山间木屋般的干燥清冽，克制、沉稳、不甜腻。',
    icon: 'cedar',
  },
  {
    id: 'white-tea',
    cn: '白茶',
    en: 'White Tea',
    category: '茶香调',
    aura: 'porcelain',
    desc: '微凉清透的嫩叶茶气，克制舒展',
    promptText: '想要以白茶为主调的清透茶香，带着微凉嫩叶茶气与干净棉麻质感，适合日常独处与安静工作。',
    icon: 'tea',
  },
  {
    id: 'bergamot',
    cn: '佛手柑',
    en: 'Bergamot',
    category: '柑橘水生',
    aura: 'mist',
    desc: '清晨剥开青皮柑橘的明亮微酸',
    promptText: '想要以佛手柑开场的明亮柑橘水生香，像清晨剥开青皮柑橘的微酸清香，伴着海风般轻盈透亮。',
    icon: 'bergamot',
  },
  {
    id: 'vetiver',
    cn: '岩兰草',
    en: 'Vetiver',
    category: '木质调',
    aura: 'forest',
    desc: '雨后泥土与草根交织的深沉大地感',
    promptText: '想要以岩兰草为底蕴的大地木质香，带着雨后湿润泥土、青苔与草根的深沉气息，高级耐闻。',
    icon: 'vetiver',
  },
  {
    id: 'osmanthus',
    cn: '金桂',
    en: 'Osmanthus',
    category: '花果调',
    aura: 'sunset',
    desc: '秋风拂过院落的蜜杏甜暖花香',
    promptText: '想要以金桂为核心的秋日花茶香，像秋风拂过小院时的蜜杏暖甜，搭配一点清茶中和甜度。',
    icon: 'osmanthus',
  },
  {
    id: 'amber',
    cn: '暖琥珀',
    en: 'Amber',
    category: '琥珀焚香',
    aura: 'amber',
    desc: '树脂与木火余温般的绒感包裹',
    promptText: '想要以暖琥珀为尾调的木质焚香，像树脂与冬夜木火余温般的丝绒包裹感，温暖而有故事感。',
    icon: 'amber',
  },
];

function SpecimenSvg({ kind, color }: { kind: MarketSpecimen['svgKind']; color: string }) {
  if (kind === 'wave') {
    return (
      <svg className="market-card__svg" viewBox="0 0 120 88" fill="none" aria-hidden="true">
        <circle cx="84" cy="36" r="24" stroke={color} strokeWidth="0.9" strokeDasharray="2.5 4" opacity="0.55" />
        <path d="M16 58C32 46 48 46 64 58C80 70 96 70 112 58" stroke={color} strokeWidth="1" opacity="0.7" />
        <path d="M22 68C38 56 54 56 70 68C86 80 100 78 112 68" stroke="#FFFFFF" strokeWidth="0.8" opacity="0.38" />
        <circle cx="84" cy="36" r="3" fill={color} opacity="0.85" />
      </svg>
    );
  }
  if (kind === 'ember') {
    return (
      <svg className="market-card__svg" viewBox="0 0 120 88" fill="none" aria-hidden="true">
        <path d="M78 16C78 16 62 38 62 52C62 61.5 69.2 69 78 69C86.8 69 94 61.5 94 52C94 38 78 16 78 16Z" stroke={color} strokeWidth="1" opacity="0.68" />
        <path d="M78 32C78 32 70 44 70 52C70 56.8 73.6 60.5 78 60.5C82.4 60.5 86 56.8 86 52C86 44 78 32 78 32Z" stroke="#FFFFFF" strokeWidth="0.85" opacity="0.4" />
        <circle cx="48" cy="30" r="2" fill={color} opacity="0.75" />
        <circle cx="100" cy="24" r="1.6" fill="#FFFFFF" opacity="0.45" />
      </svg>
    );
  }
  if (kind === 'blossom') {
    return (
      <svg className="market-card__svg" viewBox="0 0 120 88" fill="none" aria-hidden="true">
        <circle cx="80" cy="44" r="26" stroke={color} strokeWidth="0.85" strokeDasharray="3 4" opacity="0.52" />
        <path d="M80 22V66M58 44H102M65 29L95 59M95 29L65 59" stroke={color} strokeWidth="0.85" opacity="0.45" />
        <circle cx="80" cy="44" r="5" stroke="#FFFFFF" strokeWidth="0.9" opacity="0.7" />
        <circle cx="44" cy="58" r="2" fill={color} opacity="0.8" />
      </svg>
    );
  }
  if (kind === 'tea') {
    return (
      <svg className="market-card__svg" viewBox="0 0 120 88" fill="none" aria-hidden="true">
        <ellipse cx="78" cy="56" rx="28" ry="11" stroke={color} strokeWidth="0.95" opacity="0.6" />
        <path d="M68 46C64 36 74 30 70 20" stroke={color} strokeWidth="0.95" opacity="0.65" />
        <path d="M84 44C80 34 90 28 86 18" stroke="#FFFFFF" strokeWidth="0.8" opacity="0.42" />
        <circle cx="98" cy="28" r="2" fill={color} opacity="0.8" />
      </svg>
    );
  }
  if (kind === 'moon') {
    return (
      <svg className="market-card__svg" viewBox="0 0 120 88" fill="none" aria-hidden="true">
        <path d="M84 22A22 22 0 1 0 100 58A17 17 0 1 1 84 22Z" stroke={color} strokeWidth="1" opacity="0.72" />
        <circle cx="76" cy="44" r="30" stroke="#FFFFFF" strokeWidth="0.75" strokeDasharray="2 4" opacity="0.32" />
        <circle cx="52" cy="28" r="2" fill={color} opacity="0.8" />
      </svg>
    );
  }
  return (
    <svg className="market-card__svg" viewBox="0 0 120 88" fill="none" aria-hidden="true">
      <circle cx="80" cy="44" r="26" stroke={color} strokeWidth="0.85" strokeDasharray="3 4" opacity="0.52" />
      <path d="M80 20C80 20 66 38 66 50C66 57.7 72.3 64 80 64C87.7 64 94 57.7 94 50C94 38 80 20 80 20Z" stroke={color} strokeWidth="1" opacity="0.7" />
      <path d="M80 31V58" stroke="#FFFFFF" strokeWidth="0.75" opacity="0.42" />
    </svg>
  );
}

function IngredientIcon({ kind }: { kind: IngredientCard['icon'] }) {
  if (kind === 'cedar') {
    return (
      <svg viewBox="0 0 24 24" fill="none" width="18" height="18" aria-hidden="true">
        <path d="M12 3L6.5 11H10L5.5 17H18.5L14 11H17.5L12 3Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M12 17V21" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === 'tea') {
    return (
      <svg viewBox="0 0 24 24" fill="none" width="18" height="18" aria-hidden="true">
        <path d="M5 17C5 10.5 10.5 5 18 5C18 12.5 12.5 18 6 18" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M5 18L13 10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === 'bergamot') {
    return (
      <svg viewBox="0 0 24 24" fill="none" width="18" height="18" aria-hidden="true">
        <circle cx="12" cy="13" r="7" stroke="currentColor" strokeWidth="1.5" />
        <path d="M12 6C12 4.5 13.5 3.5 15.5 3.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        <path d="M12 13L16 10" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === 'vetiver') {
    return (
      <svg viewBox="0 0 24 24" fill="none" width="18" height="18" aria-hidden="true">
        <path d="M12 20V5M12 20C9 16 7 12 7 7M12 20C15 16 17 12 17 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === 'osmanthus') {
    return (
      <svg viewBox="0 0 24 24" fill="none" width="18" height="18" aria-hidden="true">
        <circle cx="12" cy="12" r="2.2" stroke="currentColor" strokeWidth="1.4" />
        <path d="M12 4V8M12 16V20M4 12H8M16 12H20" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" width="18" height="18" aria-hidden="true">
      <path d="M12 3.5C12 3.5 6.5 10.2 6.5 14.5C6.5 17.5 8.96 20 12 20C15.04 20 17.5 17.5 17.5 14.5C17.5 10.2 12 3.5 12 3.5Z" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

/**
 * 桌面端横向列表交互 Hook：
 * 1. 实时计算左右边界状态，配合圆形 < / > 按钮平滑滚动（±320px）；
 * 2. 支持鼠标按住左右拖拽滚动（grab / grabbing），移动超过 6px 时拦截误触 click。
 */
function useHorizontalRail(depKey: string | number) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);
  const [dragging, setDragging] = useState(false);
  const dragState = useRef({
    active: false,
    startX: 0,
    startScrollLeft: 0,
    moved: false,
    suppressClick: false,
  });

  const updateBounds = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    setCanLeft(el.scrollLeft > 4);
    setCanRight(maxScroll - el.scrollLeft > 4);
  }, []);

  useEffect(() => {
    updateBounds();
    const t = window.setTimeout(updateBounds, 80);
    window.addEventListener('resize', updateBounds);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('resize', updateBounds);
    };
  }, [updateBounds, depKey]);

  const scrollByStep = useCallback((dir: -1 | 1) => {
    const el = ref.current;
    if (!el) return;
    el.scrollBy({ left: dir * 320, behavior: 'smooth' });
  }, []);

  const onMouseDown = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const el = ref.current;
    if (!el) return;
    dragState.current = {
      active: true,
      startX: e.clientX,
      startScrollLeft: el.scrollLeft,
      moved: false,
      suppressClick: false,
    };
    setDragging(true);
  }, []);

  const onMouseMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const st = dragState.current;
    if (!st.active) return;
    const el = ref.current;
    if (!el) return;
    const dx = e.clientX - st.startX;
    if (Math.abs(dx) > 6) {
      st.moved = true;
      st.suppressClick = true;
    }
    if (st.moved) {
      e.preventDefault();
      el.scrollLeft = st.startScrollLeft - dx;
    }
  }, []);

  const endDrag = useCallback(() => {
    if (!dragState.current.active) return;
    dragState.current.active = false;
    setDragging(false);
    if (dragState.current.suppressClick) {
      window.setTimeout(() => {
        dragState.current.suppressClick = false;
      }, 60);
    }
  }, []);

  const onClickCapture = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (dragState.current.suppressClick) {
      e.preventDefault();
      e.stopPropagation();
      dragState.current.suppressClick = false;
    }
  }, []);

  return {
    ref,
    canLeft,
    canRight,
    dragging,
    scrollByStep,
    railProps: {
      onScroll: updateBounds,
      onMouseDown,
      onMouseMove,
      onMouseUp: endDrag,
      onMouseLeave: endDrag,
      onClickCapture,
    },
  };
}

function RailArrowControls({
  label,
  canLeft,
  canRight,
  onPrev,
  onNext,
}: {
  label: string;
  canLeft: boolean;
  canRight: boolean;
  onPrev: () => void;
  onNext: () => void;
}) {
  const btnStyle = (enabled: boolean): React.CSSProperties => ({
    width: 32,
    height: 32,
    borderRadius: '50%',
    border: `1px solid ${enabled ? 'rgba(31, 68, 50, 0.28)' : 'rgba(31, 68, 50, 0.12)'}`,
    background: enabled ? '#F4F8F5' : 'rgba(244, 248, 245, 0.55)',
    color: enabled ? '#1F4432' : 'rgba(31, 68, 50, 0.28)',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: enabled ? 'pointer' : 'not-allowed',
    transition: 'all 160ms ease',
    flexShrink: 0,
  });

  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }} aria-label={`${label}左右切换`}>
      <button
        type="button"
        aria-label={`${label}向左滑动`}
        disabled={!canLeft}
        onClick={onPrev}
        style={btnStyle(canLeft)}
      >
        <ChevronLeft size={16} />
      </button>
      <button
        type="button"
        aria-label={`${label}向右滑动`}
        disabled={!canRight}
        onClick={onNext}
        style={btnStyle(canRight)}
      >
        <ChevronRight size={16} />
      </button>
    </div>
  );
}

export function MarketPage() {
  const navigate = useNavigate();
  const [category, setCategory] = useState<NoteCategory>('全部');
  const [selectedWork, setSelectedWork] = useState<PresetScentPublic | null>(null);
  const [selectedSpec, setSelectedSpec] = useState<string>('');
  const [voucherOpen, setVoucherOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [savedWorkId, setSavedWorkId] = useState<string>('');

  const openSpecimen = (work: PresetScentPublic) => {
    const specs = Object.keys(work.price_tiers);
    const defaultSpec = specs.find((s) => s.includes('30ml')) ?? specs[0] ?? '';
    setSelectedWork(work);
    setSelectedSpec(defaultSpec);
    setVoucherOpen(false);
    setCopiedCode(false);
    setSavedWorkId('');
  };

  const savePresetToMyWorks = (work: PresetScentPublic, spec: string) => {
    const price = work.price_tiers[spec] ?? 0;
    const workId = `demo_preset_${work.preset_id.toLowerCase()}_${Date.now().toString(36)}`;
    const nowIso = new Date().toISOString();
    rememberDemoWork({
      id: workId,
      name: `${work.name}（${spec}）`,
      tagline: `${work.preset_id} · ${work.badge} · ¥${price}`,
      description: work.story,
      cover: '/assets/covers/cover-01.svg',
      certificateId: `${work.preset_id}-${spec}`,
      fingerprint: `PRESET-${work.preset_id}`,
      feelingProfile: [],
      interpretation: {
        feelings: work.moods,
        quote: '',
        source: `来自气味市集「${work.name}」${spec}（¥${price}）`,
        translation: work.evidence_refs.join('；'),
        generatedBy: 'template',
      },
      sourceText: `${work.name} · ${work.notes_pyramid.top}`,
      createdAt: nowIso,
      isOwner: true,
      feeling24D: work.feeling_24d,
      evidence_refs: work.evidence_refs,
      evidenceStatus: 'PRESET',
    });
    setSavedWorkId(workId);
    setVoucherOpen(true);
  };

  const specSubtitle = (spec: string) => {
    if (spec.includes('10ml')) return '试香装';
    if (spec.includes('30ml')) return '主力瓶';
    if (spec.includes('50ml')) return '礼盒装';
    return '标准装';
  };

  const durationText = (spec: string) => {
    if (spec.includes('10ml')) return '约 15 天';
    if (spec.includes('30ml')) return '约 30–45 天';
    if (spec.includes('50ml')) return '约 60 天';
    return '约 30 天';
  };

  const sweetnessText = (level: PresetScentPublic['sweetness_level']) => {
    if (level === 'LOW') return '无甜 · 清冽干爽';
    if (level === 'MEDIUM') return '微甜 · 柔和平衡';
    return '醇甜 · 温暖浓郁';
  };

  const spaceText = (family: PresetScentPublic['scent_family']) => {
    if (family === '茶香调') return '书房 / 办公桌 / 玄关';
    if (family === '柑橘水生') return '客厅 / 浴室 / 书桌';
    if (family === '木质调') return '书房 / 客厅 / 冥想角';
    if (family === '花果调') return '卧室 / 梳妆台 / 客厅';
    return '客厅 / 会客室 / 卧室';
  };

  const filtered = category === '全部'
    ? PRESET_SCENTS_PUBLIC
    : PRESET_SCENTS_PUBLIC.filter((w) => w.scent_family === category);
  const valuePicks = filtered.filter((w) => w.tier === 'value_pick');
  const luxuryReserves = filtered.filter((w) => w.tier === 'luxury_reserve');
  const luxuryRail = useHorizontalRail(`${category}-${luxuryReserves.length}`);
  const ingredientRail = useHorizontalRail(CLASSIC_INGREDIENTS.length);

  const goMakeWithInspiration = (payload: { text: string; aura: AuraKey; title: string }) => {
    setSelectedWork(null);
    navigate('/app/make', {
      state: { marketInspiration: payload },
    });
  };

  return (
    <AppShell title="气味市集">
      <div className="market-page">
        {/* 1. 顶部深林绿杂志感展厅头图（紧凑高度 ~135px） */}
        <section className="market-hero">
          <span className="market-hero__glow" aria-hidden="true" />
          <svg className="market-hero__ornament" viewBox="0 0 210 136" fill="none" aria-hidden="true">
            <circle cx="156" cy="64" r="48" stroke="#E6C783" strokeWidth="0.9" strokeDasharray="3 5" opacity="0.38" />
            <ellipse cx="156" cy="64" rx="70" ry="22" transform="rotate(-16 156 64)" stroke="#FAF7F0" strokeWidth="0.8" opacity="0.2" />
            <path d="M156 30C156 30 139 54 139 70C139 79.4 146.6 87 156 87C165.4 87 173 79.4 173 70C173 54 156 30 156 30Z" stroke="#E6C783" strokeWidth="1.05" opacity="0.48" />
            <circle cx="110" cy="42" r="2" fill="#E6C783" opacity="0.72" />
          </svg>

          <div className="scent-dust" aria-hidden="true">
            <i /><i /><i /><i /><i /><i />
          </div>
          <div className="market-hero__top">
            <span className="market-hero__eyebrow">THE SCENT MARKET</span>
            <span className="market-hero__badge">官方香氛商店 · 手工现调</span>
          </div>
          <h1>让气味，在相遇中<em>延续</em></h1>
          <p>每一缕香，都源自一段真实的生活线索。</p>
        </section>

        {/* 正规品牌服务保障条 */}
        <div className="brand-trust-bar" aria-label="品牌服务保障">
          <span>✦ 天然植物扩香基液</span>
          <span>·</span>
          <span>✦ 独立编号现调</span>
          <span>·</span>
          <span>✦ 含玻璃瓶与藤条</span>
          <span>·</span>
          <span>✦ 支持线下试闻</span>
        </div>

        {/* 2. 横向香调筛选条（真实过滤下方 6 款作品） */}
        <nav className="market-filters scrollbar-hide" aria-label="按香调筛选作品">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`market-filter-pill ${category === cat ? 'is-active' : ''}`}
              aria-pressed={category === cat}
              onClick={() => setCategory(cat)}
            >
              {cat}
            </button>
          ))}
        </nav>

        {/* 3. 第一区块（C 位置顶）：高性价比推荐榜 */}
        {valuePicks.length > 0 && (
          <section className="market-tier-block" aria-label="高性价比推荐榜">
            <div className="market-tier-head">
              <h2>高性价比推荐榜</h2>
              <span>摊位人气精选 · 闭眼入不踩雷</span>
            </div>
            <div className="market-gallery">
              {valuePicks.map((work, idx) => (
                <button
                  key={work.preset_id}
                  type="button"
                  style={{ animationDelay: `${idx * 40}ms` }}
                  className={`market-card-v4 stagger-card ${work.rank === 1 ? 'luxury-sheen' : ''}`}
                  onClick={() => openSpecimen(work)}
                >
                  <div className="market-card-v4__cover" style={{ background: work.gradient }}>
                    <div className="market-card-v4__cover-top">
                      <span className="market-card-v4__code market-card-v4__code--top">{work.badge}</span>
                      <span className="market-card-v4__tag">{work.scent_family}</span>
                    </div>
                    <SpecimenSvg kind={work.svgKind} color={work.accent} />
                  </div>
                  <div className="market-card-v4__body">
                    <span className="market-card-v4__endorse">
                      {work.rank === 1 ? '本周热选 · 98% 好评' : '经典常青'}
                    </span>
                    <div className="market-card-v4__title-row">
                      <h2>{work.name}</h2>
                      <strong className="market-card-v4__price">{work.starting_price_text}</strong>
                    </div>
                    <span className="market-card-v4__notes">{work.notes_pyramid.top}</span>
                    <p>{work.story}</p>
                    <div className="market-card-v4__spec-foot">30ml · 约扩香 45 天</div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* 4. 第二区块（顺延下沉）：高奢典藏系列 */}
        {luxuryReserves.length > 0 && (
          <section className="market-tier-block" aria-label="高奢典藏系列">
            <div className="market-tier-head" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <div>
                <h2>高奢典藏系列</h2>
                <span>沙龙进阶定制 · 礼盒典藏</span>
              </div>
              <RailArrowControls
                label="高奢典藏系列"
                canLeft={luxuryRail.canLeft}
                canRight={luxuryRail.canRight}
                onPrev={() => luxuryRail.scrollByStep(-1)}
                onNext={() => luxuryRail.scrollByStep(1)}
              />
            </div>
            <div
              ref={luxuryRail.ref}
              {...luxuryRail.railProps}
              className="market-snap-rail scrollbar-hide"
              style={{
                cursor: luxuryRail.dragging ? 'grabbing' : 'grab',
                scrollSnapType: luxuryRail.dragging ? 'none' : undefined,
                userSelect: luxuryRail.dragging ? 'none' : undefined,
              }}
            >
              {luxuryReserves.map((work, idx) => (
                <button
                  key={work.preset_id}
                  type="button"
                  style={{ animationDelay: `${idx * 40}ms` }}
                  className="market-card-v4 stagger-card luxury-sheen"
                  onClick={() => openSpecimen(work)}
                >
                  <div className="market-card-v4__cover" style={{ background: work.gradient }}>
                    <div className="market-card-v4__cover-top">
                      <span className="market-card-v4__code">{work.badge}</span>
                      <span className="market-card-v4__tag">{work.scent_family}</span>
                    </div>
                    <SpecimenSvg kind={work.svgKind} color={work.accent} />
                  </div>
                  <div className="market-card-v4__body">
                    <span className="market-card-v4__endorse">限定典藏</span>
                    <div className="market-card-v4__title-row">
                      <h2>{work.name}</h2>
                      <strong className="market-card-v4__price">{work.starting_price_text}</strong>
                    </div>
                    <span className="market-card-v4__notes">{work.notes_pyramid.top}</span>
                    <p>{work.story}</p>
                    <div className="market-card-v4__spec-foot">30ml / 50ml 礼盒 · 约扩香 45–60 天</div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* 4. 底部专题：「经典香材风味志」 */}
        <section className="market-ingredients" aria-label="经典香材风味志">
          <div className="market-ingredients__head" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div>
              <h3>经典香材风味志</h3>
              <span>认识气味背后的自然线索</span>
            </div>
            <RailArrowControls
              label="经典香材风味志"
              canLeft={ingredientRail.canLeft}
              canRight={ingredientRail.canRight}
              onPrev={() => ingredientRail.scrollByStep(-1)}
              onNext={() => ingredientRail.scrollByStep(1)}
            />
          </div>
          <div
            ref={ingredientRail.ref}
            {...ingredientRail.railProps}
            className="market-ingredients__rail scrollbar-hide"
            style={{
              cursor: ingredientRail.dragging ? 'grabbing' : 'grab',
              scrollSnapType: ingredientRail.dragging ? 'none' : undefined,
              userSelect: ingredientRail.dragging ? 'none' : undefined,
            }}
          >
            {CLASSIC_INGREDIENTS.map((item) => (
              <button
                key={item.id}
                type="button"
                className="market-ingredient-card"
                onClick={() => goMakeWithInspiration({
                  text: item.promptText,
                  aura: item.aura,
                  title: `${item.cn} ${item.en}`,
                })}
              >
                <div className="market-ingredient-card__top">
                  <span className="market-ingredient-card__icon">
                    <IngredientIcon kind={item.icon} />
                  </span>
                  <span className="market-ingredient-card__cat">{item.category}</span>
                </div>
                <strong>{item.cn}</strong>
                <em className="market-ingredient-card__en">{item.en}</em>
                <p>{item.desc}</p>
              </button>
            ))}
          </div>
        </section>
      </div>

      {/* 气味档案详情抽屉弹窗 */}
      {selectedWork && (
        <div
          className="sheet-backdrop"
          role="dialog"
          aria-modal="true"
            aria-label={`${selectedWork.name} 气味档案详情`}
          onClick={() => setSelectedWork(null)}
        >
          <div className="sheet market-detail-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet__handle" aria-hidden="true" />
            <div className="market-detail__cover" style={{ background: selectedWork.gradient }}>
              <button
                type="button"
                className="market-detail__close"
                onClick={() => setSelectedWork(null)}
                aria-label="关闭详情"
              >
                <X size={17} />
              </button>
              <SpecimenSvg kind={selectedWork.svgKind} color={selectedWork.accent} />
              <div className="market-detail__cover-meta">
                <span>{selectedWork.preset_id} · {selectedWork.badge} · {selectedWork.scent_family}</span>
                <h2>{selectedWork.name}</h2>
                <small>{selectedWork.starting_price_text}</small>
              </div>
            </div>

            <p className="market-detail__story">{selectedWork.story}</p>

            {/* 并排可点选规格卡片 */}
            <div className="market-spec-grid" role="radiogroup" aria-label="选择规格">
              {Object.entries(selectedWork.price_tiers).map(([spec, price]) => {
                const active = selectedSpec === spec;
                return (
                  <button
                    key={spec}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`market-spec-card ${active ? 'is-active' : ''}`}
                    onClick={() => {
                      setSelectedSpec(spec);
                      setVoucherOpen(false);
                      setCopiedCode(false);
                    }}
                  >
                    <span className="market-spec-card__vol">{spec}</span>
                    <small className="market-spec-card__sub">{specSubtitle(spec)}</small>
                    <strong className="market-spec-card__price">¥{price}</strong>
                  </button>
                );
              })}
            </div>

            {/* 极细金色菱形分割线 ── ◇ ── */}
            <div className="market-detail__divider" aria-hidden="true">
              <span />
              <i>◇</i>
              <span />
            </div>

            <div className="market-detail__pyramid">
              <div className="market-detail__tier">
                <span>前调 · TOP</span>
                <strong>{selectedWork.notes_pyramid.top}</strong>
              </div>
              <div className="market-detail__tier">
                <span>中调 · HEART</span>
                <strong>{selectedWork.notes_pyramid.heart}</strong>
              </div>
              <div className="market-detail__tier">
                <span>尾调 · BASE</span>
                <strong>{selectedWork.notes_pyramid.base}</strong>
              </div>
            </div>

            {/* 3. 24D 气味感觉雷达图 + 气味参数与场景档案 */}
            <div className="market-radar-card" aria-label="24 维气味感觉画像">
              <div className="market-radar-card__head">
                <span>SCENT PORTRAIT · 24 维气味画像</span>
                <small>{selectedWork.scent_family}</small>
              </div>
              <FeelingRadar feeling={selectedWork.feeling_24d} size={210} label={`${selectedWork.name} 24 维气味画像`} />
            </div>

            <div className="market-param-card" aria-label="气味参数与场景档案">
              <div className="market-param-grid">
                <div className="market-param-item">
                  <span>适用空间</span>
                  <strong>{spaceText(selectedWork.scent_family)}</strong>
                </div>
                <div className="market-param-item">
                  <span>甜度 / 浓淡</span>
                  <strong>{sweetnessText(selectedWork.sweetness_level)}</strong>
                </div>
                <div className="market-param-item">
                  <span>建议扩香时长</span>
                  <strong>{durationText(selectedSpec)}</strong>
                </div>
                <div className="market-param-item">
                  <span>香调依据</span>
                  <strong>{selectedWork.evidence_refs[0] ?? '24 维感官平衡结构'}</strong>
                </div>
              </div>
            </div>

            {/* 4. 星座与五行契合解读 */}
            <AstroReverseCard
              scentName={selectedWork.name}
              scentSignals={selectedWork.moods}
            />

            {/* 5. 香调映射依据（evidence_refs） */}
            {selectedWork.evidence_refs.length > 0 && (
              <div className="market-evidence-card" aria-label="香调映射依据">
                <span>SCENT BASIS · 香调映射依据</span>
                <ul className="ss-evidence-refs">
                  {selectedWork.evidence_refs.map((ref, idx) => (
                    <li key={idx}>{ref}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="market-packing-note">
              <strong>包装清单：</strong>标配磨砂玻璃扩香瓶 + 5 支高密纤维藤条 + 专属 24D 气味档案卡
              {selectedSpec.includes('50ml') ? '（50ml 礼盒档额外含「气味留影」定制礼盒）' : ''}
            </div>

            {voucherOpen && (
              <div className="market-voucher-card" role="status">
                <span className="market-voucher-card__eyebrow">取香 / 下单凭证（已收录至我的作品）</span>
                <h4>
                  {selectedWork.preset_id} · {selectedWork.name} · {selectedSpec}（¥{selectedWork.price_tiers[selectedSpec]}）
                </h4>
                <p>线下摆摊直接出示此编号即可 30 秒现场装瓶；线上购买可截图发给客服确认制作。</p>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="market-voucher-card__copy"
                    onClick={() => {
                      const txt = `${selectedWork.preset_id} ${selectedWork.name} ${selectedSpec} ¥${selectedWork.price_tiers[selectedSpec]}`;
                      void navigator.clipboard?.writeText(txt).catch(() => {});
                      setCopiedCode(true);
                    }}
                  >
                    {copiedCode ? '已复制选香编号 ✓' : '复制选香编号'}
                  </button>
                  <button
                    type="button"
                    className="market-voucher-card__copy"
                    onClick={() => {
                      setSelectedWork(null);
                      navigate(savedWorkId ? `/app/asset/${savedWorkId}` : '/app/me');
                    }}
                  >
                    前往我的作品查看完整档案 →
                  </button>
                </div>
              </div>
            )}

            <div className="market-detail__actions">
              <button
                type="button"
                className="app-btn app-btn--primary app-btn--block"
                onClick={() => savePresetToMyWorks(selectedWork, selectedSpec)}
              >
                选定这款香 · ¥{selectedWork.price_tiers[selectedSpec] ?? ''} <ArrowRight size={16} />
              </button>
              <button
                type="button"
                className="market-detail__custom-link"
                onClick={() => goMakeWithInspiration({
                  text: selectedWork.story,
                  aura: selectedWork.aura,
                  title: selectedWork.name,
                })}
              >
                想根据自己的故事重新定制？去调香主页 →
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
