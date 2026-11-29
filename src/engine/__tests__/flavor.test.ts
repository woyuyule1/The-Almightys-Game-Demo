import { describe, expect, it } from 'vitest';
import { resolveEventFor } from '../events';
import { getView, settleYear, startGame } from '../game';
import { TEST_PLAYER } from '../testing/fixtures';
import { loadRealContentPack } from '../testing/realContent';
import type { ContentPack, Effect, GameState } from '../types';

const pack: ContentPack = loadRealContentPack();
// 30 岁被作者改成了彩蛋线的收尾（四个选项都直接进 easter_egg_ending），单独验
const AGES = [12, 15, 18, 20, 25, 30];
const STORY_AGES = [12, 15, 18, 20, 25];
// 作者把风味剧情并进了世界线 99 的 age15/20/25/30
const IDS = AGES.map((age) => `worldline99.beggar.age${age}`);

function at(age: number, worldLineId: number): GameState {
  const state = startGame(pack, { player: TEST_PLAYER, seed: 77, worldLineId });
  state.age = age;
  state.yearIndex = age;
  return state;
}

/** 彩蛋线风味事件不涉及金币，只按六维/生命计分 */
function score(effects: Effect[]): number {
  let total = 0;
  for (const effect of effects) {
    if (effect.type === 'addHealth') total += effect.delta;
    else if (effect.type === 'addStat') {
      if (effect.key === 'anxiety') total -= effect.delta * 0.5;
      else if (effect.key === 'fq') total += effect.delta * 4;
      else total += effect.delta;
    }
  }
  return total;
}

describe('40. 彩蛋线风味剧情（15 / 20 / 25 / 30 岁）', () => {
  it('六个年份在彩蛋线都能抽到专属剧情', () => {
    for (const [i, age] of AGES.entries()) {
      expect(resolveEventFor(at(age, 99), pack).eventId, `${age} 岁`).toBe(IDS[i]);
    }
  });

  it('不会串到其它世界线', () => {
    for (const age of AGES) {
      const id = resolveEventFor(at(age, 0), pack).eventId;
      expect(IDS).not.toContain(id);
    }
  });

  it('每个选项收益一致且为正（12/15/18/20/25 岁）', () => {
    for (const id of IDS.filter((_, i) => STORY_AGES.includes(AGES[i]))) {
      const event = pack.events.find((e) => e.id === id)!;
      const scores = event.options.map((option) => score(option.successEffects ?? []));
      expect(new Set(scores).size, `${id} 四个选项收益不一致：${scores.join('/')}`).toBe(1);
      expect(scores[0]).toBeGreaterThan(0);
      expect(scores[0]).toBe(event._meta?.totalGain);
    }
  });

  it('只改六维/生命（30 岁是收尾，允许 triggerEnding），不碰金币、羁绊、flag', () => {
    for (const id of IDS) {
      const event = pack.events.find((e) => e.id === id)!;
      for (const option of event.options) {
        for (const effect of option.successEffects ?? []) {
          expect(['addStat', 'addHealth', 'triggerEnding']).toContain(effect.type);
        }
      }
    }
  });

  it('30 岁生日是彩蛋线的收尾：四个选项都进 easter_egg_ending', () => {
    const event = pack.events.find((e) => e.id === 'worldline99.beggar.age30')!;
    for (const option of event.options) {
      const ending = (option.successEffects ?? []).find((effect) => effect.type === 'triggerEnding');
      expect(ending).toBeTruthy();
      expect((ending as { endingId: string }).endingId).toBe('easter_egg_ending');
    }
  });

  it('跑一年能正常结算（不卡进度）', () => {
    const state = at(15, 99);
    state.pendingEvent = resolveEventFor(state, pack);
    const chosen = getView(state, pack);
    expect(chosen.event?.options.every((option) => option.selectable)).toBe(true);
    const settled = settleYear(structuredClone(state), pack);
    expect(settled.lines.length).toBeGreaterThan(0);
  });
});
