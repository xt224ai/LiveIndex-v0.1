import { useState } from 'react';
import { REPO_URL } from '../config';
import { MIN_FEE_SAMPLE, bucketOf, hardCostScore, monthlyHardCost } from '../scoring';
import { useSettings } from '../state/settings';
import type { CityData, Community, FeeSource } from '../types';

interface Props {
  c: Community;
  data: CityData;
  onClose: () => void;
}

const fmtNum = (v: number | null): string => (v == null ? '—' : String(v));
const fmtMoney = (v: number): string => Math.round(v).toLocaleString('zh-CN');

const SOURCE_LABEL: Record<FeeSource['type'], string> = {
  user: '用户提交',
  listing: '公开页面',
  seed: '种子数据',
};

/** 预填的「补充数据」issue 正文（markdown 模板支持 body 预填） */
function contributionBody(name: string): string {
  return [
    '### 小区名称',
    name,
    '',
    '### 所在区县（选填）',
    '',
    '### 物业费（元/㎡·月，必填）',
    '',
    '### 车位月租（元/月，选填）',
    '',
    '### 车位管理费（元/月，选填）',
    '',
    '### 数据来源（物业公示 / 缴费单 / 官网 / 中介页面）',
    '',
  ].join('\n');
}

export function DetailCard({ c, data, onClose }: Props) {
  const { settings } = useSettings();
  const [showMath, setShowMath] = useState(false);
  const f = c.fees;

  const scoringReady = data.stats.withFees >= MIN_FEE_SAMPLE;
  const hasFees = f.propertyFee != null;
  const h = hasFees ? monthlyHardCost(f, settings.areaSqm, settings.needParking) : null;
  const score =
    hasFees && scoringReady && data.stats.p10 != null && data.stats.p90 != null && h != null
      ? hardCostScore(h, data.stats.p10, data.stats.p90)
      : null;
  const bucket = score == null ? 'na' : bucketOf(score);

  const issueUrl =
    `${REPO_URL}/issues/new?template=data-add.md&labels=data-add` +
    `&title=${encodeURIComponent(`[数据补充] ${c.name}`)}` +
    `&body=${encodeURIComponent(contributionBody(c.name))}`;
  const fixUrl = `${REPO_URL}/issues/new?template=data-fix.md&labels=data-fix&title=${encodeURIComponent(
    `[数据纠错] ${c.name}`,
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
        成都 · {c.district ?? '区县待补充'} · {c.builtYear ? `约${c.builtYear}年` : '年份未知'}
      </div>

      {hasFees && (
        <>
          <div className={`score-hero li-b-${bucket}`}>
            <span className="num">{score == null ? '—' : score.toFixed(1)}</span>
            <span className="label">
              硬性成本指数
              <em>满分 10 · 越高越省</em>
            </span>
          </div>

          {scoringReady && score != null ? (
            <div className="bars">
              <div className="bar">
                <i style={{ width: `${score * 10}%` }} />
              </div>
              <span className="dim">
                全市分位区间 {fmtMoney(data.stats.p10 ?? 0)} ~ {fmtMoney(data.stats.p90 ?? 0)} 元/月 →
                10 分到 0 分
              </span>
            </div>
          ) : (
            <div className="math">
              ⏳ 全市费用样本不足（{data.stats.withFees}/{MIN_FEE_SAMPLE}
              条），暂不打分；先展示绝对支出：月均硬性支出 ≈ {fmtMoney(h ?? 0)} 元
            </div>
          )}

          <button type="button" className="math-toggle" onClick={() => setShowMath((v) => !v)}>
            🧮 怎么算的？
          </button>
          {showMath && (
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
              <p className="dim">指数为全市相对排名，口径与样本量全程公开</p>
            </div>
          )}

          {f.sources.length > 0 && (
            <div className="sources">
              <b>数据来源</b>
              {f.sources.map((s, i) => (
                <span key={i} className="chip">
                  {SOURCE_LABEL[s.type]} · {s.date}
                  {s.ref ? ` · ${s.ref}` : ''}
                </span>
              ))}
            </div>
          )}
        </>
      )}

      {!hasFees && (
        <div className="cta">
          <b>这个小区还没有费用数据 📋</b>
          <p>
            30 秒成为第一个贡献者：补充物业费和车位费，凑满 {MIN_FEE_SAMPLE} 条样本就能点亮全市指数。
          </p>
          <a className="cta-btn" href={issueUrl} target="_blank" rel="noreferrer">
            补充这个小区的数据 →
          </a>
        </div>
      )}

      <div className="commute-soon">🚇 🚗 🛵 通勤指数即将上线：指定上班地点，看三种方式的通勤时间</div>

      <footer>
        {hasFees && <span className="chip">置信度 {Math.round(f.confidence * 100)}%</span>}
        <a href={fixUrl} target="_blank" rel="noreferrer">
          纠错 / 补充 →
        </a>
      </footer>
    </aside>
  );
}
