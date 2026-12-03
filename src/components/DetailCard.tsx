import { useState } from 'react';
import { REPO_URL } from '../config';
import { bucketOf, hardCostScore, monthlyHardCost } from '../scoring';
import { useSettings } from '../state/settings';
import type { Community, DistrictData } from '../types';

interface Props {
  c: Community;
  data: DistrictData;
  onClose: () => void;
}

const fmtNum = (v: number | null): string => (v == null ? '—' : String(v));
const fmtMoney = (v: number): string => Math.round(v).toLocaleString('zh-CN');

export function DetailCard({ c, data, onClose }: Props) {
  const { settings } = useSettings();
  const [showMath, setShowMath] = useState(false);
  const f = c.fees;

  const hasFees = f.propertyFee != null;
  const h = hasFees ? monthlyHardCost(f, settings.areaSqm, settings.needParking) : null;
  const score = h == null ? null : hardCostScore(h, data.stats.p10, data.stats.p90);
  const bucket = score == null ? 'na' : bucketOf(score);

  const issueUrl = `${REPO_URL}/issues/new?title=${encodeURIComponent(
    `[数据纠错] ${c.name}（${c.district}）`,
  )}`;

  return (
    <aside className="detail">
      <header>
        <h2>{c.name}</h2>
        <button type="button" className="close" onClick={onClose} aria-label="关闭">
          ✕
        </button>
      </header>
      <div className="meta">
        {c.district} · {c.area}板块 · 约{c.builtYear}年建成
      </div>

      <div className={`score-hero li-b-${bucket}`}>
        <span className="num">{score == null ? '—' : score.toFixed(1)}</span>
        <span className="label">
          硬性成本指数
          <em>满分 10 · 越高越省</em>
        </span>
      </div>

      {score != null ? (
        <div className="bars">
          <div className="bar">
            <i style={{ width: `${score * 10}%` }} />
          </div>
          <span className="dim">
            全市分位区间 {fmtMoney(data.stats.p10)} ~ {fmtMoney(data.stats.p90)} 元/月 → 10 分到 0 分
          </span>
        </div>
      ) : (
        <div className="math">⏳ 费用数据不足：等待众包补充后即可计算</div>
      )}

      <button type="button" className="math-toggle" onClick={() => setShowMath((v) => !v)}>
        🧮 怎么算的？
      </button>
      {showMath && hasFees && (
        <div className="math">
          <p>
            物业费 {fmtNum(f.propertyFee)} 元/㎡·月 × {settings.areaSqm} ㎡ ={' '}
            {fmtMoney((f.propertyFee ?? 0) * settings.areaSqm)} 元/月
          </p>
          {settings.needParking ? (
            <p>
              车位月租 {fmtNum(f.parkingMonthly)} 元/月 + 车位管理费 {fmtNum(f.parkingMgmt)} 元/月
            </p>
          ) : (
            <p className="dim">（当前口径未计入车位费用）</p>
          )}
          <p>
            <b>月均硬性支出 H ≈ {fmtMoney(h ?? 0)} 元/月</b>
          </p>
          <p className="dim">
            样本 {data.stats.withFees} 个小区（演示数据集）· P10={fmtMoney(data.stats.p10)} ·
            P90={fmtMoney(data.stats.p90)} · 线性映射为 {score?.toFixed(1) ?? '—'} 分
          </p>
        </div>
      )}

      <div className="commute-soon">🚇 🚗 🛵 通勤指数即将上线：指定上班地点，看三种方式的通勤时间</div>

      <footer>
        <span className="chip demo">演示数据</span>
        <span className="chip">置信度 {Math.round(f.confidence * 100)}%</span>
        <a href={issueUrl} target="_blank" rel="noreferrer">
          纠错 / 补充 →
        </a>
      </footer>
    </aside>
  );
}
