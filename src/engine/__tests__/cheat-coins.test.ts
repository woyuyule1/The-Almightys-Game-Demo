import { describe, expect, it } from 'vitest';
import { getView, startGame } from '../game';
import { judgeOption } from '../requirements';
import { checkAchievements } from '../achievements';
import { TEST_PLAYER } from '../testing/fixtures';
import { loadRealContentPack } from '../testing/realContent';
import type { ContentPack, GameState } from '../types';

const pack: ContentPack = loadRealContentPack();
const shelf = pack.events.find((event) => event.id === 'common.merchant.shelf')!;

function at(coins: number): GameState {
  const state = startGame(pack, { player: TEST_PLAYER, seed: 88 });
  state.age = 40;
  state.yearIndex = 40;
  state.assets.coins = coins;
  state.pendingEvent = { eventId: shelf.id, event: shelf, age: 40, worldLineId: 0, placeholder: false, source: 'special' };
  return state;
}

describe('50. 作弊卡越不过金币门槛', () => {
  it('没钱时选项直接禁用，并显示金币不足', () => {
    const view = getView(at(30), pack);
    const option = view.event?.options.find((entry) => entry.id === 'A');
    expect(option?.selectable).toBe(false);
    expect(option?.reason).toContain('金币不足');
    expect(option?.reason).toContain('250');
  });

  it('装了作弊卡也还是禁用（作弊卡只跳判定）', () => {
    const view = getView(at(30), pack, { useCheat: true });
    const option = view.event?.options.find((entry) => entry.id === 'A');
    expect(option?.selectable).toBe(false);
    expect(option?.reason).toContain('金币不足');
  });

  it('judgeOption：useCheat 遇到金币不足返回失败', () => {
    const state = at(30);
    const judgement = judgeOption(state, shelf.options[0], { useCheat: true });
    expect(judgement.success).toBe(false);
    expect(judgement.usedCheat).toBe(false);
    expect(judgement.reason).toContain('金币不足');
  });

  it('钱够时正常买入，且作弊卡照旧能跳六维判定', () => {
    const view = getView(at(300), pack);
    const option = view.event?.options.find((entry) => entry.id === 'A');
    expect(option?.selectable).toBe(true);

    // 六维判定仍然可以被作弊卡跳过
    const statOption = {
      id: 'X',
      text: 'X',
      requirements: [{ target: 'stat:iq' as const, op: '>=' as const, value: 999 }],
      successEffects: [],
    };
    const state = at(300);
    expect(judgeOption(state, statOption, { useCheat: true }).success).toBe(true);
    expect(judgeOption(state, statOption).success).toBe(false);
  });
});

describe('51. 「say my name」成就', () => {
  it('第一次拿到《贩冰冰的自我修养》解锁', () => {
    const state = at(100);
    expect(checkAchievements(state, pack).map((def) => def.id)).not.toContain('ach.saymyname');

    state.items.push({ itemId: 'job_cook', count: 1, acquiredAtAge: 24 });
    expect(checkAchievements(state, pack).map((def) => def.id)).toContain('ach.saymyname');
  });

  it('道具名字就是《贩冰冰的自我修养》，成就是史诗', () => {
    const item = pack.items?.find((entry) => entry.id === 'job_cook');
    expect(item?.name).toBe('《贩冰冰的自我修养》');
    const def = (pack.achievements ?? []).find((entry) => entry.id === 'ach.saymyname');
    expect(def?.name).toBe('say my name');
    expect(def?.quality).toBe('epic');
    expect(def?.description.length).toBeGreaterThan(10);
  });
});
