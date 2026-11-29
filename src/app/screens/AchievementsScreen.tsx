import type { AchievementView } from '../../engine/types';
import { qualityLabel } from '../components/achievementQuality';

export function AchievementsScreen({
  total,
  unlocked,
  items,
  claimable,
  onClaim,
  onClaimAll,
  onBack,
}: {
  total: number;
  unlocked: number;
  items: AchievementView[];
  /** 还有多少成就可以领 */
  claimable: number;
  onClaim: (id: string) => void;
  onClaimAll: () => void;
  onBack: () => void;
}) {
  return (
    <div className="page">
      <div className="page-head">
        <button className="icon-btn" onClick={onBack} aria-label="返回">
          ←
        </button>
        <h2>成就</h2>
        <button className="btn btn-gold head-action" onClick={onClaimAll} disabled={claimable === 0}>
          一键领取
        </button>
      </div>

      <div className="ach-progress">
        <div className="ach-progress-bar">
          <div
            className="ach-progress-fill"
            style={{ width: `${total > 0 ? (unlocked / total) * 100 : 0}%` }}
          />
        </div>
        <span className="ach-progress-text">
          已解锁 {unlocked} / {total}
        </span>
      </div>

      <div className="ach-list">
        {items.map((item) => (
          <div
            key={item.id}
            className={`ach-card q-${item.quality}${item.unlocked ? '' : ' locked'}`}
          >
            <div className="ach-main">
              <span className={`ach-name q-${item.quality}`}>{item.name}</span>
              <span className={`badge q-${item.quality}`}>{qualityLabel(item.quality)}</span>
            </div>
            <p className="ach-desc">{item.description || '——'}</p>
            {item.unlocked ? (
              <div className="ach-foot">
                {item.claimed ? null : <span className="ach-reward">天赋点+{item.reward}</span>}
                <button
                  className={`btn btn-sm ${item.claimed ? 'btn-ghost' : 'btn-primary'}`}
                  onClick={() => onClaim(item.id)}
                  disabled={item.claimed}
                >
                  {item.claimed ? '已领取' : '领取'}
                </button>
              </div>
            ) : null}
          </div>
        ))}
      </div>

      <div className="block-foot">未解锁的成就只显示问号，名字和描述要自己打出来。</div>
    </div>
  );
}
