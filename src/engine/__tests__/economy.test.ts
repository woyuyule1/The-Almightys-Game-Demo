import { describe, expect, it } from 'vitest';
import { advanceYear, settleYear, startGame } from '../game';
import { basePack, TEST_PLAYER } from '../testing/fixtures';

describe('6. 金币与负债', () => {
  const pack = basePack();

  it('每年金币 += 财商（财商可为负）', () => {
    const state = startGame(pack, { player: TEST_PLAYER, seed: 1 });
    state.age = 10;
    state.stats.fq = 7;
    const result = settleYear(state);
    expect(result.coins).toBe(7);
    expect(state.assets.coins).toBe(7);

    state.stats.fq = -3;
    const second = settleYear(state);
    expect(second.coins).toBe(4);
  });

  it('18 岁起每年扣「年龄」数量的生活费', () => {
    const before = startGame(pack, { player: TEST_PLAYER, seed: 1 });
    before.age = 17;
    before.stats.fq = 0;
    settleYear(before);
    expect(before.assets.coins).toBe(0);

    const at18 = startGame(pack, { player: TEST_PLAYER, seed: 1 });
    at18.age = 18;
    at18.stats.fq = 20;
    settleYear(at18);
    expect(at18.assets.coins).toBe(2);
  });

  it('连续负债 3 年触发失败结局', () => {
    let state = startGame(pack, { player: TEST_PLAYER, seed: 1, difficulty: { cheatCards: 0, rewindCards: 0 } });
    state.stats.fq = -5;
    state = advanceYear(state, pack);
    expect(state.debtYears).toBe(1);
    state = advanceYear(state, pack);
    expect(state.debtYears).toBe(2);
    expect(state.ending).toBeNull();
    state = advanceYear(state, pack);
    expect(state.debtYears).toBe(3);
    expect(state.ending?.kind).toBe('debtPrison');
    expect(state.ending?.id).toBe('end_prison');
  });

  it('金币回到非负则 debtYears 归零', () => {
    let state = startGame(pack, { player: TEST_PLAYER, seed: 1, difficulty: { cheatCards: 0, rewindCards: 0 } });
    state.stats.fq = -5;
    state = advanceYear(state, pack);
    state = advanceYear(state, pack);
    expect(state.debtYears).toBe(2);
    state.assets.coins = 500;
    state = advanceYear(state, pack);
    expect(state.debtYears).toBe(0);
    expect(state.ending).toBeNull();
  });

  it('出生年不结算', () => {
    const state = startGame(pack, { player: TEST_PLAYER, seed: 1 });
    state.stats.fq = 100;
    expect(state.assets.coins).toBe(0);
    const next = advanceYear(state, pack);
    expect(next.assets.coins).toBe(100);
  });

  it('快照包含 debtYears 与 coins', () => {
    let state = startGame(pack, { player: TEST_PLAYER, seed: 1, difficulty: { cheatCards: 0, rewindCards: 0 } });
    state.stats.fq = -5;
    state = advanceYear(state, pack);
    const snapshot = state.worldLines['0'].snapshots['1'];
    expect(snapshot).toBeTruthy();
    expect(snapshot.state.debtYears).toBe(1);
    expect(snapshot.state.assets.coins).toBe(-5);
  });
});
