import { describe, expect, it } from 'vitest';
import { toggleBondActive } from '../bondActions';
import { advanceYear, getView, rewindCardStatus, selectOption, startGame, useRewind } from '../game';
import { useItem } from '../itemActions';
import { loadRealContentPack } from '../testing/realContent';
import type { ContentPack, GameState } from '../types';

const pack: ContentPack = loadRealContentPack();

function startTutorial(): GameState {
  return startGame(pack, {
    player: { surname: '实', givenName: '习生', fullName: '实习生' },
    difficulty: { cheatCards: 1, rewindCards: 1 },
    seed: 20260101,
    worldLineId: -1,
  });
}

/** 推进到某一关（第 0/1 关随便选都能过） */
function playTo(age: number): GameState {
  let state = startTutorial();
  for (let i = 0; i < age; i += 1) {
    state = selectOption(state, pack, { optionId: 'B' });
    state = advanceYear(state, pack);
  }
  return state;
}

/** 用作弊卡通过第三关 */
function passGate(state: GameState): GameState {
  const chosen = selectOption(state, pack, { optionId: 'A', useCheat: true });
  expect(chosen.lastResolution?.success).toBe(true);
  return advanceYear(chosen, pack);
}

describe('20. 试玩教学关（世界线 -1）', () => {
  it('从世界线 -1 开始，第一关是 tutorial.age0', () => {
    const state = startTutorial();
    expect(state.worldLineId).toBe(-1);
    expect(state.pendingEvent?.eventId).toBe('tutorial.age0');
    expect(getView(state, pack).worldLineId).toBe(-1);
  });

  it('第二关公开四个结果（演示预知），并发放羁绊[上帝]', () => {
    const state = playTo(1);
    expect(state.pendingEvent?.event.previewAll).toBe(true);
    expect(state.foresight?.count).toBe(4);
    expect(state.pendingEvent?.eventId).toBe('tutorial.age1');

    const after = advanceYear(selectOption(state, pack, { optionId: 'B' }), pack);
    expect(after.bonds.some((bond) => bond.bondId === 'god')).toBe(true);
  });

  it('第三关四个门槛都够不到：不作弊必定失败，直接进「教学事故」', () => {
    const state = playTo(2);
    expect(state.pendingEvent?.eventId).toBe('tutorial.age2');
    const chosen = selectOption(state, pack, { optionId: 'A' });
    expect(chosen.lastResolution?.success).toBe(false);
    expect(chosen.ending?.id).toBe('tutorial_incident');
    // 失败补偿：+1 回溯卡、-5 灵视（第二关发了 15，所以剩 10）
    expect(chosen.godCards.rewind).toBe(2);
    expect(chosen.spiritSight).toBe(10);
  });

  it('「教学事故」之后可以回溯重来，并改用作弊卡过关', () => {
    let state = playTo(2);
    state = selectOption(state, pack, { optionId: 'A' });
    expect(state.ending?.id).toBe('tutorial_incident');
    expect(rewindCardStatus(state).usable).toBe(true);

    state = useRewind(state, pack);
    expect(state.ending).toBeNull();
    expect(state.godCards.rewind).toBe(1);
    expect(state.pendingEvent?.eventId).toBe('tutorial.age2');

    const passed = selectOption(state, pack, { optionId: 'A', useCheat: true });
    expect(passed.lastResolution?.success).toBe(true);
    expect(passed.lastResolution?.usedCheat).toBe(true);
  });

  it('激活羁绊[上帝]也能跳过第三关（不扣幸运）', () => {
    let state = playTo(2);
    const bond = state.bonds.find((b) => b.bondId === 'god');
    expect(bond).toBeTruthy();

    const toggled = toggleBondActive(state, bond!.uid);
    expect(toggled.ok).toBe(true);
    state = toggled.state;
    expect(state.bonds[0].active).toBe(true);

    const chosen = selectOption(state, pack, { optionId: 'A' });
    expect(chosen.lastResolution?.success).toBe(true);
    expect(chosen.lastResolution?.usedCheat).toBe(false);
    expect(chosen.lastResolution?.luckSpent).toBe(0);
    expect(chosen.luck).toBe(0);
  });

  it('通过第三关后：拿到万灵药，并患上[虚无]（每年 -20 生命上限）', () => {
    let state = playTo(2);
    state = passGate(state);
    expect(state.age).toBe(3);
    expect(state.pendingEvent?.eventId).toBe('tutorial.age3');
    expect(state.items.some((item) => item.itemId === 'panacea')).toBe(true);
    const view = getView(state, pack);
    expect(view.debuffs[0].name).toBe('虚无');
    expect(view.debuffs[0].maxHealthDrainPerYear).toBe(-20);
  });

  it('不处理虚无直接进下一年：生命上限归零，本局结束', () => {
    let state = playTo(2);
    state = passGate(state);
    state = selectOption(state, pack, { optionId: 'A' });
    const advanced = advanceYear(state, pack);
    expect(advanced.health.max).toBe(0);
    expect(advanced.ending?.kind).toBe('healthZero');
    expect(advanced.ending?.text).toBe('你的生命走到了尽头');
  });

  it('用万灵药清掉虚无后可以安全推进到最后一关', () => {
    let state = playTo(2);
    state = passGate(state);
    expect(state.debuffs).toHaveLength(1);

    const used = useItem(state, pack, 'panacea');
    expect(used.ok).toBe(true);
    expect(used.state.debuffs).toHaveLength(0);
    state = used.state;

    state = selectOption(state, pack, { optionId: 'C' });
    state = advanceYear(state, pack);
    expect(state.age).toBe(4);
    expect(state.pendingEvent?.eventId).toBe('tutorial.age4');
    expect(state.health.max).toBe(10);
  });

  it('最后一关的四个选项都固定通往结局「完成教程」', () => {
    for (const optionId of ['A', 'B', 'C', 'D']) {
      let state = playTo(2);
      state = passGate(state);
      state = useItem(state, pack, 'panacea').state;
      state = selectOption(state, pack, { optionId: 'C' });
      state = advanceYear(state, pack);
      expect(state.pendingEvent?.eventId).toBe('tutorial.age4');

      state = selectOption(state, pack, { optionId });
      expect(state.ending?.id).toBe('tutorial_clear');
      expect(state.ending?.missing).toBe(false);
      expect(state.lastResolution?.advanceAllowed).toBe(false);
    }
  });
});
