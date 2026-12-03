import { recordCall } from '../quota/tracker';
import { estimateMinutes, toMinutes, type CommuteMode, type LngLatLike } from './estimate';

/**
 * 高德 JS API 路线规划封装（浏览器端，消耗 JS API 配额）。
 * 1.4.15 的插件用 AMap.plugin() 懒加载；结果 time 字段经 toMinutes 单位自适应。
 * 所有调用都会记入配额本地统计。
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
type AMapNS = any;

const PLUGIN_OF: Record<CommuteMode, string> = {
  metro: 'AMap.Transfer',
  drive: 'AMap.Driving',
  ebike: 'AMap.Riding',
};

const loaded = new Set<string>();

function ensureAMap(): AMapNS {
  if (!window.AMap) throw new Error('地图尚未加载完成');
  return window.AMap;
}

/** 懒加载官方插件（幂等） */
export async function ensurePlugin(plugin: string): Promise<AMapNS> {
  const AMap = ensureAMap();
  if (loaded.has(plugin)) return AMap;
  await new Promise<void>((resolve) => {
    try {
      AMap.plugin(plugin, () => resolve());
    } catch {
      resolve();
    }
    // 兜底：插件加载卡住时 15 秒后放行（后续调用会自然失败并显示 —）
    window.setTimeout(resolve, 15_000);
  });
  loaded.add(plugin);
  return AMap;
}

/** 单次路线规划：返回门到门分钟数；失败/无路线返回 null */
export async function routeMinutes(
  mode: CommuteMode,
  from: LngLatLike,
  to: LngLatLike,
): Promise<number | null> {
  const est = estimateMinutes(mode, from, to);
  let AMap: AMapNS;
  try {
    AMap = await ensurePlugin(PLUGIN_OF[mode]);
  } catch {
    return null;
  }
  recordCall('route');
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => resolve(null), 15_000);
    const done = (status: string, result: AMapNS) => {
      window.clearTimeout(timer);
      if (status !== 'complete') {
        resolve(null);
        return;
      }
      const raw: number | undefined =
        mode === 'metro' ? result?.plans?.[0]?.time : result?.routes?.[0]?.time;
      resolve(raw != null && Number.isFinite(raw) ? toMinutes(raw, est) : null);
    };
    try {
      const origin = [from.lng, from.lat];
      const dest = [to.lng, to.lat];
      if (mode === 'metro') {
        new AMap.Transfer({ city: '成都' }).search(origin, dest, done);
      } else if (mode === 'drive') {
        new AMap.Driving({ policy: AMap.DrivingPolicy?.LEAST_TIME ?? 0 }).search(origin, dest, done);
      } else {
        new AMap.Riding().search(origin, dest, done);
      }
    } catch {
      window.clearTimeout(timer);
      resolve(null);
    }
  });
}

export interface PlaceHit {
  name: string;
  address: string;
  lng: number;
  lat: number;
}

/** 目的地 POI 搜索（限成都） */
export async function searchPlaces(keyword: string): Promise<PlaceHit[]> {
  let AMap: AMapNS;
  try {
    AMap = await ensurePlugin('AMap.PlaceSearch');
  } catch {
    return [];
  }
  recordCall('search');
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => resolve([]), 15_000);
    try {
      const ps = new AMap.PlaceSearch({ city: '成都', citylimit: true, pageSize: 8, pageIndex: 1 });
      ps.search(keyword, (status: string, result: AMapNS) => {
        window.clearTimeout(timer);
        const pois = status === 'complete' ? (result?.poiList?.pois ?? []) : [];
        const hits: PlaceHit[] = [];
        for (const p of pois) {
          const loc = p?.location;
          const lng = typeof loc?.getLng === 'function' ? loc.getLng() : loc?.lng;
          const lat = typeof loc?.getLat === 'function' ? loc.getLat() : loc?.lat;
          if (lng == null || lat == null) continue;
          hits.push({
            name: String(p.name ?? ''),
            address: String(p.address ?? ''),
            lng: Number(lng),
            lat: Number(lat),
          });
        }
        resolve(hits);
      });
    } catch {
      window.clearTimeout(timer);
      resolve([]);
    }
  });
}
