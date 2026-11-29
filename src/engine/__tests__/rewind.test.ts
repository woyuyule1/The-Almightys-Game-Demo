import { describe, expect, it } from 'vitest';
import { advanceYear, rewindCardStatus, selectOption, startGame, useRewind } from '../game';
import { basePack, injectEvent, makeEvent, TEST_PLAYER } from '../testing/fixtures';

function fourOptions(extra: Record<string, unknown> = {}) {
  return [
    { id: 'A', text: 'A', successEffects: [], ...extra },
    { id: 'B', text: 'B', successEffects: [] },
    { id: 'C', text: 'C', successEffects: [] },
    { id: 'D', text: 'D', successEffects: [] },
  ];
}

describe('7. 回溯卡（只撤销本年的选择，不回滚数值）', () => {
  const pack = basePack();

  function playToAge1() {
    let state = startGame(pack, {
      player: TEST_PLAYER,
      seed: 11,
      difficulty: { cheatCards: 0, rewindCards: 5 },
    });
    state = selectOption(state, pack, { optionId: 'A' });
    state = advanceYear(state, pack);
    state = selectOption(state, pack, { optionId: 'B' });
    return state;
  }

  it('回溯后仍在同一年，选项原样保留，卡片 -1、回溯次数 +1、灵视 +5', () => {
    const state = playToAge1();
    const eventId = state.pendingEvent?.eventId;
    const rewound = useRewind(state, pack);

    expect(rewound.age).toBe(state.age);
    expect(rewound.yearIndex).toBe(state.yearIndex);
    expect(rewound.pendingEvent?.eventId).toBe(eventId);
    expect(rewound.pendingEvent?.event.options.map((o) => o.id)).toEqual(['A', 'B', 'C', 'D']);
    expect(rewound.godCards.rewind).toBe(4);
    expect(rewound.rewindCount).toBe(1);
    expect(rewound.spiritSight).toBe(5);
    expect(rewound.spiritSightBase).toBe(0);
    expect(rewound.lastResolution).toBeNull();
    expect(rewound.pendingChoice).toBeNull();
  });

  it('可以连续回溯（不再锁同一年），每次 1 张、灵视 +5', () => {
    let state = playToAge1();
    state = useRewind(state, pack);
    state = selectOption(state, pack, { optionId: 'A' });
    expect(rewindCardStatus(state).usable).toBe(true);

    state = useRewind(state, pack);
    expect(state.rewindCount).toBe(2);
    expect(state.spiritSight).toBe(10);
    expect(state.godCards.rewind).toBe(3);
    expect(state.age).toBe(1);
  });

  it('没有结算结果时不能回溯（只能在弹窗里用）', () => {
    const state = startGame(pack, { player: TEST_PLAYER, seed: 11 });
    expect(rewindCardStatus(state).usable).toBe(false);
    expect(rewindCardStatus(state).reason).toContain('选择选项后');
  });

  it('剧本结局只留下「代价」，不会把 setHealth 0 写进存档（否则回溯死亡选项后必死）', () => {
    let state = startGame(pack, { player: TEST_PLAYER, seed: 13, difficulty: { cheatCards: 0, rewindCards: 3 } });
    const deathEvent = makeEvent({
      options: [
        { id: 'A', text: 'A', successEffects: [] },
        {
          id: 'B',
          text: 'B',
          successEffects: [
            { type: 'setHealth', value: 0 },
            { type: 'triggerEnding', endingId: 'health_zero' },
          ],
        },
        { id: 'C', text: 'C', successEffects: [] },
        { id: 'D', text: 'D', successEffects: [] },
      ],
    });
    state = injectEvent(state, deathEvent);
    const hpBefore = state.health.current;

    const died = selectOption(state, pack, { optionId: 'B' });
    expect(died.ending?.id).toBe('health_zero');

    const rewound = useRewind(died, pack);
    expect(rewound.ending).toBeNull();
    expect(rewound.health.current).toBe(hpBefore);
    expect(rewound.godCards.rewind).toBe(2);
    expect(rewound.spiritSight).toBe(5);
  });

  it('回溯不会撤销已经结算过的数值', () => {
    let state = startGame(pack, {
      player: TEST_PLAYER,
      seed: 12,
      difficulty: { cheatCards: 0, rewindCards: 3 },
    });
    state = injectEvent(
      state,
      makeEvent({ options: fourOptions({ successEffects: [{ type: 'addCoins', delta: 500 }] }) }),
    );
    state = selectOption(state, pack, { optionId: 'A' });
    expect(state.assets.coins).toBe(0); // 未结算
    state = advanceYear(state, pack);
    expect(state.assets.coins).toBe(500); // 进入下一年才到账

    state = selectOption(state, pack, { optionId: 'A' });
    const rewound = useRewind(state, pack);
    expect(rewound.assets.coins).toBe(500); // 回溯只撤销选择
    expect(rewound.age).toBe(state.age);
  });

  it('带 rewindTargetWorldLineId 的选项：回溯后切到目标世界线并重解析本年事件', () => {
    let state = startGame(pack, {
      player: TEST_PLAYER,
      seed: 13,
      difficulty: { cheatCards: 0, rewindCards: 3 },
    });
    state = injectEvent(
      state,
      makeEvent({
        id: 'wl.source',
        options: fourOptions({ rewindTargetWorldLineId: 2 }),
      }),
    );
    state = selectOption(state, pack, { optionId: 'A' });
    expect(state.lastResolution?.rewindTargetWorldLineId).toBe(2);

    const rewound = useRewind(state, pack);
    expect(rewound.worldLineId).toBe(2);
    expect(rewound.age).toBe(0); // 年份不变
    expect(rewound.pendingEvent).toBeTruthy();
  });

  it('切世界线时旧世界线快照保留', () => {
    let state = startGame(pack, {
      player: TEST_PLAYER,
      seed: 14,
      difficulty: { cheatCards: 0, rewindCards: 3 },
    });
    state = selectOption(state, pack, { optionId: 'A' });
    state = advanceYear(state, pack);
    state = injectEvent(state, makeEvent({ options: fourOptions({ rewindTargetWorldLineId: 3 }) }));
    state = selectOption(state, pack, { optionId: 'A' });

    const before = JSON.stringify(state.worldLines['0'].snapshots);
    const rewound = useRewind(state, pack);
    expect(rewound.worldLineId).toBe(3);
    expect(JSON.stringify(rewound.worldLines['0'].snapshots)).toBe(before);
    expect(rewound.worldLines['3']).toBeTruthy();
  });

  it('灵视始终是「基数 + 5 × 回溯次数」', () => {
    let state = startGame(pack, {
      player: TEST_PLAYER,
      seed: 15,
      difficulty: { cheatCards: 0, rewindCards: 5 },
    });
    state.spiritSightBase = 30;
    state.spiritSight = 30;
    state = selectOption(state, pack, { optionId: 'A' });
    state = useRewind(state, pack);
    expect(state.rewindCount).toBe(1);
    expect(state.spiritSight).toBe(35);
    state = selectOption(state, pack, { optionId: 'B' });
    state = useRewind(state, pack);
    expect(state.rewindCount).toBe(2);
    expect(state.spiritSight).toBe(40);
  });
});
