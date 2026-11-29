import { describe, expect, it } from 'vitest';
import { collectJudgementBonus, itemPrice } from '../collection';
import { resolveEventFor } from '../events';
import { advanceYear, getView, selectOption, settleYear, startGame } from '../game';
import { sellItem, upgradeItem, useItem } from '../itemActions';
import { judgeOption } from '../requirements';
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

function withCoins(state: GameState, coins: number): GameState {
  const next = structuredClone(state);
  next.assets.coins = coins;
  return next;
}

function buy(state: GameState, itemId: string): GameState {
  const next = structuredClone(state);
  next.assets.coins = (next.assets.coins ?? 0) - 20;
  next.items.push({ itemId, count: 1, acquiredAtAge: next.age });
  return next;
}

describe('24. 流浪商人（10 岁固定事件）', () => {
  it('世界线 0 / 1 的 10 岁都会遇到，彩蛋线 99 不会', () => {
    for (const worldLineId of [0, 1]) {
      const instance = resolveEventFor(atAge(10, worldLineId), pack);
      expect(instance.eventId).toBe('common.merchant.age10');
      expect(instance.placeholder).toBe(false);
    }
    const egg = resolveEventFor(atAge(10, 99), pack);
    expect(egg.eventId).not.toBe('common.merchant.age10');
  });

  it('买电脑：扣 20 金币，拿到藏品', () => {
    let state = withCoins(atAge(10), 50);
    state = resolveEventFor(state, pack) && state;
    state.pendingEvent = resolveEventFor(state, pack);
    const chosen = selectOption(state, pack, { optionId: 'A' });
    const advanced = advanceYear(chosen, pack);
    // 50 - 20（买价）- 10（当年结算的电费）= 20
    expect(advanced.assets.coins).toBe(20);
    expect(advanced.items.some((item) => item.itemId === 'pc_old')).toBe(true);
  });

  it('金币不足 20 时三个购买选项不可选，D 仍然可以', () => {
    const state = withCoins(atAge(10), 10);
    state.pendingEvent = resolveEventFor(state, pack);
    const view = getView(state, pack);
    const optionA = view.event?.options.find((o) => o.id === 'A');
    expect(optionA?.selectable).toBe(false);
    const optionD = view.event?.options.find((o) => o.id === 'D');
    expect(optionD?.selectable).toBe(true);
  });

  it('D：什么也不买，灵视 +5', () => {
    let state = withCoins(atAge(10), 50);
    state.pendingEvent = resolveEventFor(state, pack);
    const before = state.spiritSight;
    const chosen = selectOption(state, pack, { optionId: 'D' });
    const advanced = advanceYear(chosen, pack);
    expect(advanced.spiritSight).toBe(before + 5);
    expect(advanced.assets.coins).toBe(50);
  });
});

describe('25. 老式四核电脑：电费 / 产出 / 衰减 / 升级', () => {
  it('入手当年不结算，从下一年开始：每年 -10 金币、产 4 枚比特币', () => {
    let state = buy(withCoins(atAge(10), 30), 'pc_old');
    expect(state.assets.coins).toBe(10);

    state.yearIndex = 11;
    state.age = 11;
    const settled = settleYear(state, pack);
    expect(settled.lines.join(' ')).toContain('电费 -10');
    expect(state.assets.coins).toBe(0);
    const btc = state.items.find((item) => item.itemId === 'bitcoin');
    expect(btc?.count).toBe(4);
  });

  it('产量跟着日历减半走：买在 10 岁，12 岁就掉一半（不用等满 4 年）', () => {
    const state = buy(withCoins(atAge(10), 999), 'pc_old');
    const output = (age: number) => {
      const s = structuredClone(state);
      s.yearIndex = age;
      s.age = age;
      const before = s.items.find((item) => item.itemId === 'bitcoin')?.count ?? 0;
      settleYear(s, pack);
      return (s.items.find((item) => item.itemId === 'bitcoin')?.count ?? 0) - before;
    };
    expect(output(11)).toBe(4); // 还没到减半年
    expect(output(12)).toBe(2); // 第一个减半年（不等"满 4 年"）
    expect(output(15)).toBe(2);
    expect(output(16)).toBe(1); // 第二个减半年
    expect(output(19)).toBe(1);
    expect(output(20)).toBe(0); // 第三个减半年：4/8 向下取整为 0
  });

  it('升级到中端显卡：花 20，产量翻倍、电费翻倍，且不重置衰减计时', () => {
    let state = buy(withCoins(atAge(10), 100), 'pc_old');
    state.yearIndex = 14; // 持有满 4 年
    state.age = 14;

    const upgraded = upgradeItem(state, pack, 'pc_old');
    expect(upgraded.ok).toBe(true);
    expect(upgraded.state.assets.coins).toBe(60); // 80 - 20
    const record = upgraded.state.items.find((item) => item.itemId === 'pc_gpu');
    expect(record?.acquiredAtAge).toBe(10); // 衰减计时保留

    const s = upgraded.state;
    const before = s.items.find((item) => item.itemId === 'bitcoin')?.count ?? 0;
    const settled = settleYear(s, pack);
    expect(settled.lines.join(' ')).toContain('电费 -20');
    // 持有 4 年 → 减半 1 次；8 / 2 = 4（升级不重置计时）
    expect((s.items.find((item) => item.itemId === 'bitcoin')?.count ?? 0) - before).toBe(4);
  });

  it('再升级到高端算力集群：累计投入 80，售价只有 40', () => {
    let state = buy(withCoins(atAge(10), 200), 'pc_old');
    state = upgradeItem(state, pack, 'pc_old').state; // pc_gpu
    const result = upgradeItem(state, pack, 'pc_gpu');
    expect(result.ok).toBe(true);
    expect(result.state.assets.coins).toBe(120); // 200 - 20 - 20 - 40
    const cluster = result.state.items.find((item) => item.itemId === 'pc_cluster');
    expect(cluster).toBeTruthy();
    expect(itemPrice(pack.items?.find((i) => i.id === 'pc_cluster') ?? null, 20)).toBe(40);
  });

  it('折旧价与累计投入：10 / 20 / 40 对 20 / 40 / 80', () => {
    const priceOf = (id: string) => itemPrice(pack.items?.find((i) => i.id === id) ?? null, 20);
    expect(priceOf('pc_old')).toBe(10);
    expect(priceOf('pc_gpu')).toBe(20);
    expect(priceOf('pc_cluster')).toBe(40);
  });

  it('买在减半年之后：要等到下一个减半年才掉产量', () => {
    // 13 岁入手（12 岁的减半已经过去），下一次减半在 16 岁
    const state = buy(withCoins(atAge(13), 999), 'pc_old');
    const output = (age: number) => {
      const s = structuredClone(state);
      s.age = age;
      s.yearIndex = age;
      const before = s.items.find((item) => item.itemId === 'bitcoin')?.count ?? 0;
      settleYear(s, pack);
      return (s.items.find((item) => item.itemId === 'bitcoin')?.count ?? 0) - before;
    };
    expect(output(14)).toBe(4);
    expect(output(15)).toBe(4);
    expect(output(16)).toBe(2);
    expect(output(19)).toBe(2);
    expect(output(20)).toBe(1);
  });

  it('金币不足时升级失败且不改变状态', () => {
    const state = buy(withCoins(atAge(10), 20), 'pc_old'); // 只剩 10 或 0
    state.assets.coins = 5;
    const result = upgradeItem(state, pack, 'pc_old');
    expect(result.ok).toBe(false);
    expect(result.message).toContain('金币不足');
    expect(result.state).toBe(state);
  });

  it('卖掉电脑后不再扣电费、不再产出', () => {
    let state = buy(withCoins(atAge(10), 100), 'pc_old');
    state.yearIndex = 12;
    const sold = sellItem(state, pack, 'pc_old');
    expect(sold.ok).toBe(true);
    expect(sold.state.assets.coins).toBe(90); // 80 + 10（售价，买入 20 折旧一半）
    const after = structuredClone(sold.state);
    after.yearIndex = 13;
    const settled = settleYear(after, pack);
    expect(settled.lines.join(' ')).not.toContain('电费');
  });
});

describe('26. 另外两件藏品', () => {
  it('《蒙娜丽莎的微笑》：每年涨 5，卖出按当前价', () => {
    const template = pack.items?.find((i) => i.id === 'mona_lisa') ?? null;
    expect(itemPrice(template, 10, 10)).toBe(20);
    expect(itemPrice(template, 13, 10)).toBe(35);

    let state = buy(withCoins(atAge(10), 100), 'mona_lisa');
    state.yearIndex = 13;
    const sold = sellItem(state, pack, 'mona_lisa');
    expect(sold.ok).toBe(true);
    expect(sold.state.assets.coins).toBe(115); // 80 + 35
  });

  it('《如何让富婆爱上我》：魅力判定 +20，可主动用掉换体能', () => {
    const state = buy(withCoins(atAge(10), 100), 'rich_love');
    const judgement = judgeOption(
      state,
      {
        id: 'A',
        text: 'A',
        requirements: [{ target: 'stat:charm', op: '>=', value: 30 }],
        successEffects: [],
      },
      { tempBonus: collectJudgementBonus(state, pack) },
    );
    expect(judgement.checks[0].actual).toBe(state.stats.charm + 20);

    const used = useItem(state, pack, 'rich_love');
    expect(used.ok).toBe(true);
    expect(used.state.stats.stamina).toBeGreaterThan(state.stats.stamina);
    expect(used.state.items.some((item) => item.itemId === 'rich_love')).toBe(false);
  });
});
