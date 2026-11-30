import type { GameView } from "../../engine/types";
import { OptionList } from "../components/OptionList";
import { SlimStatus, StatusPanel } from "../components/Panel";
import { TabBar, type GameTab } from "../components/TabBar";
import { BondsPage } from "./BondsPage";
import { CollectionPage } from "./CollectionPage";

export function GameScreen({
  view,
  tab,
  cheatActive,
  expandedItemId,
  itemMessage,
  bondMessage,
  onTabChange,
  onToggleCheat,
  onSelect,
  onSaveExit,
  onToggleItem,
  onUseItem,
  onSellItem,
  onBuyItem,
  onUpgradeItem,
  onUnlockItem,
  onToggleBond,
  notify,
  onToggleNotify,
}: {
  view: GameView;
  tab: GameTab;
  cheatActive: boolean;
  expandedItemId: string | null;
  itemMessage: string | null;
  bondMessage: string | null;
  onTabChange: (tab: GameTab) => void;
  onToggleCheat: () => void;
  onSelect: (optionId: string) => void;
  onSaveExit: () => void;
  onToggleItem: (itemId: string) => void;
  onUseItem: (itemId: string) => void;
  onSellItem: (itemId: string) => void;
  onBuyItem: (itemId: string) => void;
  onUpgradeItem: (itemId: string) => void;
  onUnlockItem: (itemId: string) => void;
  onToggleBond: (uid: string) => void;
  notify: { bond: boolean; item: boolean };
  onToggleNotify: (kind: 'bond' | 'item') => void;
}) {
  const cheat = view.cards.cheat;
  const rewind = view.cards.rewind;

  return (
    <>
      <div className="top-bar">
        <div className="who">
          <span className="name">{view.player.fullName}</span>
          <span className="meta">
            {view.age} 岁
            {view.worldLineId >= 0 ? ` · 世界线 ${view.worldLineId}` : ""} ·
            回溯 {view.rewindCount} 次
          </span>
        </div>
        <div className="badges">
          {view.panel.godCardsDisabled ? (
            <span className="badge muted">神权卡已禁用</span>
          ) : null}
          <button
            className="badge"
            onClick={onSaveExit}
            style={{ cursor: "pointer" }}
          >
            {view.worldLineId < 0 ? "退出试玩" : "保存并返回"}
          </button>
        </div>
      </div>

      {tab === "story" ? (
        <>
          <StatusPanel view={view} />

          <div className="cards-bar">
            <button
              className={`card-chip gold${cheatActive ? " active" : ""}`}
              onClick={onToggleCheat}
              disabled={!cheat.usable}
              title={cheat.reason}
            >
              <span className="glyph">✦</span>
              <span className="info">
                <span className="t">作弊卡 ×{cheat.count}</span>
                <span className="s">
                  {cheat.usable
                    ? cheatActive
                      ? "已激活，点击取消"
                      : "点击可跳过本次判定"
                    : cheat.reason}
                </span>
              </span>
            </button>

            <button className="card-chip" disabled title={rewind.reason}>
              <span className="glyph">↩</span>
              <span className="info">
                <span className="t">回溯卡 ×{rewind.count}</span>
                <span className="s">
                  {rewind.usable ? "可在结算时使用" : rewind.reason}
                </span>
              </span>
            </button>
          </div>

          {view.event ? (
            <div className="event-card">
              <div className="event-head">
                <h3>{view.event.title}</h3>
                <span className="badge muted">{view.age} 岁</span>
              </div>
              <div
                className={`event-text${view.event.placeholder ? " placeholder" : ""}`}
              >
                {view.event.text}
              </div>
              {view.foresight.count > 0 ? (
                <span className="badge gold">
                  灵视预知：{view.foresight.count}/4 个选项
                  {view.foresight.source === "eventConfig"
                    ? "（本回合全知）"
                    : ""}
                </span>
              ) : null}
            </div>
          ) : null}

          <OptionList
            view={view}
            cheatActive={cheatActive}
            onSelect={onSelect}
          />
        </>
      ) : null}

      {tab === "bonds" ? (
        <>
          <SlimStatus view={view} />
          <BondsPage
            view={view}
            message={bondMessage}
            onToggleBond={onToggleBond}
            notifyOn={notify.bond}
            onToggleNotify={() => onToggleNotify('bond')}
          />
        </>
      ) : null}

      {tab === "collection" ? (
        <>
          <SlimStatus view={view} />
          <CollectionPage
            view={view}
            expandedId={expandedItemId}
            message={itemMessage}
            onToggleItem={onToggleItem}
            onUseItem={onUseItem}
            onSellItem={onSellItem}
            onBuyItem={onBuyItem}
            onUpgradeItem={onUpgradeItem}
            onUnlockItem={onUnlockItem}
            notifyOn={notify.item}
            onToggleNotify={() => onToggleNotify('item')}
          />
        </>
      ) : null}

      <TabBar active={tab} onChange={onTabChange} />
    </>
  );
}
