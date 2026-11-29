import type { AchievementView } from '../../engine/types';
import { qualityLabel } from '../components/achievementQuality';

export function AchievementsScreen({
  total,
  unlocked,
  items,
  onBack,
}: {
  total: number;
  unlocked: number;
  items: AchievementView[];
  onBack: () => void;
}) {
  return (
    <div className="page">
      <div className="page-head">
        <button className="icon-btn" onClick={onBack} aria-label="返回">
          ←
        </button>
        <h2>成就</h2>
        <span className="badge" style={{ marginLeft: 'auto' }}>
          {unlocked} / {total}
        </span>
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
          </div>
        ))}
      </div>

      <div className="block-foot">未解锁的成就只显示问号，名字和描述要自己打出来。</div>
    </div>
  );
}
