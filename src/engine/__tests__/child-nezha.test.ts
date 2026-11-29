import { describe, expect, it } from 'vitest';
import { resolveEventFor } from '../events';
import { advanceYear, getView, selectOption, settleYear, startGame } from '../game';
import { collectJudgementBonus, bondUpkeepTotal } from '../collection';
import { TEST_PLAYER } from '../testing/fixtures';
import { loadRealContentPack } from '../testing/realContent';
import type { ContentPack, GameState } from '../types';

const pack: ContentPack = loadRealContentPack();

function at(age: number): GameState {
  const state = startGame(pack, { player: TEST_PLAYER, seed: 51 });
  state.flags.origin = 'beggar';
  state.age = age;
  state.yearIndex = age;
  return state;
}

function withWife(state: GameState): GameState {
  const next = structuredClone(state);
  next.bonds.push({
    uid: 'wife', bondId: 'bond.xiaoqing', name: '小青', kind: 'other',
    description: '', upkeep: 0, bonuses: [], createdAtAge: 30, worldLineId: 0, active: false,
  });
  return next;
}

describe('46. 33 岁怀孕事件', () => {
  it('没有小青羁绊：不会触发', () => {
    expect(resolveEventFor(at(33), pack).eventId).not.toBe('beggar.age33');
  });

  it('有小青羁绊：才会触发', () => {
    expect(resolveEventFor(withWife(at(33)), pack).eventId).toBe('beggar.age33');
  });

  it('A 选男孩 → 男孩羁绊（名字是 姓+小+名）', () => {
    const state = withWife(at(33));
    state.pendingEvent = resolveEventFor(state, pack);
    const advanced = advanceYear(selectOption(state, pack, { optionId: 'A' }), pack);
    const boy = advanced.bonds.find((bond) => bond.bondId === 'child.boy');
    expect(boy).toBeTruthy();
    expect(boy?.name).toBe('张小三'); // 姓+小+名
  });

  it('B 选女孩 → 名字固定「小小青」', () => {
    const state = withWife(at(33));
    state.pendingEvent = resolveEventFor(state, pack);
    const advanced = advanceYear(selectOption(state, pack, { optionId: 'B' }), pack);
    const girl = advanced.bonds.find((bond) => bond.bondId === 'child.girl');
    expect(girl?.name).toBe('小小青');
  });

  it('D 给的是肉球，不是哪吒', () => {
    const state = withWife(at(33));
    state.pendingEvent = resolveEventFor(state, pack);
    const advanced = advanceYear(selectOption(state, pack, { optionId: 'D' }), pack);
    expect(advanced.items.some((item) => item.itemId === 'flesh_ball')).toBe(true);
    expect(advanced.bonds.some((bond) => bond.bondId === 'bond.nezha')).toBe(false);
  });
});

describe('47. 肉球 → 哪吒', () => {
  function withBall(age = 33): GameState {
    const state = at(age);
    state.items.push({ itemId: 'flesh_ball', count: 1, acquiredAtAge: age });
    return state;
  }

  it('肉球不能使用、不能卖出', () => {
    const view = getView(withBall(), pack);
    const ball = view.items.find((item) => item.itemId === 'flesh_ball');
    expect(ball?.canUse).toBe(false);
    expect(ball?.sellable).toBe(false);
    expect(ball?.price).toBeNull();
  });

  it('有效期 3 年：三年内还在', () => {
    const state = withBall(33);
    state.age = 35;
    state.yearIndex = 35;
    settleYear(state, pack);
    expect(state.items.some((item) => item.itemId === 'flesh_ball')).toBe(true);
    expect(state.bonds.some((bond) => bond.bondId === 'bond.nezha')).toBe(false);
  });

  it('第 3 年到期：肉球消失，哪吒降生', () => {
    const state = withBall(33);
    state.age = 36;
    state.yearIndex = 36;
    const settled = settleYear(state, pack);
    expect(state.items.some((item) => item.itemId === 'flesh_ball')).toBe(false);
    const nezha = state.bonds.find((bond) => bond.bondId === 'bond.nezha');
    expect(nezha).toBeTruthy();
    expect(nezha?.name).toBe('那吒俱伐罗');
    expect(settled.lines.join(' ')).toContain('降生');
  });

  it('哪吒：六维各 +5、生活费 50，都要激活后才有加成', () => {
    const state = at(40);
    state.bonds.push({
      uid: 'n', bondId: 'bond.nezha', name: '那吒俱伐罗', kind: 'spirit',
      description: '', upkeep: 50,
      bonuses: [{ target: 'all', value: 5 }],
      createdAtAge: 36, worldLineId: 0, active: false,
    });
    expect(collectJudgementBonus(state, pack).iq).toBe(0);
    expect(bondUpkeepTotal(state)).toBe(50);

    state.bonds[0].active = true;
    const bonus = collectJudgementBonus(state, pack);
    for (const key of ['iq', 'eq', 'fq', 'stamina', 'charm', 'anxiety'] as const) {
      expect(bonus[key]).toBe(5);
    }
  });
});

describe('48. 女孩与男孩的被动', () => {
  function bond(id: string) {
    const state = at(40);
    state.bonds.push({
      uid: 'x', bondId: id, name: id, kind: 'child',
      description: '', upkeep: 10,
      bonuses: id === 'child.boy'
        ? [{ target: 'stat:iq', value: 10 }, { target: 'stat:anxiety', value: 10 }]
        : [{ target: 'stat:eq', value: 10 }, { target: 'stat:anxiety', value: 10 }],
      createdAtAge: 33, worldLineId: 0, active: true,
    });
    return state;
  }

  it('男孩：智商 +10、焦虑 +10，生活费 10', () => {
    const state = bond('child.boy');
    const bonus = collectJudgementBonus(state, pack);
    expect(bonus.iq).toBe(10);
    expect(bonus.anxiety).toBe(10);
    expect(bonus.eq).toBe(0);
    expect(bondUpkeepTotal(state)).toBe(10);
  });

  it('女孩：情商 +10、焦虑 +10，生活费 10', () => {
    const state = bond('child.girl');
    const bonus = collectJudgementBonus(state, pack);
    expect(bonus.eq).toBe(10);
    expect(bonus.anxiety).toBe(10);
    expect(bonus.iq).toBe(0);
    expect(bondUpkeepTotal(state)).toBe(10);
  });
});
