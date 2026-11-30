import type { EndingState, EndingType, GameState } from '../engine/types';

/** 结局类型对应的得分倍率：失败 1 / 常规 2 / 成功 5 */
export const ENDING_SCORE_FACTOR: Record<EndingType, number> = {
  failure: 1,
  neutral: 2,
  success: 5,
};

/**
 * 金币得分：剩余金币 > 1 时取以 1.2 为底的对数，向下取整（去掉小数）；
 * 金币 <= 1（含负债）一律 0 分。
 */
export function coinScore(coins: number): number {
  if (!Number.isFinite(coins) || coins <= 1) return 0;
  return Math.max(0, Math.floor(Math.log(coins) / Math.log(1.2)));
}

/**
 * 结算换到的天赋点：(年龄 + 金币得分) × 结局倍率 × 开局难度倍率
 * 轻松档难度倍率为 0 → 不给点。
 */
export function endingTalentPoints(
  age: number,
  type: EndingType,
  difficultyMultiplier = 1,
  coins = 0,
): number {
  const factor = ENDING_SCORE_FACTOR[type] ?? 5;
  const base = Math.max(0, age) + coinScore(coins);
  return Math.max(0, Math.round(base * factor * difficultyMultiplier));
}

/** 把「这局是怎么结束的」翻成人话 */
export function describeEndingCause(state: GameState): string {
  const ending = state.ending;
  if (!ending) return '';
  if (ending.reason && ending.reason.trim()) return ending.reason;
  switch (ending.kind) {
    case 'healthZero':
      return `${ending.age} 岁那年生命耗尽`;
    case 'debtPrison':
      return `连续负债 ${state.debtYears} 年，被带走了`;
    case 'ageHundred':
      return '活满了一百岁，寿终正寝';
    case 'statMax':
      return '某项六维顶到了 +100，人先一步成了别的东西';
    case 'statMin':
      return '某项六维跌到了 -100，撑不住了';
    default:
      return `${ending.age} 岁时触发「${ending.title || ending.id}」`;
  }
}

/** 回顾记录里的一条 */
export interface RunRecord {
  id: string;
  name: string;
  /** 这局的开局难度：只在回顾里做彩色标识 */
  difficultyLabel: string;
  difficultyTone: 'green' | 'blue' | 'purple' | 'red';
  age: number;
  coins: number;
  endingTitle: string;
  endingId: string;
  cause: string;
  points: number;
  at: string;
}

export function buildRunRecord(state: GameState, points: number): RunRecord {
  const ending = state.ending as EndingState | null;
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: state.player.fullName,
    difficultyLabel: state.difficulty?.label ?? '',
    difficultyTone: state.difficulty?.tone ?? 'blue',
    age: state.age,
    coins: Math.round(state.assets.coins),
    endingTitle: ending?.title?.trim() || ending?.id || '结局',
    endingId: ending?.id ?? '',
    cause: describeEndingCause(state),
    points,
    at: new Date().toLocaleString('zh-CN', { hour12: false }),
  };
}
