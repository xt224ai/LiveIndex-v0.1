/** 高德 JS API Key（Web 端类型，来自 .env.local） */
export const AMAP_KEY: string = (import.meta.env.VITE_AMAP_KEY as string | undefined) ?? '';

/** 高德控制台安全密钥（jscode，仅 2.0 需要） */
export const AMAP_SECURITY_CODE: string =
  (import.meta.env.VITE_AMAP_SECURITY_CODE as string | undefined) ?? '';

/** JS API 版本：显式配置优先；否则有安全密钥用 2.0（矢量底图），没有则回退 1.4.15（仅需 Key） */
export const AMAP_VERSION: string =
  (import.meta.env.VITE_AMAP_VERSION as string | undefined) ||
  (AMAP_SECURITY_CODE ? '2.0' : '1.4.15');

/** 高德免费日配额（以控制台为准；页面做本地调用统计展示） */
export const DAILY_QUOTA = 150_000;

export const DATA_URL = `${import.meta.env.BASE_URL}data/chengdu.json`;

/** 成都中心城区（GCJ-02 坐标） */
export const DEFAULT_CENTER: [number, number] = [104.07, 30.63];
export const DEFAULT_ZOOM = 11;

/** TODO：建仓后替换为真实仓库地址 */
export const REPO_URL = 'https://github.com/xt224ai/LiveIndex-v0.1';
