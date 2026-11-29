import { useState } from 'react';
import type { AchievementQuality } from '../../engine/types';
import { qualityLabel } from '../components/achievementQuality';
import { QualityFilter, QualitySwitch } from '../components/QualityFilter';

export interface TalentCard {
  id: string;
  name: string;
  quality: AchievementQuality;
  description: string;
  cost: number;
  active: boolean;
  usable: boolean;
  reason?: string;
}

export function TalentScreen({
  points,
  slots,
  usedSlots,
  items,
  message,
  onToggle,
  onReset,
  onBack,
}: {
  points: number;
  slots: number;
  usedSlots: number;
  items: TalentCard[];
  message: string | null;
  onToggle: (id: string) => void;
  onReset: () => void;
  onBack: () => void;
}) {
  const [categorized, setCategorized] = useState(true);
  const [tab, setTab] = useState<AchievementQuality>('rare');
  const counts = {
    rare: items.filter((item) => item.quality === 'rare').length,
    epic: items.filter((item) => item.quality === 'epic').length,
    legendary: items.filter((item) => item.quality === 'legendary').length,
    crazy: items.filter((item) => item.quality === 'crazy').length,
  };
  const shown = categorized ? items.filter((item) => item.quality === tab) : items;

  return (
    <div className="page">
      <div className="page-head">
        <button className="icon-btn" onClick={onBack} aria-label="返回">
          ←
        </button>
        <h2>天赋</h2>
        <QualitySwitch on={categorized} onToggle={() => setCategorized((value) => !value)} />
        <span className="badge" style={{ marginLeft: 8 }}>
          天赋点 {points}
        </span>
      </div>

      <div className="talent-bar">
        <span className="talent-slots">
          已激活 {usedSlots} / {slots}
        </span>
        <button className="btn btn-ghost head-action" onClick={onReset}>
          重置全部天赋
        </button>
      </div>

      {categorized ? <QualityFilter value={tab} counts={counts} onChange={setTab} /> : null}

      {message ? <div className="small-reason">{message}</div> : null}

      <div className="ach-list">
        {shown.map((item) => (
          <div key={item.id} className={`ach-card q-${item.quality}${item.active ? ' talent-on' : ''}`}>
            <div className="ach-main">
              <span className={`ach-name q-${item.quality}`}>{item.name}</span>
              <span className={`badge q-${item.quality}`}>{qualityLabel(item.quality)}</span>
            </div>
            <p className="ach-desc">{item.description}</p>
            <div className="talent-foot">
              <span className={`talent-cost${item.cost < 0 ? ' gain' : ''}`}>
                {item.cost < 0 ? `消耗 ${item.cost}（实得 ${-item.cost}）` : `消耗 ${item.cost} 点`}
              </span>
              <button
                className={`btn btn-sm ${item.active ? 'btn-ghost' : 'btn-primary'}`}
                onClick={() => onToggle(item.id)}
                disabled={!item.active && !item.usable}
                title={item.reason ?? undefined}
              >
                {item.active ? '取消激活' : '激活'}
              </button>
            </div>
            {!item.active && !item.usable && item.reason ? (
              <div className="small-reason">{item.reason}</div>
            ) : null}
          </div>
        ))}
        {shown.length === 0 ? <div className="block-foot">这一档暂时没有天赋。</div> : null}
      </div>

      <div className="block-foot">天赋只影响「新的游戏」的开局，不会改动进行中的存档。</div>
    </div>
  );
}
