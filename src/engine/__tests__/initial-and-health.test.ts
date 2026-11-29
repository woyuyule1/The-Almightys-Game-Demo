import { describe, expect, it } from 'vitest';
import { advanceYear, startGame } from '../game';
import { applyHealthMaxWave } from '../game';
import { basePack, TEST_PLAYER } from '../testing/fixtures';
import { loadRealContentPack } from '../testing/realContent';
import { contentHealthPolicy } from '../state';

describe('1. 初始状态', () => {
  const pack = basePack();
  const state = startGame(pack, {
    player: TEST_PLAYER,
    difficulty: { cheatCards: 2, rewindCards: 5 },
    seed: 42,
  });

  it('生命 5/10', () => {
    expect(state.health).toEqual({ current: 5, max: 10 });
  });

  it('六维全部为 0', () => {
    expect(state.stats).toEqual({ iq: 0, eq: 0, fq: 0, stamina: 0, charm: 0, anxiety: 0 });
  });

  it('幸运 / 灵视 / 金币 / 负债 / 世界线 / 回溯次数', () => {
    expect(state.luck).toBe(0);
    expect(state.spiritSight).toBe(0);
    expect(state.assets.coins).toBe(0);
    expect(state.debtYears).toBe(0);
    expect(state.worldLineId).toBe(0);
    expect(state.rewindCount).toBe(0);
    expect(state.age).toBe(0);
    expect(state.godCardsDisabled).toBe(false);
  });

  it('卡牌数量来自难度配置', () => {
    expect(state.godCards).toEqual({ cheat: 2, rewind: 5 });
    const other = startGame(pack, {
      player: TEST_PLAYER,
      difficulty: { cheatCards: 0, rewindCards: 1 },
      seed: 42,
    });
    expect(other.godCards).toEqual({ cheat: 0, rewind: 1 });
  });

  it('开局写下一份 0 岁快照', () => {
    expect(state.worldLines['0']?.snapshots['0']).toBeTruthy();
    expect(state.worldLines['0'].snapshots['0'].event?.eventId).toBe('test.generic');
  });
});

describe('2. 生命上限年龄规则', () => {
  const pack = basePack();

  function runUntil(age: number) {
    let state = startGame(pack, { player: TEST_PLAYER, seed: 7, difficulty: { cheatCards: 0, rewindCards: 0 } });
    state.stats.fq = 1000; // 避免负债结局干扰
    while (state.age < age) {
      state = advanceYear(state, pack);
      if (state.ending) break;
    }
    return state;
  }

  it('5 / 10 / 20 / 40 岁各 +5，当前生命同步回 5 点', () => {
    expect(runUntil(4).health).toEqual({ current: 5, max: 10 });
    expect(runUntil(5).health).toEqual({ current: 10, max: 15 });
    expect(runUntil(10).health.max).toBe(20);
    expect(runUntil(20).health.max).toBe(30);
    expect(runUntil(40).health.max).toBe(50);
  });

  it('45 岁起每 5 年 -5', () => {
    expect(runUntil(45).health.max).toBe(45);
    expect(runUntil(50).health.max).toBe(40);
    expect(runUntil(60).health.max).toBe(30);
  });

  it('上限下降：没满血不掉当前生命（20/30 → 20/25）', () => {
    const state = startGame(pack, { player: TEST_PLAYER, seed: 3, difficulty: { cheatCards: 0, rewindCards: 0 } });
    state.age = 45;
    state.health = { current: 20, max: 30 };
    const wave = applyHealthMaxWave(state);
    expect(wave.triggered).toBe(true);
    expect(state.health.max).toBe(25);
    expect(state.health.current).toBe(20);
  });

  it('上限下降：满血时被新上限压下来（30/30 → 25/25）', () => {
    const state = startGame(pack, { player: TEST_PLAYER, seed: 3, difficulty: { cheatCards: 0, rewindCards: 0 } });
    state.age = 45;
    state.health = { current: 30, max: 30 };
    applyHealthMaxWave(state);
    expect(state.health).toEqual({ current: 25, max: 25 });
  });

  it('当前生命永远不会超过上限', () => {
    const state = startGame(pack, { player: TEST_PLAYER, seed: 3, difficulty: { cheatCards: 0, rewindCards: 0 } });
    state.age = 20;
    state.health = { current: 18, max: 18 };
    applyHealthMaxWave(state);
    expect(state.health).toEqual({ current: 23, max: 23 });
    expect(state.health.current).toBeLessThanOrEqual(state.health.max);
  });

  it('100 岁强制归零并结束', () => {
    let state = startGame(pack, { player: TEST_PLAYER, seed: 3, difficulty: { cheatCards: 0, rewindCards: 0 } });
    state.stats.fq = 1000;
    state.age = 99;
    state.health = { current: 40, max: 40 };
    state = advanceYear(state, pack);
    expect(state.age).toBe(100);
    expect(state.health.current).toBe(0);
    expect(state.ending?.kind).toBe('ageHundred');
    expect(state.ending?.id).toBe('end_100');
  });
});

describe('2b. 真实内容包的生命曲线（回归：内容里的 rules.json 会盖掉默认策略）', () => {
  const real = loadRealContentPack();

  it('5 / 10 岁：上限 +5，当前生命也 +5', () => {
    let state = startGame(real, { player: TEST_PLAYER, seed: 9, difficulty: { cheatCards: 0, rewindCards: 0 } });
    state.stats.fq = 1000;
    while (state.age < 5 && !state.ending) state = advanceYear(state, real);
    const at5 = state.health;
    expect(at5.max).toBe(15);
    expect(at5.current).toBe(Math.min(15, 5 + 5));

    while (state.age < 10 && !state.ending) state = advanceYear(state, real);
    expect(state.health.max).toBe(20);
  });

  it('内容包的策略就是「涨上限时同步回血」', () => {
    const policy = contentHealthPolicy(real);
    expect(policy.applyToCurrentOnIncrease).toBe(true);
    expect(policy.clampCurrentOnDecrease).toBe(true);
  });
});
