import { useCallback, useEffect, useState } from 'react';
import type { Community } from '../types';
import { routeMinutes } from './routes';
import { getCachedMinutes, setCachedMinutes } from './cache';
import type { CommuteMode, LngLatLike } from './estimate';

/** 三种方式各自的成功/失败互不影响：值缺失 = 未取到 */
export type CommuteTimes = Partial<Record<CommuteMode, number>>;

const MODES: CommuteMode[] = ['metro', 'drive', 'ebike'];

/**
 * 某小区到某目的地的精确通勤时间（缓存优先，缺哪种补哪种）。
 * 目的地变化 / 手动 refresh 都会重新计算。
 */
export function useCommuteTimes(
  c: Community | null,
  dest: LngLatLike | null,
): { times: CommuteTimes; loading: boolean; refresh: () => void } {
  const [times, setTimes] = useState<CommuteTimes>({});
  const [loading, setLoading] = useState(false);
  const [nonce, setNonce] = useState(0);
  const destStr = dest ? `${dest.lng.toFixed(4)},${dest.lat.toFixed(4)}` : '';

  useEffect(() => {
    if (!c || !dest) {
      setTimes({});
      return;
    }
    let alive = true;
    const cached: CommuteTimes = {};
    for (const m of MODES) {
      const v = getCachedMinutes(c.id, m, dest);
      if (v != null) cached[m] = v;
    }
    setTimes(cached);
    const missing = MODES.filter((m) => cached[m] == null);
    if (missing.length === 0) return;

    setLoading(true);
    Promise.all(
      missing.map(async (m) => [m, await routeMinutes(m, c, dest)] as const),
    ).then((pairs) => {
      if (!alive) return;
      const updates: [CommuteMode, number][] = [];
      for (const [m, v] of pairs) {
        if (v != null) {
          setCachedMinutes(c.id, m, dest, v);
          updates.push([m, v]);
        }
      }
      if (updates.length > 0) {
        setTimes((prev) => {
          const next = { ...prev };
          for (const [m, v] of updates) next[m] = v;
          return next;
        });
      }
      setLoading(false);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c?.id, destStr, nonce]);

  const refresh = useCallback(() => setNonce((n) => n + 1), []);
  return { times, loading, refresh };
}
