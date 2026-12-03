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
/** IP → 大致位置。用户拒绝定位权限时的兜底。 */
export declare function locateByIp(ip: string): Promise<PlaceResult | null>;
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
export declare function locate(lat: number, lng: number): Promise<LocateResult>;
