declare global {
  interface Window {
    /** 高德 JS API 注入的全局对象（官方未提供 TS 类型，以 any 过渡） */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    AMap?: any;
    _AMapSecurityConfig?: { securityJsCode: string };
  }
}

/** 高德命名空间 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AMapNS = any;

let loading: Promise<AMapNS> | null = null;
const loadedPlugins = new Set<string>();

/**
 * 动态加载高德 JS API（带去重）。
 * - 1.4.15：仅需 Key
 * - 2.0（默认）：需要安全密钥 jscode，通过 _AMapSecurityConfig 注入（明文模式）
 * 失败原因会以中文写进 Error message，直接展示给用户。
 */
export function loadAMap(key: string, version: string, securityCode: string): Promise<AMapNS> {
  if (window.AMap) return Promise.resolve(window.AMap);
  if (loading) return loading;

  loading = new Promise((resolve, reject) => {
    if (!key) {
      reject(
        new Error('未配置高德 Key：复制 .env.example 为 .env.local 并填入 VITE_AMAP_KEY，然后重启 dev server'),
      );
      return;
    }
    if (version.startsWith('2') && !securityCode) {
      reject(
        new Error(
          'JS API 2.0 需要安全密钥：在 .env.local 填入 VITE_AMAP_SECURITY_CODE（高德控制台 → 应用管理 → 查看安全密钥）',
        ),
      );
      return;
    }
    if (securityCode) window._AMapSecurityConfig = { securityJsCode: securityCode };

    const script = document.createElement('script');
    script.async = true;
    script.src = `https://webapi.amap.com/maps?v=${encodeURIComponent(version)}&key=${encodeURIComponent(key)}`;
    script.onload = () => {
      if (window.AMap) resolve(window.AMap);
      else reject(new Error('高德 JS API 已加载但未注入全局对象：请确认 Key 类型为「Web端(JS API)」'));
    };
    script.onerror = () =>
      reject(new Error('高德 JS API 加载失败：检查网络，以及控制台 Key 域名白名单是否包含当前域名'));
    document.head.appendChild(script);
  });
  return loading;
}

/** 懒加载官方插件（1.4/2.0 通用，幂等） */
export function ensurePlugin(plugin: string): Promise<AMapNS> {
  if (!window.AMap) return Promise.reject(new Error('地图尚未加载完成'));
  if (loadedPlugins.has(plugin)) return Promise.resolve(window.AMap);
  return new Promise((resolve) => {
    try {
      window.AMap.plugin(plugin, () => {
        loadedPlugins.add(plugin);
        resolve(window.AMap);
      });
    } catch {
      resolve(window.AMap);
    }
    // 兜底：插件加载卡住 15 秒后放行（后续调用自然失败并降级显示）
    window.setTimeout(() => resolve(window.AMap), 15_000);
  });
}
