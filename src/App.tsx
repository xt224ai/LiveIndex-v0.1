import { useCallback, useEffect, useState } from 'react';
import { MapCanvas } from './components/MapCanvas';
import { SearchBar } from './components/SearchBar';
import { DetailCard } from './components/DetailCard';
import { Legend } from './components/Legend';
import { SettingsPanel } from './components/SettingsPanel';
import { CommutePanel } from './components/CommutePanel';
import { DAILY_QUOTA, DATA_URL } from './config';
import { useTodayCalls } from './quota/tracker';
import { useSettings } from './state/settings';
import { MIN_FEE_SAMPLE } from './scoring';
import { THEMES } from './themes';
import type { CityData, Community } from './types';

export default function App() {
  const [data, setData] = useState<CityData | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [selected, setSelected] = useState<Community | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showCommute, setShowCommute] = useState(false);
  const { settings, update } = useSettings();
  const calls = useTodayCalls();
  const themeName = THEMES.find((t) => t.id === settings.theme)?.name ?? '';

  useEffect(() => {
    fetch(DATA_URL)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<CityData>;
      })
      .then(setData)
      .catch((e: Error) => setLoadErr(`数据加载失败：${e.message}`));
  }, []);

  const onSelect = useCallback((c: Community) => setSelected(c), []);

  const cycleTheme = () => {
    const idx = THEMES.findIndex((t) => t.id === settings.theme);
    update({ theme: THEMES[(idx + 1) % THEMES.length].id });
  };

  const scoringReady = (data?.stats.withFees ?? 0) >= MIN_FEE_SAMPLE;

  return (
    <div className="app">
      <MapCanvas data={data} selected={selected} onSelect={onSelect} />

      <header className="topbar">
        <div className="logo" title="LiveIndex">
          <span className="logo-mark">LI</span>
          <span className="logo-text">
            <b>LiveIndex</b>
            <small>成都 · 宜居指数</small>
          </span>
        </div>
        <SearchBar data={data} onSelect={onSelect} />
        <div className="topbar-actions">
          <button
            type="button"
            className={`icon-btn${settings.commuteDest ? ' on' : ''}`}
            title={`通勤${settings.commuteDest ? `：${settings.commuteDest.name}` : '（未设置目的地）'}`}
            onClick={() => setShowCommute((v) => !v)}
          >
            🎯<small>通勤</small>
          </button>
          <button
            type="button"
            className="icon-btn"
            title={`主题：${themeName}（点击切换）`}
            onClick={cycleTheme}
          >
            🎨<small>{themeName}</small>
          </button>
          <button type="button" className="icon-btn" onClick={() => setShowSettings((v) => !v)}>
            ⚙️<small>设置</small>
          </button>
        </div>
      </header>

      {showCommute && <CommutePanel onClose={() => setShowCommute(false)} />}

      {selected && data && <DetailCard c={selected} data={data} onClose={() => setSelected(null)} />}

      <Legend viewMode={settings.viewMode} />

      {showSettings && <SettingsPanel onClose={() => setShowSettings(false)} />}

      <footer className="statusbar">
        <span className={loadErr ? 'err' : ''}>
          {loadErr
            ?? (data
              ? `成都 · ${data.stats.count} 个小区 · 费用数据 ${data.stats.withFees} 条`
              : '数据加载中…')}
        </span>
        {settings.commuteDest && (
          <span className="quota-chip" title={`通勤目的地：${settings.commuteDest.name}`}>
            🎯 {settings.commuteDest.name}
          </span>
        )}
        <span className={scoringReady ? 'quota-chip ok' : 'quota-chip'}>
          {scoringReady
            ? `💰 指数已激活（样本 ${data?.stats.withFees}）`
            : `💰 样本积累中 ${data?.stats.withFees ?? 0}/${MIN_FEE_SAMPLE}`}
        </span>
        <span className="quota-chip" title="浏览器本地统计，实际配额以高德控制台为准">
          🗺️ 今日 {calls.toLocaleString('zh-CN')} / {DAILY_QUOTA.toLocaleString('zh-CN')}
        </span>
        <span className="dim" title={data?.attribution ?? ''}>
          © OpenStreetMap · 开源 MIT · 数据 ODbL
        </span>
      </footer>
    </div>
  );
}
