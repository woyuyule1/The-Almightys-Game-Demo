import { describe, expect, it } from 'vitest';
import { simulateOption } from '../foresight';
import { advanceYear, selectOption, startGame } from '../game';
import { basePack, injectEvent, makeEvent, TEST_PLAYER } from '../testing/fixtures';
import { loadRealContentPack } from '../testing/realContent';
import type { GameEventDef, GameState } from '../types';

const pack = loadRealContentPack();

function optionOf(event: GameEventDef, id: string) {
  return event.options.find((o) => o.id === id)!;
}

describe('22. 预知与效果预览不泄露内部设定', () => {
  it('序章选 A 之后，弹窗里的效果日志不含 flag / 世界线', () => {
    const state = startGame(pack, { player: TEST_PLAYER, seed: 1 });
    const chosen = selectOption(state, pack, { optionId: 'A' });
    const log = chosen.lastResolution?.effectLog.join(' ') ?? '';
    expect(log).toContain('智商 -5');
    expect(log).toContain('灵视 +25');
    expect(log).not.toContain('flag');
    expect(log).not.toContain('世界线');
    expect(log).not.toContain('origin');
  });

  it('预知到结局时只写「结局」，不出现结局 id 或文案', () => {
    const { pack: testPack } = { pack: basePack() };
    let state = startGame(testPack, { player: TEST_PLAYER, seed: 2 });
    const event = makeEvent({
      id: 'probe.ending',
      options: [
        { id: 'A', text: 'A', successEffects: [{ type: 'triggerEnding', endingId: 'end_death' }] },
        { id: 'B', text: 'B', successEffects: [] },
        { id: 'C', text: 'C', successEffects: [] },
        { id: 'D', text: 'D', successEffects: [] },
      ],
    });
    state = injectEvent(state, event);

    const preview = simulateOption(state, optionOf(event, 'A'), testPack);
    expect(preview).toContain('结局');
    expect(preview).not.toContain('end_death');
    expect(preview).not.toContain('生命归零');

    const chosen = selectOption(state, testPack, { optionId: 'A' });
    const log = chosen.lastResolution?.effectLog.join(' ') ?? '';
    expect(log).toContain('结局');
    expect(log).not.toContain('end_death');
  });

  it('预知保留玩家能感知的道具 / 羁绊变化', () => {
    const testPack = basePack();
    let state = startGame(testPack, { player: TEST_PLAYER, seed: 3 });
    const event = makeEvent({
      id: 'probe.items',
      options: [
        {
          id: 'A',
          text: 'A',
          successEffects: [
            { type: 'addItem', itemId: 'panacea', count: 1 },
            { type: 'addBond', bondId: 'child.boy' },
          ],
        },
        { id: 'B', text: 'B', successEffects: [] },
        { id: 'C', text: 'C', successEffects: [] },
        { id: 'D', text: 'D', successEffects: [] },
      ],
    });
    state = injectEvent(state, event);
    const preview = simulateOption(state, optionOf(event, 'A'), testPack);
    expect(preview).toContain('万灵药');
    expect(preview).toContain('羁绊');
  });

  it('六维边界的提示与结局原因都用中文，不带内部 key', () => {
    const testPack = basePack();
    let state = startGame(testPack, { player: TEST_PLAYER, seed: 5 });
    const event = makeEvent({
      id: 'probe.boundary',
      options: [
        { id: 'A', text: 'A', successEffects: [{ type: 'setStat', key: 'iq', value: 100 }] },
        { id: 'B', text: 'B', successEffects: [] },
        { id: 'C', text: 'C', successEffects: [] },
        { id: 'D', text: 'D', successEffects: [] },
      ],
    });
    state = injectEvent(state, event);
    const chosen = selectOption(state, testPack, { optionId: 'A' });
    const notices = chosen.lastResolution?.notices.join(' ') ?? '';
    expect(notices).toContain('智商');
    expect(notices).not.toContain('iq');

    const advanced = advanceYear(chosen, testPack);
    expect(advanced.ending?.reason).toContain('智商');
    expect(advanced.ending?.reason).not.toContain('iq');
  });

  it('彩蛋线 year7 选 A：弹窗预览与原世界线 0 一致，实际仍 +100 金币', () => {
    let state = startGame(pack, { player: TEST_PLAYER, seed: 4, worldLineId: -1 });
    const deadEnd = pack.events.find((event) => event.id === 'beggar.age7')!;
    const eggLine = structuredClone(state);
    eggLine.age = 7;
    eggLine.yearIndex = 7;
    eggLine.worldLineId = 99;
    eggLine.worldLines['99'] = { id: 99, parentWorldLineId: 0, createdAtAge: 7, snapshots: {}, displayAs: 0 };
    eggLine.pendingEvent = {
      eventId: deadEnd.id,
      event: deadEnd,
      age: 7,
      worldLineId: 99,
      placeholder: false,
      source: 'special',
    };
    eggLine.foresight = null;
    eggLine.lastResolution = null;
    eggLine.pendingChoice = null;
    eggLine.assets.coins = 0;

    const coinBefore = eggLine.assets.coins;
    const picked = selectOption(eggLine, pack, { optionId: 'A' });

    // 选项的预知文案只说「破产」（和世界线 0 的 A 一样），但这次并没有真的结束
    const optionA = deadEnd.options.find((option) => option.id === 'A')!;
    expect(optionA.previewText).toBe('破产');
    expect(picked.lastResolution?.effectLog.join(' ')).not.toContain('金币');
    expect(picked.ending).toBeNull();
    expect(picked.lastResolution?.projectedSettlement.join(' ')).not.toContain('+100');

    // 实际结算：+100 金币，仍然留在彩蛋线
    const advanced = advanceYear(picked, pack);
    expect(advanced.assets.coins).toBe(coinBefore + 100);
    expect(advanced.worldLineId).toBe(99);
    expect(advanced.ending).toBeNull();
  });
});
