export interface FeeSource {
  type: 'seed' | 'user' | 'listing';
  /** 数据时间（YYYY-MM） */
  date: string;
  /** 来源引用（如 issue#12、链接备注） */
  ref?: string;
}

export interface Fees {
  /** 物业费（元/㎡·月） */
  propertyFee: number | null;
  /** 车位月租金（元/月） */
  parkingMonthly: number | null;
  /** 车位管理费（元/月） */
  parkingMgmt: number | null;
  /** 置信度 0–1 */
  confidence: number;
  sources: FeeSource[];
}

export interface Community {
  id: string;
  name: string;
  district: string | null;
  /** 板块（待众包补充） */
  area: string | null;
  /** GCJ-02 坐标（高德） */
  lng: number;
  lat: number;
  builtYear: number | null;
  fees: Fees;
}

export interface CityStats {
  /** 小区总数 */
  count: number;
  /** 有费用数据的小区数 */
  withFees: number;
  /** 月均硬性支出的 10 / 90 分位（默认口径：90㎡ + 车位）；样本不足时为 null */
  p10: number | null;
  p90: number | null;
  median: number | null;
}

export interface CityData {
  city: string;
  generatedAt: string;
  /** 数据来源署名（ODbL 要求） */
  attribution: string;
  stats: CityStats;
  communities: Community[];
}

export type Bucket = 'great' | 'good' | 'mid' | 'poor';
