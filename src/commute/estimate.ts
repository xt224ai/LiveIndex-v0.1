/** 通勤估算层：直线距离 + 分方式模型（零 API 调用，用于通勤圈着色） */

export type CommuteMode = 'metro' | 'drive' | 'ebike';

export interface LngLatLike {
  lng: number;
  lat: number;
}

export const COMMUTE_MODE_LABEL: Record<CommuteMode, string> = {
  metro: '地铁',
  drive: '驾车',
  ebike: '电瓶车',
};

export const COMMUTE_MODE_ICON: Record<CommuteMode, string> = {
  metro: '🚇',
  drive: '🚗',
  ebike: '🛵',
};

const EARTH_R_KM = 6371.0088;

/** Haversine 直线距离（km） */
export function haversineKm(a: LngLatLike, b: LngLatLike): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_R_KM * Math.asin(Math.min(1, Math.sqrt(s)));
}

/**
 * 各方式估算模型：
 * - roadFactor：实际路程相对直线距离的绕路系数
 * - speedKmh：门到门均速（含红绿灯/换乘的综合折减）
 * - overheadMin：固定开销（地铁 = 步行到站 + 候车）
 */
const MODELS: Record<CommuteMode, { roadFactor: number; speedKmh: number; overheadMin: number }> = {
  ebike: { roadFactor: 1.25, speedKmh: 18, overheadMin: 0 },
  drive: { roadFactor: 1.35, speedKmh: 28, overheadMin: 0 },
  metro: { roadFactor: 1.15, speedKmh: 26, overheadMin: 10 },
};

/** 通勤时间估算（分钟）：直线距离 × 绕路系数 ÷ 均速 + 固定开销 */
export function estimateMinutes(mode: CommuteMode, from: LngLatLike, to: LngLatLike): number {
  const m = MODELS[mode];
  const km = haversineKm(from, to);
  return (km * m.roadFactor) / m.speedKmh * 60 + m.overheadMin;
}

/** 估算口径下 m 分钟能覆盖的直线半径（km），用于画通勤圈 */
export function ringRadiusKm(mode: CommuteMode, minutes: number): number {
  const m = MODELS[mode];
  const t = Math.max(0, minutes - m.overheadMin);
  return ((m.speedKmh * t) / 60) / m.roadFactor;
}

export type TimeBucket = 'great' | 'good' | 'mid' | 'poor';

/** 通勤时间分档：≤20 绿 / ≤30 黄 / ≤60 橙 / >60 红（对应 DESIGN §5.2 的通勤圈） */
export function timeBucketOf(minutes: number): TimeBucket {
  if (minutes <= 20) return 'great';
  if (minutes <= 30) return 'good';
  if (minutes <= 60) return 'mid';
  return 'poor';
}

/** 通勤指数：≤20 分钟 → 10 分；≥60 分钟 → 0 分；中间线性（保留 1 位小数） */
export function commuteScoreOf(minutes: number): number {
  const t = (60 - minutes) / 40;
  return Math.round(Math.min(1, Math.max(0, t)) * 100) / 10;
}

/**
 * 路线 API 返回时间的单位自适应：
 * 高德 1.4 的 time 字段文档口径是秒，但为稳妥起见，
 * 在「按秒」与「按分钟」两种解释中取更接近直线估算的那个。
 */
export function toMinutes(raw: number, estMinutes: number): number {
  const asSeconds = raw / 60;
  const asMinutes = Math.abs(asSeconds - estMinutes) <= Math.abs(raw - estMinutes);
  const value = asMinutes ? asSeconds : raw;
  return Math.min(600, Math.max(1, value));
}
