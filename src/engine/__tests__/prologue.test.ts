import { describe, expect, it } from 'vitest';
import { advanceYear, getView, selectOption, startGame, useRewind } from '../game';
import { loadRealContentPack } from '../testing/realContent';
import { TEST_PLAYER } from '../testing/fixtures';

describe('序章流程（真实 content/ 配置）', () => {
  const pack = loadRealContentPack();
  const difficulty = { cheatCards: 0, rewindCards: 5 };

  const newGame = () => startGame(pack, { player: TEST_PLAYER, difficulty, seed: 12345 });

  it('0 岁固定开场：4 个选项、预知全开、本回合灵视临时 100', () => {
    const state = newGame();
    const view = getView(state, pack);
    expect(view.event?.id).toBe('prologue.worldline0');
    expect(view.event?.options).toHaveLength(4);
    expect(view.event?.options.map((o) => o.text)).toEqual([
      '流落街头的乞丐少女',
      '富甲一方的地主豪强',
      '平平无奇的家庭主妇',
      '量子力学的前沿学者',
    ]);
    expect(view.event?.options.map((o) => o.preview)).toEqual([
      '六维全部 -5，灵视 +25，获得羁绊 小青',
      '回溯',
      '回溯',
      '回溯',
    ]);
    expect(view.panel.spiritSight).toBe(0);
    expect(view.panel.spiritSightEffective).toBe(100);
    expect(view.panel.spiritSightTemporary).toBe(true);
    expect(view.panel.godCardsDisabled).toBe(false);
  });

  it('选择 B：扣回溯卡、禁用「进入下一年」，只能靠回溯推进', () => {
    let state = newGame();
    state = selectOption(state, pack, { optionId: 'B' });
    expect(state.lastResolution?.forcedRewind).toBe(true);
    expect(state.lastResolution?.advanceAllowed).toBe(false);
    expect(state.lastResolution?.resultText).toContain('回溯卡');
    expect(state.ending).toBeNull();
    expect(advanceYear(state, pack)).toBe(state);
    expect(getView(state, pack).cards.rewind.usable).toBe(true);
  });

  it('使用回溯卡进入世界线 1，D 选项变为结局', () => {
    let state = newGame();
    state = selectOption(state, pack, { optionId: 'B' });
    state = useRewind(state, pack);
    expect(state.age).toBe(0);
    expect(state.worldLineId).toBe(1);
    expect(state.godCards.rewind).toBe(4);
    expect(state.spiritSight).toBe(5);
    expect(state.pendingEvent?.eventId).toBe('prologue.worldline1');
    const d = state.pendingEvent?.event.options[3];
    expect(d?.text).toBe('道理我都懂，但为什么扣的是我的回溯卡？');
    expect(d?.previewText).toBe('结局');
  });

  it('世界线 1 再选 D：直接进入序章的「合上剧本」结局', () => {
    let state = newGame();
    state = selectOption(state, pack, { optionId: 'C' });
    state = useRewind(state, pack);
    state = selectOption(state, pack, { optionId: 'D' });
    expect(state.ending?.id).toBe('prologue_book_closed');
    expect(state.ending?.id).toBe('prologue_book_closed');
    expect(state.ending?.text.length).toBeGreaterThan(0);
    expect(state.lastResolution?.advanceAllowed).toBe(false);
  });

  it('结局文案下仍可用回溯卡返回上一年', () => {
    let state = newGame();
    state = selectOption(state, pack, { optionId: 'D' });
    state = useRewind(state, pack);
    state = selectOption(state, pack, { optionId: 'D' });
    expect(state.ending).toBeTruthy();
    expect(getView(state, pack).cards.rewind.usable).toBe(true);

    state = useRewind(state, pack);
    expect(state.ending).toBeNull();
    expect(state.age).toBe(0);
    expect(state.worldLineId).toBe(1);
  });

  it('选择 A：结果文案包含玩家姓名，随后进入 1 岁', () => {
    let state = newGame();
    state = selectOption(state, pack, { optionId: 'A' });
    expect(state.lastResolution?.resultText).toContain('张三');
    expect(state.lastResolution?.advanceAllowed).toBe(true);
    expect(state.stats.iq).toBe(0); // 选择阶段只判定

    state = advanceYear(state, pack);
    expect(state.age).toBe(1);
    expect(state.flags.origin).toBe('beggar');
    expect(state.stats.iq).toBe(-5);
    expect(state.spiritSight).toBe(25);
    expect(state.pendingEvent).toBeTruthy();
  });

  it('没有匹配事件时返回占位事件而不是编剧情', () => {
    const empty = { ...pack, events: [] };
    const state = startGame(empty, { player: TEST_PLAYER, difficulty, seed: 1 });
    const view = getView(state, empty);
    expect(view.event?.placeholder).toBe(true);
    expect(view.event?.text).toContain('内容未配置');
    expect(view.event?.options.every((o) => !o.selectable)).toBe(true);
  });

  it('回溯卡用尽后，B/C/D 不可选，只剩 A', () => {
    let state = newGame();
    let guard = 0;
    while (state.godCards.rewind > 0 && guard < 10) {
      state = selectOption(state, pack, { optionId: 'B' });
      state = useRewind(state, pack);
      guard += 1;
    }
    expect(state.godCards.rewind).toBe(0);
    expect(state.age).toBe(0);
    const view = getView(state, pack);
    expect(view.event?.options[0].selectable).toBe(true);
    expect(view.event?.options[1].selectable).toBe(false);
    expect(view.event?.options[1].reason).toContain('回溯卡不足');
  });
});
