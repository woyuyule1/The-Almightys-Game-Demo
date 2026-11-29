import { describe, expect, it } from 'vitest';
import { judgeOption } from '../requirements';
import { startGame } from '../game';
import { basePack, TEST_PLAYER } from '../testing/fixtures';
import type { Requirement } from '../types';

const OR_REQ: Requirement[] = [
  { target: 'stat:stamina', op: '>=', value: 10, group: 'c' },
  { target: 'stat:fq', op: '>=', value: 10, group: 'c' },
];

function makeState(stats: Partial<Record<'stamina' | 'fq' | 'iq' | 'eq', number>>, luck = 0) {
  const state = startGame(basePack(), { player: TEST_PLAYER, seed: 2 });
  Object.assign(state.stats, stats);
  state.luck = luck;
  return state;
}

describe('16. 判定分组（或 / 且）', () => {
  it('同 group 的两个条件：任一满足即成功', () => {
    expect(judgeOption(makeState({ stamina: 10, fq: -5 }), { id: 'C', text: 'C', requirements: OR_REQ, successEffects: [] }).success).toBe(true);
    expect(judgeOption(makeState({ stamina: 0, fq: 12 }), { id: 'C', text: 'C', requirements: OR_REQ, successEffects: [] }).success).toBe(true);
  });

  it('同 group 全不满足则失败，缺口取最容易补的那个', () => {
    const judgement = judgeOption(makeState({ stamina: 3, fq: 7 }), {
      id: 'C',
      text: 'C',
      requirements: OR_REQ,
      successEffects: [],
    });
    expect(judgement.success).toBe(false);
    expect(judgement.totalGap).toBe(3); // 体能缺 7、财商缺 3 -> 取 3
  });

  it('「或」组可以用幸运补最容易的那一侧', () => {
    const luckEnough = judgeOption(makeState({ stamina: 3, fq: 7 }, 3), {
      id: 'C',
      text: 'C',
      requirements: OR_REQ,
      successEffects: [],
    });
    expect(luckEnough.success).toBe(true);
    expect(luckEnough.luckSpent).toBe(3);

    const luckShort = judgeOption(makeState({ stamina: 3, fq: 7 }, 2), {
      id: 'C',
      text: 'C',
      requirements: OR_REQ,
      successEffects: [],
    });
    expect(luckShort.success).toBe(false);
    expect(luckShort.luckSpent).toBe(0);
  });

  it('未分组的条件之间是「且」', () => {
    const both = judgeOption(makeState({ eq: 12, stamina: 12 }), {
      id: 'B',
      text: 'B',
      requirements: [
        { target: 'stat:eq', op: '>=', value: 10 },
        { target: 'stat:charm', op: '>=', value: 10 },
      ],
      successEffects: [],
    });
    expect(both.success).toBe(false); // 魅力为 0

    const ok = judgeOption(makeState({ eq: 12 }), {
      id: 'B',
      text: 'B',
      requirements: [
        { target: 'stat:eq', op: '>=', value: 10 },
        { target: 'stat:charm', op: '>=', value: 10 },
      ],
      successEffects: [],
    });
    // 未分组条件各自成单元：情商通过、魅力不通过
    expect(ok.checks.map((c) => c.groupOk)).toEqual([true, false]);
    expect(ok.checks.map((c) => c.ok)).toEqual([true, false]);
  });

  it('「且」+「或」混合：组内或、组间且', () => {
    const judgement = judgeOption(
      makeState({ iq: 11, stamina: 0, fq: 0 }),
      {
        id: 'mix',
        text: 'mix',
        requirements: [{ target: 'stat:iq', op: '>=', value: 10 }, ...OR_REQ],
        successEffects: [],
      },
    );
    expect(judgement.success).toBe(false);
    expect(judgement.totalGap).toBe(10); // 或组缺口 10
  });

  it('分组的整体结果会回写到每个成员的 groupOk，供 UI 着色', () => {
    const judgement = judgeOption(makeState({ fq: 12 }), {
      id: 'C',
      text: 'C',
      requirements: OR_REQ,
      successEffects: [],
    });
    expect(judgement.success).toBe(true);
    expect(judgement.checks.map((c) => c.groupOk)).toEqual([true, true]);
    expect(judgement.checks.map((c) => c.ok)).toEqual([false, true]);
  });
});
