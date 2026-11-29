import { applyEffects } from './effects';
import { foresightKey } from './events';
import { judgeOption } from './requirements';
import { pickIndicesStable } from './rng';
import { isEggSealed } from './snapshots';
import { cloneState } from './state';
import { summarizeStateDiff } from './text';
import {
  type ContentPack,
  type EventInstance,
  type EventOption,
  type ForesightResult,
  type GameState,
  FORESIGHT_PER,
} from './types';

/** 当前可预知的选项数量：每 25 灵视 +1，满 4 个封顶 */
export function foresightCount(state: GameState, instance: EventInstance): number {
  if (instance.event.previewAll) return instance.event.options.length;
  const total = instance.event.options.length;
  const bySpirit = Math.floor(state.spiritSight / FORESIGHT_PER);
  return Math.min(total, Math.max(0, bySpirit));
}

/**
 * 模拟一个选项的系统结果（不改变真实状态、不消耗卡牌）。
 * 只输出系统摘要：判定结果、幸运抵扣、效果摘要、是否触发结局。
 */
export function simulateOption(
  state: GameState,
  option: EventOption,
  content: ContentPack,
): string {
  if (option.previewText) return option.previewText;

  const before = state;
  const draft = cloneState(state);
  const judgement = judgeOption(draft, option, { useCheat: false });

  const lines: string[] = [];
  // 没有门槛的选项不必显示「判定：成功」
  if ((option.requirements?.length ?? 0) > 0) {
    lines.push(judgement.success ? '判定：成功' : '判定：失败');
  }
  if (judgement.luckSpent > 0) lines.push(`幸运抵扣 ${judgement.luckSpent}`);

  const effects = judgement.success
    ? option.successEffects ?? []
    : option.failureEffects ?? [];
  const outcome = applyEffects(draft, effects, content);
  const diff = summarizeStateDiff(before, draft, content);
  lines.push(...diff);

  // 预知只给「结局」两个字，具体文案等真正结算时再揭晓
  if (outcome.endingId) lines.push('结局');

  return lines.join('；');
}

/**
 * 预知：从 4 个选项中稳定抽取 n 个（n = floor(灵视/25)，previewAll 时全部）。
 * 抽取顺序由 hash(saveSeed, age, eventId, worldLineId, optionIds) 决定，可复现。
 */
export function computeForesight(
  state: GameState,
  instance: EventInstance,
  content: ContentPack,
): ForesightResult {
  // 占位事件没有真实内容，不生成预知
  if (instance.placeholder) {
    return { count: 0, source: 'spiritSight', entries: [] };
  }
  // 封印状态（彩蛋线 8 岁起）：灵视被切断，任何预知都不成立
  if (isEggSealed(state)) {
    return { count: 0, source: 'spiritSight', entries: [] };
  }
  const count = foresightCount(state, instance);
  if (count <= 0) {
    return { count: 0, source: 'spiritSight', entries: [] };
  }
  const source: ForesightResult['source'] = instance.event.previewAll ? 'eventConfig' : 'spiritSight';
  const indices = pickIndicesStable(
    instance.event.options.length,
    count,
    foresightKey(state, instance),
  );
  const entries = indices.map((index) => {
    const option = instance.event.options[index];
    return { optionId: option.id, summary: simulateOption(state, option, content) };
  });
  return { count: entries.length, source, entries };
}

export function foresightMap(foresight: ForesightResult | null): Record<string, string> {
  const map: Record<string, string> = {};
  if (!foresight) return map;
  for (const entry of foresight.entries) map[entry.optionId] = entry.summary;
  return map;
}
