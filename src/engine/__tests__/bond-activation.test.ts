import { describe, expect, it } from 'vitest';
import { MAX_ACTIVE_BONDS, bondIncomeTotal, bondUpkeepTotal, collectJudgementBonus } from '../collection';
import { applyEffects } from '../effects';
import { toggleBondActive } from '../bondActions';
import { resolveEventFor } from '../events';
import { advanceYear, selectOption, startGame } from '../game';
import { judgeOption } from '../requirements';
import { basePack, injectEvent, makeEvent, TEST_PLAYER } from '../testing/fixtures';
import { loadRealContentPack } from '../testing/realContent';
import type { BondTemplate, ContentPack, GameState } from '../types';

function activatable(id: string): BondTemplate {
  return {
    id,
    kind: 'spirit',
    name: id,
    description: `${id} 的描述`,
    upkeep: 0,
    bonuses: [],
    unique: false,
    activeEffect: { type: 'autoSuccess', label: '跳过本次判定' },
  };
}

const pack: ContentPack = basePack({
  bonds: [activatable('b1'), activatable('b2'), activatable('b3'), activatable('b4')],
});

function withBonds(ids: string[]): GameState {
  let state = startGame(pack, { player: TEST_PLAYER, seed: 55 });
  for (const id of ids) {
    state.bonds.push({
      uid: `uid-${id}`,
      bondId: id,
      name: id,
      kind: 'spirit',
      description: '',
      upkeep: 0,
      bonuses: [],
      createdAtAge: 0,
      worldLineId: 0,
      active: false,
      activeEffect: { type: 'autoSuccess', label: '跳过本次判定' },
    });
  }
  return state;
}

const HARD_OPTION = {
  id: 'A',
  text: 'A',
  requirements: [{ target: 'stat:iq' as const, op: '>=' as const, value: 999 }],
  successEffects: [],
};

describe('21. 羁绊激活（必定成功）', () => {
  it('激活 / 取消激活', () => {
    const state = withBonds(['b1']);
    const on = toggleBondActive(state, 'uid-b1');
    expect(on.ok).toBe(true);
    expect(on.state.bonds[0].active).toBe(true);

    const off = toggleBondActive(on.state, 'uid-b1');
    expect(off.ok).toBe(true);
    expect(off.state.bonds[0].active).toBe(false);
  });

  it(`同时最多激活 ${MAX_ACTIVE_BONDS} 个，超出的给出提示且不改变状态`, () => {
    let state = withBonds(['b1', 'b2', 'b3', 'b4']);
    for (const uid of ['uid-b1', 'uid-b2', 'uid-b3']) {
      const result = toggleBondActive(state, uid);
      expect(result.ok).toBe(true);
      state = result.state;
    }
    const blocked = toggleBondActive(state, 'uid-b4');
    expect(blocked.ok).toBe(false);
    expect(blocked.message).toContain('最多激活 3 个');
    expect(blocked.state.bonds.filter((b) => b.active)).toHaveLength(3);
  });

  it('没有可激活效果的羁绊不能激活', () => {
    const state = startGame(pack, { player: TEST_PLAYER, seed: 56 });
    state.bonds.push({
      uid: 'passive',
      bondId: 'x',
      name: '孩子',
      kind: 'child',
      description: '',
      upkeep: 0,
      bonuses: [],
      createdAtAge: 0,
      worldLineId: 0,
      active: false,
    });
    const result = toggleBondActive(state, 'passive');
    expect(result.ok).toBe(false);
    expect(result.message).toContain('没有可激活的效果');
  });

  it('激活后判定直接成功，且不扣幸运', () => {
    const state = withBonds(['b1']);
    state.luck = 3;
    const before = judgeOption(state, HARD_OPTION);
    expect(before.success).toBe(false);

    const toggled = toggleBondActive(state, 'uid-b1').state;
    const after = judgeOption(toggled, HARD_OPTION);
    expect(after.success).toBe(true);
    expect(after.luckSpent).toBe(0);
    expect(after.bondName).toBe('b1');
    expect(toggled.luck).toBe(3);
  });

  it('激活后常驻：进入下一年依然有效，直到手动取消', () => {
    let state = withBonds(['b1']);
    state = toggleBondActive(state, 'uid-b1').state;
    expect(state.bonds[0].active).toBe(true);

    state = selectOption(state, pack, { optionId: 'A' });
    state = advanceYear(state, pack);
    expect(state.bonds[0].active).toBe(true);
    expect(judgeOption(state, HARD_OPTION).success).toBe(true);

    state = advanceYear(selectOption(state, pack, { optionId: 'A' }), pack);
    expect(state.bonds[0].active).toBe(true);

    state = toggleBondActive(state, 'uid-b1').state;
    expect(state.bonds[0].active).toBe(false);
    expect(judgeOption(state, HARD_OPTION).success).toBe(false);
  });

  it('生活费与是否激活无关：结下羁绊就一直扣', () => {
    const state = withBonds(['b1']);
    state.bonds[0].upkeep = 10;
    expect(bondUpkeepTotal(state)).toBe(10);

    const on = toggleBondActive(state, 'uid-b1').state;
    expect(bondUpkeepTotal(on)).toBe(10);
    expect(bondUpkeepTotal(state)).toBe(10);
  });

  it('未激活时不影响判定', () => {
    const state = withBonds(['b1']);
    const judgement = judgeOption(state, HARD_OPTION);
    expect(judgement.success).toBe(false);
    expect(judgement.bondName).toBeUndefined();
  });
});

describe('21b. 被动型羁绊也要手动激活（孩子 / 小青 / 流浪商人）', () => {
  const real = loadRealContentPack();

  function withRealBond(bondId: string, age = 30) {
    const state = startGame(real, { player: TEST_PLAYER, seed: 3 });
    state.age = age;
    state.yearIndex = age;
    applyEffects(state, [{ type: 'addBond', bondId }], real);
    return state;
  }

  it('没有主动效果、只有被动的羁绊也能点激活', () => {
    const state = withRealBond('bond.xiaoqing');
    const result = toggleBondActive(state, state.bonds[0].uid);
    expect(result.ok).toBe(true);
    expect(result.state.bonds[0].active).toBe(true);
    expect(result.message).toContain('情商 +20');
  });

  it('没激活时判定不加成、也不发钱', () => {
    const state = withRealBond('bond.xiaoqing');
    expect(collectJudgementBonus(state, real).eq).toBe(0);
    expect(bondIncomeTotal(state)).toBe(0);
  });

  it('激活后情商 +20、每年 +10 金币；取消后全部失效', () => {
    const state = withRealBond('bond.xiaoqing');
    const on = toggleBondActive(state, state.bonds[0].uid).state;
    expect(collectJudgementBonus(on, real).eq).toBe(20);
    expect(bondIncomeTotal(on)).toBe(10);

    const off = toggleBondActive(on, on.bonds[0].uid).state;
    expect(collectJudgementBonus(off, real).eq).toBe(0);
    expect(bondIncomeTotal(off)).toBe(0);
  });

  it('流浪商人激活后每年收入 = 年龄', () => {
    const state = withRealBond('bond.merchant', 40);
    const on = toggleBondActive(state, state.bonds[0].uid).state;
    expect(on.bonds[0].active).toBe(true);
    expect(bondIncomeTotal(on)).toBe(40);
    expect(toggleBondActive(state, state.bonds[0].uid).message).toContain('每年收入');
  });

  it('孩子：不激活也要付生活费，但焦虑加成没了', () => {
    const state = withRealBond('child.boy');
    expect(bondUpkeepTotal(state)).toBeGreaterThan(0);
    expect(collectJudgementBonus(state, real).anxiety).toBe(0);
  });
});

describe('21c. 母亲羁绊 bond.mother（卖废品）', () => {
  const real = loadRealContentPack();

  it('序章选「乞丐少女」就拿到，而且默认就是激活状态', () => {
    const state = startGame(real, { player: TEST_PLAYER, seed: 21 });
    const after = advanceYear(selectOption(state, real, { optionId: 'A' }), real);
    const mother = after.bonds.find((bond) => bond.bondId === 'bond.mother');
    expect(mother).toBeTruthy();
    expect(mother?.name).toBe('小青');
    expect(mother?.active).toBe(true);
    expect(bondIncomeTotal(after)).toBe(1);
  });

  it('玩家手动取消激活后，那 1 金币就没了', () => {
    const state = startGame(real, { player: TEST_PLAYER, seed: 21 });
    const born = advanceYear(selectOption(state, real, { optionId: 'A' }), real);
    expect(bondIncomeTotal(born)).toBe(1);

    const off = toggleBondActive(born, born.bonds[0].uid).state;
    expect(off.bonds[0].active).toBe(false);
    expect(bondIncomeTotal(off)).toBe(0);
  });

  it('7 岁 D（咬小青）：羁绊直接从栏里消失，收入也没了', () => {
    const state = startGame(real, { player: TEST_PLAYER, seed: 21 });
    let run = advanceYear(selectOption(state, real, { optionId: 'A' }), real);
    expect(bondIncomeTotal(run)).toBe(1);

    run.age = 7;
    run.yearIndex = 7;
    run.pendingEvent = resolveEventFor(run, real);
    expect(run.pendingEvent.eventId).toBe('beggar.age7');

    const after = advanceYear(selectOption(run, real, { optionId: 'D' }), real);
    expect(after.bonds.some((bond) => bond.bondId === 'bond.mother')).toBe(false);
    expect(bondIncomeTotal(after)).toBe(0);
  });
});
