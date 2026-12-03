import { strict as assert } from 'node:assert';
import { bd09ToGcj02, wgs84ToGcj02 } from '../src/coords';
import { bucketOf, hardCostScore, monthlyHardCost, percentile } from '../src/scoring';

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

console.log('✔ scoring + coords tests passed');
