import { useEffect, useState } from 'react';

export type CallKind = 'mapLoad' | 'route' | 'geocode' | 'search';

const STORE_KEY = 'liveindex.quota.v1';

interface QuotaDay {
  date: string;
  counts: Partial<Record<CallKind, number>>;
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function read(): QuotaDay {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const d = JSON.parse(raw) as QuotaDay;
      if (d.date === today()) return d;
    }
  } catch {
    /* 忽略损坏的本地存储 */
  }
  return { date: today(), counts: {} };
}

/** 记录一次地图 API 调用（本地统计，跨日自动清零），返回今日累计次数 */
export function recordCall(kind: CallKind = 'mapLoad'): number {
  const d = read();
  d.counts[kind] = (d.counts[kind] ?? 0) + 1;
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(d));
  } catch {
    /* 隐私模式等场景写不进就算了 */
  }
  return totalToday();
}

export function totalToday(): number {
  return Object.values(read().counts).reduce((a, b) => a + (b ?? 0), 0);
}

/** 今日调用数（定时 + 聚焦时刷新，用于状态栏与设置面板展示） */
export function useTodayCalls(): number {
  const [n, setN] = useState(totalToday);
  useEffect(() => {
    const timer = window.setInterval(() => setN(totalToday()), 3000);
    const onFocus = () => setN(totalToday());
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, []);
  return n;
}
