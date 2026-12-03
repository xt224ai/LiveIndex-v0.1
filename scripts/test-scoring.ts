import { strict as assert } from 'node:assert';
import { bucketOf, hardCostScore, monthlyHardCost, percentile } from '../src/scoring';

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

console.log('✔ scoring tests passed');
