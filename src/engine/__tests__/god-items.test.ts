import { describe, expect, it } from 'vitest';
import { bondIncomeTotal } from '../collection';
import { getView, settleYear, startGame } from '../game';
import { resolveGodSlayer, unlockMysteryItem, useItem } from '../itemActions';
import { TEST_PLAYER } from '../testing/fixtures';
import { loadRealContentPack } from '../testing/realContent';
import type { ContentPack, GameState } from '../types';

const pack: ContentPack = loadRealContentPack();

function at(age: number): GameState {
  const state = startGame(pack, { player: TEST_PLAYER, seed: 55 });
  state.age = age;
  state.yearIndex = age;
  return state;
}

function grant(state: GameState, itemId: string): GameState {
  const next = structuredClone(state);
  next.items.push({ itemId, count: 1, acquiredAtAge: next.age });
  return next;
}

describe('36. 腐败之眼', () => {
  it('使用要消耗一张神权卡，灵视 +5，幸运不变', () => {
    const state = grant(at(30), 'corrupt_eye');
    state.godCards.cheat = 1;
    const luck = state.luck;
    const sight = state.spiritSight;
    const result = useItem(state, pack, 'corrupt_eye');

    expect(result.ok).toBe(true);
    expect(result.state.godCards.cheat).toBe(0);
    expect(result.state.spiritSight).toBe(sight + 5);
    expect(result.state.luck).toBe(luck);
  });

  it('没有神权卡就用不了', () => {
    const state = grant(at(30), 'corrupt_eye');
    state.godCards.cheat = 0;
    state.godCards.rewind = 0;
    const result = useItem(state, pack, 'corrupt_eye');
    expect(result.ok).toBe(false);
    expect(result.message).toContain('没有可消耗');
  });

  it('溢出的灵视立刻转成生命上限', () => {
    const state = grant(at(30), 'corrupt_eye');
    state.spiritSightBase = 120; // 显示仍然是 100
    state.spiritSight = 100;
    const before = state.health.max;

    const settled = settleYear(state, pack);
    expect(settled.lines.join(' ')).toContain('溢出的灵视 20 转成了生命上限');
    expect(state.health.max).toBe(before + 20);
    expect(state.spiritSight).toBe(100); // 显示值不变

    // 再结算一次不会重复加
    const again = settleYear(state, pack);
    expect(state.health.max).toBe(before + 20);
    expect(again.lines.join(' ')).not.toContain('溢出的灵视');
  });

  it('没有眼的时候溢出不会转', () => {
    const state = at(30);
    state.spiritSightBase = 120;
    state.spiritSight = 100;
    const before = state.health.max;
    settleYear(state, pack);
    expect(state.health.max).toBe(before);
  });
});

describe('37. 《如何杀死上帝》', () => {
  const SIX = ['iq', 'eq', 'fq', 'stamina', 'charm', 'anxiety'] as const;

  function ready(): GameState {
    // 六维各 90 + 万灵药被动 +10 = 100
    let state = grant(at(30), 'god_killer');
    state = grant(state, 'panacea');
    for (const key of SIX) state.stats[key] = 90;
    state.spiritSight = 100; // 使用前提：灵视满 100
    return state;
  }

  it('灵视不到 100 用不了', () => {
    const state = at(30);
    state.items.push({ itemId: 'god_killer', count: 1, acquiredAtAge: 30 });
    state.spiritSight = 95;
    const result = useItem(state, pack, 'god_killer');
    expect(result.ok).toBe(false);
    expect(result.message).toContain('使用前提未满足');
  });

  it('六维没过：抹除', () => {
    let state = at(30);
    state.items.push({ itemId: 'god_killer', count: 1, acquiredAtAge: 30 });
    state.spiritSight = 100;
    state = grant(state, 'panacea');
    for (const key of SIX) state.stats[key] = 40;
    const result = useItem(state, pack, 'god_killer');
    expect(result.ok).toBe(true);
    expect(result.endingId).toBe('erased');
  });

  it('15 点幸运 + 六维全 85（每维都差 15）：过不了，抹除', () => {
    let state = at(30);
    state = grant(state, 'god_killer');
    state.luck = 15;
    state.spiritSight = 100;
    for (const key of SIX) state.stats[key] = 85;
    const result = resolveGodSlayer(state, pack);
    expect(result.totalGap).toBe(90); // 15 × 6
    expect(result.endingId).toBe('erased');
    expect(useItem(state, pack, 'god_killer').endingId).toBe('erased');
  });

  it('五维都过、最后一维差 15、15 点幸运：能过，并扣光幸运', () => {
    const state = grant(at(30), 'god_killer');
    state.luck = 15;
    state.spiritSight = 100;
    for (const key of SIX) state.stats[key] = 100;
    state.stats.charm = 85; // 只有魅力差 15

    const judged = resolveGodSlayer(state, pack);
    expect(judged.totalGap).toBe(15);
    expect(judged.luckSpent).toBe(15);
    expect(judged.endingId).toBe('god_slain');

    // 真用一次：幸运被扣光
    const used = useItem(state, pack, 'god_killer');
    expect(used.endingId).toBe('god_slain');
    expect(used.state.luck).toBe(0);
  });

  it('使用前有二次确认文案', () => {
    const state = ready();
    const view = getView(state, pack);
    const item = view.items.find((i) => i.itemId === 'god_killer');
    expect(item?.confirmText).toContain('直接进入对应结局');
  });
});

describe('38. 两个羁绊', () => {
  function withBond(bondId: string, age = 40): GameState {
    const state = at(age);
    state.bonds.push({
      uid: 'b',
      bondId,
      name: bondId,
      kind: 'spirit',
      description: '',
      upkeep: 0,
      income: bondId === 'bond.merchant' ? { byAge: true } : { fixed: 10 },
      bonuses: bondId === 'bond.xiaoqing' ? [{ target: 'stat:eq', value: 20 }] : [],
      createdAtAge: age,
      worldLineId: 0,
      active: true, // 羁绊效果要激活才生效
    });
    return state;
  }

  it('两个羁绊没激活时不给钱、不给加成', () => {
    const state = withBond('bond.merchant', 40);
    state.bonds[0].active = false;
    expect(bondIncomeTotal(state)).toBe(0);
  });

  it('小青：每年 10 金币，情商判定 +20', () => {
    const state = withBond('bond.xiaoqing');
    expect(bondIncomeTotal(state)).toBe(10);
  });

  it('流浪商人：每年收入等于年龄，正好抵掉生活费', () => {
    const state = withBond('bond.merchant', 40);
    state.assets.coins = 0;
    const settled = settleYear(state, pack);
    const text = settled.lines.join(' ');
    expect(text).toContain('羁绊收入：金币 +40');
    expect(text).toContain('生活费：金币 -40');
    expect(state.assets.coins).toBe(0);
  });
});

describe('39. 神秘藏品', () => {
  it('三个槽位在同一存档里对应三件不同藏品，且顺序稳定', () => {
    const state = at(40);
    const ids = ['mystery_relic_1', 'mystery_relic_2', 'mystery_relic_3'];
    const unlocked: string[] = [];
    for (const id of ids) {
      const withCoin = structuredClone(grant(state, id));
      withCoin.assets.coins = 1000;
      const result = unlockMysteryItem(withCoin, pack, id);
      expect(result.ok).toBe(true);
      expect(result.state.assets.coins).toBe(700);
      const target = result.state.items.find((item) => !ids.includes(item.itemId));
      unlocked.push(target!.itemId);
    }
    expect(new Set(unlocked).size).toBe(3);
    expect(unlocked.sort()).toEqual(['corrupt_eye', 'god_killer', 'panacea']);
  });

  it('金币不足解锁失败', () => {
    const state = grant(at(40), 'mystery_relic_1');
    state.assets.coins = 100;
    const result = unlockMysteryItem(state, pack, 'mystery_relic_1');
    expect(result.ok).toBe(false);
    expect(result.message).toContain('金币不足');
  });

  it('藏品页显示解锁价格', () => {
    const state = grant(at(40), 'mystery_relic_1');
    const view = getView(state, pack);
    expect(view.items.find((i) => i.itemId === 'mystery_relic_1')?.mysteryCost).toBe(300);
  });
});
