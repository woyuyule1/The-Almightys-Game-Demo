import { describe, expect, it } from 'vitest';
import { ENDING_SCORE_FACTOR, coinScore, endingTalentPoints } from '../settlement';

describe('58. 结局结算换天赋点', () => {
  it('按结局倍率换算', () => {
    for (const type of ['failure', 'neutral', 'success'] as const) {
      expect(endingTalentPoints(30, type)).toBe(30 * ENDING_SCORE_FACTOR[type]);
    }
  });

  it('年龄越大给得越多', () => {
    expect(endingTalentPoints(7, 'failure')).toBe(7 * ENDING_SCORE_FACTOR.failure);
    expect(endingTalentPoints(60, 'failure')).toBe(60 * ENDING_SCORE_FACTOR.failure);
  });

  it('负数或异常年龄兜底为 0', () => {
    expect(endingTalentPoints(-5, 'failure')).toBe(0);
  });
});

describe('62. 难度倍率', () => {
  it('结算点还要再乘一次难度倍率', () => {
    for (const multiplier of [1, 2, 4]) {
      expect(endingTalentPoints(30, 'neutral', multiplier)).toBe(
        30 * ENDING_SCORE_FACTOR.neutral * multiplier,
      );
    }
  });

  it('轻松档倍率 0：一分不给', () => {
    expect(endingTalentPoints(80, 'success', 0)).toBe(0);
  });
});

describe('63. 金币得分（以 1.2 为底取对数，向下取整）', () => {
  it('金币 <= 1 一律 0 分', () => {
    expect(coinScore(0)).toBe(0);
    expect(coinScore(1)).toBe(0);
    expect(coinScore(-100)).toBe(0);
  });

  it('金币越多分越高，且取整', () => {
    // log1.2(2) ≈ 3.80 / log1.2(10) ≈ 12.63 / log1.2(1000) ≈ 37.89
    expect(coinScore(2)).toBe(3);
    expect(coinScore(10)).toBe(12);
    expect(coinScore(1000)).toBe(37);
    expect(coinScore(100)).toBe(25);
  });

  it('金币得分加进年龄一起乘倍率', () => {
    const base = 20 + coinScore(1000);
    expect(endingTalentPoints(20, 'failure', 1, 1000)).toBe(base * ENDING_SCORE_FACTOR.failure);
    expect(endingTalentPoints(20, 'success', 2, 1000)).toBe(base * ENDING_SCORE_FACTOR.success * 2);
  });

  it('默认不传金币就是 0 分', () => {
    expect(endingTalentPoints(20, 'failure')).toBe(endingTalentPoints(20, 'failure', 1, 0));
  });
});

describe('64. 回顾记录', () => {
  it('带上名字、年龄、金币、结局与得分', async () => {
    const { buildRunRecord } = await import('../settlement');
    const { startGame } = await import('../../engine/game');
    const { loadRealContentPack } = await import('../../engine/testing/realContent');
    const { TEST_PLAYER } = await import('../../engine/testing/fixtures');
    const pack = loadRealContentPack();
    const state = startGame(pack, { player: TEST_PLAYER, seed: 71 });
    state.age = 42;
    state.assets.coins = 500;
    state.ending = {
      id: 'patricide',
      kind: 'scripted',
      type: 'success',
      title: '灭却此恨',
      text: '',
      missing: false,
      age: 42,
      worldLineId: 0,
    };
    const record = buildRunRecord(state, 123);
    expect(record.name).toBe(state.player.fullName);
    expect(record.difficultyLabel).toBe(state.difficulty?.label ?? '');
    expect(['green', 'blue', 'purple', 'red']).toContain(record.difficultyTone);
    expect(record.age).toBe(42);
    expect(record.coins).toBe(500);
    expect(record.endingTitle).toBe('灭却此恨');
    expect(record.points).toBe(123);
    expect(record.cause).toContain('灭却此恨');
  });

  it('有 reason 时优先用 reason', async () => {
    const { describeEndingCause } = await import('../settlement');
    const { startGame } = await import('../../engine/game');
    const { loadRealContentPack } = await import('../../engine/testing/realContent');
    const { TEST_PLAYER } = await import('../../engine/testing/fixtures');
    const state = startGame(loadRealContentPack(), { player: TEST_PLAYER, seed: 71 });
    state.debtYears = 3;
    state.ending = {
      id: 'debt_prison',
      kind: 'debtPrison',
      type: 'failure',
      title: '负债',
      text: '',
      missing: false,
      reason: '连续负债 3 年',
      age: 30,
      worldLineId: 0,
    };
    expect(describeEndingCause(state)).toBe('连续负债 3 年');
  });

  it('没有 reason 时按类型给一句人话', async () => {
    const { describeEndingCause } = await import('../settlement');
    const { startGame } = await import('../../engine/game');
    const { loadRealContentPack } = await import('../../engine/testing/realContent');
    const { TEST_PLAYER } = await import('../../engine/testing/fixtures');
    const state = startGame(loadRealContentPack(), { player: TEST_PLAYER, seed: 71 });
    state.ending = {
      id: 'health_zero',
      kind: 'healthZero',
      type: 'failure',
      title: '归零',
      text: '',
      missing: false,
      age: 27,
      worldLineId: 0,
    };
    expect(describeEndingCause(state)).toContain('生命耗尽');
  });
});
