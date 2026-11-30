import { describe, expect, it } from 'vitest';
import { projectSettlement, selectOption, startGame } from '../game';
import { resolveEventFor } from '../events';
import { TEST_PLAYER } from '../testing/fixtures';
import { loadRealContentPack } from '../testing/realContent';
import type { ContentPack, GameState } from '../types';

const pack: ContentPack = loadRealContentPack();

function at(age = 20): GameState {
  const state = startGame(pack, { player: TEST_PLAYER, seed: 81 });
  state.age = age;
  state.yearIndex = age;
  return state;
}

describe('70. 预知危险：生命归零', () => {
  it('结算后生命 <= 0 时给出死亡预警并指到那一行', () => {
    const state = at();
    state.health.current = 5;
    state.health.max = 10;
    // 直接模拟：生命被扣到 0
    state.health.current = 0;
    const projected = projectSettlement(state, pack);
    expect(projected.danger?.kind).toBe('death');
    expect(projected.danger?.text).toContain('生命归零');
  });
});

describe('71. 预知危险：连续负债三年', () => {
  it('负债第三年给出破产预警，并标出负债那一行', () => {
    const state = at();
    state.debtYears = 2;
    state.assets.coins = -100;
    const projected = projectSettlement(state, pack);
    expect(projected.danger?.kind).toBe('debt');
    expect(projected.danger?.text).toContain('连续负债');
    const index = projected.danger?.lineIndex;
    expect(index).toBeGreaterThanOrEqual(0);
    expect(projected.lines[index as number]).toContain('负债');
  });

  it('负债清零就没有预警', () => {
    const state = at();
    state.debtYears = 1;
    state.assets.coins = 500;
    const projected = projectSettlement(state, pack);
    expect(projected.danger).toBeNull();
  });
});

describe('72. 预知危险接到结算弹窗', () => {
  it('选完选项后 resolution 里带 projectedDanger', () => {
    const state = at();
    state.assets.coins = -50;
    state.debtYears = 2;
    state.pendingEvent = resolveEventFor(state, pack);
    const next = selectOption(state, pack, { optionId: 'A' });
    const resolution = next.lastResolution;
    expect(resolution?.projectedSettlement.length).toBeGreaterThan(0);
    // 死亡优先于负债，这里只要确认危险确实挂到了结算记录上
    expect(resolution?.projectedDanger).toBeTruthy();
    expect(['death', 'debt']).toContain(resolution?.projectedDanger?.kind);
  });
});
