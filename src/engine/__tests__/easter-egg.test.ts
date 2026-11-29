import { describe, expect, it } from 'vitest';
import {
  advanceYear,
  cheatCardStatus,
  displayWorldLineId,
  getView,
  knownOptionIds,
  rewindCardStatus,
  selectOption,
  startGame,
  useRewind,
} from '../game';
import { computeForesight } from '../foresight';
import { basePack, injectEvent, makeEvent, TEST_PLAYER } from '../testing/fixtures';
import type { ContentPack, GameEventDef, GameState } from '../types';

const EGG_LINE = 99;

/** 死局事件 + 彩蛋线替身事件 */
function eggPack(): { pack: ContentPack; deadEnd: GameEventDef } {
  const deadEnd = makeEvent({
    id: 'test.deadend',
    year: 0,
    title: '死局',
    text: '死局正文',
    options: [
      { id: 'A', text: 'A', successEffects: [], successText: 'A 的世界线 0 结果' },
      { id: 'B', text: 'B', successEffects: [], successText: 'B 的世界线 0 结果' },
      { id: 'C', text: 'C', successEffects: [], successText: 'C 的世界线 0 结果' },
      { id: 'D', text: 'D', successEffects: [{ type: 'addCoins', delta: 100 }], successText: 'D 的世界线 0 结果' },
    ],
    easterEgg: {
      worldLineId: EGG_LINE,
      returnWorldLineId: 0,
      exitOptionId: 'D',
      variantEventId: 'test.deadend.variant',
      sealFromYear: 8,
    },
  });

  const variant = makeEvent({
    id: 'test.deadend.variant',
    year: 0,
    title: '死局',
    text: '死局正文',
    worldLineConditions: { worldLineId: EGG_LINE },
    options: [
      { id: 'A', text: 'A', successEffects: [], successText: 'A 的彩蛋线结果：小青没有死' },
      { id: 'B', text: 'B', successEffects: [], successText: 'B 的彩蛋线结果：小青没有死' },
      { id: 'C', text: 'C', successEffects: [], successText: 'C 的彩蛋线结果：小青没有死' },
      { id: 'D', text: 'D', successEffects: [], successText: 'D 的彩蛋线结果' },
    ],
  });

  return { pack: basePack({ events: [deadEnd, variant] }), deadEnd };
}

/** injectEvent 不生成预知，这里补上，方便测封印前后的预知行为 */
function withForesight(state: GameState, pack: ContentPack): GameState {
  const next = structuredClone(state);
  if (next.pendingEvent) next.foresight = computeForesight(next, next.pendingEvent, pack);
  return next;
}

function startAt(age: number): GameState {
  const { pack } = eggPack();
  let state = startGame(pack, { player: TEST_PLAYER, seed: 95, difficulty: { cheatCards: 1, rewindCards: 5 } });
  state.age = age;
  state.yearIndex = age;
  state.spiritSightBase = 50;
  state.spiritSight = 50;
  state = injectEvent(state, eggPack().deadEnd);
  return withForesight(state, pack);
}

function start(): GameState {
  const { pack } = eggPack();
  let state = startGame(pack, { player: TEST_PLAYER, seed: 91, difficulty: { cheatCards: 0, rewindCards: 5 } });
  state = injectEvent(state, eggPack().deadEnd);
  return state;
}

/** 选一个选项然后回溯（模拟"点了选项看了结果后回溯"） */
function seeAndRewind(state: GameState, pack: ContentPack, optionId: string): GameState {
  const selected = selectOption(state, pack, { optionId });
  return useRewind(selected, pack);
}

describe('19. 死局彩蛋（选项全知后静默换线）', () => {
  it('只看过一部分选项时不会换线', () => {
    const { pack } = eggPack();
    let state = start();
    state = seeAndRewind(state, pack, 'A');
    expect(knownOptionIds(state, 'test.deadend').size).toBe(1);
    expect(state.worldLineId).toBe(0);
  });

  it('四个选项都看过（选过并回溯）之后，世界线静默变成 99，但界面仍显示 0', () => {
    const { pack } = eggPack();
    let state = start();
    for (const id of ['A', 'B', 'C']) state = seeAndRewind(state, pack, id);
    expect(state.worldLineId).toBe(0);

    // 第四个（D）看过之后触发
    state = seeAndRewind(state, pack, 'D');
    expect(state.worldLineId).toBe(EGG_LINE);
    expect(displayWorldLineId(state)).toBe(0);
    expect(getView(state, pack).worldLineId).toBe(0);
  });

  it('换线后事件与文案仍是世界线 0 那一份（不重新解析）', () => {
    const { pack } = eggPack();
    let state = start();
    for (const id of ['A', 'B', 'C', 'D']) state = seeAndRewind(state, pack, id);

    expect(state.worldLineId).toBe(EGG_LINE);
    expect(state.pendingEvent?.eventId).toBe('test.deadend');
    expect(state.pendingEvent?.event.options.map((o) => o.text)).toEqual(['A', 'B', 'C', 'D']);
    expect(state.pendingEvent?.event.text).toBe('死局正文');
  });

  it('在彩蛋线里选 D：退回世界线 0 并正常推进', () => {
    const { pack } = eggPack();
    let state = start();
    for (const id of ['A', 'B', 'C', 'D']) state = seeAndRewind(state, pack, id);
    expect(state.worldLineId).toBe(EGG_LINE);

    const chosen = selectOption(state, pack, { optionId: 'D' });
    expect(chosen.lastResolution?.resultText).toBe('D 的世界线 0 结果');
    expect(chosen.worldLineId).toBe(0);
    expect(chosen.lastResolution?.worldLineFrom).toBe(0);
    expect(chosen.lastResolution?.worldLineTo).toBe(0);

    const advanced = advanceYear(chosen, pack);
    expect(advanced.worldLineId).toBe(0);
    expect(advanced.assets.coins).toBe(100);
  });

  it('在彩蛋线里选 A/B/C：留在彩蛋线，用替身事件的文案结算', () => {
    const { pack } = eggPack();
    let state = start();
    for (const id of ['A', 'B', 'C', 'D']) state = seeAndRewind(state, pack, id);

    const chosen = selectOption(state, pack, { optionId: 'B' });
    expect(chosen.lastResolution?.resultText).toBe('B 的彩蛋线结果：小青没有死');
    expect(chosen.worldLineId).toBe(EGG_LINE);
    expect(displayWorldLineId(chosen)).toBe(0);
    // 结算弹窗和存档里都不能泄露 99
    expect(chosen.lastResolution?.worldLineId).toBe(0);
    expect(chosen.lastResolution?.worldLineTo).toBe(0);

    const advanced = advanceYear(chosen, pack);
    expect(advanced.worldLineId).toBe(EGG_LINE);
    expect(displayWorldLineId(advanced)).toBe(0);
  });

  it('灵视预知揭示全部选项也会触发（不必真的选一遍）', () => {
    const { pack } = eggPack();
    let state = startGame(pack, { player: TEST_PLAYER, seed: 92, difficulty: { cheatCards: 0, rewindCards: 5 } });
    // 100 灵视 = 全部预知
    state.spiritSightBase = 100;
    state.spiritSight = 100;
    state = injectEvent(state, eggPack().deadEnd);
    state = { ...state, foresight: { count: 4, source: 'spiritSight', entries: ['A', 'B', 'C', 'D'].map((optionId) => ({ optionId, summary: '' })) } };

    expect(knownOptionIds(state, 'test.deadend').size).toBe(4);
    // 随便选一个，选之前就应该已经在彩蛋线上
    const chosen = selectOption(state, pack, { optionId: 'A' });
    expect(chosen.worldLineId).toBe(EGG_LINE);
    expect(chosen.lastResolution?.resultText).toBe('A 的彩蛋线结果：小青没有死');
  });

  it('没配彩蛋的事件不会被影响', () => {
    const pack = basePack();
    let state = startGame(pack, { player: TEST_PLAYER, seed: 93 });
    state = injectEvent(state, makeEvent({ id: 'plain' }));
    state = selectOption(state, pack, { optionId: 'A' });
    expect(state.worldLineId).toBe(0);
    state = useRewind(state, pack);
    expect(state.worldLineId).toBe(0);
    expect(state.worldLines[String(EGG_LINE)]).toBeUndefined();
  });

  it('彩蛋线 7 岁不封印：灵视照常、预知照常、卡牌可用（不露馅）', () => {
    const { pack } = eggPack();
    let state = startAt(7);
    state = { ...state, knownOptions: { 'test.deadend': ['A', 'B', 'C', 'D'] } };

    const chosen = selectOption(state, pack, { optionId: 'A' });
    expect(chosen.worldLineId).toBe(EGG_LINE);

    const view = getView(chosen, pack);
    expect(view.panel.spiritSightHidden).toBe(false);
    expect(view.foresight.count).toBeGreaterThan(0);
    expect(cheatCardStatus(chosen).usable).toBe(true);
    expect(rewindCardStatus(chosen).usable).toBe(true);
  });

  it('彩蛋线 8 岁起封印：灵视隐藏、预知关闭、神权卡全部禁用', () => {
    const { pack } = eggPack();
    let state = startAt(7);
    state = { ...state, knownOptions: { 'test.deadend': ['A', 'B', 'C', 'D'] } };

    const chosen = selectOption(state, pack, { optionId: 'A' });
    expect(chosen.worldLineId).toBe(EGG_LINE);
    const advanced = advanceYear(chosen, pack);
    expect(advanced.age).toBe(8);
    expect(advanced.worldLineId).toBe(EGG_LINE);
    expect(displayWorldLineId(advanced)).toBe(0);

    const view = getView(advanced, pack);
    expect(view.panel.spiritSightHidden).toBe(true);
    expect(view.foresight.count).toBe(0);
    expect(view.cards.cheat.usable).toBe(false);
    expect(view.cards.rewind.usable).toBe(false);
    expect(cheatCardStatus(advanced).usable).toBe(false);
    expect(cheatCardStatus(advanced).reason).toContain('神权卡已失效');

    // 选完也不能回溯
    const selected = selectOption(advanced, pack, { optionId: 'A' });
    expect(rewindCardStatus(selected).usable).toBe(false);
    expect(useRewind(selected, pack)).toBe(selected);
  });

  it('普通世界线不受封印影响', () => {
    const { pack } = eggPack();
    let state = startGame(pack, { player: TEST_PLAYER, seed: 94 });
    state.age = 9;
    state.yearIndex = 9;
    state.spiritSightBase = 50;
    state.spiritSight = 50;
    state = injectEvent(state, makeEvent({ id: 'plain.9', year: 9 }));
    state = withForesight(state, pack);
    expect(getView(state, pack).panel.spiritSightHidden).toBe(false);
    expect(getView(state, pack).foresight.count).toBeGreaterThan(0);
  });

  it('历史记录里的世界线编号也是伪装后的 0', () => {
    const { pack } = eggPack();
    let state = start();
    for (const id of ['A', 'B', 'C', 'D']) state = seeAndRewind(state, pack, id);
    const chosen = selectOption(state, pack, { optionId: 'C' });
    const record = chosen.history[chosen.history.length - 1];
    expect(record.kind).toBe('choice');
    expect(record.worldLineId).toBe(0);
  });
});
