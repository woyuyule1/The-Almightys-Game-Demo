import { describe, expect, it } from 'vitest';
import { achievementReward, checkAchievements } from '../achievements';
import { startGame } from '../game';
import { TEST_PLAYER } from '../testing/fixtures';
import { loadRealContentPack } from '../testing/realContent';
import type { ContentPack, EndingType, GameState } from '../types';

const pack: ContentPack = loadRealContentPack();
const preset = (id: string) => (pack.difficulties ?? []).find((item) => item.id === id)!;
const def = (id: string) => (pack.achievements ?? []).find((item) => item.id === id)!;

function game(id: string, ending?: { type: EndingType }): GameState {
  const state = startGame(pack, { player: TEST_PLAYER, seed: 44, difficulty: preset(id) });
  if (ending) {
    state.ending = {
      id: 'x',
      kind: 'scripted',
      type: ending.type,
      title: '',
      text: '',
      missing: false,
      age: state.age,
      worldLineId: state.worldLineId,
    };
  }
  return state;
}

describe('63. 难度成就', () => {
  it('有手就行：轻松难度开局即解锁（10 点）', () => {
    const state = game('easy');
    expect(state.achievements).toContain('ach.handless');
    expect(achievementReward(def('ach.handless'))).toBe(10);
    expect(def('ach.handless').description).toBe('我没有手');
  });

  it('凡人难度开局不解锁「有手就行」', () => {
    expect(game('normal').achievements ?? []).not.toContain('ach.handless');
  });

  it('凡人的一生：凡人 + 常规结局解锁（20 × 5 = 100）', () => {
    const state = game('normal', { type: 'neutral' });
    expect(checkAchievements(state, pack).map((d) => d.id)).toContain('ach.mortal');
    expect(achievementReward(def('ach.mortal'))).toBe(20 * (def('ach.mortal').difficultyMultiplier ?? 1));
  });

  it('凡人的一生：成功结局也算，失败不算', () => {
    const success = game('hard', { type: 'success' });
    expect(checkAchievements(success, pack).map((d) => d.id)).toContain('ach.mortal');
    const failure = game('normal', { type: 'failure' });
    expect(checkAchievements(failure, pack).map((d) => d.id)).not.toContain('ach.mortal');
  });

  it('逆天而行：只有天谴 + 成功结局才给', () => {
    const damnedWin = game('damned', { type: 'success' });
    expect(checkAchievements(damnedWin, pack).map((d) => d.id)).toContain('ach.against');
    // 数值以 json 为准：传说默认基础分 50 × 倍率
    expect(achievementReward(def('ach.against'))).toBe(50 * (def('ach.against').difficultyMultiplier ?? 1));

    const damnedLose = game('damned', { type: 'failure' });
    expect(checkAchievements(damnedLose, pack).map((d) => d.id)).not.toContain('ach.against');

    const normalWin = game('normal', { type: 'success' });
    expect(checkAchievements(normalWin, pack).map((d) => d.id)).not.toContain('ach.against');
  });
});
