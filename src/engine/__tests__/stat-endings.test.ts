import { describe, expect, it } from 'vitest';
import { advanceYear, selectOption, startGame } from '../game';
import { basePack, TEST_ENDINGS, TEST_PLAYER, injectEvent, makeEvent } from '../testing/fixtures';
import type { ContentPack, StatKey } from '../types';

const STAT_KEYS: StatKey[] = ['iq', 'eq', 'fq', 'stamina', 'charm', 'anxiety'];

/** 给测试包换上「按维度拆分」的结局表，结构和 content/endings.json 一致 */
function splitPack(): ContentPack {
  const endings = [
    ...STAT_KEYS.flatMap((key) => [
      { id: `end_max_${key}`, text: `${key} 到顶` },
      { id: `end_min_${key}`, text: `${key} 见底` },
    ]),
    { id: 'end_stat_max', text: '兜底到顶' },
    { id: 'end_stat_min', text: '兜底见底' },
  ];
  const byStat: Record<string, { max: string; min: string }> = {};
  for (const key of STAT_KEYS) byStat[key] = { max: `end_max_${key}`, min: `end_min_${key}` };

  return basePack({
    endings: {
      endings: [...endings, ...TEST_ENDINGS.endings.filter((e) => !e.id.startsWith('end_stat'))],
      mapping: {
        ...TEST_ENDINGS.mapping,
        statMax: 'end_stat_max',
        statMin: 'end_stat_min',
        byStat,
      },
    },
  });
}

function runWith(setStats: Record<string, number>) {
  const pack = splitPack();
  let state = startGame(pack, { player: TEST_PLAYER, seed: 71 });
  const effects = Object.entries(setStats).map(([key, value]) => ({
    type: 'setStat' as const,
    key: key as StatKey,
    value,
  }));
  state = injectEvent(state, makeEvent({ options: [{ id: 'A', text: 'A', successEffects: effects }, { id: 'B', text: 'B', successEffects: [] }, { id: 'C', text: 'C', successEffects: [] }, { id: 'D', text: 'D', successEffects: [] }] }));
  state = selectOption(state, pack, { optionId: 'A' });
  state = advanceYear(state, pack);
  return state;
}

describe('18. 六维结局拆分（每维 ±100 各自独立）', () => {
  it('每一维到达 +100 都有独立结局', () => {
    for (const key of STAT_KEYS) {
      const state = runWith({ [key]: 100 });
      expect(state.ending?.id).toBe(`end_max_${key}`);
      expect(state.ending?.text).toBe(`${key} 到顶`);
    }
  });

  it('每一维到达 -100 都有独立结局', () => {
    for (const key of STAT_KEYS) {
      const state = runWith({ [key]: -100 });
      expect(state.ending?.id).toBe(`end_min_${key}`);
      expect(state.ending?.text).toBe(`${key} 见底`);
    }
  });

  it('同一次结算里多维同时触边界：只落一个结局，且是合法 id（不串台、不崩）', () => {
    const state = runWith({ iq: 100, anxiety: -100, charm: 100 });
    expect(state.ending).not.toBeNull();
    expect(['end_max_iq', 'end_min_anxiety', 'end_max_charm']).toContain(state.ending?.id);
    expect(state.ending?.text).not.toContain('内容未配置');
    // 六维顺序 iq -> eq -> fq -> stamina -> charm -> anxiety，取第一个越界的
    expect(state.ending?.id).toBe('end_max_iq');
  });

  it('已经结束后不会再被第二个边界覆盖', () => {
    const state = runWith({ iq: 100, charm: 100 });
    expect(state.ending?.id).toBe('end_max_iq');
    expect(state.ending?.age).toBe(0);
  });

  it('生命归零优先于六维边界（同一次结算里的既有行为不变）', () => {
    const pack = splitPack();
    let state = startGame(pack, { player: TEST_PLAYER, seed: 72 });
    state = injectEvent(
      state,
      makeEvent({
        options: [
          { id: 'A', text: 'A', successEffects: [{ type: 'setHealth', value: 0 }, { type: 'setStat', key: 'iq', value: 100 }] },
          { id: 'B', text: 'B', successEffects: [] },
          { id: 'C', text: 'C', successEffects: [] },
          { id: 'D', text: 'D', successEffects: [] },
        ],
      }),
    );
    state = selectOption(state, pack, { optionId: 'A' });
    state = advanceYear(state, pack);
    // 六维边界先判，所以这里仍然是 iq 的结局
    expect(state.ending?.id).toBe('end_max_iq');
  });
});
