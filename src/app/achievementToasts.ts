/**
 * 算出「这次真的新解锁」的成就 id。
 *
 * 基准必须同时包含：这一局已有的成就 + 历史上解锁过的成就（localStorage）。
 * 只比当前局的话，新开一局 state 还是空的，会把攒下的老成就全部当成新解锁弹一遍。
 */
export function newlyUnlocked(
  previous: readonly string[],
  stored: readonly string[],
  next: readonly string[],
): string[] {
  const known = new Set([...previous, ...stored]);
  return next.filter((id) => !known.has(id));
}

/** 合并全局成就存储：只增不减，避免教学关 / 新开局的空列表把历史冲掉 */
export function mergeAchievementStore(previous: readonly string[], next: readonly string[]): string[] {
  return [...new Set([...previous, ...next])];
}
