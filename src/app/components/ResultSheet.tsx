import type { GameView } from '../../engine/types';

/** 预知里「会让你死或者进监狱」的那一行才算红字，其余不动 */
function dangerLine(resolution: NonNullable<GameView['resolution']>, index: number): boolean {
  return resolution.projectedDanger?.lineIndex === index;
}

function badgeOf(view: GameView): { text: string; cls: string } {
  const resolution = view.resolution;
  if (!resolution) return { text: '结局', cls: 'failure' };
  if (resolution.forcedRewind) return { text: '需回溯推进', cls: 'cheat' };
  if (resolution.judgement === 'cheat') return { text: '作弊卡 · 强制成功', cls: 'cheat' };
  if (resolution.judgement === 'success') {
    return { text: resolution.checks.length === 0 ? '无需判定' : '判定成功', cls: 'success' };
  }
  return { text: '判定失败', cls: 'failure' };
}

export function ResultSheet({
  view,
  onRewind,
  onAdvance,
  onSaveExit,
}: {
  view: GameView;
  onRewind: () => void;
  onAdvance: () => void;
  onSaveExit: () => void;
}) {
  const resolution = view.resolution;
  const ending = view.ending;
  if (!resolution && !ending) return null;

  const badge = badgeOf(view);
  const advanceDisabled = Boolean(ending) || !resolution?.advanceAllowed;
  const advanceReason = ending
    ? '本局已结束，无法进入下一年'
    : resolution && !resolution.advanceAllowed
      ? '该结果只能通过回溯卡推进'
      : undefined;

  return (
    <div className="overlay">
      <div className="sheet">
        <div className="sheet-handle" />

        {/* 顶部固定：判定结果 + 年龄 / 世界线 + 选项标题 */}
        <div className="sheet-head">
        <div className="result-head">
          <span className={`result-badge ${badge.cls}`}>{badge.text}</span>
          {resolution ? (
            <span style={{ fontSize: 12, color: '#82808f' }}>
              {resolution.age} 岁 · 选项 {resolution.optionId}
              {resolution.worldLineId >= 0 ? ` · 世界线 ${resolution.worldLineId}` : ''}
            </span>
          ) : null}
          {resolution && resolution.worldLineId >= 0 && resolution.worldLineFrom !== resolution.worldLineTo ? (
            <span className="badge gold">
              世界线 {resolution.worldLineFrom} → {resolution.worldLineTo}
            </span>
          ) : null}
        </div>

        {resolution?.optionText ? <h3>{resolution.optionText}</h3> : null}
        </div>

        {/* 中间可单独滑动：剧情文本 + 预知结算 + 提示 */}
        <div className="sheet-body">
        {resolution?.resultText ? <div className="result-text">{resolution.resultText}</div> : null}

        {resolution && resolution.effectLog.length > 0 ? (
          <div className="section">
            <span className="section-label">预计效果（进入下一年时结算）</span>
            <div className="diff-list">
              {resolution.effectLog.map((item, i) => {
                const neg = /-\d/.test(item);
                return (
                  <span className={`diff-pill ${neg ? 'down' : 'up'}`} key={i}>
                    {item}
                  </span>
                );
              })}
            </div>
          </div>
        ) : null}

        {resolution && (resolution.luckSpent > 0 || resolution.usedCheat) ? (
          <div className="section">
            <span className="section-label">幸运</span>
            <div className="diff-list">
              {resolution.usedCheat ? <span className="diff-pill down">作弊卡固定扣幸运 -5</span> : null}
              {resolution.luckSpent > 0 ? (
                <span className="diff-pill down">幸运抵扣 -{resolution.luckSpent}</span>
              ) : null}
            </div>
          </div>
        ) : null}

        {resolution && resolution.projectedSettlement.length > 0 && !ending ? (
          <div className="section">
            <span className="section-label">预知 · 下一年结算</span>
            <ul className="note-list">
              {resolution.projectedSettlement.map((line, i) => (
                <li key={i} className={dangerLine(resolution, i) ? 'danger' : undefined}>
                  {line}
                </li>
              ))}
            </ul>
            {resolution.projectedDanger ? (
              <div className="foresight-danger">{resolution.projectedDanger.text}</div>
            ) : null}
          </div>
        ) : null}

        {resolution && resolution.notices.length > 0 ? (
          <div className="section">
            <span className="section-label">系统提示</span>
            <ul className="note-list">
              {resolution.notices.map((note, i) => (
                <li key={i}>{note}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {ending ? (
          <div className="section">
            <span className="section-label">
              结局{ending.title?.trim() ? ` · ${ending.title}` : ''}
            </span>
            <div
              className={`result-text ending${ending.text.length > 80 ? ' long' : ''}`}
            >
              {ending.text}
            </div>
            {ending.reason ? <div className="small-reason">{ending.reason}</div> : null}
          </div>
        ) : null}

        </div>

        {/* 底部固定：三个按钮贴在分页栏上方 */}
        <div className="sheet-foot">
          <button className="btn btn-gold" onClick={onRewind} disabled={!view.cards.rewind.usable}>
            使用回溯卡（{view.cards.rewind.count}）
          </button>
          {!view.cards.rewind.usable && view.cards.rewind.reason ? (
            <div className="small-reason">{view.cards.rewind.reason}</div>
          ) : null}

          <button className="btn btn-primary" onClick={onAdvance} disabled={advanceDisabled}>
            进入下一年
          </button>
          {advanceReason ? <div className="small-reason">{advanceReason}</div> : null}

          <button className={`btn ${view.ending && view.worldLineId >= 0 ? 'btn-primary' : 'btn-ghost'}`} onClick={onSaveExit}>
            {view.worldLineId < 0
              ? '退出试玩'
              : view.ending
                ? '结算并返回主页面'
                : '保存并返回主菜单'}
          </button>
        </div>
      </div>
    </div>
  );
}
