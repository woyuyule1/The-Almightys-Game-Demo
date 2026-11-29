import { describe, expect, it } from 'vitest';
import { FOG_TEXT, fogHideCount, pickFogIndexes } from '../fog';
import { resolveEventFor } from '../events';
import { getView, startGame } from '../game';
import { TEST_PLAYER } from '../testing/fixtures';
import { loadRealContentPack } from '../testing/realContent';
import type { ContentPack, GameState } from '../types';

const pack: ContentPack = loadRealContentPack();

function at(spiritSight: number): GameState {
  const state = startGame(pack, { player: TEST_PLAYER, seed: 9 });
  state.age = 13;
  state.yearIndex = 13;
  state.spiritSight = spiritSight;
  state.spiritSightBase = spiritSight;
  state.pendingEvent = resolveEventFor(state, pack);
  return state;
}

describe('42. 迷雾遮蔽（灵视过低）', () => {
  it('阈值：-25 遮 1 条、-50 遮 2 条、-75 遮 3 条、-100 遮 4 条', () => {
    expect(fogHideCount(0)).toBe(0);
    expect(fogHideCount(-20)).toBe(0);
    expect(fogHideCount(-25)).toBe(1);
    expect(fogHideCount(-49)).toBe(1);
    expect(fogHideCount(-50)).toBe(2);
    expect(fogHideCount(-75)).toBe(3);
    expect(fogHideCount(-100)).toBe(4);
  });

  it('被遮住的选项显示迷雾文案，且不显示判定条件', () => {
    const view = getView(at(-50), pack);
    const options = view.event?.options ?? [];
    const masked = options.filter((option) => option.masked);
    expect(masked).toHaveLength(2);
    for (const option of masked) {
      expect(option.text).toBe(FOG_TEXT);
      expect(option.requirements).toHaveLength(0);
      expect(option.preview).toBeUndefined();
    }
    for (const option of options.filter((o) => !o.masked)) {
      expect(option.text).not.toBe(FOG_TEXT);
    }
  });

  it('-100 时四条全被遮住，但仍然可以选', () => {
    const view = getView(at(-100), pack);
    const options = view.event?.options ?? [];
    expect(options).toHaveLength(4);
    expect(options.every((option) => option.masked)).toBe(true);
    expect(options.every((option) => option.text === FOG_TEXT)).toBe(true);
  });

  it('同一局同一年反复渲染，遮住的还是同几条（不会乱跳）', () => {
    const state = at(-25);
    const first = getView(state, pack).event?.options.find((o) => o.masked)?.id;
    for (let i = 0; i < 5; i += 1) {
      expect(getView(state, pack).event?.options.find((o) => o.masked)?.id).toBe(first);
    }
  });

  it('灵视正常（0）时一条都不遮', () => {
    const view = getView(at(0), pack);
    expect((view.event?.options ?? []).every((option) => !option.masked)).toBe(true);
  });

  it('遮蔽只影响显示，选择后照常结算', () => {
    const state = at(-50);
    const maskedId = getView(state, pack).event?.options.find((o) => o.masked)?.id;
    expect(maskedId).toBeTruthy();
    // 选项 id 与事件定义一一对应，效果不受遮蔽影响
    const option = state.pendingEvent?.event.options.find((o) => o.id === maskedId);
    expect(option).toBeTruthy();
    expect(option?.successEffects.length).toBeGreaterThan(0);
  });

  it('pickFogIndexes 不会重复、不会越界', () => {
    const state = at(0);
    const picks = pickFogIndexes(state, 'x', 4, 3);
    expect(new Set(picks).size).toBe(3);
    expect(picks.every((i) => i >= 0 && i < 4)).toBe(true);
    expect(pickFogIndexes(state, 'x', 4, 10)).toHaveLength(4);
  });
});
