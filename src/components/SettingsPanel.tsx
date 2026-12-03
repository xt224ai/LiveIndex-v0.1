import { DAILY_QUOTA } from '../config';
import { useTodayCalls } from '../quota/tracker';
import { useSettings } from '../state/settings';
import { THEMES } from '../themes';

export function SettingsPanel({ onClose }: { onClose: () => void }) {
  const { settings, update, reset } = useSettings();
  const calls = useTodayCalls();
  const quotaPct = Math.min(100, (calls / DAILY_QUOTA) * 100);

  return (
    <div className="panel-backdrop" onClick={onClose}>
      <section className="settings" onClick={(e) => e.stopPropagation()}>
        <header>
          <h3>设置</h3>
          <button type="button" className="close" onClick={onClose} aria-label="关闭">
            ✕
          </button>
        </header>

        <h4>🎨 主题</h4>
        <div className="theme-cards">
          {THEMES.map((t) => (
            <button
              type="button"
              key={t.id}
              className={`theme-card${settings.theme === t.id ? ' active' : ''}`}
              onClick={() => update({ theme: t.id })}
            >
              <b>{t.name}</b>
              <span>{t.desc}</span>
            </button>
          ))}
        </div>

        <h4>🏠 硬性成本口径</h4>
        <label className="row">
          <span>建筑面积</span>
          <input
            type="range"
            min={40}
            max={200}
            step={5}
            value={settings.areaSqm}
            onChange={(e) => update({ areaSqm: Number(e.target.value) })}
          />
          <b>{settings.areaSqm} ㎡</b>
        </label>
        <label className="switch">
          <input
            type="checkbox"
            checked={settings.needParking}
            onChange={(e) => update({ needParking: e.target.checked })}
          />
          <span>计入车位月租与车位管理费</span>
        </label>

        <h4>⚖️ 指标权重</h4>
        <label className="row">
          <span>硬性成本</span>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(settings.weightCost * 100)}
            onChange={(e) => update({ weightCost: Number(e.target.value) / 100 })}
          />
          <b>{Math.round(settings.weightCost * 100)}%</b>
        </label>
        <p className="dim hint">
          综合指数 = 硬性成本 × {Math.round(settings.weightCost * 100)}% + 通勤 ×{' '}
          {Math.round((1 - settings.weightCost) * 100)}%（需已设置通勤目的地）
        </p>

        <h4>🗺️ 高德配额（本地统计）</h4>
        <div className="quota">
          <div className="bar">
            <i style={{ width: `${quotaPct}%` }} />
          </div>
          <p className="dim hint">
            今日已记录 {calls.toLocaleString('zh-CN')} / {DAILY_QUOTA.toLocaleString('zh-CN')}{' '}
            次调用；为浏览器本地统计，精确配额请以高德控制台为准
          </p>
        </div>

        <footer>
          <button type="button" className="ghost" onClick={reset}>
            恢复默认
          </button>
          <span className="dim">MIT · 数据 ODbL（含 OSM）</span>
        </footer>
      </section>
    </div>
  );
}
