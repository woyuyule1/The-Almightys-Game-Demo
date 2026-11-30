import { evalCondition } from './events';
import type { AchievementDef, Condition, ContentPack, GameState } from './types';

/** 已解锁的成就（兼容旧存档：字段可能不存在） */
export function unlockedAchievements(state: GameState): string[] {
  return Array.isArray(state.achievements) ? state.achievements : [];
}

export function isAchievementUnlocked(state: GameState, id: string): boolean {
  return unlockedAchievements(state).includes(id);
}

/**
 * 默认难度门槛：除「有手就行」「逆天而行」这类自带难度条件的成就外，
 * 其余成就都要求至少凡人难度（轻松档不结算任何成就）。
 */
const DEFAULT_MIN_DIFFICULTY_RANK = 2;

function hasOwnDifficultyCondition(conditions: Condition[]): boolean {
  return conditions.some((cond) => {
    const target = String(cond.target);
    return target.startsWith('difficulty:') || target === 'difficultyRank';
  });
}

/**
 * 检查成就条件，把新解锁的 id 写进 state.achievements 并返回它们。
 * 解锁是「一次性」的：已经在列表里的不会重复返回。
 */
export function checkAchievements(state: GameState, content: ContentPack): AchievementDef[] {
  const defs = content.achievements ?? [];
  if (defs.length === 0) return [];
  if (!Array.isArray(state.achievements)) state.achievements = [];

  const unlocked: AchievementDef[] = [];
  for (const def of defs) {
    if (state.achievements.includes(def.id)) continue;
    const conditions = def.condition ?? [];
    if (conditions.length === 0) continue;
    if (!hasOwnDifficultyCondition(conditions)) {
      const rank = state.difficulty?.rank ?? DEFAULT_MIN_DIFFICULTY_RANK;
      if (rank < DEFAULT_MIN_DIFFICULTY_RANK) continue;
    }
    if (!conditions.every((cond) => evalCondition(state, cond))) continue;
    state.achievements.push(def.id);
    unlocked.push(def);
  }
  return unlocked;
}

/** 品质对应的默认基础分 */
const QUALITY_BASE_SCORE: Record<string, number> = {
  rare: 10,
  epic: 20,
  crazy: 25,
  legendary: 50,
};

/** 一个成就能领多少天赋点：基础分 × 难度倍率 */
export function achievementReward(def: AchievementDef): number {
  const base = def.baseScore ?? QUALITY_BASE_SCORE[def.quality] ?? 10;
  const multiplier = def.difficultyMultiplier ?? 1;
  return Math.round(base * multiplier);
}

/** 成就列表视图：全部成就都返回，未解锁的不带名字和描述 */
export function achievementPanel(
  stateOrIds: GameState | string[],
  content: ContentPack,
  claimed: string[] = [],
) {
  const defs = content.achievements ?? [];
  const have = Array.isArray(stateOrIds) ? stateOrIds : unlockedAchievements(stateOrIds);
  return {
    total: defs.length,
    unlocked: defs.filter((def) => have.includes(def.id)).length,
    items: defs.map((def) => {
      const unlocked = have.includes(def.id);
      return {
        id: def.id,
        quality: def.quality,
        unlocked,
        name: unlocked ? def.name : '？？？',
        description: unlocked ? def.description : '？？？',
        reward: achievementReward(def),
        claimed: claimed.includes(def.id),
      };
    }),
  };
}
