import { strict as assert } from 'node:assert';
import { bd09ToGcj02, wgs84ToGcj02 } from '../src/coords';
import {
  commuteScoreOf,
  estimateMinutes,
  haversineKm,
  ringRadiusKm,
  timeBucketOf,
  toMinutes,
} from '../src/commute/estimate';
import { bucketOf, hardCostScore, monthlyHardCost, percentile } from '../src/scoring';

// ── haversineKm ──
// 成都纬度（30.65°）下 0.1° 经度 ≈ 9.55 km
{
  const d = haversineKm({ lng: 104.0, lat: 30.65 }, { lng: 104.1, lat: 30.65 });
  assert.ok(Math.abs(d - 9.55) < 0.25, `haversine: ${d}`);
}
assert.ok(haversineKm({ lng: 104, lat: 30.6 }, { lng: 104, lat: 30.6 }) < 1e-9);
// 同一点距离为零；0.1° 纬度 ≈ 11.1 km
{
  const d = haversineKm({ lng: 104.0, lat: 30.6 }, { lng: 104.0, lat: 30.7 });
  assert.ok(Math.abs(d - 11.12) < 0.25, `haversine lat: ${d}`);
}

// ── estimateMinutes ──
// 同一点：电瓶车 0 分钟（仅固定开销 0），地铁 = 步行/候车开销 10 分钟
assert.equal(estimateMinutes('ebike', { lng: 104, lat: 30.6 }, { lng: 104, lat: 30.6 }), 0);
assert.equal(estimateMinutes('metro', { lng: 104, lat: 30.6 }, { lng: 104, lat: 30.6 }), 10);
// 更远 → 更久（单调）
{
  const near = estimateMinutes('drive', { lng: 104, lat: 30.6 }, { lng: 104.05, lat: 30.6 });
  const far = estimateMinutes('drive', { lng: 104, lat: 30.6 }, { lng: 104.2, lat: 30.6 });
  assert.ok(near > 0 && far > near, `estimate: ${near} vs ${far}`);
}
// 10 km 电瓶车 ≈ 10 × 1.25 / 18 × 60 = 41.7 分钟
{
  const t = estimateMinutes('ebike', { lng: 104.0, lat: 30.65 }, { lng: 104.1, lat: 30.65 });
  assert.ok(Math.abs(t - 41.7) < 2, `ebike 10km: ${t}`);
}

// ── ringRadiusKm ──
// 电瓶车 20 分钟 → 18 × (20/60) / 1.25 = 4.8 km
assert.ok(Math.abs(ringRadiusKm('ebike', 20) - 4.8) < 0.05);
assert.ok(ringRadiusKm('ebike', 30) > ringRadiusKm('ebike', 20));
assert.ok(ringRadiusKm('metro', 60) > ringRadiusKm('metro', 30));
// 地铁 10 分钟（低于固定开销）→ 半径 0
assert.equal(ringRadiusKm('metro', 10), 0);

// ── timeBucketOf ──
assert.equal(timeBucketOf(10), 'great');
assert.equal(timeBucketOf(20), 'great');
assert.equal(timeBucketOf(20.1), 'good');
assert.equal(timeBucketOf(30), 'good');
assert.equal(timeBucketOf(30.1), 'mid');
assert.equal(timeBucketOf(60), 'mid');
assert.equal(timeBucketOf(60.1), 'poor');

// ── commuteScoreOf ──
assert.equal(commuteScoreOf(20), 10);
assert.equal(commuteScoreOf(10), 10); // clamp
assert.equal(commuteScoreOf(40), 5);
assert.equal(commuteScoreOf(60), 0);
assert.equal(commuteScoreOf(80), 0); // clamp

// ── toMinutes（单位自适应） ──
// 2400 秒 = 40 分钟，估算也是 40 → 按秒解释
assert.ok(Math.abs(toMinutes(2400, 40) - 40) < 0.01);
// API 直接给了分钟（40），估算 40 → 按分钟解释
assert.equal(toMinutes(40, 40), 40);
// 夹取范围
assert.equal(toMinutes(0, 40), 1);
assert.equal(toMinutes(99999, 40), 600);

// ── wgs84ToGcj02 ──
// 公开用例：北京 (116.404, 39.915) → (116.410244, 39.916404)
{
  const [lng, lat] = wgs84ToGcj02(116.404, 39.915);
  assert.ok(Math.abs(lng - 116.410244) < 1e-3, `gcj lng: ${lng}`);
  assert.ok(Math.abs(lat - 39.916404) < 1e-3, `gcj lat: ${lat}`);
}
// 成都范围内的偏移应为小量（数百米，<0.01°）
{
  const [lng, lat] = wgs84ToGcj02(104.06, 30.66);
  assert.ok(Math.abs(lng - 104.06) < 0.01 && Math.abs(lat - 30.66) < 0.01, '成都偏移量异常');
  assert.ok(lng !== 104.06 || lat !== 30.66, '成都范围内应有偏移');
}
// 中国范围外原样返回
{
  const [lng, lat] = wgs84ToGcj02(-0.1276, 51.5072);
  assert.equal(lng, -0.1276);
  assert.equal(lat, 51.5072);
}

// ── bd09ToGcj02 ──
// 百度 → 高德：应比百度坐标偏西偏南约 0.004–0.008°
{
  const [lng, lat] = bd09ToGcj02(104.065, 30.66);
  assert.ok(lng < 104.0645 && lng > 104.056, `bd→gcj lng: ${lng}`);
  assert.ok(lat < 30.6595 && lat > 30.652, `bd→gcj lat: ${lat}`);
}

// ── monthlyHardCost ──
assert.equal(monthlyHardCost({ propertyFee: 2, parkingMonthly: 300, parkingMgmt: 100 }, 90, true), 580);
assert.equal(monthlyHardCost({ propertyFee: 2, parkingMonthly: 300, parkingMgmt: 100 }, 90, false), 180);
assert.equal(monthlyHardCost({ propertyFee: null, parkingMonthly: null, parkingMgmt: null }, 90, true), 0);
assert.equal(monthlyHardCost({ propertyFee: 1.85, parkingMonthly: 260, parkingMgmt: 80 }, 120, true), 562);

// ── percentile（线性插值） ──
assert.equal(percentile([1, 2, 3, 4, 5], 0), 1);
assert.equal(percentile([1, 2, 3, 4, 5], 0.1), 1.4);
assert.equal(percentile([1, 2, 3, 4, 5], 0.5), 3);
assert.equal(percentile([1, 2, 3, 4, 5], 1), 5);
assert.equal(percentile([5], 0.5), 5);
assert.ok(Number.isNaN(percentile([], 0.5)));

// ── hardCostScore ──
assert.equal(hardCostScore(100, 200, 600), 10); // ≤ P10 → 满分
assert.equal(hardCostScore(600, 200, 600), 0); // ≥ P90 → 0 分
assert.equal(hardCostScore(700, 200, 600), 0); // 上界 clamp
assert.equal(hardCostScore(400, 200, 600), 5); // 中点
assert.equal(hardCostScore(300, 200, 600), 7.5);
assert.equal(hardCostScore(Number.NaN, 200, 600), 5); // 非法输入兜底
assert.equal(hardCostScore(300, 200, 200), 5); // 退化区间兜底

// ── bucketOf ──
assert.equal(bucketOf(10), 'great');
assert.equal(bucketOf(8), 'great');
assert.equal(bucketOf(7.9), 'good');
assert.equal(bucketOf(6), 'good');
assert.equal(bucketOf(4), 'mid');
assert.equal(bucketOf(3.9), 'poor');
assert.equal(bucketOf(0), 'poor');

console.log('✔ scoring + coords + commute tests passed');
