import type { BondKind, BondView, GameView } from "../../engine/types";
import { STAT_LABELS } from "../../engine/types";

const KIND_LABEL: Record<BondKind, string> = {
  child: "孩子",
  companion: "伙伴",
  spirit: "神明",
  other: "羁绊",
};

function bonusText(bonus: { target: string; value: number }): string {
  const label =
    bonus.target === "all"
      ? "六维"
      : bonus.target.startsWith("stat:")
        ? (STAT_LABELS[bonus.target.slice(5) as keyof typeof STAT_LABELS] ??
          bonus.target)
        : bonus.target;
  return `${label} ${bonus.value >= 0 ? "+" : ""}${bonus.value}`;
}

function effectText(bond: BondView): string {
  const parts: string[] = [];
  if (bond.activeLabel) parts.push(bond.activeLabel);
  for (const bonus of bond.bonuses) parts.push(`判定 ${bonusText(bonus)}`);
  if (bond.upkeep > 0) parts.push(`每年 ${bond.upkeep} 金币`);
  return parts.length > 0 ? parts.join("　·　") : "没有效果";
}

export function BondsPage({
  view,
  message,
  onToggleBond,
  notifyOn,
  onToggleNotify,
}: {
  view: GameView;
  message: string | null;
  onToggleBond: (uid: string) => void;
  notifyOn: boolean;
  onToggleNotify: () => void;
}) {
  const activeCount = view.bonds.filter((bond) => bond.active).length;

  return (
    <div className="page-block">
      <div className="block-head">
        <h3>羁绊</h3>
        <span className="badge muted">
          {view.bonds.length} 位
          {activeCount > 0 ? ` · 已激活 ${activeCount}/3` : ""}
        </span>
      </div>

      <button
        className={`notify-toggle${notifyOn ? ' on' : ''}`}
        onClick={onToggleNotify}
        title="关掉后新开档也默认不提醒"
      >
        <span className="notify-dot" />
        获得新羁绊后提醒我
      </button>

      {message ? (
        <div className="small-reason bond-message">{message}</div>
      ) : null}

      {view.bonds.length === 0 ? (
        <div className="empty-state">
          <div className="empty-mark">❖</div>
          <p>还没有任何羁绊。</p>
          <p className="empty-hint">剧情里的「获得羁绊」会让伙伴出现在这里。</p>
        </div>
      ) : (
        view.bonds.map((bond) => (
          <div
            className={`bond-row${bond.active ? " active" : ""}`}
            key={bond.uid}
          >
            <div className="bond-row-name">
              <span className="bond-name">{bond.name}</span>
              <span className={`badge ${bond.kind === "child" ? "gold" : ""}`}>
                {KIND_LABEL[bond.kind]}
              </span>
            </div>

            <div className="bond-row-effect">
              <span className="bond-effect-text">{effectText(bond)}</span>
              <span className="bond-effect-desc">{bond.description}</span>
            </div>

            {bond.activeLabel ? (
              <button
                className={`bond-toggle${bond.active ? " on" : ""}`}
                onClick={() => onToggleBond(bond.uid)}
              >
                {bond.active ? "取消" : "激活"}
              </button>
            ) : (
              <span className="bond-toggle placeholder">被动</span>
            )}
          </div>
        ))
      )}

      <div className="block-foot">
        羁绊的效果（判定加成 / 每年收入）要**手动激活**才生效，同时最多激活 3
        个，激活后一直有效直到你手动取消。生活费不激活也要付——人还在，饭总得吃。
        {view.bondUpkeep > 0
          ? ` 目前每年 ${view.bondUpkeep} 金币，在进入下一年时扣。`
          : ""}
      </div>
    </div>
  );
}
