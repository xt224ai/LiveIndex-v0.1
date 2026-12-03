import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { generateSeed } from './generate-seed';
import { monthlyHardCost, percentile } from '../src/scoring';
import type { Community, DistrictData } from '../src/types';

/**
 * 数据构建管线：data/seed-gaoxin.json → public/data/gaoxin.json
 * 计算全市（演示集）分位数并固化成静态数据，前端按用户口径实时换算分数。
 */

const SEED_PATH = 'data/seed-gaoxin.json';
const OUT_PATH = 'public/data/gaoxin.json';

/** 打分基准口径：90㎡ + 计入车位（与前端默认设置一致） */
const BASE_AREA = 90;
const BASE_NEED_PARKING = true;

function main(): void {
  if (!existsSync(SEED_PATH)) {
    console.log('种子数据不存在，先确定性生成…');
    generateSeed();
  }

  const seed = JSON.parse(readFileSync(SEED_PATH, 'utf8')) as { communities: Community[] };
  const communities = seed.communities;

  const costs = communities
    .filter((c) => c.fees.propertyFee != null)
    .map((c) => monthlyHardCost(c.fees, BASE_AREA, BASE_NEED_PARKING))
    .sort((a, b) => a - b);

  const stats = {
    count: communities.length,
    withFees: costs.length,
    p10: percentile(costs, 0.1),
    p90: percentile(costs, 0.9),
    median: percentile(costs, 0.5),
  };

  const out: DistrictData = {
    district: '高新区（演示）',
    generatedAt: new Date().toISOString(),
    demo: true,
    stats,
    communities,
  };

  mkdirSync('public/data', { recursive: true });
  writeFileSync(OUT_PATH, JSON.stringify(out));
  console.log(`✔ ${OUT_PATH}：${stats.count} 个小区（${stats.withFees} 个含费用数据）`);
  console.log(
    `  基准口径（${BASE_AREA}㎡ + 车位）：P10=${stats.p10.toFixed(0)} / P50=${stats.median.toFixed(0)} / P90=${stats.p90.toFixed(0)} 元/月`,
  );
}

main();
