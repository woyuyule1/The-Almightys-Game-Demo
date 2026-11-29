import { describe, expect, it } from 'vitest';
import { achievementPanel, checkAchievements } from '../achievements';
import { resolveEventFor } from '../events';
import { advanceYear, getView, selectOption, startGame, useRewind } from '../game';
import { TEST_PLAYER } from '../testing/fixtures';
import { loadRealContentPack } from '../testing/realContent';
import type { ContentPack, GameState } from '../types';

const pack: ContentPack = loadRealContentPack();

function at(age = 20): GameState {
  const state = startGame(pack, { player: TEST_PLAYER, seed: 71 });
  state.flags.origin = 'beggar';
  state.age = age;
  state.yearIndex = age;
  return state;
}

describe('49. 成就系统', () => {
  it('总数等于内容里的成就条数，初始全部未解锁且名字是问号', () => {
    const state = at();
    const panel = achievementPanel(state.achievements, pack);
    expect(panel.total).toBe(pack.achievements?.length);
    expect(panel.total).toBeGreaterThanOrEqual(5);
    expect(panel.unlocked).toBe(0);
    for (const item of panel.items) {
      expect(item.unlocked).toBe(false);
      expect(item.name).toBe('？？？');
      expect(item.description).toBe('？？？');
    }
  });

  it('四档品质都至少有一个成就', () => {
    const qualities = new Set((pack.achievements ?? []).map((def) => def.quality));
    for (const quality of ['crazy', 'rare', 'epic', 'legendary'] as const) {
      expect(qualities.has(quality)).toBe(true);
    }
  });

  it('第一次回溯解锁「两级反转」，再次回溯不重复', () => {
    let state = at();
    state.pendingEvent = resolveEventFor(state, pack);
    state = selectOption(state, pack, { optionId: 'A' });

    const rewound = useRewind(state, pack);
    expect(rewound.achievements).toContain('ach.reverse');

    const again = useRewind(rewound, pack);
    expect(again.achievements.filter((id) => id === 'ach.reverse')).toHaveLength(1);
  });

  it('达成癫狂结局解锁「不可名状」', () => {
    const state = at();
    state.ending = { id: 'delirium', kind: 'scripted', type: 'failure', title: '癫狂', text: '', missing: false, age: 20, worldLineId: 0 };
    const unlocked = checkAchievements(state, pack);
    expect(unlocked.map((def) => def.id)).toContain('ach.unnamable');
  });

  it('同时拥有小青与小丽解锁「你们都是我的翅膀」', () => {
    const state = at();
    const bond = (id: string) => ({
      uid: id,
      bondId: id,
      name: id,
      kind: 'companion' as const,
      description: '',
      upkeep: 0,
      bonuses: [],
      createdAtAge: 20,
      worldLineId: 0,
      active: false,
    });
    state.bonds.push(bond('bond.xiaoqing'));
    expect(checkAchievements(state, pack).map((d) => d.id)).not.toContain('ach.wings');

    state.bonds.push(bond('bond.xiaoli'));
    expect(checkAchievements(state, pack).map((d) => d.id)).toContain('ach.wings');
  });

  it('遇到 worldline99 的 8 岁事件解锁「千千万万次遇见」', () => {
    const state = at(8);
    state.worldLineId = 99;
    const instance = resolveEventFor(state, pack);
    expect(instance.eventId).toBe('worldline99.beggar.age8');
    state.pendingEvent = instance;
    expect(checkAchievements(state, pack).map((d) => d.id)).toContain('ach.meeting');
  });

  it('解锁后视图里能看到真名和描述', () => {
    const state = at();
    state.ending = { id: 'delirium', kind: 'scripted', type: 'failure', title: '', text: '', missing: false, age: 20, worldLineId: 0 };
    checkAchievements(state, pack);
    const view = getView(state, pack);
    const item = view.achievements.items.find((entry) => entry.id === 'ach.unnamable');
    expect(item?.unlocked).toBe(true);
    expect(item?.name).toBe('不可名状');
    expect(item?.description.length).toBeGreaterThan(0);
    expect(view.achievements.unlocked).toBe(1);
  });

  it('成就列表里的 id 与内容一一对应', () => {
    const state = at();
    const panel = achievementPanel(state.achievements, pack);
    expect(panel.items.map((item) => item.id)).toEqual((pack.achievements ?? []).map((def) => def.id));
  });
});
