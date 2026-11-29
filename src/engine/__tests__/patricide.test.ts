import { describe, expect, it } from 'vitest';
import { resolveEventFor } from '../events';
import { advanceYear, getView, selectOption, settleYear, startGame } from '../game';
import { useItem } from '../itemActions';
import { collectJudgementBonus, bondIncomeTotal, bondUpkeepTotal } from '../collection';
import { TEST_PLAYER } from '../testing/fixtures';
import { loadRealContentPack } from '../testing/realContent';
import type { ContentPack, GameState } from '../types';

const pack: ContentPack = loadRealContentPack();

function at(age: number, worldLineId = 0): GameState {
  const state = startGame(pack, { player: TEST_PLAYER, seed: 31, worldLineId });
  state.flags.origin = 'beggar';
  state.age = age;
  state.yearIndex = age;
  return state;
}

describe('44. 小伍 / 小丽', () => {
  it('29 岁选 B 或 C：拿到小伍 + 备用识别卡，并回到世界线 0', () => {
    for (const optionId of ['B', 'C']) {
      const state = at(29, 1);
      state.pendingEvent = resolveEventFor(state, pack);
      expect(state.pendingEvent.eventId).toBe('worldline1.beggar.age29');
      const advanced = advanceYear(selectOption(state, pack, { optionId }), pack);
      expect(advanced.worldLineId).toBe(0);
      expect(advanced.bonds.some((bond) => bond.bondId === 'bond.xiaowu')).toBe(true);
      expect(advanced.items.some((item) => item.itemId === 'spare_id_card')).toBe(true);
    }
  });

  it('小伍：体能 +20，每年生活费 20（激活后才有加成）', () => {
    const state = at(30);
    state.bonds.push({
      uid: 'w', bondId: 'bond.xiaowu', name: '小伍', kind: 'companion',
      description: '', upkeep: 20,
      bonuses: [{ target: 'stat:stamina', value: 20 }],
      createdAtAge: 30, worldLineId: 0, active: true,
    });
    expect(collectJudgementBonus(state, pack).stamina).toBe(20);
    expect(bondUpkeepTotal(state)).toBe(20);
  });

  it('小丽：财商 +20，每年倒贴 20（不激活也给钱）', () => {
    const state = at(30);
    state.bonds.push({
      uid: 'l', bondId: 'bond.xiaoli', name: '小丽', kind: 'companion',
      description: '', upkeep: -20,
      bonuses: [{ target: 'stat:fq', value: 20 }],
      createdAtAge: 30, worldLineId: 0, active: false,
    });
    // 没激活：判定不加成
    expect(collectJudgementBonus(state, pack).fq).toBe(0);
    // 但生活费是 -20，照给
    expect(bondUpkeepTotal(state)).toBe(-20);

    const settled = settleYear(structuredClone(state), pack);
    expect(settled.lines.join(' ')).toContain('羁绊倒贴：金币 +20');
  });

  it('三次都出卖过身体 → 小丽自动结下', () => {
    const state = at(28);
    expect(state.bonds.some((b) => b.bondId === 'bond.xiaoli')).toBe(false);

    state.flags['sold.18'] = true;
    state.flags['sold.24'] = true;
    expect(settleYear(structuredClone(state), pack).lines.join(' ')).not.toContain('小丽');

    state.flags['sold.28'] = true;
    const settled = settleYear(structuredClone(state), pack);
    expect(settled.lines.join(' ')).toContain('自动结下羁绊 小丽');
  });

  it('18 / 24 / 28 岁对应选项会打上 flag', () => {
    const cases: [number, string, string][] = [
      [18, 'A', 'sold.18'],
      [18, 'B', 'sold.18'],
      [24, 'A', 'sold.24'],
      [24, 'B', 'sold.24'],
      [24, 'C', 'sold.24'],
    ];
    for (const [age, optionId, flag] of cases) {
      const state = at(age);
      // 18 岁的 A/B 有判定（魅力 / 体能 ≥20），先把属性垫够
      state.stats.charm = 40;
      state.stats.stamina = 40;
      state.pendingEvent = resolveEventFor(state, pack);
      const advanced = advanceYear(selectOption(state, pack, { optionId }), pack);
      expect(advanced.flags[flag], `${age} 岁 ${optionId}`).toBe(true);
    }
  });
});

describe('45. 备用识别卡', () => {
  function withCard(age = 30): GameState {
    const state = at(age);
    state.items.push({ itemId: 'spare_id_card', count: 1, acquiredAtAge: age });
    return state;
  }

  it('三项都到 50：弑父结局', () => {
    const state = withCard();
    state.stats.iq = 50;
    state.stats.eq = 50;
    state.stats.stamina = 50;
    const result = useItem(state, pack, 'spare_id_card');
    expect(result.ok).toBe(true);
    expect(result.endingId).toBe('patricide');
    expect(result.state.ending?.id).toBe('patricide');
  });

  it('差一项：失败结局', () => {
    const state = withCard();
    state.stats.iq = 50;
    state.stats.eq = 50;
    state.stats.stamina = 30;
    const result = useItem(state, pack, 'spare_id_card');
    expect(result.endingId).toBe('patricide_failed');
    expect(result.logs.join(' ')).toContain('体能 30/50');
  });

  it('差 20、幸运 20：可以靠幸运补上', () => {
    const state = withCard();
    state.stats.iq = 50;
    state.stats.eq = 50;
    state.stats.stamina = 30;
    state.luck = 20;
    const result = useItem(state, pack, 'spare_id_card');
    expect(result.endingId).toBe('patricide');
    expect(result.state.luck).toBe(0);
  });

  it('有二次确认文案，且不要求灵视', () => {
    const state = withCard();
    state.spiritSight = 0;
    const view = getView(state, pack);
    const item = view.items.find((entry) => entry.itemId === 'spare_id_card');
    expect(item?.confirmText).toContain('没有回头路');
    expect(item?.canUse).toBe(true);
  });

  it('小伍的体能 +20 算进判定', () => {
    const state = withCard();
    state.stats.iq = 50;
    state.stats.eq = 50;
    state.stats.stamina = 30;
    state.bonds.push({
      uid: 'w', bondId: 'bond.xiaowu', name: '小伍', kind: 'companion',
      description: '', upkeep: 20,
      bonuses: [{ target: 'stat:stamina', value: 20 }],
      createdAtAge: 30, worldLineId: 0, active: true,
    });
    const result = useItem(state, pack, 'spare_id_card');
    expect(result.endingId).toBe('patricide');
  });
});
