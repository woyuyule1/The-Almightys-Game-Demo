import { describe, expect, it } from 'vitest';
import { advanceYear, getView, selectOption, startGame } from '../game';
import { resolveEventFor } from '../events';
import { TEST_PLAYER } from '../testing/fixtures';
import { loadRealContentPack } from '../testing/realContent';
import type { ContentPack, GameState } from '../types';

const pack: ContentPack = loadRealContentPack();
const SHELF = 'common.merchant.shelf';
const LAST = 'common.merchant.last';

function at(age: number, worldLineId = 0): GameState {
  const state = startGame(pack, { player: TEST_PLAYER, seed: 41, worldLineId });
  state.age = age;
  state.yearIndex = age;
  return state;
}

function withRelics(state: GameState, ids: string[]): GameState {
  const next = structuredClone(state);
  for (const id of ids) next.items.push({ itemId: id, count: 1, acquiredAtAge: state.age });
  return next;
}

const ALL = ['panacea', 'corrupt_eye', 'god_killer'];

describe('34. 货架商人（40 岁起每 10 年）', () => {
  it('40 岁第一次出现', () => {
    expect(resolveEventFor(at(40), pack).eventId).toBe(SHELF);
  });

  it('只在 40 / 50 / 60…，39 岁和 41 岁不出现', () => {
    expect(resolveEventFor(at(39), pack).eventId).not.toBe(SHELF);
    expect(resolveEventFor(at(41), pack).eventId).not.toBe(SHELF);
    expect(resolveEventFor(at(50), pack).eventId).toBe(SHELF);
    expect(resolveEventFor(at(60), pack).eventId).toBe(SHELF);
  });

  it('三件都买齐之后不再出现（70 岁遇到不到）', () => {
    expect(resolveEventFor(withRelics(at(70), ALL), pack).eventId).not.toBe(SHELF);
  });

  it('只买了一件：还会来，但那一件显示「这个货架已经空了」且不可选', () => {
    const state = withRelics(at(50), ['panacea']);
    state.assets.coins = 300; // 有钱才买得起，否则会被金币门槛拦住
    state.pendingEvent = resolveEventFor(state, pack);
    expect(state.pendingEvent.eventId).toBe(SHELF);

    const options = getView(state, pack).event?.options ?? [];
    const a = options.find((o) => o.id === 'A');
    const b = options.find((o) => o.id === 'B');
    expect(a?.selectable).toBe(false);
    expect(a?.reason).toBe('这个货架已经空了');
    expect(b?.selectable).toBe(true);
  });

  it('买齐最后一件之后，下一个十年不再出现', () => {
    let state = withRelics(at(60), ['panacea', 'corrupt_eye']);
    state = structuredClone(state);
    state.assets.coins = 1200;
    state.pendingEvent = resolveEventFor(state, pack);
    const advanced = advanceYear(selectOption(state, pack, { optionId: 'C' }), pack);
    expect(advanced.items.some((item) => item.itemId === 'god_killer')).toBe(true);

    advanced.age = 70;
    advanced.yearIndex = 70;
    expect(resolveEventFor(advanced, pack).eventId).not.toBe(SHELF);
  });

  it('彩蛋线（99）遇不到商人', () => {
    expect(resolveEventFor(at(40, 99), pack).eventId).not.toBe(SHELF);
  });
});

describe('35. 三次都拒绝的彩蛋分支', () => {
  function declinedThree(): GameState {
    const state = at(40);
    state.flags['merchant.declined.10'] = true;
    state.flags['merchant.declined.20'] = true;
    state.flags['merchant.declined.30'] = true;
    return state;
  }

  it('四次都不买的人，40 岁遇到的是专属事件（盖过货架）', () => {
    expect(resolveEventFor(declinedThree(), pack).eventId).toBe(LAST);
  });

  it('只拒绝了两次：还是普通货架事件', () => {
    const state = at(40);
    state.flags['merchant.declined.10'] = true;
    state.flags['merchant.declined.20'] = true;
    expect(resolveEventFor(state, pack).eventId).toBe(SHELF);
  });

  it('彩蛋选 A/B：商人永久消失，并拿到流浪商人羁绊 + 三件神秘藏品', () => {
    for (const optionId of ['A', 'B']) {
      let state = declinedThree();
      state.pendingEvent = resolveEventFor(state, pack);
      const advanced = advanceYear(selectOption(state, pack, { optionId }), pack);
      expect(advanced.flags['merchant.gone']).toBe(true);
      expect(advanced.bonds.some((bond) => bond.bondId === 'bond.merchant')).toBe(true);
      for (const slot of [1, 2, 3]) {
        expect(advanced.items.some((item) => item.itemId === `mystery_relic_${slot}`)).toBe(true);
      }

      for (const age of [50, 60, 70]) {
        advanced.age = age;
        advanced.yearIndex = age;
        expect(resolveEventFor(advanced, pack).eventId, `${optionId} 选完后 ${age} 岁不该有商人`).not.toBe(
          SHELF,
        );
        expect(resolveEventFor(advanced, pack).eventId).not.toBe(LAST);
      }
    }
  });

  it('彩蛋选 C/D：直接进结局（具体哪个结局归内容作者），商人自然也不会再来', () => {
    for (const optionId of ['C', 'D']) {
      const state = declinedThree();
      state.pendingEvent = resolveEventFor(state, pack);
      const chosen = selectOption(state, pack, { optionId });
      expect(chosen.ending).toBeTruthy();
      expect(chosen.ending?.text.length).toBeGreaterThan(0);
    }
  });

  it('没触发彩蛋的人，买了东西之后照常有货架事件', () => {
    const state = at(50);
    state.flags['merchant.declined.10'] = true; // 只拒过一次
    expect(resolveEventFor(state, pack).eventId).toBe(SHELF);
  });
});
