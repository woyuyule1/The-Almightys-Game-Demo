import type { AchievementQuality } from '../../engine/types';
import { qualityLabel } from './achievementQuality';

/** 分页顺序：稀有 → 史诗 → 传说 → 疯狂 */
export const QUALITY_TABS: AchievementQuality[] = ['rare', 'epic', 'legendary', 'crazy'];

export function QualityFilter({
  value,
  counts,
  onChange,
}: {
  value: AchievementQuality;
  counts: Record<AchievementQuality, number>;
  onChange: (quality: AchievementQuality) => void;
}) {
  return (
    <div className="seg-bar">
      {QUALITY_TABS.map((quality) => (
        <button
          key={quality}
          className={`seg q-${quality}${value === quality ? ' active' : ''}`}
          onClick={() => onChange(quality)}
        >
          {qualityLabel(quality)}
          <span className="seg-count">{counts[quality] ?? 0}</span>
        </button>
      ))}
    </div>
  );
}

/** 右上角的开关：开＝按品质分页，关＝一页看全部。左边带文字提示，整组靠右 */
export function QualitySwitch({
  on,
  onToggle,
}: {
  on: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="q-switch-wrap">
      <span className="q-switch-label">按品质筛选</span>
      <button
        className={`q-switch${on ? ' on' : ''}`}
        onClick={onToggle}
        aria-label={on ? '关闭品质分页' : '按品质分页'}
        title={on ? '关闭后一页看全部' : '按品质分类'}
      >
        <span className="q-switch-knob" />
      </button>
    </div>
  );
}
