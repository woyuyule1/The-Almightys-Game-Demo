import { describe, expect, it } from 'vitest';
import { collectJudgementBonus, findItemTemplate, itemPrice } from '../collection';
import { advanceYear, getView, settleYear, selectOption, startGame, useRewind } from '../game';
import { applyEffects } from '../effects';
import { sellItem, useItem } from '../itemActions';
import { judgeOption } from '../requirements';
import { basePack, injectEvent, makeEvent, TEST_PLAYER } from '../testing/fixtures';
import type { GameEventDef } from '../types';

function eventWith(effects: GameEventDef['options'][number]['successEffects']): GameEventDef {
  return makeEvent({
    id: `item.event.${effects.map((e) => e.type).join('.')}`,
    options: [
      { id: 'A', text: 'A', successEffects: effects },
      { id: 'B', text: 'B', successEffects: [] },
      { id: 'C', text: 'C', successEffects: [] },
      { id: 'D', text: 'D', successEffects: [] },
    ],
  });
}

describe('11. 道具（藏品）', () => {
  const pack = basePack();

  it('初始没有道具 / 羁绊 / 疾病', () => {
    const state = startGame(pack, { player: TEST_PLAYER, seed: 1 });
    expect(state.items).toEqual([]);
    expect(state.bonds).toEqual([]);
    expect(state.debuffs).toEqual([]);
    expect(collectJudgementBonus(state, pack).iq).toBe(0);
  });

  it('可堆叠道具受 maxStack 限制（比特币 99）', () => {
    const state = startGame(pack, { player: TEST_PLAYER, seed: 1 });
    applyEffects(state, [{ type: 'addItem', itemId: 'bitcoin', count: 5 }], pack);
    expect(state.items[0].count).toBe(5);
    applyEffects(state, [{ type: 'addItem', itemId: 'bitcoin', count: 500 }], pack);
    expect(state.items[0].count).toBe(99);
  });

  it('唯一道具不会堆叠（万灵药）', () => {
    const state = startGame(pack, { player: TEST_PLAYER, seed: 1 });
    applyEffects(state, [{ type: 'addItem', itemId: 'panacea', count: 1 }], pack);
    applyEffects(state, [{ type: 'addItem', itemId: 'panacea', count: 3 }], pack);
    expect(state.items).toHaveLength(1);
    expect(state.items[0].count).toBe(1);
  });

  it('比特币价格随年份变化', () => {
    const template = findItemTemplate(pack, 'bitcoin');
    expect(itemPrice(template, 0)).toBe(1000);
    expect(itemPrice(template, 2)).toBe(1800);
    expect(itemPrice(template, 6)).toBe(200);
    expect(itemPrice(template, 2)).not.toBe(itemPrice(template, 0));
  });

  it('卖出道具获得金币并减少数量', () => {
    let state = startGame(pack, { player: TEST_PLAYER, seed: 1 });
    applyEffects(state, [{ type: 'addItem', itemId: 'bitcoin', count: 2 }], pack);
    const result = sellItem(state, pack, 'bitcoin', 1);
    expect(result.ok).toBe(true);
    expect(result.state.assets.coins).toBe(1000); // 0 岁单价 1000
    expect(result.state.items[0].count).toBe(1);
    const all = sellItem(result.state, pack, 'bitcoin', 5);
    expect(all.state.assets.coins).toBe(2000);
    expect(all.state.items).toHaveLength(0);
  });

  it('万灵药不可卖出，比特币不可主动使用', () => {
    const state = startGame(pack, { player: TEST_PLAYER, seed: 1 });
    applyEffects(
      state,
      [
        { type: 'addItem', itemId: 'panacea', count: 1 },
        { type: 'addItem', itemId: 'bitcoin', count: 1 },
      ],
      pack,
    );
    expect(sellItem(state, pack, 'panacea').ok).toBe(false);
    expect(useItem(state, pack, 'bitcoin').ok).toBe(false);
  });

  it('万灵药被动：任何判定六维临时 +5', () => {
    const state = startGame(pack, { player: TEST_PLAYER, seed: 1 });
    state.stats.iq = 0;
    const option = {
      id: 'A',
      text: 'A',
      requirements: [{ target: 'stat:iq' as const, op: '>=' as const, value: 5 }],
      successEffects: [],
    };
    expect(judgeOption(state, option).success).toBe(false);

    applyEffects(state, [{ type: 'addItem', itemId: 'panacea', count: 1 }], pack);
    const bonus = collectJudgementBonus(state, pack);
    expect(bonus.iq).toBe(5);
    expect(judgeOption(state, option, { tempBonus: bonus }).success).toBe(true);
  });

  it('万灵药主动使用：治愈疾病、道具消失、被动失效', () => {
    const state = startGame(pack, { player: TEST_PLAYER, seed: 1 });
    applyEffects(
      state,
      [
        { type: 'addItem', itemId: 'panacea', count: 1 },
        { type: 'addDebuff', debuffId: 'cold' },
      ],
      pack,
    );
    expect(state.debuffs).toHaveLength(1);
    expect(collectJudgementBonus(state, pack).eq).toBe(5);

    const result = useItem(state, pack, 'panacea');
    expect(result.ok).toBe(true);
    expect(result.state.debuffs).toHaveLength(0);
    expect(result.state.items).toHaveLength(0);
    expect(collectJudgementBonus(result.state, pack).eq).toBe(0);
  });

  it('临时加成不写回状态，也不会触发六维边界结局', () => {
    const state = startGame(pack, { player: TEST_PLAYER, seed: 1 });
    state.stats.anxiety = 95;
    applyEffects(state, [{ type: 'addBond', bondId: 'child.boy' }], pack);
    state.bonds[0].active = true; // 羁绊要激活才有临时加成
    const bonus = collectJudgementBonus(state, pack);
    expect(bonus.anxiety).toBe(20);
    // 真实状态不变，仍远未到 100，不会触发结局
    expect(state.stats.anxiety).toBe(95);
    expect(state.ending).toBeNull();
    expect(getView(state, pack).judgementBonus.anxiety).toBe(20);
  });

  it('内容未配置的道具给出占位说明而不是崩溃', () => {
    const state = startGame(pack, { player: TEST_PLAYER, seed: 1 });
    state.items.push({ itemId: 'unknown.item', count: 1, acquiredAtAge: 0 });
    const view = getView(state, pack);
    expect(view.items[0].missing).toBe(true);
    expect(view.items[0].name).toBe('unknown.item');
  });
});

describe('12. 羁绊', () => {
  const pack = basePack();

  it('孩子命名 = 主角的姓 + 小 + 主角的名', () => {
    const state = startGame(pack, {
      player: { surname: '李', givenName: '四', fullName: '李四' },
      seed: 1,
    });
    applyEffects(state, [{ type: 'addBond', bondId: 'child.boy' }], pack);
    expect(state.bonds).toHaveLength(1);
    expect(state.bonds[0].name).toBe('李小四');
  });

  it('羁绊提升焦虑判定（临时 +20）—— 但要先手动激活', () => {
    const state = startGame(pack, { player: TEST_PLAYER, seed: 1 });
    applyEffects(state, [{ type: 'addBond', bondId: 'child.boy' }], pack);
    // 没激活：一点加成都不给
    expect(collectJudgementBonus(state, pack).anxiety).toBe(0);
    state.bonds[0].active = true;
    state.stats.anxiety = -10;
    const option = {
      id: 'A',
      text: 'A',
      requirements: [{ target: 'stat:anxiety' as const, op: '>=' as const, value: 5 }],
      successEffects: [],
    };
    const bonus = collectJudgementBonus(state, pack);
    const judgement = judgeOption(state, option, { tempBonus: bonus });
    expect(judgement.success).toBe(true);
    expect(judgement.checks[0].raw).toBe(-10);
    expect(judgement.checks[0].actual).toBe(10);
    expect(judgement.checks[0].tempBonus).toBe(20);
  });

  it('每个羁绊每年额外消耗金币', () => {
    const state = startGame(pack, { player: TEST_PLAYER, seed: 1 });
    applyEffects(state, [{ type: 'addBond', bondId: 'child.boy' }], pack);
    state.age = 10;
    state.stats.fq = 100;
    const result = settleYear(state);
    expect(result.coins).toBe(90); // 100 - 10 羁绊开销
    expect(result.lines.join()).toContain('羁绊开销');
    expect(getView(state, pack).bondUpkeep).toBe(10);
  });
});

describe('13. 选择未结算 / 回溯不会重复获得道具', () => {
  const pack = basePack();

  it('获得道具的效果在「进入下一年」才到账', () => {
    let state = startGame(pack, { player: TEST_PLAYER, seed: 20, difficulty: { cheatCards: 0, rewindCards: 3 } });
    state = injectEvent(state, eventWith([{ type: 'addItem', itemId: 'bitcoin', count: 3 }]));
    state = selectOption(state, pack, { optionId: 'A' });
    expect(state.items).toHaveLength(0); // 还没结算
    state = advanceYear(state, pack);
    expect(state.items[0].count).toBe(3);
  });

  it('选了又回溯：不结算、不留下道具，再选一次也只拿一份', () => {
    let state = startGame(pack, { player: TEST_PLAYER, seed: 21, difficulty: { cheatCards: 0, rewindCards: 3 } });
    state = injectEvent(state, eventWith([{ type: 'addItem', itemId: 'bitcoin', count: 3 }]));
    state = selectOption(state, pack, { optionId: 'A' });
    state = useRewind(state, pack);
    expect(state.age).toBe(0);
    expect(state.items).toHaveLength(0);
    expect(state.godCards.rewind).toBe(2);

    state = injectEvent(state, eventWith([{ type: 'addItem', itemId: 'bitcoin', count: 3 }]));
    state = selectOption(state, pack, { optionId: 'A' });
    state = advanceYear(state, pack);
    expect(state.items[0].count).toBe(3);
    expect(state.items).toHaveLength(1);
  });

  it('唯一道具不会因为反复选择而叠加', () => {
    let state = startGame(pack, { player: TEST_PLAYER, seed: 22, difficulty: { cheatCards: 0, rewindCards: 3 } });
    const event = eventWith([{ type: 'addItem', itemId: 'panacea', count: 1 }]);
    state = injectEvent(state, event);
    state = selectOption(state, pack, { optionId: 'A' });
    state = useRewind(state, pack);
    state = injectEvent(state, event);
    state = selectOption(state, pack, { optionId: 'A' });
    state = advanceYear(state, pack);
    expect(state.items).toHaveLength(1);
    expect(state.items[0].count).toBe(1);
  });
});
