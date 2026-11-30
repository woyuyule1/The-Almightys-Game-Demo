import { describe, expect, it } from 'vitest';
import { newlyUnlocked } from '../achievementToasts';

describe('52. 成就弹窗只弹新解锁的', () => {
  it('新开一局：老成就不会再弹', () => {
    expect(newlyUnlocked([], ['ach.reverse', 'ach.wings'], ['ach.reverse', 'ach.wings'])).toEqual([]);
  });

  it('这一局新解锁的照常弹', () => {
    expect(newlyUnlocked([], ['ach.reverse'], ['ach.reverse', 'ach.saymyname'])).toEqual(['ach.saymyname']);
  });

  it('当前局里已经有的不重复弹', () => {
    expect(newlyUnlocked(['ach.wings'], [], ['ach.wings'])).toEqual([]);
  });

  it('历史和当前局都没有的才弹', () => {
    expect(newlyUnlocked(['ach.wings'], ['ach.reverse'], ['ach.wings', 'ach.reverse', 'ach.meeting'])).toEqual([
      'ach.meeting',
    ]);
  });
});

describe('66. 成就存储只增不减', () => {
  it('教学关的空列表不会把历史成就冲掉', async () => {
    const { mergeAchievementStore } = await import('../achievementToasts');
    expect(mergeAchievementStore(['ach.reverse', 'ach.wings'], [])).toEqual(['ach.reverse', 'ach.wings']);
  });

  it('新解锁的会并进去，且不重复', async () => {
    const { mergeAchievementStore } = await import('../achievementToasts');
    expect(mergeAchievementStore(['ach.reverse'], ['ach.reverse', 'ach.against'])).toEqual([
      'ach.reverse',
      'ach.against',
    ]);
  });
});
