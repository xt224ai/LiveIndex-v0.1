import { useCallback, useEffect, useRef, useState } from 'react';
import { AMAP_KEY, AMAP_SECURITY_CODE, AMAP_VERSION, DEFAULT_CENTER, DEFAULT_ZOOM } from '../config';
import { ensurePlugin, loadAMap, type AMapNS } from '../amap/loader';
import { MIN_FEE_SAMPLE, bucketOf, hardCostScore, monthlyHardCost } from '../scoring';
import { estimateMinutes, ringRadiusKm, timeBucketOf } from '../commute/estimate';
import { recordCall } from '../quota/tracker';
import { THEMES } from '../themes';
import { useSettings } from '../state/settings';
import type { Community, CityData } from '../types';

interface Props {
  data: CityData | null;
  selected: Community | null;
  onSelect: (c: Community) => void;
}

interface MapLike {
  setMapStyle(style: string): void;
  setZoomAndCenter(zoom: number, center: [number, number]): void;
  destroy(): void;
}

interface MarkerLike {
  setAnchor(a: string): void;
  setContent(html: string): void;
  setMap(m: unknown): void;
  on(event: string, fn: () => void): void;
  off(event: string): void;
}

interface OverlayLike {
  setMap(m: unknown): void;
}

interface MarkerView {
  label: string;
  bucket: string;
}

/** JS API 2.0 与 1.4 的点聚合插件不同：MarkerCluster（数据点驱动） vs MarkerClusterer（marker 驱动） */
const IS_V2 = AMAP_VERSION.startsWith('2');
const CLUSTER_PLUGIN = IS_V2 ? 'AMap.MarkerCluster' : 'AMap.MarkerClusterer';

function markerHtml(view: MarkerView, selected: boolean, cid: string): string {
  return (
    `<div class="li-marker li-b-${view.bucket}${selected ? ' li-selected' : ''}" data-cid="${cid}">` +
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.7 21.5 11.2h-2.7v9.3h-4.5v-5.9h-4.6v5.9H5.2v-9.3H2.5Z"/></svg>' +
    `<b>${view.label}</b></div>`
  );
}

/** 通勤圈样式：固定色值（AMap 覆盖物不吃 CSS 变量） */
const RINGS: { minutes: number; color: string }[] = [
  { minutes: 20, color: '#2bb673' },
  { minutes: 30, color: '#f0a733' },
  { minutes: 60, color: '#e25f5a' },
];

export function MapCanvas({ data, selected, onSelect }: Props) {
  const { settings } = useSettings();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLike | null>(null);
  const clusterRef = useRef<OverlayLike | null>(null);
  const destVisualsRef = useRef<OverlayLike[]>([]);
  const communityIndexRef = useRef<Map<string, Community>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  /** 样本不足时不打分，全部显示灰色「?」 */
  const scoringReady = (data?.stats.withFees ?? 0) >= MIN_FEE_SAMPLE;

  const scoreOf = useCallback(
    (c: Community): number | null => {
      const stats = data?.stats;
      if (!stats || !scoringReady || c.fees.propertyFee == null || stats.p10 == null || stats.p90 == null) {
        return null;
      }
      const h = monthlyHardCost(c.fees, settings.areaSqm, settings.needParking);
      return hardCostScore(h, stats.p10, stats.p90);
    },
    [data, scoringReady, settings.areaSqm, settings.needParking],
  );

  /** 标记显示内容：成本视图 = 分数；通勤视图 = 到目的地的估算分钟数 */
  const displayOf = useCallback(
    (c: Community): MarkerView => {
      if (settings.viewMode === 'commute') {
        const dest = settings.commuteDest;
        if (!dest) return { label: '?', bucket: 'na' };
        const minutes = estimateMinutes(settings.commuteMode, c, dest);
        return { label: `${Math.round(minutes)}′`, bucket: timeBucketOf(minutes) };
      }
      const score = scoreOf(c);
      return {
        label: score == null ? '?' : score.toFixed(1),
        bucket: score == null ? 'na' : bucketOf(score),
      };
    },
    [settings.viewMode, settings.commuteDest, settings.commuteMode, scoreOf],
  );

  // 供聚合层 render 回调读取的「最新值」
  const displayOfRef = useRef(displayOf);
  useEffect(() => {
    displayOfRef.current = displayOf;
  }, [displayOf]);
  const selectedRef = useRef(selected);
  useEffect(() => {
    selectedRef.current = selected;
  }, [selected]);

  // 初始化地图（仅一次）
  useEffect(() => {
    let disposed = false;
    loadAMap(AMAP_KEY, AMAP_VERSION, AMAP_SECURITY_CODE)
      .then((AMap: AMapNS) => {
        if (disposed || !containerRef.current) return;
        mapRef.current = new AMap.Map(containerRef.current, {
          center: DEFAULT_CENTER,
          zoom: DEFAULT_ZOOM,
          viewMode: '2D',
          resizeEnable: true,
        }) as MapLike;
        recordCall('mapLoad');
        setReady(true);
      })
      .catch((e: Error) => setError(e.message));
    return () => {
      disposed = true;
      clusterRef.current?.setMap(null);
      clusterRef.current = null;
      mapRef.current?.destroy();
      mapRef.current = null;
    };
  }, []);

  // 底图风格跟随主题
  useEffect(() => {
    const theme = THEMES.find((t) => t.id === settings.theme);
    if (mapRef.current && theme) mapRef.current.setMapStyle(theme.mapStyle);
  }, [settings.theme, ready]);

  /** 任何会影响标记显示内容的变化，都通过重建聚合层来刷新（去抖，避免滑杆拖动时密集重建） */
  const rebuildKey = [
    settings.viewMode,
    settings.commuteMode,
    settings.commuteDest
      ? `${settings.commuteDest.lng.toFixed(4)},${settings.commuteDest.lat.toFixed(4)}`
      : '-',
    settings.areaSqm,
    settings.needParking ? 1 : 0,
    scoringReady ? 1 : 0,
    data?.stats.p10 ?? '-',
    data?.stats.p90 ?? '-',
    selected?.id ?? '-',
  ].join('|');

  useEffect(() => {
    if (!ready || !data) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled || !mapRef.current || !window.AMap) return;
      communityIndexRef.current = new Map(data.communities.map((c) => [c.id, c]));
      ensurePlugin(CLUSTER_PLUGIN)
        .then(() => {
          if (cancelled || !mapRef.current) return;
          const AMap = window.AMap;
          clusterRef.current?.setMap(null);
          clusterRef.current = null;

          if (IS_V2) {
            // 2.0：数据点驱动，render 回调里读最新状态（重建即刷新）
            const points = data.communities.map((c) => ({
              lnglat: [c.lng, c.lat] as [number, number],
              cid: c.id,
            }));
            clusterRef.current = new AMap.MarkerCluster(mapRef.current, points, {
              gridSize: 70,
              maxZoom: 13,
              renderClusterMarker: (ctx: { count: number; marker: MarkerLike }) => {
                ctx.marker.setAnchor('center');
                ctx.marker.setContent(`<div class="li-cluster"><b>${ctx.count}</b></div>`);
              },
              renderMarker: (ctx: { marker: MarkerLike; data: unknown }) => {
                const d = (Array.isArray(ctx.data) ? ctx.data[0] : ctx.data) as { cid?: string } | undefined | null;
                const c = d?.cid ? communityIndexRef.current.get(d.cid) : undefined;
                if (!c) return;
                ctx.marker.setAnchor('bottom-center');
                ctx.marker.setContent(markerHtml(displayOfRef.current(c), c.id === selectedRef.current?.id, c.id));
                // 聚合层会复用 marker 对象：先清旧事件再绑定，防止 handler 堆积
                ctx.marker.off('click');
                ctx.marker.on('click', () => onSelect(c));
              },
            }) as OverlayLike;
          } else {
            // 1.4：自建 marker 交给 MarkerClusterer
            const markers: MarkerLike[] = [];
            for (const c of data.communities) {
              const marker = new AMap.Marker({
                position: [c.lng, c.lat],
                anchor: 'bottom-center',
                title: c.name,
                zIndex: c.id === selectedRef.current?.id ? 120 : 50,
                content: markerHtml(displayOfRef.current(c), c.id === selectedRef.current?.id, c.id),
              }) as MarkerLike;
              marker.on('click', () => onSelect(c));
              markers.push(marker);
            }
            clusterRef.current = new AMap.MarkerClusterer(mapRef.current, markers, {
              gridSize: 70,
              maxZoom: 13,
              renderClusterMarker: (ctx: { count: number; marker: MarkerLike }) => {
                ctx.marker.setAnchor('center');
                ctx.marker.setContent(`<div class="li-cluster"><b>${ctx.count}</b></div>`);
              },
            }) as OverlayLike;
          }
        })
        .catch(() => {
          /* 插件加载失败：保持无聚合层，页面仍可用 */
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [ready, data, onSelect, rebuildKey]);

  // 选中小区：平移 + 放大
  useEffect(() => {
    if (!ready || !mapRef.current || !selected) return;
    mapRef.current.setZoomAndCenter(15, [selected.lng, selected.lat]);
  }, [selected, ready]);

  // 通勤视图：目的地标记 + 20/30/60 分钟通勤圈（直线估算）
  useEffect(() => {
    const map = mapRef.current;
    const AMap = window.AMap;
    if (!ready || !map || !AMap) return;

    for (const overlay of destVisualsRef.current) overlay.setMap(null);
    destVisualsRef.current = [];

    const dest = settings.commuteDest;
    if (settings.viewMode !== 'commute' || !dest) return;

    const overlays: OverlayLike[] = [];
    for (const ring of RINGS) {
      const radiusKm = ringRadiusKm(settings.commuteMode, ring.minutes);
      if (radiusKm <= 0.2) continue;
      const circle = new AMap.Circle({
        center: [dest.lng, dest.lat],
        radius: radiusKm * 1000,
        strokeColor: ring.color,
        strokeWeight: 2,
        strokeOpacity: 0.75,
        fillColor: ring.color,
        fillOpacity: 0.06,
        zIndex: 40,
      }) as OverlayLike;
      circle.setMap(map);
      overlays.push(circle);
    }

    const pin = new AMap.Marker({
      position: [dest.lng, dest.lat],
      anchor: 'bottom-center',
      title: `通勤目的地：${dest.name}`,
      content: '<div class="li-dest">🎯</div>',
      zIndex: 130,
    }) as MarkerLike;
    pin.setMap(map);
    overlays.push(pin);

    destVisualsRef.current = overlays;
  }, [ready, settings.viewMode, settings.commuteDest, settings.commuteMode]);

  return (
    <div className="map-wrap">
      <div ref={containerRef} className="map-container" />
      {error ? (
        <div className="map-banner error">🗺️ {error}</div>
      ) : (
        !ready && <div className="map-banner">🗺️ 地图加载中…</div>
      )}
    </div>
  );
}
