/**
 * 创作线索 —— 点选面板的配置表。
 *
 * 客户要求（照演示站落地）
 * ------------------------
 *   「添加更多创作线索（可选）」下面写「不填写也可以完成创作。」
 *   点击线索按钮后打开选择面板，确认后在按钮上显示已选内容；
 *   再次点击可以修改，也能清除。
 *
 * 与旧版的区别
 * ------------
 * 旧版点一下就往输入框里追加一行文字，用户看着自己的话被系统改写；
 * 新版把值存在 clues 状态里，只在提交时才拼成行附在正文后面，
 * 输入框始终是用户自己写的东西。按钮上直接显示已选值，一眼能看见。
 *
 * 前缀（"心情："这种）是服务端解析锚点，也是重新打开作品时的还原依据，
 * 所以即便改成点选，这一层的格式没有变。
 */
import {
  Cake, Clock, CloudSun, Heart, MapPin, Orbit, Palette,
  Shirt, Star, Sun, Briefcase, User,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export type ClueId =
  | 'time' | 'place' | 'weather' | 'mood'
  | 'occasion' | 'season' | 'outfit'
  | 'birthday' | 'bazi' | 'mbti' | 'zodiac' | 'lucky';

/** 面板里用什么控件。 */
export type ClueType = 'options' | 'datetime' | 'date' | 'birthinfo' | 'color';

export interface ClueDef {
  id: ClueId;
  label: string;
  /** 追加到提交文本的行前缀。也是重新打开作品时的还原锚点。 */
  prefix: string;
  icon: LucideIcon;
  /** 面板标题。 */
  title: string;
  type: ClueType;
  /** 多选：选中的项拼成一行，用「、」连接。 */
  multi?: boolean;
  /** 预设选项。 */
  options?: string[];
  /** 颜色线索的色块（与 options 一一对应）。 */
  swatches?: string[];
  /** 允许自己补一句。 */
  custom?: string;
  /** 面板顶部的一键取值按钮文案（「一键用当下」这类）。 */
  quick?: string;
  /** 面板里的说明。 */
  description: string;
}

export const CLUES: ClueDef[] = [
  {
    /* 默认露出四个：时间、地点、天气、心情。 */
    id: 'time', label: '时间', prefix: '时间：', icon: Clock,
    title: '选择时间', type: 'datetime',
    quick: '一键用当下',
    description: '可以选择具体的时间，也可以一键用当下。',
  },
  {
    id: 'place', label: '地点', prefix: '地点：', icon: MapPin,
    title: '在什么地方', type: 'options',
    options: ['家里', '办公室', '户外', '城市街道', '咖啡馆', '海边', '山林'],
    multi: true, custom: '其他地点（可选）',
    quick: '用当前位置',
    description: '选择地点线索，可多选。',
  },
  {
    id: 'weather', label: '天气', prefix: '天气：', icon: CloudSun,
    title: '是什么天气', type: 'options',
    options: ['晴朗', '多云', '阴天', '小雨', '雨后', '大雨', '下雪', '雾天'],
    multi: true,
    quick: '用当前天气',
    description: '选择你想记录的天气，可多选。',
  },
  {
    /* 心情不再用滑动变阻器 —— 客户要求照演示改成点选。
       滑块那套要用户自己判断「平静偏左还是偏右」，点多选更快也更明确。 */
    id: 'mood', label: '心情', prefix: '心情：', icon: Heart,
    title: '当下是什么心情', type: 'options',
    options: ['放松', '开心', '平静', '期待', '想念', '疲惫', '低落', '兴奋'],
    multi: true, custom: '其他感受（可选）',
    description: '选择最接近的感受，可多选。',
  },
  {
    /* 按钮上写「当前场合」，写入的前缀仍是「场合：」——前缀是解析锚点。 */
    id: 'occasion', label: '当前场合', prefix: '场合：', icon: Briefcase,
    title: '现在什么场合', type: 'options',
    options: ['通勤', '约会', '独处', '聚会', '睡前', '运动', '面试', '送礼'],
    multi: true, custom: '其他场合（可选）',
    description: '正在或马上要用的场合，可多选。',
  },
  {
    id: 'season', label: '季节', prefix: '季节：', icon: Sun,
    title: '什么季节', type: 'options',
    options: ['春', '夏', '秋', '冬', '梅雨', '换季'],
    multi: true,
    quick: '一键用当前季节',
    description: '直接点选，或按当前月份带入，可修改。',
  },
  {
    id: 'outfit', label: '穿搭', prefix: '穿搭：', icon: Shirt,
    title: '今天是什么穿搭', type: 'options',
    options: ['休闲', '正式', '运动', '简约', '衬衫', '针织', '牛仔', '裙装'],
    multi: true, custom: '其他穿搭（可选）',
    description: '选择风格或衣物，可多选。',
  },
  {
    id: 'birthday', label: '生日', prefix: '生日：', icon: Cake,
    title: '选择生日', type: 'date',
    description: '选填，作为这次作品的创作线索。',
  },
  {
    id: 'bazi', label: '生辰八字', prefix: '生辰八字：', icon: Orbit,
    title: '选择出生信息', type: 'birthinfo',
    description: '选择公历出生日期与时辰，作为创作线索。',
  },
  {
    id: 'mbti', label: 'MBTI', prefix: 'MBTI：', icon: User,
    title: '选择 MBTI', type: 'options',
    options: ['INTJ', 'INTP', 'ENTJ', 'ENTP', 'INFJ', 'INFP', 'ENFJ', 'ENFP',
      'ISTJ', 'ISFJ', 'ESTJ', 'ESFJ', 'ISTP', 'ISFP', 'ESTP', 'ESFP'],
    description: '选择你想提供的类型，不确定可以不选。',
  },
  {
    id: 'zodiac', label: '星座', prefix: '星座：', icon: Star,
    title: '选择星座', type: 'options',
    options: ['白羊座', '金牛座', '双子座', '巨蟹座', '狮子座', '处女座',
      '天秤座', '天蝎座', '射手座', '摩羯座', '水瓶座', '双鱼座'],
    description: '选填，作为这次作品的创作线索。',
  },
  {
    /* 幸运色：点色块或开取色器。存的是色名（中文）或 #RRGGBB。 */
    id: 'lucky', label: '幸运色', prefix: '幸运色：', icon: Palette,
    title: '选一个颜色', type: 'color',
    options: ['白色', '黑色', '灰色', '红色', '橙色', '黄色', '绿色', '蓝色', '紫色', '粉色'],
    swatches: ['#ffffff', '#292929', '#8b8b8b', '#c5534a', '#dc904e', '#e6c45f',
      '#7c997b', '#7695b8', '#9883b3', '#d7a7b4'],
    description: '点选颜色，也可以用取色器选择。',
  },
];

/** 常用层（默认露出）。 */
export const COMMON_CLUES = CLUES.filter((c) => c.id === 'time' || c.id === 'place'
  || c.id === 'weather' || c.id === 'mood');

/** 其余全部收进「添加更多创作线索」。 */
export const MORE_CLUES = CLUES.filter((c) => !COMMON_CLUES.includes(c));

/** 十二时辰。第一项是「不确定」，客户要求时辰允许不确定。 */
export const SHICHEN: string[] = [
  '不确定',
  '子时（23:00–00:59）', '丑时（01:00–02:59）', '寅时（03:00–04:59）',
  '卯时（05:00–06:59）', '辰时（07:00–08:59）', '巳时（09:00–10:59）',
  '午时（11:00–12:59）', '未时（13:00–14:59）', '申时（15:00–16:59）',
  '酉时（17:00–18:59）', '戌时（19:00–20:59）', '亥时（21:00–22:59）',
];

/** 已选线索：id → 值数组。空数组等同没选。 */
export type ClueValues = Partial<Record<ClueId, string[]>>;

export function clueDef(id: ClueId): ClueDef | undefined {
  return CLUES.find((c) => c.id === id);
}

/** 按钮上显示的那行字。空值返回空串。 */
export function clueDisplay(id: ClueId, values: ClueValues): string {
  const v = values[id];
  if (!v?.length) return '';
  const joined = v.join('、');
  // 时间存的是 datetime-local 的 "2026-10-06T21:50"，显示时把 T 换成空格
  return id === 'time' ? joined.replace('T', ' ') : joined;
}

export function clueCount(values: ClueValues): number {
  return Object.values(values).filter((v) => (v?.length ?? 0) > 0).length;
}

/**
 * 把线索拼成服务端认识的行。
 *
 * 只拼有值的；顺序按 CLUES 的固定顺序，保证同样的选择每次得到同样的文本
 * （凭证编号是内容哈希，顺序不稳定会导致同一份输入算出两个编号）。
 */
export function clueLines(values: ClueValues): string[] {
  return CLUES
    .map((def) => {
      const text = clueDisplay(def.id, values);
      return text ? `${def.prefix}${text}` : '';
    })
    .filter(Boolean);
}

/** 把线索并入用户正文。正文在前，线索在后。 */
export function mergeClues(text: string, values: ClueValues): string {
  const lines = clueLines(values);
  const body = text.trim();
  if (!lines.length) return body;
  return body ? `${body}\n${lines.join('\n')}` : lines.join('\n');
}

// ---------------------------------------------------------------------------
// 系统取值
// ---------------------------------------------------------------------------

/** 现在这一刻，datetime-local 需要的本地格式。 */
export function localDateTime(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
    + `T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** 今天，date 输入需要的格式。 */
export function today(d = new Date()): string {
  return localDateTime(d).slice(0, 10);
}

/** 按当前月份推季节（北半球）。 */
export function seasonNow(d = new Date()): string {
  const m = d.getMonth() + 1;
  if (m >= 3 && m <= 5) return '春';
  if (m >= 6 && m <= 8) return '夏';
  if (m >= 9 && m <= 11) return '秋';
  return '冬';
}

export interface GeoResult {
  ok: boolean;
  error?: string;
  lat?: number;
  lng?: number;
}

/** 取定位。失败时返回原因，由页面决定怎么提示。 */
export function getLocation(timeoutMs = 10000): Promise<GeoResult> {
  return new Promise((resolve) => {
    if (!('geolocation' in navigator)) {
      resolve({ ok: false, error: '这个浏览器不支持定位' });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ ok: true, lat: pos.coords.latitude, lng: pos.coords.longitude }),
      (err) => {
        const msg = err.code === err.PERMISSION_DENIED
          ? '没有拿到定位权限'
          : err.code === err.TIMEOUT ? '定位超时了' : '定位没成功';
        resolve({ ok: false, error: msg });
      },
      { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 300000 },
    );
  });
}

// ---------------------------------------------------------------------------
// 服务端返回的位置与天气
// ---------------------------------------------------------------------------

export interface LocatePlace {
  name: string;
  city: string;
  province: string;
  country: string;
}

export interface LocateWeather {
  name: string;
  condition: string;
  temperature: number;
  humidity: number;
  feelsLike: number;
}

export interface LocateResponse {
  ok: boolean;
  place: LocatePlace | null;
  weather: LocateWeather | null;
  notes: string[];
}

/**
 * 一键取地名与天气。
 * 走自己的服务端（/api/app/locate），由服务端去调第三方 ——
 * 手机网络能否连上境外接口不确定，服务端实测可以。
 */
export async function locateByCoords(lat: number, lng: number): Promise<LocateResponse> {
  try {
    const r = await fetch(`/api/app/locate?lat=${lat}&lng=${lng}`, { cache: 'no-store' });
    const d = await r.json();
    if (!r.ok) return { ok: false, place: null, weather: null, notes: [d.error ?? '没取到'] };
    return d as LocateResponse;
  } catch {
    return { ok: false, place: null, weather: null, notes: ['网络不太好，没取到'] };
  }
}

/** 页面取得单独同意后，按 IP 粗略估算城市；不能当作精确位置。 */
export async function locateByIp(): Promise<LocateResponse> {
  try {
    const r = await fetch('/api/app/locate?byIp=1', { cache: 'no-store' });
    const d = await r.json();
    if (!r.ok) return { ok: false, place: null, weather: null, notes: [] };
    return d as LocateResponse;
  } catch {
    return { ok: false, place: null, weather: null, notes: [] };
  }
}

/**
 * 天气文案 → 面板里的选项词。
 *
 * 拿系统天气当线索时，要让按钮上的显示和手动点选是同一种词
 * （「小雨」而不是「light rain 12°C」），否则同一件事会显示成两样。
 */
export function weatherWord(condition: string): string {
  const c = condition.toLowerCase();
  if (/thunder|雷/.test(c)) return '大雨';
  if (/heavy|暴雨/.test(c)) return '大雨';
  if (/rain|drizzle|shower|雨/.test(c)) return '小雨';
  if (/snow|sleet|雪/.test(c)) return '下雪';
  if (/fog|mist|haze|雾|霾/.test(c)) return '雾天';
  if (/overcast|阴/.test(c)) return '阴天';
  if (/cloud|多云/.test(c)) return '多云';
  if (/clear|sun|晴/.test(c)) return '晴朗';
  return '';
}

/**
 * 把服务端拿到的天气细化成一句人话，附在选项值后面。
 * 例如「小雨 · 18°C 湿度 82%」。
 */
export function weatherDetail(wx: LocateWeather): string {
  const word = weatherWord(wx.condition);
  const extra = `${Math.round(wx.temperature)}°C 湿度${Math.round(wx.humidity)}%`;
  return word ? `${word} · ${extra}` : `${wx.condition} ${extra}`;
}

/**
 * 地点 → 面板上的显示值。
 *
 * 逆地理给的是「中国北京市东城区」这种全称，去掉最前面的「中国」
 * 更像个地名；实在什么都没取到才回落到城市名。
 */
export function placeWord(place: LocatePlace): string {
  const name = (place.name ?? '').replace(/^中国/, '').trim();
  return name || place.city || place.province || '';
}
