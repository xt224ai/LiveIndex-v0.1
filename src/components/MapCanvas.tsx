import { useCallback, useEffect, useRef, useState } from 'react';
import { AMAP_KEY, AMAP_SECURITY_CODE, AMAP_VERSION, DEFAULT_CENTER, DEFAULT_ZOOM } from '../config';
import { loadAMap, type AMapNS } from '../amap/loader';
import { MIN_FEE_SAMPLE, bucketOf, hardCostScore, monthlyHardCost } from '../scoring';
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
  setContent(html: string): void;
  on(event: string, handler: () => void): void;
}

interface ClusterLike {
  setMap(m: unknown): void;
}

function markerHtml(score: number | null, selected: boolean): string {
  const bucket = score == null ? 'na' : bucketOf(score);
  const label = score == null ? '?' : score.toFixed(1);
  return (
    `<div class="li-marker li-b-${bucket}${selected ? ' li-selected' : ''}">` +
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.7 21.5 11.2h-2.7v9.3h-4.5v-5.9h-4.6v5.9H5.2v-9.3H2.5Z"/></svg>' +
    `<b>${label}</b></div>`
  );
}

const PLUGINS = ['AMap.MarkerClusterer'];

export function MapCanvas({ data, selected, onSelect }: Props) {
  const { settings } = useSettings();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLike | null>(null);
  const markersRef = useRef<Map<string, MarkerLike>>(new Map());
  const clusterRef = useRef<ClusterLike | null>(null);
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

  // 初始化地图（仅一次）
  useEffect(() => {
    let disposed = false;
    loadAMap(AMAP_KEY, AMAP_VERSION, AMAP_SECURITY_CODE, PLUGINS)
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

  // 数据到达：创建标记并交给聚合器（全市规模靠 MarkerClusterer 渲染）
  useEffect(() => {
    const map = mapRef.current;
    const AMap = window.AMap;
    if (!ready || !map || !AMap || !data) return;

    markersRef.current = new Map();
    const markers: MarkerLike[] = [];
    for (const c of data.communities) {
      const marker = new AMap.Marker({
        position: [c.lng, c.lat],
        anchor: 'bottom-center',
        title: c.name,
        content: markerHtml(scoringReady ? scoreOf(c) : null, false),
      }) as MarkerLike;
      marker.on('click', () => onSelect(c));
      markersRef.current.set(c.id, marker);
      markers.push(marker);
    }

    clusterRef.current?.setMap(null);
    clusterRef.current = new AMap.MarkerClusterer(map, markers, {
      gridSize: 70,
      maxZoom: 13,
      renderClusterMarker: (ctx: { count: number; marker: { setContent(h: string): void; setAnchor(a: string): void } }) => {
        ctx.marker.setAnchor('center');
        ctx.marker.setContent(`<div class="li-cluster"><b>${ctx.count}</b></div>`);
      },
    }) as ClusterLike;
    // 注意：本 effect 只依赖 data/scoringReady 级别的变化（口径微调由内容更新 effect 处理），
    // 避免拖动滑杆时全量重建数千个标记
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, data, onSelect, scoringReady]);

  // 口径 / 选中变化：只更新受影响的标记内容（不打分时跳过）
  useEffect(() => {
    if (!ready || !data || !scoringReady) return;
    for (const c of data.communities) {
      markersRef.current.get(c.id)?.setContent(markerHtml(scoreOf(c), c.id === selected?.id));
    }
  }, [ready, data, scoringReady, scoreOf, selected]);

  // 选中小区：平移 + 放大
  useEffect(() => {
    if (!ready || !mapRef.current || !selected) return;
    mapRef.current.setZoomAndCenter(15, [selected.lng, selected.lat]);
  }, [selected, ready]);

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
