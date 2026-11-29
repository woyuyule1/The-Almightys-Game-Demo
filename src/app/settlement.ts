import type { EndingType } from '../engine/types';

/** 结局类型对应的得分倍率：失败 1 / 常规 5 / 成功 20 */
export const ENDING_SCORE_FACTOR: Record<EndingType, number> = {
  failure: 1,
  neutral: 5,
  success: 20,
};

/** 结算换到的天赋点：年龄 × 结局倍率 × 开局难度倍率（轻松档倍率 0 → 不给点） */
export function endingTalentPoints(age: number, type: EndingType, difficultyMultiplier = 1): number {
  const factor = ENDING_SCORE_FACTOR[type] ?? 5;
  return Math.max(0, Math.round(age * factor * difficultyMultiplier));
}
