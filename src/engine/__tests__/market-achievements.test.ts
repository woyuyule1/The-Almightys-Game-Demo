import { describe, expect, it } from 'vitest';
import { achievementReward, checkAchievements } from '../achievements';
import { startGame } from '../game';
import { TEST_PLAYER } from '../testing/fixtures';
import { loadRealContentPack } from '../testing/realContent';
import type { ContentPack, GameState } from '../types';

const pack: ContentPack = loadRealContentPack();

function at(price: number): GameState {
  const state = startGame(pack, { player: TEST_PLAYER, seed: 33 });
  state.age = 30;
  state.yearIndex = 30;
  state.market.bitcoin = price;
  state.items.push({ itemId: 'bitcoin', count: 1, acquiredAtAge: 20 });
  return state;
}

/** 卖光了：行情还在走，但手上 0 枚 */
function soldOut(price: number): GameState {
  const state = at(price);
  state.items = state.items.filter((item) => item.itemId !== 'bitcoin');
  return state;
}

const def = (id: string) => (pack.achievements ?? []).find((item) => item.id === id)!;

describe('60. 行情成就', () => {
  it('倒霉蛋：比特币 <= 0.2 解锁，疯狂 ×2 = 50 点', () => {
    expect(checkAchievements(at(0.5), pack).map((d) => d.id)).not.toContain('ach.unlucky');
    expect(checkAchievements(at(0.2), pack).map((d) => d.id)).toContain('ach.unlucky');
    expect(def('ach.unlucky').quality).toBe('crazy');
    expect(achievementReward(def('ach.unlucky'))).toBe(50);
  });

  it('股神：比特币 >= 2000 解锁，传说 ×4 = 200 点', () => {
    expect(checkAchievements(at(1999), pack).map((d) => d.id)).not.toContain('ach.stockgod');
    expect(checkAchievements(at(2000), pack).map((d) => d.id)).toContain('ach.stockgod');
    expect(def('ach.stockgod').quality).toBe('legendary');
    expect(achievementReward(def('ach.stockgod'))).toBe(200);
  });

  it('没持有过比特币（价格为 0）不会误判成倒霉蛋', () => {
    const state = startGame(pack, { player: TEST_PLAYER, seed: 33 });
    expect(state.market?.bitcoin).toBeUndefined();
    expect(checkAchievements(state, pack).map((d) => d.id)).not.toContain('ach.unlucky');
  });

  it('卖光之后涨到 2000 也不算股神', () => {
    const unlocked = checkAchievements(soldOut(2500), pack).map((d) => d.id);
    expect(unlocked).not.toContain('ach.stockgod');
  });

  it('卖光之后跌到 0.2 也不算倒霉蛋', () => {
    const unlocked = checkAchievements(soldOut(0.1), pack).map((d) => d.id);
    expect(unlocked).not.toContain('ach.unlucky');
  });

  it('手里还有一枚才作数', () => {
    expect(checkAchievements(at(2000), pack).map((d) => d.id)).toContain('ach.stockgod');
    expect(checkAchievements(at(0.2), pack).map((d) => d.id)).toContain('ach.unlucky');
  });
});
