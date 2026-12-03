import { mkdirSync, writeFileSync } from 'node:fs';
import type { Community } from '../src/types';

/**
 * 演示种子数据生成器（M0）。
 * 名称与费用均为虚构，仅用于跑通产品与数据管线；
 * 使用固定种子的确定性随机，保证可复现。
 */

/** 确定性伪随机（mulberry32） */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const RNG_SEED = 20261203;
const COUNT = 100;

const BRANDS = [
  '华润', '中海', '保利', '万科', '龙湖', '招商', '金茂', '蓝光', '华府', '锦城',
  '城南', '天府', '银河', '梧桐', '鹭鸣', '青梧', '云帆', '拾光',
];
const MIDS = ['鹭洲', '星河', '月华', '云著', '琥珀', '翠微', '春晓', '望山', '临江', '听澜'];
const TYPES = [
  '花园', '城邦', '郡', '湾', '府', '院', '里', '公馆', '家园', '新城',
  '小镇', '壹号院', '印象', '星座', '公寓',
];

interface AreaDef {
  name: string;
  lng: number;
  lat: number;
  spread: number;
  feeBias: number;
  built: [number, number];
}

/** 高新区几个板块（坐标为 GCJ-02 的粗略中心，仅演示用） */
const AREAS: AreaDef[] = [
  { name: '金融城', lng: 104.0625, lat: 30.5735, spread: 0.008, feeBias: 1.3, built: [2008, 2018] },
  { name: '大源', lng: 104.061, lat: 30.543, spread: 0.01, feeBias: 1.1, built: [2005, 2016] },
  { name: '中和', lng: 104.082, lat: 30.56, spread: 0.011, feeBias: 0.85, built: [2003, 2015] },
  { name: '新川', lng: 104.09, lat: 30.528, spread: 0.009, feeBias: 1.15, built: [2013, 2022] },
  { name: '站南', lng: 104.07, lat: 30.596, spread: 0.008, feeBias: 1.2, built: [2002, 2012] },
  { name: '西部园区', lng: 103.96, lat: 30.748, spread: 0.013, feeBias: 0.75, built: [2005, 2019] },
];

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round4(v: number): number {
  return Math.round(v * 10000) / 10000;
}

function makeName(rnd: () => number, used: Set<string>): string {
  for (let i = 0; i < 200; i++) {
    const brand = BRANDS[Math.floor(rnd() * BRANDS.length)];
    const type = TYPES[Math.floor(rnd() * TYPES.length)];
    const mid = rnd() < 0.35 ? `·${MIDS[Math.floor(rnd() * MIDS.length)]}` : '';
    const name = `${brand}${mid}${type}`;
    if (!used.has(name)) {
      used.add(name);
      return name;
    }
  }
  return `未名小区${used.size + 1}`;
}

export function generateSeed(): void {
  const rnd = mulberry32(RNG_SEED);
  const used = new Set<string>();
  const communities: Community[] = [];

  for (let i = 0; i < COUNT; i++) {
    const area = AREAS[Math.floor(rnd() * AREAS.length)];
    const builtYear = Math.round(area.built[0] + rnd() * (area.built[1] - area.built[0]));
    const ageT = (builtYear - area.built[0]) / (area.built[1] - area.built[0]);
    const baseFee = 0.8 + rnd() * 1.6 + ageT * 0.9;
    const propertyFee = round1(Math.min(5, Math.max(0.5, baseFee * area.feeBias)));
    // 约 8% 演示“数据不足”形态
    const hasFeeData = rnd() > 0.08;

    communities.push({
      id: `cd_gx_${String(i + 1).padStart(3, '0')}`,
      name: makeName(rnd, used),
      district: '高新区',
      area: area.name,
      lng: round4(area.lng + (rnd() * 2 - 1) * area.spread),
      lat: round4(area.lat + (rnd() * 2 - 1) * area.spread),
      builtYear,
      fees: {
        propertyFee: hasFeeData ? propertyFee : null,
        parkingMonthly: hasFeeData ? Math.round(150 + rnd() * 300) : null,
        parkingMgmt: hasFeeData ? Math.round(50 + rnd() * 100) : null,
        confidence: round1(0.3 + rnd() * 0.3),
        sources: [{ type: 'seed', date: '2026-12', ref: '虚构演示数据 scripts/generate-seed.ts' }],
      },
    });
  }

  mkdirSync('data', { recursive: true });
  writeFileSync(
    'data/seed-gaoxin.json',
    JSON.stringify(
      {
        note: '演示种子数据：名称与费用均为虚构，仅用于 M0 原型验证，不代表真实小区。',
        seed: RNG_SEED,
        generatedAt: new Date().toISOString(),
        communities,
      },
      null,
      2,
    ),
  );
  console.log(`✔ data/seed-gaoxin.json（${COUNT} 个虚构小区，RNG seed=${RNG_SEED}）`);
}

// 作为脚本直接执行时生成
if (process.argv[1]?.endsWith('generate-seed.ts')) generateSeed();
