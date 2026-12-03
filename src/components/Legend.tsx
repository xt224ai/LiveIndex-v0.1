export function Legend({ viewMode }: { viewMode: 'cost' | 'commute' }) {
  if (viewMode === 'commute') {
    return (
      <div className="legend">
        <b>⏱ 通勤时间（估算）</b>
        <span>
          <i className="li-b-great" />
          ≤ 20 分钟
        </span>
        <span>
          <i className="li-b-good" />
          ≤ 30 分钟
        </span>
        <span>
          <i className="li-b-mid" />
          ≤ 60 分钟
        </span>
        <span>
          <i className="li-b-poor" />
          {'>'} 60 分钟
        </span>
        <span>
          <i className="li-b-na" />
          未设目的地
        </span>
        <small>通勤圈为直线估算 · 点小区看精确路线</small>
      </div>
    );
  }
  return (
    <div className="legend">
      <b>🏠 硬性成本指数</b>
      <span>
        <i className="li-b-great" />
        8–10 很省
      </span>
      <span>
        <i className="li-b-good" />
        6–8 较省
      </span>
      <span>
        <i className="li-b-mid" />
        4–6 一般
      </span>
      <span>
        <i className="li-b-poor" />
        0–4 偏贵
      </span>
      <span>
        <i className="li-b-na" />
        数据不足
      </span>
      <small>全市相对排名</small>
    </div>
  );
}
