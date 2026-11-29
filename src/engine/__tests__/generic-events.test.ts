import { describe, expect, it } from 'vitest';
import { resolveEventFor } from '../events';
import { advanceYear, selectOption, startGame } from '../game';
import { loadRealContentPack } from '../testing/realContent';
import { TEST_PLAYER } from '../testing/fixtures';
import type { ContentPack, Effect, GameEventDef } from '../types';

const pack: ContentPack = loadRealContentPack();

interface Pool {
  name: string;
  prefix: string;
  range: [number, number];
  /** 允许的年龄范围（作者正在微调时可能同时存在两种，改完只留一种即可） */
  allowedRanges?: [number, number][];
  coinWeight: number;
  count: number;
  targets: Record<string, number>;
  /** 有门槛选项相对 totalGain 的额外成功收益 */
  extraGain: number;
  /** 判定门槛值 */
  threshold: number;
  /** 财商(fq)判定的专用门槛（理财入门放低，未设置则用 threshold） */
  fqThreshold?: number;
  /** 财商判定成功后的额外收益（未设置则用 extraGain） */
  fqExtraGain?: number;
}

const POOLS: Pool[] = [
  { name: '小学', prefix: 'generic.school.', range: [7, 12], coinWeight: 2, count: 8, targets: { '0': 4, '5': 4 }, extraGain: 5, threshold: 15 },
  { name: '初中', prefix: 'generic.middle.', range: [13, 15], coinWeight: 1, count: 7, targets: { '0': 3, '5': 3, '10': 1 }, extraGain: 5, threshold: 20 },
  {
    name: '壮年',
    prefix: 'generic.prime.',
    range: [30, 40],
    allowedRanges: [
      [30, 40],
      [31, 40],
    ],
    coinWeight: 0.5,
    count: 20,
    targets: { '0': 2, '5': 3, '10': 5, '15': 4, '-5': 6 },
    extraGain: 5,
    threshold: 40,
    fqThreshold: 15,
    fqExtraGain: 10,
  },
  {
    name: '高中',
    prefix: 'generic.high.',
    range: [16, 18],
    coinWeight: 1,
    count: 7,
    targets: { '0': 2, '5': 2, '10': 2, '-5': 1 },
    extraGain: 10,
    threshold: 25,
    fqThreshold: 5,
  },
  {
    name: '成年',
    prefix: 'generic.adult.',
    range: [20, 30],
    coinWeight: 1,
    count: 20,
    targets: { '0': 5, '5': 5, '10': 5, '15': 2, '-5': 3 },
    extraGain: 10,
    threshold: 30,
    fqThreshold: 10,
  },
];

function eventsOf(prefix: string): GameEventDef[] {
  return pack.events.filter((event) => event.id.startsWith(prefix));
}

/**
 * 收益计分（作者的平衡口径，数值一律 5 的倍数）：
 * - 生命、智商 / 情商 / 体能 / 魅力 每点 ±1；
 * - 焦虑反过来（升压扣分、降压给分），每点 ±0.5；
 * - 生命上限、幸运、灵视 每点 ±2；财商每点 ±4；
 * - 金币：小学 ±2，初中 / 高中 ±1（通货膨胀）。
 */
function score(effects: Effect[], coinWeight: number): number {
  let total = 0;
  for (const effect of effects) {
    switch (effect.type) {
      case 'addHealth':
        total += effect.delta;
        break;
      case 'addCoins':
        total += effect.delta * coinWeight;
        break;
      case 'addMaxHealth':
      case 'addLuck':
      case 'addSpiritSight':
        total += effect.delta * 2;
        break;
      case 'addStat':
        if (effect.key === 'fq') total += effect.delta * 4;
        else if (effect.key === 'anxiety') total -= effect.delta * 0.5;
        else total += effect.delta;
        break;
      default:
        throw new Error(`通用事件里不该出现 ${effect.type}`);
    }
  }
  return total;
}

describe('23. 通用事件池（小学 / 初中 / 高中）', () => {
  for (const pool of POOLS) {
    describe(`${pool.name}池`, () => {
      const events = eventsOf(pool.prefix);
      const coinWeight = (events[0]?._meta?.coinWeight as number | undefined) ?? pool.coinWeight;

      it(`${pool.count} 个事件，总收益分布符合设定`, () => {
        expect(events).toHaveLength(pool.count);
        const tally: Record<string, number> = {};
        for (const event of events) {
          const target = String(event._meta?.totalGain);
          tally[target] = (tally[target] ?? 0) + 1;
        }
        expect(tally).toEqual(pool.targets);
      });

      it('权重 10、年龄范围正确、不绑定世界线与 flag', () => {
        for (const event of events) {
          expect(event.weight).toBe(10);
          const allowed = pool.allowedRanges ?? [pool.range];
          expect(
            allowed.some(([a, b]) => event.yearRange?.[0] === a && event.yearRange?.[1] === b),
            `${event.id} 的年龄范围 ${JSON.stringify(event.yearRange)} 不在允许列表里`,
          ).toBe(true);
          expect(event.conditions ?? []).toHaveLength(0);
          expect(event.worldLineConditions).toBeUndefined();
        }
      });

      it('数值都是 5 的倍数', () => {
        for (const event of events) {
          for (const option of event.options) {
            for (const effect of [...(option.successEffects ?? []), ...(option.failureEffects ?? [])]) {
              if ('delta' in effect) {
                expect(
                  Math.abs(effect.delta % 5),
                  `${event.id} ${option.id} 的 ${effect.type} 不是 5 的倍数`,
                ).toBe(0);
              }
            }
          }
        }
      });

      it('收益对齐：无门槛 = 目标值，带门槛 = 目标值 + 额外收益 且失败为负', () => {
        for (const event of events) {
          const target = event._meta?.totalGain as number;
          expect(event.options).toHaveLength(4);
          for (const option of event.options) {
            const judged = (option.requirements?.length ?? 0) > 0;
            const isFq = (option.requirements ?? []).some((req) => req.target === 'stat:fq');
            const extra = isFq ? (pool.fqExtraGain ?? pool.extraGain) : pool.extraGain;
            const success = score(option.successEffects ?? [], coinWeight);
            expect(
              success,
              `${event.id} ${option.id} 成功分支收益 ${success} != 期望 ${judged ? target + extra : target}`,
            ).toBe(judged ? target + extra : target);

            if (judged) {
              const failure = score(option.failureEffects ?? [], coinWeight);
              expect(failure, `${event.id} ${option.id} 失败分支应为负收益`).toBeLessThan(0);
              for (const req of option.requirements ?? []) {
                const expectThreshold = req.target === 'stat:fq' ? (pool.fqThreshold ?? pool.threshold) : pool.threshold;
                expect(req.value).toBe(expectThreshold);
              }
            }
          }
        }
      });

      it('只改数值，不碰羁绊 / 道具 / flag', () => {
        for (const event of events) {
          for (const option of event.options) {
            const all = [...(option.successEffects ?? []), ...(option.failureEffects ?? [])];
            for (const effect of all) {
              expect(['addStat', 'addHealth', 'addMaxHealth', 'addCoins']).toContain(effect.type);
            }
          }
        }
      });

      it('年龄范围内在任意世界线都能抽到', () => {
        for (const worldLineId of [0, 1, 99]) {
          for (let age = pool.range[0]; age <= pool.range[1]; age += 1) {
            const state = startGame(pack, { player: TEST_PLAYER, seed: 100 + age, worldLineId });
            state.age = age;
            state.yearIndex = age;
            const instance = resolveEventFor(state, pack);
            expect(instance.placeholder, `${worldLineId} 线 ${age} 岁掉进占位事件`).toBe(false);
          }
        }
      });
    });
  }

  it('并非每个事件都有判定选项', () => {
    for (const pool of POOLS) {
      const events = eventsOf(pool.prefix);
      const withJudge = events.filter((event) =>
        event.options.some((option) => (option.requirements?.length ?? 0) > 0),
      );
      expect(withJudge.length).toBeGreaterThan(0);
      expect(withJudge.length).toBeLessThan(events.length);
    }
  });

  it('实际推进一轮：13 岁与 16 岁的事件都能正常结算', () => {
    for (const age of [13, 16]) {
      let state = startGame(pack, { player: TEST_PLAYER, seed: 7 });
      state.age = age;
      state.yearIndex = age;
      state.pendingEvent = resolveEventFor(state, pack);
      state.foresight = null;
      state.lastResolution = null;
      state.pendingChoice = null;
      const chosen = selectOption(state, pack, { optionId: 'A' });
      expect(chosen.lastResolution).toBeTruthy();
      const advanced = advanceYear(chosen, pack);
      expect(advanced.age).toBe(age + 1);
    }
  });
});
