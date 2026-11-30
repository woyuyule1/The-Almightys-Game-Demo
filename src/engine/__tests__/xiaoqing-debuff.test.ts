import { describe, expect, it } from 'vitest';
import { activeDebuffs, debuffJudgePenalty } from '../collection';
import { applyEffects } from '../effects';
import { judgeOption } from '../requirements';
import { startGame } from '../game';
import { TEST_PLAYER } from '../testing/fixtures';
import { loadRealContentPack } from '../testing/realContent';
import type { ContentPack, GameState } from '../types';

const pack: ContentPack = loadRealContentPack();
const D = [{ type: 'addDebuff' as const, debuffId: 'xiaoqing_displeasure', requiresBondId: 'bond.xiaoqing' }];

function at(age: number, withBond = true): GameState {
  const state = startGame(pack, { player: TEST_PLAYER, seed: 61 });
  state.age = age;
  state.yearIndex = age;
  if (withBond) {
    state.bonds.push({
      uid: 'b1',
      bondId: 'bond.xiaoqing',
      name: '小青',
      kind: 'companion',
      description: '',
      upkeep: 0,
      bonuses: [],
      createdAtAge: 20,
      worldLineId: 0,
      active: false,
    });
  }
  return state;
}

describe('67. 小青的不满', () => {
  it('没有小青羁绊就不会中招', () => {
    const state = at(28, false);
    applyEffects(state, D, pack);
    expect(state.debuffs).toHaveLength(0);
  });

  it('第一次：1 层，持续 5 年，描述是小青感到不满', () => {
    const state = at(28);
    applyEffects(state, D, pack);
    expect(state.debuffs).toHaveLength(1);
    const debuff = state.debuffs[0];
    expect(debuff.layer).toBe(1);
    expect(debuff.appliedYear).toBe(29);
    expect(debuff.expiresAtYear).toBe(34); // 29~33 岁生效
    expect(debuff.description).toBe('小青对你近期的所作所为感到不满');
  });

  it('第二次：加到 2 层，持续 99 年，换描述', () => {
    const state = at(28);
    applyEffects(state, D, pack);
    state.age = 30;
    state.yearIndex = 30;
    applyEffects(state, D, pack);
    const debuff = state.debuffs[0];
    expect(state.debuffs).toHaveLength(1);
    expect(debuff.layer).toBe(2);
    expect(debuff.description).toContain('此恨绵绵无绝期');
    expect(debuff.expiresAtYear).toBe(130); // 31 起算，99 年
  });

  it('第三层：直接跳「永恒的爱」', () => {
    const state = at(28);
    applyEffects(state, D, pack);
    state.yearIndex = 30;
    applyEffects(state, D, pack);
    state.yearIndex = 32;
    applyEffects(state, D, pack);
    expect(state.ending?.id).toBe('eternal_love');
    expect(state.ending?.type).toBe('failure');
    expect(state.debuffs).toHaveLength(0);
  });

  it('过期后再中招，还是从 1 层开始', () => {
    const state = at(28);
    applyEffects(state, D, pack); // 29-33 生效
    state.yearIndex = 40; // 早过期了
    state.age = 40;
    applyEffects(state, D, pack);
    expect(state.debuffs[0].layer).toBe(1);
    expect(state.debuffs[0].expiresAtYear).toBe(46); // 41 起算，5 年
  });

  it('每层让情商判定 -10（只影响判定，不改面板数值）', () => {
    const state = at(28);
    state.stats.eq = 50;
    applyEffects(state, D, pack);
    state.yearIndex = 29;
    expect(debuffJudgePenalty(state, 'stat:eq')).toBe(-10);

    state.yearIndex = 30;
    applyEffects(state, D, pack);
    state.yearIndex = 31; // 第二层从 31 岁起生效
    expect(debuffJudgePenalty(state, 'stat:eq')).toBe(-20);
    expect(state.stats.eq).toBe(50); // 面板不变

    const judgement = judgeOption(state, {
      id: 'X',
      text: '',
      requirements: [{ target: 'stat:eq', op: '>=', value: 40 }],
      successEffects: [],
    });
    expect(judgement.success).toBe(false); // 50-20=30 < 40
  });

  it('万灵药一次治好两层', () => {
    const state = at(28);
    applyEffects(state, D, pack);
    state.yearIndex = 30;
    applyEffects(state, D, pack);
    expect(state.debuffs[0].layer).toBe(2);
    applyEffects(state, [{ type: 'cureAll' }], pack);
    expect(activeDebuffs(state)).toHaveLength(0);
  });
});

describe('68. 幸运判定不吃幸运补差额', () => {
  const option = {
    id: 'X',
    text: '',
    requirements: [{ target: 'luck' as const, op: '>=' as const, value: 20, luckFallback: false }],
    successEffects: [],
  };

  it('幸运 15 过不了 20 的判定，且不扣幸运', () => {
    const state = at(33);
    state.luck = 15;
    const judgement = judgeOption(state, option);
    expect(judgement.success).toBe(false);
    expect(judgement.luckSpent).toBe(0);
    expect(state.luck).toBe(15);
    expect(judgement.reason).toContain('幸运');
  });

  it('幸运 20 通过，也不扣幸运', () => {
    const state = at(33);
    state.luck = 20;
    const judgement = judgeOption(state, option);
    expect(judgement.success).toBe(true);
    expect(judgement.luckSpent).toBe(0);
    expect(state.luck).toBe(20);
  });

  it('幸运再多也不会被扣', () => {
    const state = at(33);
    state.luck = 99;
    const judgement = judgeOption(state, option);
    expect(judgement.success).toBe(true);
    expect(state.luck).toBe(99);
  });
});

describe('69. 32 岁 D：赌场', () => {
  const event = (pack.events ?? []).find((item) => item.id === 'beggar.age32')!;
  const optionD = event.options.find((item) => item.id === 'D')!;

  it('选项带幸运 20 判定，且不能靠幸运补', () => {
    expect(optionD.requirements?.[0]).toMatchObject({ target: 'luck', op: '>=', value: 20, luckFallback: false });
  });

  it('成功：财商-5 焦虑-5 金币+50', () => {
    const state = at(32);
    state.luck = 20;
    const before = { fq: state.stats.fq, anxiety: state.stats.anxiety, coins: state.assets.coins };
    const judgement = judgeOption(state, optionD);
    expect(judgement.success).toBe(true);
    applyEffects(state, optionD.successEffects ?? [], pack);
    expect(state.stats.fq).toBe(before.fq - 5);
    expect(state.stats.anxiety).toBe(before.anxiety - 5);
    expect(state.assets.coins).toBe(before.coins + 50);
    expect(state.luck).toBe(20);
  });

  it('失败：财商-5 焦虑+5 金币-50，且不吃幸运', () => {
    const state = at(32);
    state.luck = 15;
    const before = { fq: state.stats.fq, anxiety: state.stats.anxiety, coins: state.assets.coins };
    const judgement = judgeOption(state, optionD);
    expect(judgement.success).toBe(false);
    applyEffects(state, optionD.failureEffects ?? [], pack);
    expect(state.stats.fq).toBe(before.fq - 5);
    expect(state.stats.anxiety).toBe(before.anxiety + 5);
    expect(state.assets.coins).toBe(before.coins - 50);
    expect(state.luck).toBe(15);
  });
});
