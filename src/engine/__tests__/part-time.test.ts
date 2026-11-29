import { describe, expect, it } from 'vitest';
import { resolveEventFor } from '../events';
import { advanceYear, getView, selectOption, settleYear, startGame } from '../game';
import { sellItem } from '../itemActions';
import { TEST_PLAYER } from '../testing/fixtures';
import { loadRealContentPack } from '../testing/realContent';
import type { ContentPack, GameState } from '../types';

const pack: ContentPack = loadRealContentPack();

function at(age: number): GameState {
  const state = startGame(pack, { player: TEST_PLAYER, seed: 66 });
  state.flags.origin = 'beggar'; // 富婆线事件要求乞丐开局
  state.age = age;
  state.yearIndex = age;
  return state;
}

function grant(state: GameState, itemId: string): GameState {
  const next = structuredClone(state);
  next.items.push({ itemId, count: 1, acquiredAtAge: next.age });
  return next;
}

const JOBS = [
  { id: 'job_prophet', name: '预言家', coin: 50, kind: 'spiritSight' as const },
  { id: 'job_cook', name: '绝命毒师', coin: 80, kind: 'maxHealth' as const },
  { id: 'job_boxer', name: '地下拳击手', coin: 40, kind: 'health' as const },
];

/** 每年扣多少从内容里读，作者调数值时测试不用跟着改 */
function yearlyDelta(itemId: string, kind: 'spiritSight' | 'maxHealth' | 'health'): number {
  const template = pack.items?.find((item) => item.id === itemId);
  return template?.yearly?.resourceDeltas?.[kind] ?? 0;
}

describe('41. 富婆线兼职（24 岁）', () => {
  it('24 岁能抽到邀约事件，三个兼职各发一件道具', () => {
    const event = resolveEventFor(at(24), pack);
    expect(event.eventId).toBe('beggar.age24');

    for (const [i, optionId] of ['A', 'B', 'C'].entries()) {
      const state = at(24);
      state.pendingEvent = resolveEventFor(state, pack);
      const advanced = advanceYear(selectOption(state, pack, { optionId }), pack);
      expect(advanced.items.some((item) => item.itemId === JOBS[i].id)).toBe(true);
    }
  });

  for (const job of JOBS) {
    it(`${job.name}：每年 +${job.coin} 金币，${job.kind} 按配置扣`, () => {
      const state = grant(at(25), job.id);
      state.age = 26; // 入手次年才结算
      state.yearIndex = 26;
      const before = { ...state.health };

      const settled = settleYear(state, pack);
      const text = settled.lines.join(' ');
      expect(text).toContain(`工资 +${job.coin}`);

      const delta = yearlyDelta(job.id, job.kind);
      if (job.kind === 'spiritSight') {
        expect(text).toContain(`灵视 ${delta}`);
        expect(state.spiritSight).toBeLessThanOrEqual(100);
      }
      if (job.kind === 'maxHealth') {
        expect(text).toContain(`生命上限 ${delta}`);
        expect(state.health.max).toBe(Math.max(0, before.max + delta));
      }
      if (job.kind === 'health') {
        expect(text).toContain(`生命 ${delta}`);
        expect(state.health.current).toBe(Math.max(0, Math.min(state.health.max, before.current + delta)));
      }
    });
  }

  it('三件都能卖出，但售价恒为 0', () => {
    for (const job of JOBS) {
      const state = grant(at(26), job.id);
      state.assets.coins = 100;
      const view = getView(state, pack);
      expect(view.items.find((item) => item.itemId === job.id)?.price).toBe(0);

      const sold = sellItem(state, pack, job.id);
      expect(sold.ok).toBe(true);
      expect(sold.state.assets.coins).toBe(100); // 一分钱没卖出来
      expect(sold.state.items.some((item) => item.itemId === job.id)).toBe(false);
    }
  });

  it('可以和上班卡同时存在（兼职，不互斥）', () => {
    let state = grant(at(26), 'worker_card');
    state = grant(state, 'job_prophet');
    state.age = 27;
    state.yearIndex = 27;
    const settled = settleYear(state, pack);
    const text = settled.lines.join(' ');
    expect(text).toContain('工资 +20'); // 上班卡
    expect(text).toContain('工资 +50'); // 预言家
    expect(text).toContain('灵视 -5');
  });

  it('生命上限掉到 0 之后当前生命跟着清空（会触发生命归零）', () => {
    const state = grant(at(60), 'job_cook');
    state.health.max = 5;
    state.health.current = 5;
    state.age = 61;
    state.yearIndex = 61;
    settleYear(state, pack);
    expect(state.health.max).toBe(0);
    expect(state.health.current).toBe(0);
  });
});
