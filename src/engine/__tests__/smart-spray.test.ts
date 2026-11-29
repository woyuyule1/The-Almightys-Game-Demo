import { describe, expect, it } from 'vitest';
import { resolveEventFor } from '../events';
import { advanceYear, getView, selectOption, startGame } from '../game';
import { sellItem, useItem } from '../itemActions';
import { TEST_PLAYER } from '../testing/fixtures';
import { loadRealContentPack } from '../testing/realContent';
import type { ContentPack, GameState } from '../types';

const pack: ContentPack = loadRealContentPack();

function atAge(age: number, worldLineId = 0): GameState {
  const state = startGame(pack, { player: TEST_PLAYER, seed: 31, worldLineId });
  state.age = age;
  state.yearIndex = age;
  return state;
}

function withSpray(state: GameState, count = 1): GameState {
  const next = structuredClone(state);
  next.items.push({ itemId: 'smart_spray', count, acquiredAtAge: next.age });
  return next;
}

describe('32. 流浪商人Ⅱ（20 岁固定事件）', () => {
  it('世界线 0 / 1 的 20 岁遇到商人，彩蛋线 99 不会', () => {
    for (const worldLineId of [0, 1]) {
      const instance = resolveEventFor(atAge(20, worldLineId), pack);
      expect(instance.eventId).toBe('common.merchant.age20');
      expect(instance.placeholder).toBe(false);
    }
    const egg = resolveEventFor(atAge(20, 99), pack);
    expect(egg.eventId).not.toBe('common.merchant.age20');
  });

  it('C 选项：扣 20 生命上限，获得变聪明喷雾', () => {
    const state = atAge(20);
    state.health.max = 50; // 保证扣 20 后不为负
    state.health.current = 50;
    state.pendingEvent = resolveEventFor(state, pack);
    const chosen = selectOption(state, pack, { optionId: 'C' });
    const advanced = advanceYear(chosen, pack);
    expect(advanced.health.max).toBe(30); // 50 - 20
    expect(advanced.items.some((item) => item.itemId === 'smart_spray')).toBe(true);
  });
});

describe('33. 变聪明喷雾：主动使用智商翻倍', () => {
  it('可堆叠、不可售出、无被动', () => {
    const state = withSpray(atAge(20));
    const view = getView(state, pack);
    const spray = view.items.find((item) => item.itemId === 'smart_spray');
    expect(spray).toBeTruthy();
    expect(spray?.sellable).toBe(false);
    expect(spray?.maxStack).toBe(99);
    expect(spray?.passiveText).toBeNull();
    expect(spray?.canUse).toBe(true);
  });

  it('智商 > 0 时使用：智商翻倍，显示正常文案', () => {
    const state = withSpray(atAge(20));
    state.stats.iq = 30;
    const result = useItem(state, pack, 'smart_spray');
    expect(result.ok).toBe(true);
    expect(result.state.stats.iq).toBe(60);
    expect(result.message).toContain('翻倍');
    // 使用后消耗 1，数量减 1
    const spray = result.state.items.find((item) => item.itemId === 'smart_spray');
    expect(spray).toBeUndefined(); // 只剩 1 个，用完消失
  });

  it('智商超过 50 翻倍后 clamp 到 100', () => {
    const state = withSpray(atAge(20));
    state.stats.iq = 60;
    const result = useItem(state, pack, 'smart_spray');
    expect(result.state.stats.iq).toBe(100);
  });

  it('智商 <= 0 时使用：效果仍执行（负数翻倍更低），但文案隐藏', () => {
    const state = withSpray(atAge(20));
    state.stats.iq = -30;
    const result = useItem(state, pack, 'smart_spray');
    expect(result.ok).toBe(true);
    expect(result.state.stats.iq).toBe(-60); // 效果照常执行
    // 只断言「隐藏了效果文案」这件事，具体措辞归内容作者
    expect(result.message).toContain('看不懂说明书');
    expect(result.message).not.toContain('翻倍');
    expect(result.logs.join(' ')).not.toContain('智商');
  });

  it('智商恰为 0 时也隐藏文案（0 翻倍仍为 0）', () => {
    const state = withSpray(atAge(20));
    state.stats.iq = 0;
    const result = useItem(state, pack, 'smart_spray');
    expect(result.state.stats.iq).toBe(0);
    expect(result.message).toContain('看不懂说明书');
    expect(result.message).not.toContain('翻倍');
  });

  it('不可售出', () => {
    const state = withSpray(atAge(20));
    const result = sellItem(state, pack, 'smart_spray');
    expect(result.ok).toBe(false);
    expect(result.message).toContain('不可卖出');
  });

  it('可堆叠：多次使用逐个消耗', () => {
    const state = withSpray(atAge(20), 3);
    state.stats.iq = 10;
    let cur = state;
    cur = useItem(cur, pack, 'smart_spray').state; // iq 10 -> 20
    cur = useItem(cur, pack, 'smart_spray').state; // iq 20 -> 40
    expect(cur.stats.iq).toBe(40);
    const spray = cur.items.find((item) => item.itemId === 'smart_spray');
    expect(spray?.count).toBe(1); // 3 - 2 = 1
  });
});
