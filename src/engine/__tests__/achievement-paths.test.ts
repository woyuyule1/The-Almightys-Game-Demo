import { describe, expect, it } from 'vitest';
import { checkAchievements } from '../achievements';
import { startGame, useRewind, selectOption } from '../game';
import { resolveEventFor } from '../events';
import { useItem } from '../itemActions';
import { TEST_PLAYER } from '../testing/fixtures';
import { loadRealContentPack } from '../testing/realContent';
import type { ContentPack, GameState } from '../types';

const pack: ContentPack = loadRealContentPack();
const preset = (id: string) => (pack.difficulties ?? []).find((item) => item.id === id)!;

function game(id: string): GameState {
  const state = startGame(pack, { player: TEST_PLAYER, seed: 51, difficulty: preset(id) });
  state.age = 29;
  state.yearIndex = 29;
  return state;
}

describe('64. 道具触发的结局也能解锁成就', () => {
  it('天谴 + 弑父结局 → 逆天而行', () => {
    const state = game('damned');
    state.stats.iq = 80;
    state.stats.eq = 80;
    state.stats.stamina = 80;
    state.luck = 0;
    state.items.push({ itemId: 'spare_id_card', count: 1, acquiredAtAge: 29 });

    const result = useItem(state, pack, 'spare_id_card');
    expect(result.ok).toBe(true);
    expect(result.state.ending?.id).toBe('patricide');
    expect(result.state.achievements).toContain('ach.against');
  });

  it('结局日志不再搬运剧情正文', () => {
    const state = game('damned');
    state.stats.iq = 80;
    state.stats.eq = 80;
    state.stats.stamina = 80;
    state.items.push({ itemId: 'spare_id_card', count: 1, acquiredAtAge: 29 });
    const result = useItem(state, pack, 'spare_id_card');
    expect(result.message).toBe('使用 备用识别卡：结局已达成');
    expect(result.message.length).toBeLessThan(20);
  });
});

describe('65. 轻松难度不结算成就（有手就行除外）', () => {
  it('轻松难度回溯不给「两级反转」', () => {
    let state = game('easy');
    state.pendingEvent = resolveEventFor(state, pack);
    state = selectOption(state, pack, { optionId: 'A' });
    const rewound = useRewind(state, pack);
    expect(rewound.achievements ?? []).not.toContain('ach.reverse');
    // 有手就行是自带难度条件的例外
    expect(rewound.achievements ?? []).toContain('ach.handless');
  });

  it('凡人难度回溯照常解锁', () => {
    let state = game('normal');
    state.pendingEvent = resolveEventFor(state, pack);
    state = selectOption(state, pack, { optionId: 'A' });
    const rewound = useRewind(state, pack);
    expect(rewound.achievements).toContain('ach.reverse');
  });

  it('轻松难度下行情极端也不给股神', () => {
    const state = game('easy');
    state.market.bitcoin = 5000;
    state.items.push({ itemId: 'bitcoin', count: 3, acquiredAtAge: 20 });
    expect(checkAchievements(state, pack).map((d) => d.id)).not.toContain('ach.stockgod');
  });
});
