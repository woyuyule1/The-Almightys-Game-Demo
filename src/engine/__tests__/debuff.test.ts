import { describe, expect, it } from 'vitest';
import { activeDebuffs, debuffRemainingYears } from '../collection';
import { applyEffects } from '../effects';
import { advanceYear, getView, selectOption, startGame } from '../game';
import { useItem } from '../itemActions';
import { judgeOption } from '../requirements';
import { basePack, injectEvent, makeEvent, TEST_PLAYER } from '../testing/fixtures';
import type { GameState } from '../types';

function stateAt(age: number): GameState {
  const state = startGame(basePack(), { player: TEST_PLAYER, seed: 41 });
  state.age = age;
  state.yearIndex = age;
  return state;
}

/** 在第 3 年感染风寒，然后跳到指定年龄（风寒的生效年份是 4-6） */
function coldState(age: number): GameState {
  const state = startGame(basePack(), { player: TEST_PLAYER, seed: 41 });
  state.age = 3;
  state.yearIndex = 3;
  applyEffects(state, [{ type: 'addDebuff', debuffId: 'cold' }], basePack());
  state.age = age;
  state.yearIndex = age;
  return state;
}

const STAMINA_OPTION = {
  id: 'A',
  text: 'A',
  requirements: [{ target: 'stat:stamina' as const, op: '>=' as const, value: 10 }],
  successEffects: [],
};

describe('17. debuff（负面状态）', () => {
  const pack = basePack();

  it('第三年感染风寒：4-6 岁期间生效，7 岁解除', () => {
    const state = stateAt(3);
    applyEffects(state, [{ type: 'addDebuff', debuffId: 'cold' }], pack);

    const debuff = state.debuffs[0];
    expect(debuff.appliedYear).toBe(4);
    expect(debuff.expiresAtYear).toBe(7);
    expect(activeDebuffs(state)).toHaveLength(0); // 3 岁当年不生效

    for (const age of [4, 5, 6]) {
      state.age = age;
      state.yearIndex = age;
      expect(activeDebuffs(state)).toHaveLength(1);
      expect(getView(state, pack).debuffs[0].remainingYears).toBe(7 - age);
    }

    state.age = 7;
    state.yearIndex = 7;
    expect(activeDebuffs(state)).toHaveLength(0);
    expect(getView(state, pack).debuffs).toHaveLength(0);
  });

  it('可以在选项里覆盖默认持续年数', () => {
    const state = stateAt(3);
    applyEffects(state, [{ type: 'addDebuff', debuffId: 'cold', durationYears: 1 }], pack);
    expect(state.debuffs[0].appliedYear).toBe(4);
    expect(state.debuffs[0].expiresAtYear).toBe(5);
    state.yearIndex = 4;
    expect(debuffRemainingYears(state.debuffs[0], 4)).toBe(1);
  });

  it('重复获得同一 debuff 会刷新持续时间，多种 debuff 可以共存', () => {
    const state = stateAt(3);
    applyEffects(state, [{ type: 'addDebuff', debuffId: 'cold' }], pack);
    state.yearIndex = 5;
    state.age = 5;
    applyEffects(state, [{ type: 'addDebuff', debuffId: 'cold' }], pack);

    expect(state.debuffs).toHaveLength(1);
    expect(state.debuffs[0].appliedYear).toBe(6);
    expect(state.debuffs[0].expiresAtYear).toBe(9);

    state.debuffs.push({
      id: 'other',
      name: '别的',
      description: '',
      appliedYear: 6,
      expiresAtYear: 8,
      rules: [],
    });
    state.yearIndex = 6;
    state.age = 6;
    expect(activeDebuffs(state)).toHaveLength(2);
  });

  it('风寒期间体能判定必定失败（即使数值远超要求）', () => {
    const state = coldState(4);
    state.stats.stamina = 80;

    const judgement = judgeOption(state, STAMINA_OPTION);
    expect(judgement.success).toBe(false);
    expect(judgement.checks[0].blocked).toBe(true);
    expect(judgement.checks[0].blockedBy).toBe('风寒');
    expect(judgement.checks[0].luckFallback).toBe(false);
    expect(judgement.reason).toContain('不可用幸运抵扣');
  });

  it('幸运再多也不能兜底被 debuff 封锁的判定', () => {
    const state = coldState(4);
    state.stats.stamina = 0;
    state.luck = 99;

    const judgement = judgeOption(state, STAMINA_OPTION);
    expect(judgement.success).toBe(false);
    expect(judgement.luckSpent).toBe(0);
    expect(state.luck).toBe(99);
  });

  it('作弊卡可以跳过 debuff 封锁', () => {
    const state = coldState(4);
    state.stats.stamina = 0;

    const judgement = judgeOption(state, STAMINA_OPTION, { useCheat: true });
    expect(judgement.success).toBe(true);
    expect(judgement.usedCheat).toBe(true);
  });

  it('debuff 只封锁对应维度，其它维度照常判定', () => {
    const state = coldState(4);
    state.stats.iq = 50;

    const iqJudgement = judgeOption(state, {
      id: 'B',
      text: 'B',
      requirements: [{ target: 'stat:iq', op: '>=', value: 10 }],
      successEffects: [],
    });
    expect(iqJudgement.success).toBe(true);
  });

  it('「或」条件里体能被封锁，另一侧仍然可以通过', () => {
    const state = coldState(4);
    state.stats.stamina = 80;
    state.stats.fq = 12;

    const judgement = judgeOption(state, {
      id: 'C',
      text: 'C',
      requirements: [
        { target: 'stat:stamina', op: '>=', value: 10, group: 'or' },
        { target: 'stat:fq', op: '>=', value: 10, group: 'or' },
      ],
      successEffects: [],
    });
    expect(judgement.success).toBe(true);
    expect(judgement.checks[0].blocked).toBe(true);
    expect(judgement.checks[0].groupOk).toBe(true);
  });

  it('治愈类道具可以提前清除 debuff', () => {
    const state = coldState(4);
    applyEffects(state, [{ type: 'addItem', itemId: 'panacea', count: 1 }], pack);
    expect(activeDebuffs(state)).toHaveLength(1);

    const result = useItem(state, pack, 'panacea');
    expect(result.ok).toBe(true);
    expect(result.state.debuffs).toHaveLength(0);
    expect(activeDebuffs(result.state)).toHaveLength(0);
  });

  it('removeDebuff 效果可以精确清除指定 debuff', () => {
    const state = stateAt(4);
    applyEffects(state, [{ type: 'addDebuff', debuffId: 'cold' }], pack);
    const log = applyEffects(state, [{ type: 'removeDebuff', debuffId: 'cold' }]);
    expect(state.debuffs).toHaveLength(0);
    expect(log.log.join()).toContain('解除 风寒');
  });

  it('过期的 debuff 会在进入下一年时自动移除', () => {
    let state = startGame(pack, { player: TEST_PLAYER, seed: 42, difficulty: { cheatCards: 0, rewindCards: 0 } });
    state.debuffs.push({
      id: 'temp',
      name: '临时',
      description: '',
      appliedYear: 0,
      expiresAtYear: 1,
      rules: [],
    });
    expect(state.debuffs).toHaveLength(1);
    state = selectOption(state, pack, { optionId: 'A' });
    state = advanceYear(state, pack); // 变成 1 岁，expiresAtYear=1 过期
    expect(state.debuffs).toHaveLength(0);
  });

  it('占位事件与经济结算不受 debuff 影响', () => {
    const state = coldState(4);
    state.assets.coins = 100;
    state.stats.fq = 0;
    const view = getView(state, pack);
    expect(view.panel.coins).toBe(100);
    expect(view.debuffs[0].name).toBe('风寒');
  });
});
