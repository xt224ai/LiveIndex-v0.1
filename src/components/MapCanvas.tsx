import { useCallback, useEffect, useRef, useState } from 'react';
import { AMAP_KEY, AMAP_SECURITY_CODE, AMAP_VERSION, DEFAULT_CENTER, DEFAULT_ZOOM } from '../config';
import { loadAMap, type AMapNS } from '../amap/loader';
import { bucketOf, hardCostScore, monthlyHardCost } from '../scoring';
import { recordCall } from '../quota/tracker';
import { THEMES } from '../themes';
import { useSettings } from '../state/settings';
import type { Community, DistrictData } from '../types';

interface Props {
  data: DistrictData | null;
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
  setMap(m: unknown): void;
  on(event: string, handler: () => void): void;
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

export function MapCanvas({ data, selected, onSelect }: Props) {
  const { settings } = useSettings();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLike | null>(null);
  const markersRef = useRef<Map<string, MarkerLike>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  const scoreOf = useCallback(
    (c: Community): number | null => {
      if (!data || c.fees.propertyFee == null) return null;
      const h = monthlyHardCost(c.fees, settings.areaSqm, settings.needParking);
      return hardCostScore(h, data.stats.p10, data.stats.p90);
    },
    [data, settings.areaSqm, settings.needParking],
  );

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
      mapRef.current?.destroy();
      mapRef.current = null;
    };
  }, []);

  // 底图风格跟随主题
  useEffect(() => {
    const theme = THEMES.find((t) => t.id === settings.theme);
    if (mapRef.current && theme) mapRef.current.setMapStyle(theme.mapStyle);
  }, [settings.theme, ready]);

  // 数据到达时创建标记（一次）
  useEffect(() => {
    const map = mapRef.current;
    const AMap = window.AMap;
    if (!ready || !map || !AMap || !data) return;

    for (const m of markersRef.current.values()) m.setMap(null);
    markersRef.current.clear();

    for (const c of data.communities) {
      const marker = new AMap.Marker({
        position: [c.lng, c.lat],
        anchor: 'bottom-center',
        title: c.name,
        content: markerHtml(null, false),
      }) as MarkerLike;
      marker.on('click', () => onSelect(c));
      marker.setMap(map);
      markersRef.current.set(c.id, marker);
    }
  }, [ready, data, onSelect]);

  // 口径 / 选中变化时只更新标记内容（比重建便宜，滑杆拖动不卡）
  useEffect(() => {
    if (!ready || !data) return;
    for (const c of data.communities) {
      markersRef.current.get(c.id)?.setContent(markerHtml(scoreOf(c), c.id === selected?.id));
    }
  }, [ready, data, scoreOf, selected]);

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
      {ready && data?.demo && <div className="demo-badge">演示数据 · 虚构</div>}
    </div>
  );
}
