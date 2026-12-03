import type { Bucket, Fees } from './types';

/** 分位指数可用所需的最小费用样本数 */
export const MIN_FEE_SAMPLE = 30;

type FeeLike = Pick<Fees, 'propertyFee' | 'parkingMonthly' | 'parkingMgmt'>;

/** 是否具备计算硬性成本的基本数据（至少有物业费） */
export function hasFeeData(f: FeeLike): boolean {
  return f.propertyFee != null;
}

/** 月均硬性支出：物业费×面积 + 车位月租 + 车位管理费（元/月） */
export function monthlyHardCost(f: FeeLike, areaSqm: number, needParking: boolean): number {
  const property = (f.propertyFee ?? 0) * areaSqm;
  const parking = needParking ? (f.parkingMonthly ?? 0) + (f.parkingMgmt ?? 0) : 0;
  return round2(property + parking);
}

/** 线性插值分位数。传入数组须已升序排序，p ∈ [0,1]。 */
export function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return Number.NaN;
  if (sorted.length === 1) return sorted[0];
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

/** 硬性成本指数：H ≤ P10 → 10 分；H ≥ P90 → 0 分；中间线性（保留 1 位小数）。 */
export function hardCostScore(h: number, p10: number, p90: number): number {
  if (!Number.isFinite(h) || p90 <= p10) return 5;
  const t = (p90 - h) / (p90 - p10);
  return round1(clamp01(t) * 10);
}

export function bucketOf(score: number): Bucket {
  if (score >= 8) return 'great';
  if (score >= 6) return 'good';
  if (score >= 4) return 'mid';
  return 'poor';
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}
