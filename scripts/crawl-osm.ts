import { mkdirSync, writeFileSync } from 'node:fs';

/**
 * OSM Overpass 爬取（M1 小区清单数据源）。
 *
 * 拉取成都中心城区 + 近郊范围内「有名称的住宅区」（landuse=residential），
 * 取多边形中心点。坐标为 WGS-84，构建时由 src/coords.ts 转成 GCJ-02。
 *
 * - 无需 Key、无配额限制
 * - 数据许可：ODbL（© OpenStreetMap contributors）
 * - 多镜像轮询 + 单端点 5 分钟超时，建议在后台运行
 */

/** 成都中心城区及近郊（WGS-84 粗略范围） */
const BBOX = { south: 30.42, west: 103.83, north: 30.93, east: 104.42 };
const OUT_PATH = 'data/raw-osm/chengdu.json';
const UA =
  'LiveIndex-data-crawler/0.1 (open-source community index; https://github.com/xt224ai/LiveIndex-v0.1)';

const ENDPOINTS = [
  'https://overpass.osm.jp/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

interface RawElement {
  type: 'way' | 'relation';
  id: number;
  tags: Record<string, string>;
  center: { lon: number; lat: number };
}

function buildQuery(): string {
  const b = `${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east}`;
  return `[out:json][timeout:180];(way["landuse"="residential"]["name"](${b});relation["landuse"="residential"]["name"](${b}););out tags center;`;
}

async function fetchOne(endpoint: string): Promise<RawElement[]> {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
      'User-Agent': UA,
    },
    body: new URLSearchParams({ data: buildQuery() }).toString(),
    signal: AbortSignal.timeout(300_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as { elements: RawElement[] };
  return data.elements.filter((e) => e.tags?.name && e.center);
}

async function main(): Promise<void> {
  let lastError: Error | null = null;
  for (const ep of ENDPOINTS) {
    console.log(`尝试 ${ep} …`);
    try {
      const elements = await fetchOne(ep);
      mkdirSync('data/raw-osm', { recursive: true });
      writeFileSync(
        OUT_PATH,
        JSON.stringify({
          fetchedAt: new Date().toISOString(),
          source: 'overpass',
          endpoint: ep,
          elements,
        }),
      );
      console.log(`✔ ${OUT_PATH}：${elements.length} 个有名称的住宅区（来自 ${ep}）`);
      return;
    } catch (e) {
      lastError = e as Error;
      console.log(`  失败：${lastError.message}`);
    }
  }
  throw lastError ?? new Error('所有 Overpass 端点均失败');
}

main().catch((e: Error) => {
  console.error(`✖ 爬取失败：${e.message}`);
  process.exit(1);
});
