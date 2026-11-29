import { mulberry32, stableSeed } from './rng';
import type { GameState } from './types';

/** 被迷雾遮住时固定显示的文案 */
export const FOG_TEXT = '迷雾遮蔽了你的视线，你无法看清这条道路';

/**
 * 灵视越低，路看得越不清楚：
 * ≤ -25 遮 1 条，≤ -50 遮 2 条，≤ -75 遮 3 条，≤ -100 遮 4 条。
 */
export function fogHideCount(spiritSight: number): number {
  if (spiritSight <= -100) return 4;
  if (spiritSight <= -75) return 3;
  if (spiritSight <= -50) return 2;
  if (spiritSight <= -25) return 1;
  return 0;
}

/**
 * 选出要被遮住的下标。用 saveSeed + 事件 id + 年龄 做种子，
 * 所以同一局同一年里反复渲染结果稳定（不会每次刷新换一批）。
 */
export function pickFogIndexes(
  state: GameState,
  eventId: string,
  total: number,
  count: number,
): number[] {
  const n = Math.max(0, Math.min(count, total));
  if (n === 0) return [];
  const rand = mulberry32(stableSeed([state.saveSeed, 'fog', eventId, state.age]));
  const indexes = Array.from({ length: total }, (_, i) => i);
  for (let i = indexes.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = indexes[i];
    indexes[i] = indexes[j];
    indexes[j] = tmp;
  }
  return indexes.slice(0, n);
}
