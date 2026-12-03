import { useEffect, useRef, useState } from 'react';
import { COMMUTE_MODE_ICON, COMMUTE_MODE_LABEL, type CommuteMode } from '../commute/estimate';
import { searchPlaces, type PlaceHit } from '../commute/routes';
import { useSettings } from '../state/settings';

const MODES: CommuteMode[] = ['metro', 'drive', 'ebike'];

/** 默认目的地建议：天府广场（GCJ-02） */
const TIANFU = { name: '天府广场', lng: 104.0657, lat: 30.657 };

export function CommutePanel({ onClose }: { onClose: () => void }) {
  const { settings, update } = useSettings();
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<PlaceHit[]>([]);
  const [searching, setSearching] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    const kw = q.trim();
    if (!kw) {
      setHits([]);
      return;
    }
    setSearching(true);
    timerRef.current = window.setTimeout(async () => {
      const list = await searchPlaces(kw);
      setHits(list);
      setSearching(false);
    }, 450);
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [q]);

  return (
    <section className="commute-panel">
      <header>
        <h3>🎯 通勤</h3>
        <button type="button" className="close" onClick={onClose} aria-label="关闭">
          ✕
        </button>
      </header>

      <div className="search flat">
        <input
          value={q}
          placeholder={settings.commuteDest ? `当前：${settings.commuteDest.name}（可更换）` : '搜索上班地点（地标 / 公司 / 小区）…'}
          onChange={(e) => setQ(e.target.value)}
        />
        {q.trim() && (
          <ul className="search-results">
            {searching && <li className="empty">搜索中…</li>}
            {!searching && hits.length === 0 && <li className="empty">没有找到「{q.trim()}」</li>}
            {hits.map((h) => (
              <li key={`${h.lng},${h.lat},${h.name}`}>
                <button
                  type="button"
                  onClick={() => {
                    update({ commuteDest: { name: h.name, lng: h.lng, lat: h.lat } });
                    setQ('');
                    setHits([]);
                  }}
                >
                  <span className="name">{h.name}</span>
                  <span className="dim">{h.address}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="row dest-current">
        {settings.commuteDest ? (
          <>
            <span className="chip" title="当前通勤目的地">
              🎯 {settings.commuteDest.name}
            </span>
            <button type="button" className="ghost" onClick={() => update({ commuteDest: null })}>
              清除
            </button>
          </>
        ) : (
          <>
            <span className="dim">未设置目的地</span>
            <button type="button" className="ghost" onClick={() => update({ commuteDest: TIANFU })}>
              用天府广场
            </button>
          </>
        )}
      </div>

      <h4>通勤圈出行方式</h4>
      <div className="pill-row">
        {MODES.map((m) => (
          <button
            type="button"
            key={m}
            className={`pill-btn${settings.commuteMode === m ? ' active' : ''}`}
            onClick={() => update({ commuteMode: m })}
          >
            {COMMUTE_MODE_ICON[m]} {COMMUTE_MODE_LABEL[m]}
          </button>
        ))}
      </div>

      <h4>地图着色</h4>
      <div className="pill-row">
        <button
          type="button"
          className={`pill-btn${settings.viewMode === 'cost' ? ' active' : ''}`}
          onClick={() => update({ viewMode: 'cost' })}
        >
          💰 成本指数
        </button>
        <button
          type="button"
          className={`pill-btn${settings.viewMode === 'commute' ? ' active' : ''}`}
          onClick={() => update({ viewMode: 'commute' })}
        >
          ⏱ 通勤时间
        </button>
      </div>
      <p className="dim hint">
        通勤圈按所选方式做直线估算（绿 ≤20′ / 黄 ≤30′ / 橙 ≤60′）；点选小区可看三种方式的
        <b>精确路线时间</b>
      </p>
    </section>
  );
}
