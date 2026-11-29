import { describe, expect, it } from 'vitest';
import { currentPrice, findItemTemplate } from '../collection';
import { applyEffects } from '../effects';
import { settleYear, startGame } from '../game';
import { HALVING_MOVES, NORMAL_MOVES, isHalvingYear, rollMarketMove, settleMarket } from '../market';
import { sellItem } from '../itemActions';
import { TEST_PLAYER } from '../testing/fixtures';
import { loadRealContentPack } from '../testing/realContent';
import type { ContentPack, GameState } from '../types';

const pack: ContentPack = loadRealContentPack();
const bitcoin = findItemTemplate(pack, 'bitcoin');

function fresh(seed = 1): GameState {
  const state = startGame(pack, { player: TEST_PLAYER, seed });
  state.age = 10;
  state.yearIndex = 10;
  return state;
}

describe('27. 比特币行情', () => {
  it('第一次拿到就是 1 金币', () => {
    const state = fresh();
    applyEffects(state, [{ type: 'addItem', itemId: 'bitcoin', count: 1 }], pack);
    expect(state.market.bitcoin).toBe(1);
    expect(currentPrice(state, bitcoin)).toBe(1);
  });

  it('每年结算掷一次，价格按倍数累积（小数保留、展示向下取整）', () => {
    const state = fresh(7);
    applyEffects(state, [{ type: 'addItem', itemId: 'bitcoin', count: 1 }], pack);
    const factors = new Set([1, 0.8, 2, 5, 0.2]);

    let prev = state.market.bitcoin;
    for (let i = 0; i < 12; i += 1) {
      state.yearIndex += 1;
      state.age += 1;
      settleYear(state, pack);
      const raw = state.market.bitcoin;
      expect(factors.has(Number((raw / prev).toFixed(4)))).toBe(true);
      expect(currentPrice(state, bitcoin)).toBe(Math.floor(raw));
      prev = raw;
    }
  });

  it('同一年判定结果一致（回溯 / 读档不会变）', () => {
    const a = fresh(42);
    const b = fresh(42);
    a.yearIndex = 15;
    b.yearIndex = 15;
    const ma = rollMarketMove(a, 'bitcoin', false);
    const mb = rollMarketMove(b, 'bitcoin', false);
    expect(ma.key).toBe(mb.key);
  });

  it('没有比特币时不结算行情', () => {
    const state = fresh();
    state.yearIndex += 1;
    const settled = settleYear(state, pack);
    expect(settled.lines.join(' ')).not.toContain('行情');
    expect(state.market.bitcoin).toBeUndefined();
  });

  it('产量减半的当年：实际分布跟随权重表，且没有平淡', () => {
    const counts: Record<string, number> = {};
    const total = 3000;
    for (let seed = 1; seed <= total; seed += 1) {
      const state = startGame(pack, { player: TEST_PLAYER, seed });
      state.yearIndex = 13;
      const move = rollMarketMove(state, 'bitcoin', true);
      counts[move.key] = (counts[move.key] ?? 0) + 1;
    }
    // 表怎么写，实测就该怎么分布（容差 ±5 个百分点），这样以后调权重不用改测试
    expect(counts.flat ?? 0).toBe(0);
    for (const move of HALVING_MOVES) {
      const expected = move.weight / 100;
      const actual = (counts[move.key] ?? 0) / total;
      expect(Math.abs(actual - expected), `${move.label} 实测 ${actual} 期望 ${expected}`).toBeLessThan(0.05);
    }
  });

  it('平常年份的档位与权重齐全', () => {
    expect(NORMAL_MOVES.reduce((sum, m) => sum + m.weight, 0)).toBe(100);
    expect(HALVING_MOVES.reduce((sum, m) => sum + m.weight, 0)).toBe(100);
    // 具体权重会调，这里只锁结构：平常年五个档位都在，减半年没有平淡
    expect(NORMAL_MOVES.every((m) => m.weight > 0)).toBe(true);
    expect(HALVING_MOVES.find((m) => m.key === 'flat')?.weight).toBe(0);
    expect(HALVING_MOVES.filter((m) => m.weight > 0)).toHaveLength(2);
  });

  it('减半年按日历判定（每 4 年），跟有没有矿机无关', () => {
    const state = fresh(9);
    applyEffects(state, [{ type: 'addItem', itemId: 'bitcoin', count: 1 }], pack);

    // 12 / 16 / 20 岁（对应的现实年份是 2012 / 2016 / 2020）
    for (const year of [12, 16, 20]) {
      state.yearIndex = year;
      expect(isHalvingYear(state, pack), `${year} 岁应为减半年`).toBe(true);
      expect(settleMarket(state, pack).join(' ')).toContain('减半年');
    }
    for (const year of [11, 13, 15, 18]) {
      state.yearIndex = year;
      expect(isHalvingYear(state, pack), `${year} 岁不该是减半年`).toBe(false);
      expect(settleMarket(state, pack).join(' ')).not.toContain('减半年');
    }
  });

  it('卖掉矿机之后仍然会遇上减半年', () => {
    const state = fresh(9);
    applyEffects(state, [{ type: 'addItem', itemId: 'bitcoin', count: 1 }], pack);
    // 没有电脑，只有比特币
    expect(state.items.some((item) => item.itemId.startsWith('pc_'))).toBe(false);
    state.yearIndex = 16;
    expect(isHalvingYear(state, pack)).toBe(true);
  });

  it('价格跌破 1 之后按整数成交为 0', () => {
    const state = fresh();
    applyEffects(state, [{ type: 'addItem', itemId: 'bitcoin', count: 2 }], pack);
    state.market.bitcoin = 0.64;
    expect(currentPrice(state, bitcoin)).toBe(0);
    const sold = sellItem(state, pack, 'bitcoin', 1);
    expect(sold.ok).toBe(true);
    expect(sold.state.assets.coins).toBe(state.assets.coins);
  });
});
