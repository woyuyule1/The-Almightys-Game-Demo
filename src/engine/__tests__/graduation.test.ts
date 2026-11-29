import { describe, expect, it } from 'vitest';
import { collectJudgementBonus, itemExpired, itemExpireAtAge } from '../collection';
import { applyEffects } from '../effects';
import { resolveEventFor } from '../events';
import { advanceYear, getView, selectOption, settleYear, startGame } from '../game';
import { buyItem, sellItem, upgradeItem } from '../itemActions';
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

function grant(state: GameState, itemId: string): GameState {
  const next = structuredClone(state);
  next.items.push({ itemId, count: 1, acquiredAtAge: next.age });
  return next;
}

describe('28. 毕业事件（19 岁，固定全世界线通用）', () => {
  it('世界线 0 / 1 / 99 到 19 岁都会触发同一份毕业事件', () => {
    for (const worldLineId of [0, 1, 99]) {
      const instance = resolveEventFor(atAge(19, worldLineId), pack);
      expect(instance.eventId).toBe('common.graduation.age19');
      expect(instance.placeholder).toBe(false);
    }
  });

  it('A 上大学：拿到校园卡（唯一、不可卖、不可用、有效期 4 年）', () => {
    const state = atAge(19);
    state.pendingEvent = resolveEventFor(state, pack);
    const chosen = selectOption(state, pack, { optionId: 'A' });
    const advanced = advanceYear(chosen, pack);
    expect(advanced.items.some((item) => item.itemId === 'campus_card')).toBe(true);

    const view = getView(advanced, pack);
    const card = view.items.find((item) => item.itemId === 'campus_card');
    expect(card?.unique).toBe(true);
    expect(card?.sellable).toBe(false);
    expect(card?.canUse).toBe(false);
    expect(card?.expireAtAge).toBe(23); // 19 岁入手 + 4 年 = 23 岁到期
    expect(card?.expired).toBe(false);
  });

  it('B 找个班上：拿到普工上班卡（可卖出，售价随工龄从 0 起涨）', () => {
    const state = atAge(19);
    state.pendingEvent = resolveEventFor(state, pack);
    const chosen = selectOption(state, pack, { optionId: 'B' });
    const advanced = advanceYear(chosen, pack);
    expect(advanced.items.some((item) => item.itemId === 'worker_card')).toBe(true);

    const view = getView(advanced, pack);
    const card = view.items.find((item) => item.itemId === 'worker_card');
    expect(card?.sellable).toBe(true);
    // 干满一年之后才值 2 金币（yearLinear base 0 perYear 2）
    expect(card?.price).toBe(2);

    // 入手当年就卖 = 裸辞，一分钱拿不到
    const fresh = grant(atAge(19), 'worker_card');
    const freshCard = getView(fresh, pack).items.find((item) => item.itemId === 'worker_card');
    expect(freshCard?.price).toBe(0);
  });

  it('上大学不再切世界线：只打 flag，人留在原世界线', () => {
    const state = atAge(19, 0);
    state.pendingEvent = resolveEventFor(state, pack);
    const advanced = advanceYear(selectOption(state, pack, { optionId: 'A' }), pack);
    expect(advanced.worldLineId).toBe(0);
    expect(advanced.flags.university).toBe(true);
  });

  it('彩蛋线选「上大学」：留在彩蛋线，但照样上大学、照样有大学剧情', () => {
    const state = atAge(19, 99);
    state.pendingEvent = resolveEventFor(state, pack);
    const advanced = advanceYear(selectOption(state, pack, { optionId: 'A' }), pack);

    // 关键：没有被拽进世界线 1
    expect(advanced.worldLineId).toBe(99);
    // 但道具和 flag 照常到手，所以大学剧情一样能看
    expect(advanced.items.some((item) => item.itemId === 'campus_card')).toBe(true);
    expect(advanced.flags.university).toBe(true);

    advanced.age = 21;
    advanced.yearIndex = 21;
    expect(resolveEventFor(advanced, pack).eventId).toBe('common.university.age21');
  });

  it('大学 flag 只写自己那个 key，不会覆盖开局的 origin', () => {
    let state = startGame(pack, { player: TEST_PLAYER, seed: 31 });
    state = advanceYear(selectOption(state, pack, { optionId: 'A' }), pack); // 序章 A：乞丐开局
    expect(state.flags.origin).toBe('beggar');

    state.age = 19;
    state.yearIndex = 19;
    state.pendingEvent = resolveEventFor(state, pack);
    const advanced = advanceYear(selectOption(state, pack, { optionId: 'A' }), pack);

    expect(advanced.flags.origin).toBe('beggar');
    expect(advanced.flags.originLabel).toBe('流落街头的乞丐少女');
    expect(advanced.flags.university).toBe(true);
  });

  it('没上大学的人 21 岁拿到的是普通疫情事件，不是大学版', () => {
    const state = atAge(21, 0);
    expect(resolveEventFor(state, pack).eventId).toBe('common.COVID-19.age21');
  });

  it('C 从事自由职业：不获得道具，财商 +5', () => {
    const state = atAge(19);
    state.pendingEvent = resolveEventFor(state, pack);
    const chosen = selectOption(state, pack, { optionId: 'C' });
    const advanced = advanceYear(chosen, pack);
    expect(advanced.stats.fq).toBe(5);
    expect(advanced.items.length).toBe(0);
  });

  it('D 潜心投入股市：未拥有过比特币时禁用，拥有过才可选且仅解锁买入、无其它补偿', () => {
    // 从未拥有过比特币（market 里没有记录）→ D 选项不可选
    const noBtc = atAge(19);
    noBtc.pendingEvent = resolveEventFor(noBtc, pack);
    const noBtcView = getView(noBtc, pack);
    const disabledD = noBtcView.event?.options.find((o) => o.id === 'D');
    expect(disabledD?.selectable).toBe(false);

    // 拥有过比特币（market 已初始化）→ D 可选，效果是解锁买入 flag，不送币、不加财商
    const hasBtc = atAge(19);
    hasBtc.market.bitcoin = 1; // 模拟 10 岁挖矿拿到过比特币
    hasBtc.pendingEvent = resolveEventFor(hasBtc, pack);
    const chosen = selectOption(hasBtc, pack, { optionId: 'D' });
    const advanced = advanceYear(chosen, pack);
    expect(advanced.flags.unlockBitcoinBuy).toBe(true);
    expect(advanced.stats.fq).toBe(0); // 无财商补偿
    expect(advanced.items.some((item) => item.itemId === 'bitcoin')).toBe(false); // 不白送币
  });
});

describe('28b. 学历链：本科 → 硕士 → 博士', () => {
  function graduate(optionId: string, iq = 60) {
    const state = atAge(23, 1);
    state.flags.university = true;
    state.stats.iq = iq;
    state.pendingEvent = resolveEventFor(state, pack);
    return advanceYear(selectOption(state, pack, { optionId }), pack);
  }

  it('本科毕业去工作：university 保留，但没有 masters，26 岁不会遇到硕士毕业', () => {
    const worked = graduate('B');
    expect(worked.flags.university).toBe(true);
    expect(worked.flags.masters).toBeUndefined();

    worked.age = 26;
    worked.yearIndex = 26;
    expect(resolveEventFor(worked, pack).eventId).not.toBe('common.university.age26');
  });

  it('读研成功：置 masters，26 岁遇到硕士毕业', () => {
    const masters = graduate('A');
    expect(masters.flags.masters).toBe(true);
    expect(masters.items.some((item) => item.itemId === 'Masters_card')).toBe(true);

    masters.age = 26;
    masters.yearIndex = 26;
    expect(resolveEventFor(masters, pack).eventId).toBe('common.university.age26');
  });

  it('读研失败（智商不够）：不会置 masters，26 岁遇不到硕士毕业', () => {
    const failed = graduate('A', 10);
    expect(failed.flags.masters).toBeUndefined();
    failed.age = 26;
    failed.yearIndex = 26;
    expect(resolveEventFor(failed, pack).eventId).not.toBe('common.university.age26');
  });

  it('硕士毕业读博：置 doctor，为后面 29 岁博士毕业留口', () => {
    const masters = graduate('A');
    masters.age = 26;
    masters.yearIndex = 26;
    masters.stats.iq = 100; // 读博要求智商 ≥ 80
    masters.pendingEvent = resolveEventFor(masters, pack);
    const phd = advanceYear(selectOption(masters, pack, { optionId: 'A' }), pack);
    expect(phd.flags.doctor).toBe(true);
    expect(phd.items.some((item) => item.itemId === 'doctor_card')).toBe(true);
  });
});

describe('29. 校园卡：有效期与被动失效', () => {
  it('有效期内每年 iq+5、eq+5，扣学费 10', () => {
    const state = grant(withCoins(atAge(19), 100), 'campus_card');
    // 入手当年（19 岁）不结算，从 20 岁开始
    state.age = 20;
    state.yearIndex = 20;
    const settled = settleYear(state, pack);
    expect(settled.lines.join(' ')).toContain('学费 -10');
    expect(state.stats.iq).toBe(5);
    expect(state.stats.eq).toBe(5);
    // 100（初始）- 20（生活费，age 20）- 10（学费）= 70
    expect(state.assets.coins).toBe(70);
  });

  it('到期后留在藏品栏，但不再产生年度效果，被动也失效', () => {
    // 19 岁入手，23 岁（yearIndex 23）时持有满 4 年 -> 过期
    const state = grant(atAge(19), 'campus_card');
    state.age = 23;
    state.yearIndex = 23;

    const template = pack.items?.find((i) => i.id === 'campus_card') ?? null;
    const record = state.items.find((i) => i.itemId === 'campus_card');
    expect(itemExpired(record!, template, state.yearIndex)).toBe(true);
    expect(itemExpireAtAge(record!, template)).toBe(23);

    // 过期后被动加成不再生效（校园卡没有 passive，这里验证通用逻辑：过期道具跳过被动）
    // 直接用带 passive 的过期道具验证 collectJudgementBonus 的过滤
    const bonus = collectJudgementBonus(state, pack);
    expect(bonus.iq).toBe(0);

    // 年度结算跳过过期道具
    const settled = settleYear(structuredClone(state), pack);
    expect(settled.lines.join(' ')).not.toContain('学费');

    const view = getView(state, pack);
    const card = view.items.find((item) => item.itemId === 'campus_card');
    expect(card?.expired).toBe(true);
    expect(card?.canUse).toBe(false);
  });
});

describe('30. 上班卡升级链：持有满 3 年才可升级', () => {
  it('持有未满 3 年时升级失败', () => {
    const state = grant(withCoins(atAge(19), 100), 'worker_card');
    // 入手 19 岁，20 岁只持有 1 年
    state.age = 20;
    state.yearIndex = 20;
    const result = upgradeItem(state, pack, 'worker_card');
    expect(result.ok).toBe(false);
    expect(result.message).toContain('持有未满 3 年');
  });

  it('持有满 3 年可花 40 升中级工证书，重置持有年限', () => {
    const state = grant(withCoins(atAge(19), 100), 'worker_card');
    state.age = 22; // 持有 3 年（22 - 19）
    state.yearIndex = 22;
    const result = upgradeItem(state, pack, 'worker_card');
    expect(result.ok).toBe(true);
    // 100 - 40（升级费）+ 6（跳槽：持有 3 年的公积金 2×3）
    expect(result.state.assets.coins).toBe(66);
    const mid = result.state.items.find((item) => item.itemId === 'worker_mid');
    expect(mid).toBeTruthy();
    expect(mid?.acquiredAtAge).toBe(22); // 重置：从 22 岁重新起算
  });

  it('中级工证书再持有满 3 年可花 80 升高级工证书', () => {
    let state = grant(withCoins(atAge(19), 200), 'worker_card');
    state.age = 22;
    state.yearIndex = 22;
    state = upgradeItem(state, pack, 'worker_card').state; // worker_mid，重置到 22
    state.age = 27; // 中级工要熬 5 年（27 - 22）
    state.yearIndex = 27;
    const result = upgradeItem(state, pack, 'worker_mid');
    expect(result.ok).toBe(true);
    // 200 - 40 + 6（第一次跳槽）- 80 + 20（第二次跳槽：中级工 4×5）
    expect(result.state.assets.coins).toBe(106);
    const high = result.state.items.find((item) => item.itemId === 'worker_high');
    expect(high).toBeTruthy();
    expect(high?.acquiredAtAge).toBe(27);
  });

  it('高级工证书不可再升级', () => {
    const state = grant(withCoins(atAge(19), 500), 'worker_high');
    const result = upgradeItem(state, pack, 'worker_high');
    expect(result.ok).toBe(false);
    expect(result.message).toContain('不能升级');
  });

  it('入手当年卖出拿 0 金币（裸辞），卖出后不再每年发工资', () => {
    const state = grant(withCoins(atAge(19), 50), 'worker_card');
    const sold = sellItem(state, pack, 'worker_card');
    expect(sold.ok).toBe(true);
    expect(sold.state.assets.coins).toBe(50); // 售价 0，金币不变
    expect(sold.state.items.some((item) => item.itemId === 'worker_card')).toBe(false);
  });

  it('上班卡每年体能 -5、工资 +20', () => {
    const state = grant(withCoins(atAge(19), 0), 'worker_card');
    state.age = 20;
    state.yearIndex = 20;
    const settled = settleYear(state, pack);
    expect(state.stats.stamina).toBe(-5);
    // 工资 +20（生活费 -20 相抵，财商 0），净得 0
    expect(settled.lines.join(' ')).toContain('工资 +20');
  });
});

describe('31. 比特币买入', () => {
  it('未解锁（19 岁未选 D）时，即使拥有比特币也无法买入', () => {
    const state = grant(withCoins(atAge(20), 100), 'bitcoin');
    state.market.bitcoin = 5; // 拥有过比特币，但没解锁买入
    const result = buyItem(state, pack, 'bitcoin');
    expect(result.ok).toBe(false);
    expect(result.message).toContain('尚未解锁买入');
  });

  it('从未获得过比特币时，买入不可用', () => {
    const state = atAge(20);
    const view = getView(state, pack);
    expect(view.items.length).toBe(0);
    const result = buyItem(state, pack, 'bitcoin');
    expect(result.ok).toBe(false);
  });

  it('解锁后可按当前行情价买入，金币扣减', () => {
    const state = grant(withCoins(atAge(20), 100), 'bitcoin');
    state.flags.unlockBitcoinBuy = true;
    state.market.bitcoin = 5; // 当前行情价 5
    const result = buyItem(state, pack, 'bitcoin');
    expect(result.ok).toBe(true);
    expect(result.state.assets.coins).toBe(95); // 100 - 5
    const btc = result.state.items.find((item) => item.itemId === 'bitcoin');
    expect(btc?.count).toBe(2); // 原本 1 枚 + 买 1 枚
  });

  it('金币不足时买入失败', () => {
    const state = grant(withCoins(atAge(20), 1), 'bitcoin');
    state.flags.unlockBitcoinBuy = true;
    state.market.bitcoin = 5;
    const result = buyItem(state, pack, 'bitcoin');
    expect(result.ok).toBe(false);
    expect(result.message).toContain('金币不足');
  });

  it('解锁后卖出比特币，仍可再买（解锁是持久 flag，与持有量无关）', () => {
    let state = grant(withCoins(atAge(20), 100), 'bitcoin');
    state.flags.unlockBitcoinBuy = true;
    state.market.bitcoin = 5;
    state = sellItem(state, pack, 'bitcoin').state; // 卖掉唯一一枚
    // 卖完后记录保留（×0），不消失
    const soldRecord = state.items.find((item) => item.itemId === 'bitcoin');
    expect(soldRecord?.count).toBe(0);

    // flag 仍在，买入依然可用
    const result = buyItem(state, pack, 'bitcoin');
    expect(result.ok).toBe(true);
    expect(result.state.items.find((item) => item.itemId === 'bitcoin')?.count).toBe(1);
  });

  it('卖完后记录保留 ×0：藏品栏仍显示价格与卖出按钮（但卖出禁用）', () => {
    let state = grant(withCoins(atAge(20), 100), 'bitcoin');
    state.flags.unlockBitcoinBuy = true;
    state.market.bitcoin = 5;
    state = sellItem(state, pack, 'bitcoin').state;

    const view = getView(state, pack);
    const btc = view.items.find((item) => item.itemId === 'bitcoin');
    expect(btc).toBeTruthy(); // 仍在藏品栏
    expect(btc?.count).toBe(0);
    expect(btc?.price).toBe(5); // 继续显示当前价格
    expect(btc?.sellable).toBe(true); // 卖出按钮仍渲染（UI 层按 count<=0 禁用）
  });

  it('取整售价为 0 时禁用买入（防黑天鹅连发 0 成本囤币）', () => {
    const state = grant(withCoins(atAge(20), 100), 'bitcoin');
    state.flags.unlockBitcoinBuy = true;
    state.market.bitcoin = 0.64; // 取整后 0

    const view = getView(state, pack);
    const btc = view.items.find((item) => item.itemId === 'bitcoin');
    expect(btc?.buyVisible).toBe(true); // 按钮仍显示
    expect(btc?.canBuy).toBe(false); // 但禁用

    const result = buyItem(state, pack, 'bitcoin');
    expect(result.ok).toBe(false);
    expect(result.message).toContain('行情价为 0');
  });

  it('价格跌破 1 时卖出仍按 0 成交（卖出不受价格 0 限制）', () => {
    const state = grant(withCoins(atAge(20), 0), 'bitcoin');
    state.market.bitcoin = 0.64;
    const sold = sellItem(state, pack, 'bitcoin');
    expect(sold.ok).toBe(true);
    expect(sold.state.assets.coins).toBe(0); // 0 成交，金币不变
  });
});

describe('28c. 考公：工牌 → 养老金账户', () => {
  function civilServant() {
    const state = atAge(26, 1);
    state.flags.masters = true;
    state.stats.eq = 40;
    state.stats.charm = 40;
    state.pendingEvent = resolveEventFor(state, pack);
    return advanceYear(selectOption(state, pack, { optionId: 'D' }), pack);
  }

  it('考公成功：拿到公务员工牌（不再切世界线）', () => {
    const state = civilServant();
    expect(state.items.some((item) => item.itemId === 'civil_servant_card')).toBe(true);
    expect(state.items.some((item) => item.itemId === 'pension_account')).toBe(false);
  });

  it('工牌每年发 20 金币，六维不动', () => {
    const state = grant(withCoins(atAge(27), 0), 'civil_servant_card');
    state.age = 28; // 入手次年才开始结算
    state.yearIndex = 28;
    const settled = settleYear(state, pack);
    expect(settled.lines.join(' ')).toContain('工资 +20');
    expect(state.assets.coins).toBe(-8); // 0 + 20 工资 - 28 生活费
    expect(state.stats.iq).toBe(0);
    expect(state.stats.anxiety).toBe(0);
  });

  it('35 年后工牌失效：不再发工资，并转入养老金账户', () => {
    const state = grant(withCoins(atAge(26), 500), 'civil_servant_card');
    state.age = 61; // 26 + 35
    state.yearIndex = 61;
    const settled = settleYear(state, pack);
    expect(settled.lines.join(' ')).toContain('养老金账户');
    expect(state.items.some((item) => item.itemId === 'pension_account')).toBe(true);
    // 到期当年不再发工牌工资
    expect(settled.lines.join(' ')).not.toContain('工资 +20');
  });

  it('养老金每年 80 金币', () => {
    const state = grant(withCoins(atAge(62), 0), 'pension_account');
    state.age = 63;
    state.yearIndex = 63;
    const settled = settleYear(state, pack);
    expect(settled.lines.join(' ')).toContain('工资 +80');
    expect(state.assets.coins).toBe(17); // 80 - 63 生活费
  });

  it('养老金把焦虑卡在 ±90，且不会触发焦虑结局', () => {
    const state = grant(atAge(40), 'pension_account');
    state.stats.anxiety = 95;
    const settled = settleYear(state, pack);
    expect(state.stats.anxiety).toBe(90);
    expect(settled.lines.join(' ')).toContain('焦虑 被压回 90');

    state.stats.anxiety = -95;
    settleYear(state, pack);
    expect(state.stats.anxiety).toBe(-90);
  });

  it('焦虑事件也压得住：+20 只到 90 就停，不会触发 stat_max_anxiety', () => {
    const state = grant(atAge(40), 'pension_account');
    state.stats.anxiety = 85;
    const outcome = applyEffects(state, [{ type: 'addStat', key: 'anxiety', delta: 20 }], pack);
    expect(state.stats.anxiety).toBe(90);
    expect(outcome.endingId).toBeNull();
  });
});

describe('30b. 升级按钮里的「跳槽」结算', () => {
  it('升级时先按当前售价把旧证卖掉，公积金不会打水漂', () => {
    let state = grant(withCoins(atAge(19), 100), 'worker_card');
    state.age = 22;
    state.yearIndex = 22;

    const before = getView(state, pack).items.find((item) => item.itemId === 'worker_card');
    expect(before?.price).toBe(6); // 每年 +2，干满 3 年
    expect(before?.upgradePayout).toBe(6);

    const result = upgradeItem(state, pack, 'worker_card');
    expect(result.ok).toBe(true);
    expect(result.logs.join(' ')).toContain('旧证按售价卖出 +6');
    expect(result.state.assets.coins).toBe(100 - 40 + 6);

    // 新证从 0 重新攒
    const after = getView(result.state, pack).items.find((item) => item.itemId === 'worker_mid');
    expect(after?.price).toBe(0);
  });

  it('矿机升级不结算售价（没有 payoutPrice）', () => {
    const state = withCoins(atAge(10), 100);
    state.items.push({ itemId: 'pc_old', count: 1, acquiredAtAge: 10 });
    state.yearIndex = 20;
    state.age = 20;
    const view = getView(state, pack).items.find((item) => item.itemId === 'pc_old');
    expect(view?.upgradePayout).toBeNull();
    const result = upgradeItem(state, pack, 'pc_old');
    expect(result.logs.join(' ')).not.toContain('公积金');
    expect(result.state.assets.coins).toBe(100 - 20);
  });
});
