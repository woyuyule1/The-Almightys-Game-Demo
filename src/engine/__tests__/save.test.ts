import { describe, expect, it } from 'vitest';
import { advanceYear, getView, selectOption, startGame, useRewind } from '../game';
import { SAVE_VERSION, deserializeSave, readSaveSummary, serializeSave, validateSaveShape } from '../save';
import { basePack, TEST_PLAYER } from '../testing/fixtures';

describe('9. 存档与恢复', () => {
  const pack = basePack();

  function play() {
    let state = startGame(pack, {
      player: TEST_PLAYER,
      seed: 2024,
      difficulty: { cheatCards: 1, rewindCards: 2 },
    });
    state = selectOption(state, pack, { optionId: 'A' });
    state = advanceYear(state, pack);
    state = selectOption(state, pack, { optionId: 'C' });
    return state;
  }

  it('序列化 -> 反序列化后状态完全一致', () => {
    const state = play();
    const json = serializeSave(state, '2026-01-01T00:00:00.000Z');
    const result = deserializeSave(json);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(JSON.stringify(result.state)).toBe(JSON.stringify(state));
    expect(result.savedAt).toBe('2026-01-01T00:00:00.000Z');
  });

  it('恢复后继续游戏，结果与原路径一致', () => {
    const state = play();
    const restored = deserializeSave(serializeSave(state));
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;

    const a = advanceYear(selectOption(state, pack, { optionId: 'B' }), pack);
    const b = advanceYear(selectOption(restored.state, pack, { optionId: 'B' }), pack);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(getView(a, pack).event?.id).toBe(getView(b, pack).event?.id);
  });

  it('恢复后回溯行为一致', () => {
    const state = play();
    const restored = deserializeSave(serializeSave(state));
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;

    const a = useRewind(state, pack);
    const b = useRewind(restored.state, pack);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('损坏或版本不符的存档会被拒绝', () => {
    expect(deserializeSave('not json').ok).toBe(false);
    expect(deserializeSave(JSON.stringify({ version: SAVE_VERSION })).ok).toBe(false);
    const tooNew = { version: SAVE_VERSION + 1, game: {} };
    expect(validateSaveShape(tooNew).some((e) => e.includes('版本'))).toBe(true);
  });

  it('存档摘要用于主菜单的「继续游戏」', () => {
    const state = play();
    const summary = readSaveSummary(serializeSave(state));
    expect(summary).toBeTruthy();
    expect(summary?.fullName).toBe('张三');
    expect(summary?.age).toBe(1);
    expect(readSaveSummary(null)).toBeNull();
  });
});
