import { describe, expect, it } from 'vitest';
import { applyEffects } from '../effects';
import { computeForesight, foresightCount } from '../foresight';
import { startGame } from '../game';
import { basePack, injectEvent, makeEvent, TEST_PLAYER } from '../testing/fixtures';
import type { EventInstance } from '../types';

function setup(spiritSight: number) {
  const pack = basePack();
  let state = startGame(pack, { player: TEST_PLAYER, seed: 99, difficulty: { cheatCards: 2, rewindCards: 5 } });
  const event = makeEvent({
    id: 'foresight.event',
    options: [
      { id: 'A', text: 'A', successEffects: [{ type: 'addStat', key: 'iq', delta: 3 }] },
      { id: 'B', text: 'B', successEffects: [{ type: 'addCoins', delta: 10 }] },
      { id: 'C', text: 'C', successEffects: [{ type: 'addLuck', delta: 1 }] },
      { id: 'D', text: 'D', successEffects: [{ type: 'triggerEnding', endingId: 'end_100' }] },
    ],
  });
  state = injectEvent(state, event);
  state.spiritSightBase = spiritSight;
  state.spiritSight = spiritSight;
  const instance = state.pendingEvent as EventInstance;
  return { pack, state, instance };
}

describe('5. 灵视预知', () => {
  it('25 / 50 / 75 灵视分别预知 1 / 2 / 3 个选项', () => {
    [25, 50, 75].forEach((spirit) => {
      const { pack, state, instance } = setup(spirit);
      const result = computeForesight(state, instance, pack);
      expect(result.count).toBe(spirit / 25);
      expect(result.entries).toHaveLength(spirit / 25);
      expect(new Set(result.entries.map((e) => e.optionId)).size).toBe(spirit / 25);
    });
  });

  it('灵视不足 25 时没有预知', () => {
    const { pack, state, instance } = setup(24);
    expect(foresightCount(state, instance)).toBe(0);
    expect(computeForesight(state, instance, pack).entries).toHaveLength(0);
  });

  it('随机抽取稳定可复现（同种子同结果）', () => {
    const first = setup(50);
    const second = setup(50);
    const a = computeForesight(first.state, first.instance, first.pack);
    const b = computeForesight(second.state, second.instance, second.pack);
    expect(a.entries.map((e) => e.optionId)).toEqual(b.entries.map((e) => e.optionId));

    const again = computeForesight(first.state, first.instance, first.pack);
    expect(again.entries).toEqual(a.entries);
  });

  it('不同存档种子会得到不同的抽取组合（并非恒定）', () => {
    const combos = new Set<string>();
    for (let seed = 1; seed <= 24; seed += 1) {
      const pack = basePack();
      let state = startGame(pack, { player: TEST_PLAYER, seed });
      state = injectEvent(
        state,
        makeEvent({
          id: 'foresight.event',
          options: ['A', 'B', 'C', 'D'].map((id) => ({ id, text: id, successEffects: [] })),
        }),
      );
      state.spiritSightBase = 25;
      state.spiritSight = 25;
      const result = computeForesight(state, state.pendingEvent as EventInstance, pack);
      combos.add(result.entries.map((e) => e.optionId).join(','));
    }
    expect(combos.size).toBeGreaterThan(1);
  });

  it('100 灵视预知全部 4 个并永久禁用神权卡', () => {
    const { pack, state, instance } = setup(99);
    applyEffects(state, [{ type: 'addSpiritSight', delta: 1 }]);
    expect(state.spiritSight).toBe(100);
    expect(state.godCardsDisabled).toBe(true);

    const result = computeForesight(state, instance, pack);
    expect(result.entries.map((e) => e.optionId).sort()).toEqual(['A', 'B', 'C', 'D']);
  });

  it('预知是模拟计算，不改变真实状态', () => {
    const { pack, state, instance } = setup(75);
    const before = JSON.stringify(state);
    const result = computeForesight(state, instance, pack);
    expect(JSON.stringify(state)).toBe(before);
    expect(result.entries.length).toBe(3);
  });

  it('事件声明 previewAll 时四个选项全部已知', () => {
    const pack = basePack();
    let state = startGame(pack, { player: TEST_PLAYER, seed: 5 });
    state = injectEvent(
      state,
      makeEvent({
        id: 'preview.all',
        previewAll: true,
        options: [
          { id: 'A', text: 'A', successEffects: [], previewText: '六维全部 -5，灵视 +25' },
          { id: 'B', text: 'B', successEffects: [], previewText: '回溯' },
          { id: 'C', text: 'C', successEffects: [], previewText: '回溯' },
          { id: 'D', text: 'D', successEffects: [], previewText: '结局' },
        ],
      }),
    );
    const result = computeForesight(state, state.pendingEvent as EventInstance, pack);
    expect(result.source).toBe('eventConfig');
    expect(result.entries.map((e) => e.summary)).toEqual(['六维全部 -5，灵视 +25', '回溯', '回溯', '结局']);
    // 临时全知不写真实灵视
    expect(state.spiritSight).toBe(0);
    expect(state.godCardsDisabled).toBe(false);
  });
});
