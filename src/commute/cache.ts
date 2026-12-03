import type { CommuteMode, LngLatLike } from './estimate';

/**
 * 通勤结果缓存（localStorage，带容量上限的简易 LRU）。
 * 键：communityId | mode | 目的地坐标（保留 4 位小数）。
 */

const KEY = 'liveindex.commute.v1';
const MAX_ENTRIES = 600;

interface Entry {
  m: number;
  t: number;
}

type Store = Record<string, Entry>;

export function destCacheKey(dest: LngLatLike): string {
  return `${dest.lng.toFixed(4)},${dest.lat.toFixed(4)}`;
}

function load(): Store {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Store;
  } catch {
    return {};
  }
}

function save(store: Store): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    /* 存储满 / 隐私模式：放弃写入 */
  }
}

export function getCachedMinutes(id: string, mode: CommuteMode, dest: LngLatLike): number | null {
  const entry = load()[`${id}|${mode}|${destCacheKey(dest)}`];
  return entry ? entry.m : null;
}

export function setCachedMinutes(id: string, mode: CommuteMode, dest: LngLatLike, minutes: number): void {
  const store = load();
  store[`${id}|${mode}|${destCacheKey(dest)}`] = { m: minutes, t: Date.now() };
  const keys = Object.keys(store);
  if (keys.length > MAX_ENTRIES) {
    const oldest = keys
      .map((k) => [k, store[k].t] as const)
      .sort((a, b) => a[1] - b[1])
      .slice(0, keys.length - MAX_ENTRIES);
    for (const [k] of oldest) delete store[k];
  }
  save(store);
}
