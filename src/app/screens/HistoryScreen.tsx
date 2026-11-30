import type { RunRecord } from '../settlement';

export function HistoryScreen({
  runs,
  onBack,
}: {
  runs: RunRecord[];
  onBack: () => void;
}) {
  return (
    <div className="page">
      <div className="page-head">
        <button className="icon-btn" onClick={onBack} aria-label="返回">
          ←
        </button>
        <h2>回顾</h2>
        <span className="badge" style={{ marginLeft: 'auto' }}>
          {runs.length} / 10
        </span>
      </div>

      {runs.length === 0 ? (
        <div className="empty-state">
          <div className="empty-mark">❖</div>
          <p>还没有走完的人生。</p>
          <p className="empty-hint">结算过的每一局都会记在这里，最多留十局。</p>
        </div>
      ) : (
        <div className="run-list">
          {runs.map((run) => (
            <article className="run-card" key={run.id}>
              <div className="run-head">
                <span className="run-name">{run.name}</span>
                {run.difficultyLabel ? (
                  <span className={`run-diff tone-${run.difficultyTone} bg-${run.difficultyTone}`}>
                    {run.difficultyLabel}
                  </span>
                ) : null}
                <span className="run-points">+{run.points} 天赋点</span>
              </div>
              <div className="run-ending">{run.endingTitle}</div>
              <p className="run-cause">{run.cause}</p>
              <div className="run-meta">
                <span>{run.age} 岁</span>
                <span>金币 {run.coins}</span>
                <span className="run-at">{run.at}</span>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
