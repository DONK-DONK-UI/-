/**
 * 位置与天气 —— 挂在服务端，不是浏览器直接调第三方。
 *
 * 为什么放服务端：
 *   浏览器在手机网络下能不能连上境外 API 是未知的，而服务器实测能连。
 *   放服务端还能缓存，并避免把用户坐标暴露给多个第三方。
 *
 * 用的都是无需密钥的服务：
 *   逆地理 —— BigDataCloud reverse-geocode-client（返回中文地名）
 *   天气   —— Open-Meteo forecast（温度、湿度、体感、天气现象）
 *   兜底   —— ipwho.is 按 IP 定位（用户拒绝定位权限时用）
 *
 * 三者都做了超时与降级：拿不到就如实说拿不到，不编数据。
 */
import https from "https";

/**
 * 走 https 模块而不是 fetch，并且强制 IPv4。
 *
 * 这台服务器没有 IPv6 出口，而 BigDataCloud 同时返回 A 与 AAAA 记录。
 * Node 的 fetch（undici）会先试 IPv6，直接 ETIMEDOUT —— 实测约 400ms 就失败。
 *
 * 试过但无效的做法：dns.setDefaultResultOrder("ipv4first") 只影响
 * dns.lookup 的返回顺序，undici 有自己的连接池，实测设置后依然超时。
 * 用 undici Agent 的 connect.family 有效，但 undici 只是本项目的传递依赖，
 * 写死会随上游版本变动而失效 —— 所以改用内建 https 模块的 family 选项。
 *
 * Open-Meteo 只有 A 记录，本来就没问题；这条只影响 BigDataCloud。
 */
function httpsGetJson(
  url: string,
  timeoutMs: number,
): Promise<Record<string, unknown> | null> {
  return new Promise((resolve) => {
    const req = https.get(url, {
      family: 4,
      timeout: timeoutMs,
      headers: {
        "Accept-Language": "zh-CN,zh",
        "User-Agent": "SunshinePerfumer/1.0 (+https://sunshine-perfumer.com)",
      },
    }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        resolve(null);
        return;
      }
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => { body += chunk; });
      res.on("end", () => {
        try {
          resolve(JSON.parse(body) as Record<string, unknown>);
        } catch {
          resolve(null);
        }
      });
      res.on("error", () => resolve(null));
    });
    req.on("error", () => resolve(null));
    req.on("timeout", () => { req.destroy(); resolve(null); });
  });
}

const REVERSE_URL = "https://api.bigdatacloud.net/data/reverse-geocode-client";
const WEATHER_URL = "https://api.open-meteo.com/v1/forecast";
const IP_URL = "https://ipwho.is";

/** 超时给宽一点：强制 IPv4 后 BigDataCloud 实测要 4.5s，8s 太贴边。 */
const TIMEOUT_MS = 15000;
/** 天气变化慢，缓存 10 分钟够用，也免得多打第三方接口。 */
const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX = 500;

/** WMO 天气代码 → 中文。Open-Meteo 用的是这套编码。 */
const WMO_ZH: Record<number, string> = {
  0: "晴",
  1: "晴间多云",
  2: "多云",
  3: "阴",
  45: "有雾",
  48: "雾凇",
  51: "毛毛雨",
  53: "小雨",
  55: "中雨",
  56: "冻毛毛雨",
  57: "冻雨",
  61: "小雨",
  63: "中雨",
  65: "大雨",
  66: "冻雨",
  67: "强冻雨",
  71: "小雪",
  73: "中雪",
  75: "大雪",
  77: "雪粒",
  80: "阵雨",
  81: "强阵雨",
  82: "暴雨",
  85: "阵雪",
  86: "强阵雪",
  95: "雷阵雨",
  96: "雷阵雨伴冰雹",
  99: "雷暴伴冰雹",
};

interface CacheEntry {
  at: number;
  value: unknown;
}

const cache = new Map<string, CacheEntry>();

function cacheGet<T>(key: string): T | null {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > CACHE_TTL_MS) {
    cache.delete(key);
    return null;
  }
  return hit.value as T;
}

function cacheSet(key: string, value: unknown): void {
  // 简单的容量控制：满了就清最早的
  if (cache.size >= CACHE_MAX) {
    const oldest = [...cache.entries()].sort((a, b) => a[1].at - b[1].at)[0];
    if (oldest) cache.delete(oldest[0]);
  }
  cache.set(key, { at: Date.now(), value });
}

/** 带超时的 GET，返回 null 而不是抛错 —— 调用方按「拿不到」处理。 */
async function fetchJson(url: string): Promise<Record<string, unknown> | null> {
  return httpsGetJson(url, TIMEOUT_MS);
}

export interface PlaceResult {
  /** 拼好的中文地名，如「浙江省杭州市拱墅区」。 */
  name: string;
  city: string;
  province: string;
  country: string;
  /**
   * 这个地名对应的坐标。
   *
   * 为什么必须带上
   * --------------
   * IP 兜底那条路本来只回地名，拿天气时再拿地名去反查坐标 ——
   * 而 Open-Meteo 的地理编码对带「市」的中文名基本查不到
   * （实测「北京市」「杭州市」「深圳市」全是空结果，
   * 更糟的是「上海市」会匹配到美国伊利诺伊州的 Shanghai）。
   * 于是 IP 兜底永远拿不到天气。
   * ipwho.is 本来就返回了坐标，直接带过来，不再反查。
   */
  lat?: number;
  lng?: number;
}

/**
 * BigDataCloud 返回的地名偶尔是繁体（实测「拱墅區」「鼓樓区」「東城區」）。
 * 只映射高频行政区划用字 —— 完整繁简转换需要词典，这里没必要。
 */
const TRAD_TO_SIMP: Record<string, string> = {
  區: "区", 縣: "县", 鎮: "镇", 鄉: "乡", 東: "东", 寧: "宁",
  貴: "贵", 雲: "云", 廣: "广", 陝: "陕", 遼: "辽", 陽: "阳",
  陰: "阴", 濟: "济", 齊: "齐", 蘇: "苏", 臺: "台", 灣: "湾",
  廈: "厦", 門: "门", 開: "开", 慶: "庆", 興: "兴", 順: "顺",
  義: "义", 龍: "龙", 鳳: "凤", 樓: "楼", 橋: "桥", 莊: "庄",
  園: "园", 滬: "沪", 濱: "滨", 潯: "浔", 嶽: "岳",
  鋼: "钢", 鐵: "铁", 廬: "庐", 濰: "潍", 煙: "烟", 鶯: "莺",
  鶴: "鹤", 鶩: "鹜", 蓮: "莲", 藥: "药", 醫: "医", 學: "学",
  數: "数", 應: "应", 業: "业", 產: "产", 團: "团", 島: "岛",
  峽: "峡", 嶺: "岭", 崗: "岗", 溝: "沟", 澗: "涧", 澤: "泽",
  淵: "渊", 瀋: "沈", 瀘: "泸", 灤: "滦", 燁: "烨", 爐: "炉",
};

function toSimplified(s: string): string {
  return s.replace(/[\u4e00-\u9fff]/g, (ch) => TRAD_TO_SIMP[ch] ?? ch);
}

/** 坐标 → 中文地名。 */
async function reverseGeocode(lat: number, lng: number): Promise<PlaceResult | null> {
  const key = `geo:${lat.toFixed(3)},${lng.toFixed(3)}`;
  const cached = cacheGet<PlaceResult>(key);
  if (cached) return cached;

  const d = await fetchJson(
    `${REVERSE_URL}?latitude=${lat}&longitude=${lng}&localityLanguage=zh`);
  if (!d) return null;

  const city = toSimplified(str(d.city));
  const locality = toSimplified(str(d.locality));
  const province = toSimplified(str(d.principalSubdivision));
  const country = toSimplified(str(d.countryName));

  // BigDataCloud 有时把 city 给成区级，有时是市级；拼的时候去重
  const parts: string[] = [];
  for (const p of [country, province, city, locality]) {
    if (p && !parts.includes(p)) parts.push(p);
  }
  // 「中华人民共和国」太长，换成「中国」；去掉具体到街道的部分，太长
  const name = parts.join("")
    .replace(/^中华人民共和国/, "中国")
    .replace(/^(中国)(.+?[省市区县])\1/, "$1$2"); // 去掉重复的省市前缀
  if (!name) return null;

  const value: PlaceResult = { name, city, province, country };
  cacheSet(key, value);
  return value;
}

export interface WeatherResult {
  /** 拼好的一行，如「晴 27°C 湿度67%」。 */
  name: string;
  code: number;
  condition: string;
  temperature: number;
  humidity: number;
  feelsLike: number;
  windSpeed: number;
  isDay: boolean;
}

/** 坐标 → 天气。 */
async function currentWeather(lat: number, lng: number): Promise<WeatherResult | null> {
  const key = `wx:${lat.toFixed(2)},${lng.toFixed(2)}`;
  const cached = cacheGet<WeatherResult>(key);
  if (cached) return cached;

  const d = await fetchJson(
    `${WEATHER_URL}?latitude=${lat}&longitude=${lng}`
    + "&current=temperature_2m,relative_humidity_2m,apparent_temperature,"
    + "weather_code,wind_speed_10m,is_day&timezone=auto");
  if (!d) return null;

  const cur = (d.current ?? {}) as Record<string, unknown>;
  const code = num(cur.weather_code);
  if (code === null) return null;

  const condition = WMO_ZH[code] ?? "未知";
  const temperature = num(cur.temperature_2m) ?? 0;
  const humidity = num(cur.relative_humidity_2m) ?? 0;
  const feelsLike = num(cur.apparent_temperature) ?? temperature;
  const windSpeed = num(cur.wind_speed_10m) ?? 0;
  const isDay = num(cur.is_day) === 1;

  const value: WeatherResult = {
    // 只留真正有信息量的三项，不堆一大串
    name: `${condition} ${round(temperature)}°C 湿度${round(humidity)}%`,
    code, condition, temperature, humidity, feelsLike, windSpeed, isDay,
  };
  cacheSet(key, value);
  return value;
}

/** IP → 大致位置。用户拒绝定位权限时的兜底。 */
export async function locateByIp(ip: string): Promise<PlaceResult | null> {
  const clean = (ip || "").replace(/^::ffff:/, "").trim();
  if (!clean || clean === "127.0.0.1" || clean.startsWith("10.")
      || clean.startsWith("192.168.") || clean.startsWith("172.")) {
    return null;
  }
  const key = `ip:${clean}`;
  const cached = cacheGet<PlaceResult>(key);
  if (cached) return cached;

  const coords = await ipCoords(clean);
  if (!coords) return null;

  // 拿到坐标后走逆地理换成中文，与定位路径同一套结果
  const zh = await reverseGeocode(coords[0], coords[1]);
  if (zh) {
    const value: PlaceResult = { ...zh, lat: coords[0], lng: coords[1] };
    cacheSet(key, value);
    return value;
  }

  // 逆地理失败才退回英文名
  const [country, region, city] = coords[2];
  const parts = [country, region, city].filter(Boolean);
  const deduped = parts.filter((p, i) => parts.indexOf(p) === i);
  if (!deduped.length) return null;

  const value: PlaceResult = {
    name: deduped.join(""), city, province: region, country,
    lat: coords[0], lng: coords[1],
  };
  cacheSet(key, value);
  return value;
}

/**
 * IP → 坐标 + 英文地名。两个免费源互为备份。
 *
 * 为什么要两个：ipwho.is 走 Cloudflare，实测这台服务器到它有整段时间
 * TCP 超时（172.66.x / 104.20.x 都连不上），一旦它挂了 IP 兜底就彻底没了。
 * ip-api.com 是另一条线路，且自带中文地名，正好互补。
 * 注意 ip-api 免费版只支持 http —— 服务端调用，不涉及浏览器混合内容。
 */
async function ipCoords(
  ip: string,
): Promise<[number, number, [string, string, string]] | null> {
  const who = await fetchJson(`${IP_URL}/${encodeURIComponent(ip)}`);
  if (who && who.success !== false) {
    const lat = num(who.latitude);
    const lng = num(who.longitude);
    if (lat !== null && lng !== null) {
      return [lat, lng, [str(who.country), str(who.region), str(who.city)]];
    }
  }

  const api = await fetchJson(
    `http://ip-api.com/json/${encodeURIComponent(ip)}`
    + "?lang=zh-CN&fields=status,country,regionName,city,lat,lon");
  if (api && api.status === "success") {
    const lat = num(api.lat);
    const lng = num(api.lon);
    if (lat !== null && lng !== null) {
      return [lat, lng, [str(api.country), str(api.regionName), str(api.city)]];
    }
  }
  return null;
}

export interface LocateResult {
  ok: boolean;
  place: PlaceResult | null;
  weather: WeatherResult | null;
  /** 拿不到时的说明，用于提示用户自己填。 */
  notes: string[];
}

/**
 * 一次拿齐地名与天气。
 *
 * 两个请求并行发，不串行等 —— 串行会到 5 秒以上，并行约 3 秒。
 */
export async function locate(lat: number, lng: number): Promise<LocateResult> {
  const notes: string[] = [];
  const [place, weather] = await Promise.all([
    reverseGeocode(lat, lng).catch(() => null),
    currentWeather(lat, lng).catch(() => null),
  ]);

  if (!place) notes.push("地名没查到，你可以直接写");
  if (!weather) notes.push("天气没取到，你可以自己写");

  return { ok: Boolean(place || weather), place, weather, notes };
}

// ---------------------------------------------------------------------------

function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function round(n: number): number {
  return Math.round(n);
}
