import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { CommuteMode } from '../commute/estimate';
import type { ThemeId } from '../themes';

export interface CommuteDest {
  name: string;
  lng: number;
  lat: number;
}

export interface Settings {
  theme: ThemeId;
  /** 建筑面积（㎡），影响硬性成本计算 */
  areaSqm: number;
  /** 是否计入车位费用 */
  needParking: boolean;
  /** 硬性成本权重（通勤 = 1 − w） */
  weightCost: number;
  /** 通勤目的地 */
  commuteDest: CommuteDest | null;
  /** 通勤圈估算方式 */
  commuteMode: CommuteMode;
  /** 地图着色视图：成本指数 / 通勤时间 */
  viewMode: 'cost' | 'commute';
}

const DEFAULTS: Settings = {
  theme: 'mint',
  areaSqm: 90,
  needParking: true,
  weightCost: 0.5,
  commuteDest: null,
  commuteMode: 'ebike',
  viewMode: 'cost',
};
const STORE_KEY = 'liveindex.settings.v1';

interface SettingsCtx {
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
  reset: () => void;
}

const Ctx = createContext<SettingsCtx | null>(null);

function load(): Settings {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) return { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch {
    /* 忽略损坏的本地存储 */
  }
  return DEFAULTS;
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(load);

  useEffect(() => {
    localStorage.setItem(STORE_KEY, JSON.stringify(settings));
    document.documentElement.dataset.theme = settings.theme;
  }, [settings]);

  const value = useMemo<SettingsCtx>(
    () => ({
      settings,
      update: (patch) => setSettings((s) => ({ ...s, ...patch })),
      reset: () => setSettings(DEFAULTS),
    }),
    [settings],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSettings(): SettingsCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useSettings 必须在 <SettingsProvider> 内使用');
  return ctx;
}
