import { useState } from 'react';
import type { GameView } from '../../engine/types';
import { STAT_KEYS, STAT_LABELS } from '../../engine/types';

/** 焦虑是「越高越糟」，配色方向与其它五维相反 */
export function isInvertedStat(key: string): boolean {
  return key === 'anxiety';
}

/**
 * 六维的着色：默认「负值红、正值绿」；焦虑反过来（正值红、负值绿）。
 * 0 视为中性（不染色）。
 */
export function statTone(key: string, value: number): 'pos' | 'neg' | '' {
  if (value === 0) return '';
  const bad = isInvertedStat(key) ? value > 0 : value < 0;
  return bad ? 'neg' : 'pos';
}

/**
 * 六维条：始终从左往右填充；颜色由 statTone 决定。
 * 右端标识当前方向的上限（−100 / +100）。
 */
function StatBar({ value, tone }: { value: number; tone: 'pos' | 'neg' }) {
  const pct = Math.min(100, Math.abs(value));
  return (
    <div className="stat-bar-row">
      <div className="stat-track">
        <div className={`stat-fill ${tone}`} style={{ width: `${pct}%` }} />
      </div>
      <span className={`stat-bound ${tone}`}>{value < 0 ? '−100' : '+100'}</span>
    </div>
  );
}

/** 生命条：按当前/上限的比例换色，<1/3 红、>2/3 绿、中间橙 */
export function healthTone(current: number, max: number): 'bad' | 'warn' | 'good' {
  const ratio = max > 0 ? current / max : 0;
  if (ratio < 1 / 3) return 'bad';
  if (ratio > 2 / 3) return 'good';
  return 'warn';
}

export function StatusPanel({ view }: { view: GameView }) {
  const { panel } = view;
  const [openDebuff, setOpenDebuff] = useState<string | null>(null);
  const healthPct = panel.health.max > 0 ? (panel.health.current / panel.health.max) * 100 : 0;
  const tone = healthTone(panel.health.current, panel.health.max);
  const bonusEntries = STAT_KEYS.filter((key) => view.judgementBonus[key] !== 0);

  return (
    <div className="panel">
      <div className="health-row">
        <span className="health-label">生命</span>
        <div className="health-track">
          <div
            className={`health-fill ${tone}`}
            style={{ width: `${Math.max(0, Math.min(100, healthPct))}%` }}
          />
        </div>
        <span className="health-num">
          {panel.health.current}/{panel.health.max}
        </span>
      </div>

      <div className="stat-grid">
        {STAT_KEYS.map((key) => {
          const value = panel.stats[key];
          const tone = statTone(key, value);
          return (
            <div className="stat" key={key}>
              <div className="stat-top">
                <span>{STAT_LABELS[key]}</span>
                <span className={`v ${tone}`}>{value}</span>
              </div>
              <StatBar value={value} tone={tone === 'neg' ? 'neg' : 'pos'} />
            </div>
          );
        })}
      </div>

      <div className="res-row">
        <span className="chip">
          <span className="k">幸运</span>
          <span className="v">{panel.luck}</span>
        </span>
        {panel.spiritSightHidden ? null : (
          <span className={`chip${panel.spiritSightTemporary ? ' gold' : ''}`}>
            <span className="k">灵视</span>
            <span className="v">{panel.spiritSightEffective}</span>
            {panel.spiritSightTemporary ? <span className="k">临时</span> : null}
          </span>
        )}
        <span className="chip">
          <span className="k">金币</span>
          <span className="v">{panel.coins}</span>
        </span>
        {view.bondUpkeep > 0 ? (
          <span className="chip">
            <span className="k">羁绊开销</span>
            <span className="v">{view.bondUpkeep}/年</span>
          </span>
        ) : null}
        {panel.debtYears > 0 ? (
          <span className="chip" style={{ color: '#c0392b', background: '#fdecea', borderColor: '#f5c6c0' }}>
            <span className="k">负债</span>
            <span className="v">{panel.debtYears} 年</span>
          </span>
        ) : null}

        {panel.extraAssets.map((asset) => (
          <span className="chip" key={asset.key}>
            <span className="k">{asset.key}</span>
            <span className="v">{asset.value}</span>
          </span>
        ))}
      </div>

      {view.debuffs.length > 0 ? (
        <div className="debuff-block">
          <div className="res-row">
            {view.debuffs.map((debuff) => (
              <button
                key={debuff.id}
                className={`chip debuff${openDebuff === debuff.id ? ' open' : ''}`}
                onClick={() => setOpenDebuff((prev) => (prev === debuff.id ? null : debuff.id))}
              >
                <span className="v">{debuff.name}</span>
              </button>
            ))}
          </div>
          {view.debuffs
            .filter((debuff) => debuff.id === openDebuff)
            .map((debuff) => (
              <div className="debuff-detail" key={debuff.id}>
                <div className="debuff-detail-head">
                  <span className="debuff-name">{debuff.name}</span>
                  <span className="debuff-time">
                    剩余 {debuff.remainingYears} 年 · {debuff.endsAtAge} 岁解除
                  </span>
                </div>
                <p className="debuff-desc">{debuff.description}</p>
                {debuff.blockedLabels.length > 0 ? (
                  <p className="debuff-rule">
                    {debuff.blockedLabels.join('、')}判定必定失败（作弊卡可跳过）
                  </p>
                ) : null}
              </div>
            ))}
        </div>
      ) : null}

      {bonusEntries.length > 0 ? (
        <div className="bonus-line">
          <span className="k">判定加成</span>
          {bonusEntries.map((key) => (
            <span className="bonus-pill" key={key}>
              {STAT_LABELS[key]} {view.judgementBonus[key] > 0 ? '+' : ''}
              {view.judgementBonus[key]}
            </span>
          ))}
          <span className="bonus-note">仅判定生效</span>
        </div>
      ) : null}
    </div>
  );
}

/** 非剧情分页用的极简状态条 */
export function SlimStatus({ view }: { view: GameView }) {
  return (
    <div className="slim-status">
      <span>
        生命 <b>{view.panel.health.current}</b>/{view.panel.health.max}
      </span>
      <span>
        金币 <b>{view.panel.coins}</b>
      </span>
      <span>
        幸运 <b>{view.panel.luck}</b>
      </span>
      {view.panel.spiritSightHidden ? null : (
        <span>
          灵视 <b>{view.panel.spiritSightEffective}</b>
        </span>
      )}
      {view.bondUpkeep > 0 ? (
        <span>
          羁绊开销 <b>{view.bondUpkeep}</b>/年
        </span>
      ) : null}
    </div>
  );
}
