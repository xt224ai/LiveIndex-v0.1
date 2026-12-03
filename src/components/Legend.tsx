export function Legend() {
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
      <small>相对排名 · 演示数据</small>
    </div>
  );
}
