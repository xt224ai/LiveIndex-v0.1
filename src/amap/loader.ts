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

/**
 * 动态加载高德 JS API（带去重）。
 * - 1.4.15：仅需 Key
 * - 2.0：需要安全密钥（jscode），通过 _AMapSecurityConfig 注入
 * plugins 形如 ['AMap.MarkerClusterer']，按需加载官方插件。
 * 失败原因会以中文写进 Error message，直接展示给用户。
 */
export function loadAMap(
  key: string,
  version: string,
  securityCode: string,
  plugins: string[] = [],
): Promise<AMapNS> {
  if (window.AMap) return Promise.resolve(window.AMap);
  if (loading) return loading;

  loading = new Promise((resolve, reject) => {
    if (!key) {
      reject(
        new Error('未配置高德 Key：复制 .env.example 为 .env.local 并填入 VITE_AMAP_KEY，然后重启 dev server'),
      );
      return;
    }
    if (securityCode) window._AMapSecurityConfig = { securityJsCode: securityCode };

    const script = document.createElement('script');
    script.async = true;
    let src = `https://webapi.amap.com/maps?v=${encodeURIComponent(version)}&key=${encodeURIComponent(key)}`;
    if (plugins.length) src += `&plugin=${plugins.map(encodeURIComponent).join(',')}`;
    script.src = src;
    script.onload = () => {
      if (window.AMap) resolve(window.AMap);
      else reject(new Error('高德 JS API 已加载但未注入全局对象：请确认 Key 类型为「Web端(JS API)」'));
    };
    script.onerror = () =>
      reject(new Error('高德 JS API 加载失败：检查网络，以及控制台 Key 域名白名单是否包含 localhost'));
    document.head.appendChild(script);
  });
  return loading;
}
