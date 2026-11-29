import { describe, expect, it } from 'vitest';
import { judgeOption } from '../requirements';
import { advanceYear, selectOption, startGame } from '../game';
import { basePack, injectEvent, makeEvent, optionOf, TEST_PLAYER } from '../testing/fixtures';
import { applyEffects } from '../effects';

describe('3. 六维边界 / 生命归零的强制结局', () => {
  const pack = basePack();

  it('六维达到 100 立即触发强制结局', () => {
    let state = startGame(pack, { player: TEST_PLAYER, seed: 1 });
    state = injectEvent(
      state,
      makeEvent({
        options: [
          { id: 'A', text: 'A', successEffects: [{ type: 'addStat', key: 'iq', delta: 120 }] },
          { id: 'B', text: 'B', successEffects: [] },
          { id: 'C', text: 'C', successEffects: [] },
          { id: 'D', text: 'D', successEffects: [] },
        ],
      }),
    );
    state = selectOption(state, pack, { optionId: 'A' });
    // 选择只做判定：数值要等「进入下一年」才写入
    expect(state.stats.iq).toBe(0);
    expect(state.lastResolution?.effectLog.join()).toContain('智商');
    state = advanceYear(state, pack);
    expect(state.stats.iq).toBe(100);
    expect(state.ending?.kind).toBe('statMax');
    expect(state.ending?.id).toBe('end_stat_max');
    expect(state.ending?.text).toBe('六维到顶');
  });

  it('六维达到 -100 立即触发强制结局', () => {
    let state = startGame(pack, { player: TEST_PLAYER, seed: 1 });
    state = injectEvent(
      state,
      makeEvent({
        options: [
          { id: 'A', text: 'A', successEffects: [{ type: 'addStat', key: 'anxiety', delta: -300 }] },
          { id: 'B', text: 'B', successEffects: [] },
          { id: 'C', text: 'C', successEffects: [] },
          { id: 'D', text: 'D', successEffects: [] },
        ],
      }),
    );
    state = selectOption(state, pack, { optionId: 'A' });
    state = advanceYear(state, pack);
    expect(state.stats.anxiety).toBe(-100);
    expect(state.ending?.kind).toBe('statMin');
    expect(state.ending?.id).toBe('end_stat_min');
  });

  it('生命归零 -> 失败结局', () => {
    let state = startGame(pack, { player: TEST_PLAYER, seed: 1 });
    state = injectEvent(
      state,
      makeEvent({
        options: [
          { id: 'A', text: 'A', successEffects: [{ type: 'addHealth', delta: -5 }] },
          { id: 'B', text: 'B', successEffects: [] },
          { id: 'C', text: 'C', successEffects: [] },
          { id: 'D', text: 'D', successEffects: [] },
        ],
      }),
    );
    state = selectOption(state, pack, { optionId: 'A' });
    state = advanceYear(state, pack);
    expect(state.health.current).toBe(0);
    expect(state.ending?.kind).toBe('healthZero');
    expect(state.ending?.id).toBe('end_death');
  });

  it('结局后禁止继续选择 / 进入下一年', () => {
    let state = startGame(pack, { player: TEST_PLAYER, seed: 1 });
    state = injectEvent(
      state,
      makeEvent({
        options: [
          { id: 'A', text: 'A', successEffects: [{ type: 'triggerEnding', endingId: 'end_100' }] },
          { id: 'B', text: 'B', successEffects: [] },
          { id: 'C', text: 'C', successEffects: [] },
          { id: 'D', text: 'D', successEffects: [] },
        ],
      }),
    );
    state = selectOption(state, pack, { optionId: 'A' });
    expect(state.ending).toBeTruthy();
    const after = selectOption(state, pack, { optionId: 'B' });
    expect(after).toBe(state);
  });
});

describe('4. 判定与幸运抵扣', () => {
  const reqOption = {
    id: 'A',
    text: 'A',
    requirements: [{ target: 'stat:iq' as const, op: '>=' as const, value: 10 }],
    successEffects: [],
  };

  function stateWithLuck(luck: number) {
    const pack = basePack();
    const state = startGame(pack, { player: TEST_PLAYER, seed: 2, difficulty: { cheatCards: 1, rewindCards: 0 } });
    state.luck = luck;
    state.stats.iq = 9;
    return { pack, state };
  }

  it('缺口 1:1 抵扣幸运后判定成功', () => {
    const { state } = stateWithLuck(5);
    const judgement = judgeOption(state, reqOption);
    expect(judgement.success).toBe(true);
    expect(judgement.totalGap).toBe(1);
    expect(judgement.luckSpent).toBe(1);
  });

  it('幸运不足则失败，且不做部分扣除', () => {
    const { pack, state } = stateWithLuck(0);
    const judgement = judgeOption(state, reqOption);
    expect(judgement.success).toBe(false);
    expect(judgement.totalGap).toBe(1);
    expect(judgement.luckSpent).toBe(0);

    const injected = injectEvent(state, makeEvent({ options: [reqOption, ...['B', 'C', 'D'].map((id) => ({ id, text: id, successEffects: [] }))] }));
    const after = selectOption(injected, pack, { optionId: 'A' });
    expect(after.luck).toBe(0);
  });

  it('幸运足够时，进入下一年才扣掉对应点数', () => {
    const { pack, state } = stateWithLuck(5);
    const injected = injectEvent(state, makeEvent({ options: [reqOption, ...['B', 'C', 'D'].map((id) => ({ id, text: id, successEffects: [] }))] }));
    const after = selectOption(injected, pack, { optionId: 'A' });
    expect(after.luck).toBe(5); // 选择阶段不扣
    expect(after.lastResolution?.judgement).toBe('success');
    expect(after.lastResolution?.luckSpent).toBe(1);

    const advanced = advanceYear(after, pack);
    expect(advanced.luck).toBe(4);
  });

  it('作弊卡绕过全部判定，进入下一年时扣 1 张并固定幸运 -5（可为负）', () => {
    const { pack, state } = stateWithLuck(0);
    const injected = injectEvent(state, makeEvent({ options: [reqOption, ...['B', 'C', 'D'].map((id) => ({ id, text: id, successEffects: [] }))] }));
    const after = selectOption(injected, pack, { optionId: 'A', useCheat: true });
    expect(after.lastResolution?.judgement).toBe('cheat');
    expect(after.lastResolution?.success).toBe(true);
    expect(after.godCards.cheat).toBe(1); // 尚未结算

    const advanced = advanceYear(after, pack);
    expect(advanced.godCards.cheat).toBe(0);
    expect(advanced.luck).toBe(-5);
  });

  it('资产类要求不能靠幸运抵扣', () => {
    const state = startGame(basePack(), { player: TEST_PLAYER, seed: 2 });
    state.luck = 999;
    state.assets.coins = 0;
    const judgement = judgeOption(state, {
      id: 'A',
      text: 'A',
      requirements: [{ target: 'asset:coins', op: '>=', value: 100 }],
      successEffects: [],
    });
    expect(judgement.success).toBe(false);
    expect(judgement.luckSpent).toBe(0);
    expect(judgement.hardFailures).toHaveLength(1);
  });

  it('allowFailure=false 时判定不过则选项不可选', () => {
    const { pack, state } = stateWithLuck(0);
    const strict = {
      id: 'A',
      text: 'A',
      requirements: [{ target: 'stat:iq' as const, op: '>=' as const, value: 10 }],
      successEffects: [],
      allowFailure: false,
    };
    const injected = injectEvent(state, makeEvent({ options: [strict, ...['B', 'C', 'D'].map((id) => ({ id, text: id, successEffects: [] }))] }));
    const after = selectOption(injected, pack, { optionId: 'A' });
    expect(after).toBe(injected);
  });

  it('灵视到 100 会禁用神权卡', () => {
    const state = startGame(basePack(), { player: TEST_PLAYER, seed: 2, difficulty: { cheatCards: 3, rewindCards: 3 } });
    const outcome = applyEffects(state, [{ type: 'addSpiritSight', delta: 100 }]);
    expect(outcome.endingId).toBeNull();
    expect(state.spiritSight).toBe(100);
    expect(state.godCardsDisabled).toBe(true);
  });
});
