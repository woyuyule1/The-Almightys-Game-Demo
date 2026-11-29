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
