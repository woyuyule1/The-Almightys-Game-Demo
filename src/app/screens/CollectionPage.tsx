import { useState } from 'react';
import type { GameView, ItemView } from '../../engine/types';

function ItemCard({
  item,
  expanded,
  disabled,
  onToggle,
  onUse,
  onSell,
  onBuy,
  onUpgrade,
  onUnlock,
  coins,
}: {
  item: ItemView;
  expanded: boolean;
  disabled: boolean;
  onToggle: () => void;
  onUse: () => void;
  onSell: () => void;
  onBuy: () => void;
  onUpgrade: () => void;
  onUnlock: () => void;
  coins: number;
}) {
  // 会直接结束本局的道具，点使用先弹一次确认
  const [confirming, setConfirming] = useState(false);
  const needConfirm = Boolean(item.confirmText);

  return (
    <article className={`item-card${expanded ? ' open' : ''}`}>
      <button className="item-head" onClick={onToggle}>
        <span className="item-name">{item.name}</span>
        <span className="item-count">×{item.count}</span>
        <span className="item-chev">{expanded ? '−' : '+'}</span>
      </button>

      {expanded ? (
        <div className="item-detail">
          <p className="item-desc">{item.description}</p>

          {item.passiveText ? (
            <div className="item-line">
              <span className="tag passive">被动</span>
              <span>{item.passiveText}（任何判定临时生效，不触发结局）</span>
            </div>
          ) : null}

          {item.activeText ? (
            <div className="item-line">
              <span className="tag active">主动</span>
              <span>
                {item.activeText}
                {item.unique ? '（使用后消失）' : ''}
              </span>
            </div>
          ) : null}

          {item.yearlyText ? (
            <div className="item-line">
              <span className="tag yearly">每年</span>
              <span>{item.yearlyText}（从入手的下一年开始结算）</span>
            </div>
          ) : null}

          {item.capText ? (
            <div className="item-line">
              <span className="tag yearly">上限</span>
              <span>{item.capText}（再也不用担心这个维度把你推向结局）</span>
            </div>
          ) : null}

          {item.upgradeLabel ? (
            <div className="item-line">
              <span className="tag active">升级</span>
              <span>
                {item.upgradeLabel}（{item.upgradeCost} 金币
                {item.upgradePayout ? `，另结算公积金 ${item.upgradePayout}` : ''}）
              </span>
            </div>
          ) : null}

          {item.expired ? (
            <div className="item-line">
              <span className="tag expired">已过期</span>
              <span>效果已失效，但仍在藏品栏里留作纪念</span>
            </div>
          ) : item.expireAtAge !== null ? (
            <div className="item-line">
              <span className="tag yearly">有效期</span>
              <span>{item.expireAtAge} 岁到期（到期后失效，仍留在藏品栏）</span>
            </div>
          ) : null}

          {!item.passiveText &&
          !item.activeText &&
          !item.yearlyText &&
          !item.upgradeLabel &&
          !item.capText ? (
            <div className="item-line">
              <span className="tag none">无效果</span>
              <span>没有主动或被动效果</span>
            </div>
          ) : null}

          {item.price !== null ? (
            <div className="item-line">
              <span className="tag price">售价</span>
              <span>{item.price} 金币 / 个（价格每年结算时变动）</span>
            </div>
          ) : null}

          <div className="item-tags">
            {Array.from(
              new Set([
                ...(item.unique ? ['唯一'] : []),
                ...(item.maxStack !== null && item.maxStack > 1 ? [`上限 ${item.maxStack}`] : []),
                ...(!item.sellable ? ['不可卖出'] : []),
                ...item.tags,
              ]),
            ).map((tag) => (
              <span className={`badge ${tag === '唯一' ? 'gold' : 'muted'}`} key={tag}>
                {tag}
              </span>
            ))}
          </div>

          <div className="item-actions">
            {item.mysteryCost !== null ? (
              <button
                className="btn btn-gold btn-sm"
                onClick={onUnlock}
                disabled={disabled || coins < item.mysteryCost}
                title={coins < item.mysteryCost ? '金币不足' : undefined}
              >
                解锁（{item.mysteryCost}）
              </button>
            ) : null}
            {item.canUse && !confirming ? (
              <button
                className="btn btn-primary btn-sm"
                onClick={() => (needConfirm ? setConfirming(true) : onUse())}
                disabled={disabled}
              >
                {item.activeLabel ?? '使用'}
              </button>
            ) : null}
            {item.activeLabel && item.useBlockedReason ? (
              <span className="small-reason" style={{ width: '100%' }}>
                {item.useBlockedReason}
              </span>
            ) : null}
            {confirming ? (
              <div className="confirm-box">
                <div className="confirm-text">{item.confirmText}</div>
                <div className="action-row">
                  <button
                    className="btn btn-danger btn-sm"
                    onClick={() => {
                      setConfirming(false);
                      onUse();
                    }}
                    disabled={disabled}
                  >
                    继续使用
                  </button>
                  <button className="btn btn-ghost btn-sm" onClick={() => setConfirming(false)}>
                    取消
                  </button>
                </div>
              </div>
            ) : null}
            {item.buyVisible ? (
              <button
                className="btn btn-buy btn-sm"
                onClick={onBuy}
                disabled={disabled || !item.canBuy}
                title={item.canBuy ? undefined : '当前行情价为 0，无法买入'}
              >
                买入 1 枚（{item.price ?? 0}）
              </button>
            ) : null}
            {item.sellable && item.price !== null ? (
              <button
                className="btn btn-ghost btn-sm"
                onClick={onSell}
                disabled={disabled || item.count <= 0}
                title={item.count <= 0 ? '数量为 0，无可卖出' : undefined}
              >
                卖出 1 个（{item.price}）
              </button>
            ) : null}
            {item.capText ? (
            <div className="item-line">
              <span className="tag yearly">上限</span>
              <span>{item.capText}（再也不用担心这个维度把你推向结局）</span>
            </div>
          ) : null}

          {item.upgradeLabel ? (
              <button
                className="btn btn-gold btn-sm"
                onClick={onUpgrade}
                disabled={disabled || !item.canUpgrade}
                title={item.canUpgrade ? undefined : item.upgradeBlockedReason ?? '金币不足'}
              >
                {item.upgradeLabel}（{item.upgradeCost}）
              </button>
            ) : null}
            {!item.canUse &&
            !item.buyVisible &&
            !(item.sellable && item.price !== null) &&
            !item.upgradeLabel ? (
              <span className="small-reason">该道具没有可执行的操作</span>
            ) : null}
          </div>
        </div>
      ) : null}
    </article>
  );
}

export function CollectionPage({
  view,
  expandedId,
  message,
  onToggleItem,
  onUseItem,
  onSellItem,
  onBuyItem,
  onUpgradeItem,
  onUnlockItem,
  notifyOn,
  onToggleNotify,
}: {
  view: GameView;
  expandedId: string | null;
  message: string | null;
  onToggleItem: (itemId: string) => void;
  onUseItem: (itemId: string) => void;
  onSellItem: (itemId: string) => void;
  onBuyItem: (itemId: string) => void;
  onUpgradeItem: (itemId: string) => void;
  onUnlockItem: (itemId: string) => void;
  notifyOn: boolean;
  onToggleNotify: () => void;
}) {
  return (
    <div className="page-block">
      <div className="block-head">
        <h3>藏品</h3>
        <span className="badge muted">{view.items.length} 种</span>
      </div>

      <button
        className={`notify-toggle${notifyOn ? ' on' : ''}`}
        onClick={onToggleNotify}
        title="关掉后新开档也默认不提醒"
      >
        <span className="notify-dot" />
        获得新藏品后提醒我
      </button>

      {message ? <div className="item-message">{message}</div> : null}

      {view.items.length === 0 ? (
        <div className="empty-state">
          <div className="empty-mark">◈</div>
          <p>藏品还是空的。</p>
          <p className="empty-hint">剧情里获得的道具会出现在这里，点击查看效果与操作。</p>
        </div>
      ) : (
        view.items.map((item) => (
          <ItemCard
            key={item.itemId}
            item={item}
            expanded={expandedId === item.itemId}
            disabled={view.ended}
            onToggle={() => onToggleItem(item.itemId)}
            onUse={() => onUseItem(item.itemId)}
            onSell={() => onSellItem(item.itemId)}
            onBuy={() => onBuyItem(item.itemId)}
            onUpgrade={() => onUpgradeItem(item.itemId)}
            onUnlock={() => onUnlockItem(item.itemId)}
            coins={view.panel.coins}
          />
        ))
      )}

      <div className="block-foot">道具只显示名称与数量，点击展开效果与操作。</div>
    </div>
  );
}
