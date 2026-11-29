import { describe, expect, it } from 'vitest';
import { resolveEventFor } from '../events';
import { getView, startGame } from '../game';
import { setEnding } from '../effects';
import { FOG_TEXT } from '../fog';
import { TEST_PLAYER } from '../testing/fixtures';
import { loadRealContentPack } from '../testing/realContent';
import type { ContentPack, GameState } from '../types';

const pack: ContentPack = loadRealContentPack();

function at(age: number): GameState {
  const state = startGame(pack, { player: TEST_PLAYER, seed: 44 });
  state.age = age;
  state.yearIndex = age;
  state.pendingEvent = resolveEventFor(state, pack);
  return state;
}

describe('43. 结局标题', () => {
  it('每个结局都有 title 字段（内容里先空着）', () => {
    for (const ending of pack.endings.endings) {
      expect(Object.prototype.hasOwnProperty.call(ending, 'title'), `${ending.id} 缺 title`).toBe(true);
    }
  });

  it('落结局时把标题带进状态', () => {
    const state = at(19);
    const ending = setEnding(state, pack.endings, 'scripted', 'easter_egg_ending');
    expect(ending.id).toBe('easter_egg_ending');
    expect(typeof ending.title).toBe('string');
    expect(getView(state, pack).ending?.title).toBe(ending.title);
  });

  it('标题会被带进结算页（作者填了就用，没填就只显示「结局」）', () => {
    const state = at(19);
    const ending = setEnding(state, pack.endings, 'scripted', 'easter_egg_ending');
    const def = pack.endings.endings.find((item) => item.id === 'easter_egg_ending');
    expect(ending.title).toBe(def?.title ?? '');
    expect(ending.title).not.toContain('easter_egg');
  });
});

describe('43b. 19 岁「潜心投入股市」选项', () => {
  const D = () => getView(at(19), pack).event?.options.find((option) => option.id === 'D');

  it('没碰过比特币：灰掉，并显示自定义文案', () => {
    const option = D();
    expect(option?.selectable).toBe(false);
    expect(option?.reason).toBe('股市风险太高，你还没有相关经验');
  });

  it('有比特币：可选', () => {
    const state = at(19);
    state.market.bitcoin = 3;
    state.pendingEvent = resolveEventFor(state, pack);
    const option = getView(state, pack).event?.options.find((o) => o.id === 'D');
    expect(option?.selectable).toBe(true);
  });

  it('灵视 -100（全被迷雾遮住）：D 仍然是灰的，但没有提示文案，文字换成迷雾', () => {
    const state = at(19);
    state.spiritSight = -100;
    state.spiritSightBase = -100;
    state.pendingEvent = resolveEventFor(state, pack);
    const option = getView(state, pack).event?.options.find((o) => o.id === 'D');
    expect(option?.masked).toBe(true);
    expect(option?.text).toBe(FOG_TEXT);
    expect(option?.selectable).toBe(false);
    expect(option?.reason).toBeUndefined();
    expect(option?.requirements).toHaveLength(0);
  });

  it('灵视 -25（只遮一个）：D 没被遮住就照常显示自定义文案', () => {
    const state = at(19);
    state.spiritSight = -25;
    state.spiritSightBase = -25;
    state.pendingEvent = resolveEventFor(state, pack);
    const options = getView(state, pack).event?.options ?? [];
    const d = options.find((option) => option.id === 'D');
    expect(options.filter((option) => option.masked)).toHaveLength(1);
    if (!d?.masked) {
      expect(d?.reason).toBe('股市风险太高，你还没有相关经验');
    } else {
      expect(d?.reason).toBeUndefined();
    }
  });
});
