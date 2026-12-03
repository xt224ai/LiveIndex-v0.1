import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { MIN_FEE_SAMPLE, monthlyHardCost, percentile } from '../src/scoring';
import { bd09ToGcj02, wgs84ToGcj02 } from '../src/coords';
import type { CityData, Community } from '../src/types';

/**
 * 数据构建管线 v3：
 *   data/raw-osm/chengdu.json          OSM 住宅区清单（WGS-84，名称+坐标）
 * + data/raw-fees/anjuke.jsonl         安居客小区页基线（物业费等，低置信度，坐标基准自动判定）
 * + data/contributions.jsonl           众包提交（最高优先级，覆盖基线）
 *   → public/data/chengdu.json
 *
 * 数据优先级：众包 > 房源页基线 > 无数据。
 * 名称匹配采用归一化（去 · . （） 空格 等）。
 */

const RAW_OSM = 'data/raw-osm/chengdu.json';
const RAW_FEES = 'data/raw-fees/anjuke.jsonl';
const CONTRIB_PATH = 'data/contributions.jsonl';
const OUT_PATH = 'public/data/chengdu.json';

/** 打分基准口径：90㎡ + 计入车位（与前端默认设置一致） */
const BASE_AREA = 90;
const BASE_NEED_PARKING = true;
/** 判定房源页坐标需要 BD-09→GCJ-02 转换的中位偏移阈值（度） */
const DATUM_THRESHOLD = 0.003;

interface RawElement {
  type: 'way' | 'relation';
  id: number;
  tags: Record<string, string>;
  center: { lon: number; lat: number };
}

interface ListingRec {
  id: string;
  name: string;
  district: string;
  businessArea: string | null;
  address: string | null;
  propertyFee: number | null;
  parkingFee: number | null;
  parkingInfo: string | null;
  builtYear: number | null;
  lng: number | null;
  lat: number | null;
  ok: boolean;
  fetchedAt: string;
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

/** 名称归一化：去掉分隔符与空白，提升跨源匹配率 */
function norm(name: string): string {
  return name.replace(/[·•.。,，、()（）\s\-—–_]/g, '');
}

function median(nums: number[]): number {
  if (nums.length === 0) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function readJsonl<T>(path: string): T[] {
  if (!existsSync(path)) return [];
  const out: T[] = [];
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      out.push(JSON.parse(line) as T);
    } catch {
      /* 半行写入（爬虫并发追加时可能读到）或坏行，跳过 */
    }
  }
  return out;
}

function main(): void {
  if (!existsSync(RAW_OSM)) {
    console.error('✖ 缺少 OSM 原始数据：先运行 pnpm run crawl:osm');
    process.exit(1);
  }

  // ── 1. OSM 基底 ──
  const raw = JSON.parse(readFileSync(RAW_OSM, 'utf8')) as { elements: RawElement[] };
  const NOISE = /(镇|乡|街道)$/;
  const communities: Community[] = [];
  const byNorm = new Map<string, Community>();
  for (const e of raw.elements) {
    const name = e.tags?.name?.trim();
    if (!name || NOISE.test(name) || !e.center) continue;
    const key = norm(name);
    if (byNorm.has(key)) continue;
    const start = e.tags?.['start_date'] ?? '';
    const builtYear = /^\d{4}$/.test(start) ? Number(start) : null;
    const [lng, lat] = wgs84ToGcj02(e.center.lon, e.center.lat);
    const c: Community = {
      id: `osm_${e.type[0]}${e.id}`,
      name,
      district: null,
      area: null,
      lng,
      lat,
      builtYear,
      fees: { propertyFee: null, parkingMonthly: null, parkingMgmt: null, confidence: 0, sources: [] },
    };
    communities.push(c);
    byNorm.set(key, c);
  }
  console.log(`OSM 基底：${communities.length} 个小区`);

  // ── 2. 房源页基线（安居客） ──
  const listings = readJsonl<ListingRec>(RAW_FEES).filter((r) => r.ok);
  console.log(`安居客基线：${listings.length} 条有效记录`);

  // 坐标基准判定：用同名小区对比 OSM(GCJ) 坐标的中位偏移
  const dLngs: number[] = [];
  const dLats: number[] = [];
  for (const r of listings) {
    if (r.lng == null || r.lat == null) continue;
    const target = byNorm.get(norm(r.name));
    if (!target) continue;
    dLngs.push(r.lng - target.lng);
    dLats.push(r.lat - target.lat);
  }
  const medLng = median(dLngs);
  const medLat = median(dLats);
  const needBd = Math.abs(medLng) > DATUM_THRESHOLD || Math.abs(medLat) > DATUM_THRESHOLD;
  console.log(
    `坐标基准判定：样本 ${dLngs.length} 对，中位偏移 (${medLng.toFixed(4)}, ${medLat.toFixed(4)}) → ${needBd ? 'BD-09，转换到 GCJ-02' : 'GCJ-02，直接使用'}`,
  );

  let feesFilled = 0;
  let added = 0;
  const seenListing = new Set<string>();
  const sortedListings = [...listings].sort((a, b) => Number(a.id) - Number(b.id));
  for (const r of sortedListings) {
    const key = norm(r.name);
    if (seenListing.has(key)) continue; // 同名（分期等）取首个
    seenListing.add(key);

    let [lng, lat] = [r.lng, r.lat];
    if (lng != null && lat != null && needBd) {
      [lng, lat] = bd09ToGcj02(lng, lat);
    }
    const date = (r.fetchedAt ?? '').slice(0, 7) || '2026-12';
    const source = { type: 'listing' as const, date, ref: 'anjuke 小区页' };

    const target = byNorm.get(key);
    if (target) {
      if (target.district == null && r.district) target.district = r.district;
      if (target.area == null && r.businessArea) target.area = r.businessArea;
      if (target.builtYear == null && r.builtYear) target.builtYear = r.builtYear;
      if (r.propertyFee != null || r.parkingFee != null) {
        target.fees = {
          propertyFee: r.propertyFee,
          parkingMonthly: r.parkingFee,
          parkingMgmt: null,
          confidence: 0.45,
          sources: [...target.fees.sources, source],
        };
        feesFilled++;
      }
    } else if (lng != null && lat != null) {
      // OSM 没有而房源页有坐标的：直接新增（覆盖 OSM 未收录的小区）
      const c: Community = {
        id: `aj_${r.id}`,
        name: r.name,
        district: r.district || null,
        area: r.businessArea,
        lng,
        lat,
        builtYear: r.builtYear,
        fees: {
          propertyFee: r.propertyFee,
          parkingMonthly: r.parkingFee,
          parkingMgmt: null,
          confidence: r.propertyFee != null ? 0.45 : 0,
          sources: r.propertyFee != null ? [source] : [],
        },
      };
      communities.push(c);
      byNorm.set(key, c);
      added++;
    }
  }
  console.log(`匹配成功 ${feesFilled} 个小区填入费用基线；新增 ${added} 个 OSM 未收录小区`);

  // ── 3. 众包提交（最高优先级，覆盖基线） ──
  const contributions = readJsonl<Contribution>(CONTRIB_PATH);
  const unmatched: string[] = [];
  contributions.sort((a, b) => (a.source.date ?? '').localeCompare(b.source.date ?? ''));
  for (const c of contributions) {
    const target = byNorm.get(norm(c.name));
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
      sources: [...target.fees.sources, { type: c.source.type, date: c.source.date, ref: c.source.ref }],
    };
  }
  if (contributions.length > 0) {
    console.log(`众包提交：${contributions.length} 条（未匹配 ${unmatched.length} 条）`);
    if (unmatched.length > 0) console.warn(`⚠ 未匹配：${unmatched.join('、')}`);
  }

  // ── 4. 统计与输出 ──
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
    attribution: '小区清单与坐标 © OpenStreetMap contributors（ODbL）；费用基线来自安居客公开页（低置信度，欢迎纠错）',
    stats,
    communities,
  };

  mkdirSync('public/data', { recursive: true });
  writeFileSync(OUT_PATH, JSON.stringify(out));
  console.log(
    `✔ ${OUT_PATH}：${stats.count} 个小区，${stats.withFees} 条费用数据（${ready ? '指数已激活' : `指数待样本积累 ${costs.length}/${MIN_FEE_SAMPLE}`}）`,
  );
  if (ready) {
    console.log(`  基准口径（90㎡+车位）：P10=${stats.p10?.toFixed(0)} / P50=${stats.median?.toFixed(0)} / P90=${stats.p90?.toFixed(0)} 元/月`);
  }
}

main();
