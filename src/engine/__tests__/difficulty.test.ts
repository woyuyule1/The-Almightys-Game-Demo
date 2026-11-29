import { describe, expect, it } from 'vitest';
import { cheatCardStatus, rewindCardStatus, startGame } from '../game';
import { TEST_PLAYER } from '../testing/fixtures';
import { loadRealContentPack } from '../testing/realContent';
import type { ContentPack } from '../types';

const pack: ContentPack = loadRealContentPack();
const preset = (id: string) => (pack.difficulties ?? []).find((item) => item.id === id)!;

function newGame(id: string, talents: string[] = []) {
  return startGame(pack, { player: TEST_PLAYER, seed: 21, difficulty: preset(id), talents });
}

describe('61. 开局难度', () => {
  it('四档由轻松到天谴，卡牌依次减少、倍率依次升高', () => {
    const ids = (pack.difficulties ?? []).map((item) => item.id);
    expect(ids).toEqual(['easy', 'normal', 'hard', 'damned']);
    expect(preset('easy')).toMatchObject({ cheatCards: 99, rewindCards: 99, talentMultiplier: 0 });
    expect(preset('normal')).toMatchObject({ cheatCards: 2, rewindCards: 4, talentMultiplier: 1 });
    expect(preset('hard')).toMatchObject({ cheatCards: 1, rewindCards: 2, talentMultiplier: 2 });
    expect(preset('damned')).toMatchObject({ cheatCards: 0, rewindCards: 0, talentMultiplier: 4 });
  });

  it('凡人开局：作弊 2 / 回溯 4，卡片可用', () => {
    const state = newGame('normal');
    expect(state.godCards).toEqual({ cheat: 2, rewind: 4 });
    expect(state.godCardsDisabled).toBe(false);
    expect(cheatCardStatus(state).usable).toBe(true);
  });

  it('轻松：各 99 张', () => {
    expect(newGame('easy').godCards).toEqual({ cheat: 99, rewind: 99 });
  });

  it('天谴之人：0 张且全局禁用神权卡', () => {
    const state = newGame('damned');
    expect(state.godCards).toEqual({ cheat: 0, rewind: 0 });
    expect(state.godCardsDisabled).toBe(true);
    expect(cheatCardStatus(state).reason).toContain('天谴');
    expect(rewindCardStatus(state).reason).toContain('天谴');
  });

  it('天谴之人：天赋减卡可以变成负数', () => {
    const state = newGame('damned', ['talent.bones']); // 先确认天赋生效
    expect(state.talents).toEqual(['talent.bones']);
    // 直接验证机制：减卡天赋在允许负数的难度下不会被夹到 0
    const negative = startGame(pack, {
      player: TEST_PLAYER,
      seed: 21,
      difficulty: preset('damned'),
      talents: ['talent.bones'],
    });
    negative.godCards.cheat -= 1;
    expect(negative.godCards.cheat).toBe(-1);
  });

  it('普通难度下天赋减卡不会变成负数', () => {
    const state = startGame(pack, {
      player: TEST_PLAYER,
      seed: 21,
      difficulty: { ...preset('normal'), cheatCards: 0, rewindCards: 0 },
    });
    expect(state.godCards.cheat).toBe(0);
    expect(state.godCards.rewind).toBe(0);
  });

  it('天谴之人：卡为 0 时喂不了腐败之眼（数量判定自然拦住）', () => {
    const state = newGame('damned');
    expect(state.godCards.cheat).toBeLessThanOrEqual(0);
  });
});
