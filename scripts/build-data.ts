import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { MIN_FEE_SAMPLE, monthlyHardCost, percentile } from '../src/scoring';
import { wgs84ToGcj02 } from '../src/coords';
import type { CityData, Community } from '../src/types';

/**
 * 数据构建管线 v2：
 *   data/raw-osm/chengdu.json（OSM 住宅区清单，WGS-84）
 * + data/contributions.jsonl（众包费用提交，按 issue 人工落盘）
 *   → public/data/chengdu.json（GCJ-02，含全市统计）
 *
 * 指数在费用样本 ≥ MIN_FEE_SAMPLE 时才激活（p10/p90 非空）。
 */

const RAW_PATH = 'data/raw-osm/chengdu.json';
const CONTRIB_PATH = 'data/contributions.jsonl';
const OUT_PATH = 'public/data/chengdu.json';

/** 打分基准口径：90㎡ + 计入车位（与前端默认设置一致） */
const BASE_AREA = 90;
const BASE_NEED_PARKING = true;

interface RawElement {
  type: 'way' | 'relation';
  id: number;
  tags: Record<string, string>;
  center: { lon: number; lat: number };
}

interface Contribution {
  name: string;
  district?: string;
  propertyFee: number;
  parkingMonthly?: number | null;
  parkingMgmt?: number | null;
  confidence?: number;
  source: { type: 'user' | 'listing'; date: string; ref?: string };
}

/** 乡镇/街道级地名不是小区，过滤掉 */
const NOISE = /(镇|乡|街道)$/;

function main(): void {
  if (!existsSync(RAW_PATH)) {
    console.error('✖ 缺少原始数据：先运行 pnpm run crawl:osm');
    process.exit(1);
  }

  const raw = JSON.parse(readFileSync(RAW_PATH, 'utf8')) as { elements: RawElement[] };
  const byName = new Map<string, Community>();

  for (const e of raw.elements) {
    const name = e.tags?.name?.trim();
    if (!name || NOISE.test(name) || !e.center) continue;
    if (byName.has(name)) continue; // 同名多边形取首个
    const start = e.tags?.['start_date'] ?? '';
    const builtYear = /^\d{4}$/.test(start) ? Number(start) : null;
    const [lng, lat] = wgs84ToGcj02(e.center.lon, e.center.lat);
    byName.set(name, {
      id: `osm_${e.type[0]}${e.id}`,
      name,
      district: null,
      area: null,
      lng,
      lat,
      builtYear,
      fees: { propertyFee: null, parkingMonthly: null, parkingMgmt: null, confidence: 0, sources: [] },
    });
  }

  // 众包贡献：按小区名匹配；旧提交在前，新提交覆盖并累计来源
  const unmatched: string[] = [];
  if (existsSync(CONTRIB_PATH)) {
    const lines = readFileSync(CONTRIB_PATH, 'utf8')
      .split(/\r?\n/)
      .filter((l) => l.trim());
    const contribs = lines.map((l) => JSON.parse(l) as Contribution);
    contribs.sort((a, b) => (a.source.date ?? '').localeCompare(b.source.date ?? ''));
    for (const c of contribs) {
      const target = byName.get(c.name.trim());
      if (!target) {
        unmatched.push(c.name);
        continue;
      }
      if (c.district) target.district = c.district;
      target.fees = {
        propertyFee: c.propertyFee,
        parkingMonthly: c.parkingMonthly ?? null,
        parkingMgmt: c.parkingMgmt ?? null,
        confidence: c.confidence ?? 0.7,
        sources: [
          ...target.fees.sources,
          { type: c.source.type, date: c.source.date, ref: c.source.ref },
        ],
      };
    }
  }

  const communities = [...byName.values()];
  const costs = communities
    .filter((c) => c.fees.propertyFee != null)
    .map((c) => monthlyHardCost(c.fees, BASE_AREA, BASE_NEED_PARKING))
    .sort((a, b) => a - b);

  const ready = costs.length >= MIN_FEE_SAMPLE;
  const stats = {
    count: communities.length,
    withFees: costs.length,
    p10: ready ? percentile(costs, 0.1) : null,
    p90: ready ? percentile(costs, 0.9) : null,
    median: ready ? percentile(costs, 0.5) : null,
  };

  const out: CityData = {
    city: '成都',
    generatedAt: new Date().toISOString(),
    attribution: '小区清单与坐标来自 © OpenStreetMap contributors（ODbL）',
    stats,
    communities,
  };

  mkdirSync('public/data', { recursive: true });
  writeFileSync(OUT_PATH, JSON.stringify(out));
  console.log(
    `✔ ${OUT_PATH}：${stats.count} 个小区，${stats.withFees} 条费用数据（阈值 ${MIN_FEE_SAMPLE}，${ready ? '指数已激活' : '指数待样本积累'}）`,
  );
  if (unmatched.length > 0) {
    console.warn(`⚠ 未匹配到小区的提交（请核对名称）：${unmatched.join('、')}`);
  }
}

main();
