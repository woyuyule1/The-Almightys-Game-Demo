import type { SaveSummary } from "../../engine/save";

export function MainMenu({
  save,
  onContinue,
  onNewGame,
  onRules,
  onAchievements,
  onTalents,
  onHistory,
  onExit,
}: {
  save: SaveSummary | null;
  onContinue: () => void;
  onNewGame: () => void;
  onRules: () => void;
  onAchievements: () => void;
  onTalents: () => void;
  onHistory: () => void;
  onExit: () => void;
}) {
  return (
    <div className="menu">
      <div className="menu-title">
        <h1>凡人重生传</h1>
        <p>可能是试玩版</p>
      </div>

      <div className="menu-list">
        <button className="menu-btn" onClick={onContinue} disabled={!save}>
          <span className="label">继续游戏</span>
          <span className="hint">
            {save
              ? `${save.fullName} · ${save.age} 岁 · 世界线 ${save.worldLineId}`
              : "没有可读取的存档"}
          </span>
        </button>

        <button className="menu-btn primary" onClick={onNewGame}>
          <span className="label">新的游戏</span>
          <span className="hint">从 0 岁开始</span>
        </button>

        <button className="menu-btn" onClick={onRules}>
          <span className="label">游戏规则</span>
          <span className="hint">判定 / 卡牌 / 结算</span>
        </button>

        <button className="menu-btn" onClick={onAchievements}>
          <span className="label">成就</span>
          <span className="hint">看看你解锁了什么</span>
        </button>

        <button className="menu-btn" onClick={onTalents}>
          <span className="label">天赋</span>
          <span className="hint">花天赋点，让下一次开局更强</span>
        </button>

        <button className="menu-btn" onClick={onHistory}>
          <span className="label">回顾</span>
          <span className="hint">最近十局是怎么结束的</span>
        </button>

        <button className="menu-btn" onClick={onExit}>
          <span className="label">退出游戏</span>
          <span className="hint">关闭页面</span>
        </button>
      </div>

      <div className="menu-foot">The Almighty's Game Demo.v.0.1</div>
    </div>
  );
}
