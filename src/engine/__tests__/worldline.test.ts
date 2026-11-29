import { describe, expect, it } from 'vitest';
import { advanceYear, getView, selectOption, startGame, useRewind } from '../game';
import { basePack, genericEvent, injectEvent, makeEvent, TEST_PLAYER } from '../testing/fixtures';
import { loadRealContentPack } from '../testing/realContent';
import type { GameEventDef } from '../types';

function eventWithSwitch(targetWorldLine: number): GameEventDef {
  return makeEvent({
    id: `switch.to.${targetWorldLine}`,
    options: [
      {
        id: 'A',
        text: 'A',
        successEffects: [{ type: 'enterWorldLine', worldLineId: targetWorldLine }],
      },
      { id: 'B', text: 'B', successEffects: [] },
      { id: 'C', text: 'C', successEffects: [] },
      { id: 'D', text: 'D', successEffects: [] },
    ],
  });
}

function branchEvent(id: string, worldLineId: number, year = 1): GameEventDef {
  return makeEvent({
    id,
    year,
    priority: 10,
    worldLineConditions: { worldLineId },
    options: ['A', 'B', 'C', 'D'].map((letter) => ({ id: letter, text: letter, successEffects: [] })),
  });
}

describe('14. 选项直接切换世界线（不依赖回溯卡）', () => {
  it('选择带 enterWorldLine 的选项，进入下一年时切到目标世界线且不消耗回溯卡', () => {
    const pack = basePack();
    let state = startGame(pack, {
      player: TEST_PLAYER,
      seed: 31,
      difficulty: { cheatCards: 0, rewindCards: 3 },
    });
    state = injectEvent(state, eventWithSwitch(1));
    expect(state.worldLineId).toBe(0);

    state = selectOption(state, pack, { optionId: 'A' });
    expect(state.worldLineId).toBe(0); // 选择阶段只判定
    expect(state.lastResolution?.worldLineFrom).toBe(0);
    expect(state.lastResolution?.worldLineTo).toBe(1);
    // 世界线切换属于内部设定，不写进玩家可见的效果日志（弹窗用徽标提示）
    expect(state.lastResolution?.effectLog.join()).not.toContain('世界线');

    state = advanceYear(state, pack);
    expect(state.worldLineId).toBe(1);
    expect(state.godCards.rewind).toBe(3);
    expect(state.rewindCount).toBe(0);
  });

  it('新世界线继承分叉点之前的快照，旧世界线原样保留', () => {
    const pack = basePack();
    let state = startGame(pack, { player: TEST_PLAYER, seed: 32 });
    state = selectOption(state, pack, { optionId: 'A' });
    state = advanceYear(state, pack);
    state = selectOption(state, pack, { optionId: 'A' });
    state = advanceYear(state, pack); // 2 岁
    const oldSnapshots = Object.keys(state.worldLines['0'].snapshots).sort();

    state = injectEvent(state, eventWithSwitch(2));
    state = selectOption(state, pack, { optionId: 'A' });
    state = advanceYear(state, pack); // 进入 3 岁并切到世界线 2

    expect(state.worldLineId).toBe(2);
    expect(state.worldLines['2'].parentWorldLineId).toBe(0);
    // 新线继承分叉点之前的全部快照，并继续往下写
    for (const year of oldSnapshots) {
      expect(state.worldLines['2'].snapshots[year]).toBeTruthy();
    }
    expect(Object.keys(state.worldLines['0'].snapshots).sort()).toEqual(oldSnapshots);
  });

  it('切换后进入下一年，事件按新世界线解析', () => {
    const packWithBranch = basePack({
      events: [genericEvent(), branchEvent('branch.wl1', 1)],
    });
    let state = startGame(packWithBranch, { player: TEST_PLAYER, seed: 33 });
    state = injectEvent(state, eventWithSwitch(1));
    state = selectOption(state, packWithBranch, { optionId: 'A' });
    state = advanceYear(state, packWithBranch);

    expect(state.age).toBe(1);
    expect(state.pendingEvent?.eventId).toBe('branch.wl1');
    expect(state.pendingEvent?.worldLineId).toBe(1);

    // 对照：不切换时走通用池
    const plain = advanceYear(startGame(packWithBranch, { player: TEST_PLAYER, seed: 33 }), packWithBranch);
    expect(plain.pendingEvent?.eventId).toBe('test.generic');
  });

  it('切到新世界线后回溯：年份不变、世界线保持，事件仍是这条线的', () => {
    const packWithBranch = basePack({
      events: [genericEvent(), branchEvent('branch.wl1', 1)],
    });
    let state = startGame(packWithBranch, {
      player: TEST_PLAYER,
      seed: 34,
      difficulty: { cheatCards: 0, rewindCards: 2 },
    });
    state = injectEvent(state, eventWithSwitch(1));
    state = selectOption(state, packWithBranch, { optionId: 'A' });
    state = advanceYear(state, packWithBranch);
    expect(state.worldLineId).toBe(1);
    expect(state.pendingEvent?.eventId).toBe('branch.wl1');

    state = selectOption(state, packWithBranch, { optionId: 'A' });
    state = useRewind(state, packWithBranch);
    expect(state.age).toBe(1);
    expect(state.worldLineId).toBe(1);
    expect(state.pendingEvent?.eventId).toBe('branch.wl1');
  });

  it('目标世界线与当前相同时不产生副作用', () => {
    const pack = basePack();
    let state = startGame(pack, { player: TEST_PLAYER, seed: 35 });
    state = injectEvent(state, eventWithSwitch(0));
    state = selectOption(state, pack, { optionId: 'A' });
    state = advanceYear(state, pack);
    expect(state.worldLineId).toBe(0);
    expect(state.lastResolution).toBeNull();
  });
});

describe('15. 序章：选 A 收束回世界线 0（真实 content）', () => {
  const pack = loadRealContentPack();
  const difficulty = { cheatCards: 0, rewindCards: 5 };

  it('世界线 1 选 A：不花回溯卡就回到世界线 0，1 岁事件正常加载', () => {
    let state = startGame(pack, { player: TEST_PLAYER, difficulty, seed: 777 });
    state = selectOption(state, pack, { optionId: 'B' });
    state = useRewind(state, pack);
    expect(state.worldLineId).toBe(1);
    expect(state.godCards.rewind).toBe(4);

    state = selectOption(state, pack, { optionId: 'A' });
    expect(state.lastResolution?.advanceAllowed).toBe(true);
    expect(state.lastResolution?.worldLineTo).toBe(0);

    state = advanceYear(state, pack);
    expect(state.worldLineId).toBe(0); // 收束回 0
    expect(state.godCards.rewind).toBe(4); // 收束不花卡
    expect(state.age).toBe(1);
    expect(state.pendingEvent?.placeholder).toBe(false);
    expect(state.pendingEvent?.eventId).toBe('beggar.age1');
    expect(getView(state, pack).worldLineId).toBe(0);
  });

  it('世界线 0 直接选 A 也能进入 1 岁事件', () => {
    let state = startGame(pack, { player: TEST_PLAYER, difficulty, seed: 778 });
    state = selectOption(state, pack, { optionId: 'A' });
    state = advanceYear(state, pack);
    expect(state.worldLineId).toBe(0);
    expect(state.pendingEvent?.eventId).toBe('beggar.age1');
  });
});
