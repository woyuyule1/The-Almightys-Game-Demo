import { readTarget } from './state';
import { compare } from './requirements';
import { stableSeed, weightedPickStable } from './rng';
import type {
  Condition,
  ContentPack,
  EventInstance,
  GameEventDef,
  GameState,
  WorldLineConditions,
} from './types';

/* ------------------------------------------------------------------ */
/* 条件与匹配                                                          */
/* ------------------------------------------------------------------ */

export function readAnyTarget(state: GameState, target: string): number | string | boolean {
  if (target.startsWith('flag:')) {
    const key = target.slice(5);
    return state.flags[key] ?? false;
  }
  if (target.startsWith('item:')) {
    const id = target.slice(5);
    return state.items.find((item) => item.itemId === id)?.count ?? 0;
  }
  if (target.startsWith('bond:')) {
    const id = target.slice(5);
    return state.bonds.filter((bond) => bond.bondId === id).length;
  }
  if (target.startsWith('ending:')) {
    // 成就用：当前是否正处在某个结局
    return state.ending?.id === target.slice(7) ? 1 : 0;
  }
  if (target.startsWith('difficulty:')) {
    // 成就用：这一局的开局难度
    return state.difficulty?.id === target.slice(11) ? 1 : 0;
  }
  if (target === 'difficultyRank') {
    return state.difficulty?.rank ?? 1;
  }
  if (target.startsWith('endingType:')) {
    // 成就用：结局类型（success / neutral / failure）
    return state.ending?.type === target.slice(11) ? 1 : 0;
  }
  if (target === 'endingGood') {
    // 成就用：普通或好结局
    const type = state.ending?.type;
    return type === 'neutral' || type === 'success' ? 1 : 0;
  }
  if (target.startsWith('event:')) {
    // 成就用：当前摆着的这个事件
    return state.pendingEvent?.eventId === target.slice(6) ? 1 : 0;
  }
  return readTarget(state, target as never);
}

export function evalCondition(state: GameState, cond: Condition): boolean {
  const actual = readAnyTarget(state, cond.target);
  if (cond.op === '==') return actual === cond.value;
  if (cond.op === '!=') return actual !== cond.value;
  if (typeof actual !== 'number' || typeof cond.value !== 'number') return false;
  return compare(actual, cond.op, cond.value);
}

function matchAge(event: GameEventDef, age: number): boolean {
  if (typeof event.year === 'number') return event.year === age;
  // 周期事件：40 岁第一次，之后每 10 年一次（货架商人）
  if (typeof event.yearStart === 'number' && typeof event.repeatEveryYears === 'number') {
    const step = Math.max(1, Math.floor(event.repeatEveryYears));
    return age >= event.yearStart && (age - event.yearStart) % step === 0;
  }
  if (event.yearRange) return age >= event.yearRange[0] && age <= event.yearRange[1];
  return true;
}

export function matchWorldLine(
  conditions: WorldLineConditions | undefined,
  state: GameState,
): boolean {
  if (!conditions) return true;
  if (typeof conditions.worldLineId === 'number' && conditions.worldLineId !== state.worldLineId) {
    return false;
  }
  if (conditions.excludeWorldLineIds?.includes(state.worldLineId)) {
    return false;
  }
  if (
    typeof conditions.minRewindCount === 'number' &&
    state.rewindCount < conditions.minRewindCount
  ) {
    return false;
  }
  if (conditions.flags) {
    for (const [key, value] of Object.entries(conditions.flags)) {
      if (state.flags[key] !== value) return false;
    }
  }
  return true;
}

/**
 * 特殊剧情判定：
 * 带「精确年龄 / 世界线约束 / 状态条件」任一，即为特殊剧情，优先于通用年龄池。
 */
export function isSpecialEvent(event: GameEventDef): boolean {
  if (typeof event.year === 'number') return true;
  if (typeof event.yearStart === 'number') return true;
  if (event.worldLineConditions) return true;
  if (event.conditions && event.conditions.length > 0) return true;
  return false;
}

export function isEligible(event: GameEventDef, state: GameState): boolean {
  if (!matchAge(event, state.age)) return false;
  if (!matchWorldLine(event.worldLineConditions, state)) return false;
  if (event.conditions) {
    for (const cond of event.conditions) {
      if (!evalCondition(state, cond)) return false;
    }
  }
  // 任一满足即可（「货架上还有货」这种 OR 条件）
  if (event.conditionsAny && event.conditionsAny.length > 0) {
    if (!event.conditionsAny.some((cond) => evalCondition(state, cond))) return false;
  }
  return true;
}

/* ------------------------------------------------------------------ */
/* 占位事件                                                            */
/* ------------------------------------------------------------------ */

export const PLACEHOLDER_EVENT_ID = 'system.placeholder';

/** 没有匹配内容时返回系统占位事件——绝不补写剧情 */
export function createPlaceholderEvent(state: GameState): GameEventDef {
  const options = ['A', 'B', 'C', 'D'].map((letter) => ({
    id: letter,
    text: '内容未配置',
    successEffects: [],
    systemDisabled: true,
    systemDisabledReason: '内容未配置',
  }));
  return {
    id: PLACEHOLDER_EVENT_ID,
    title: '内容未配置',
    text: `内容未配置：请填写 event id（${state.age} 岁 / 世界线 ${state.worldLineId}）。请在 content/events/ 下补一条 year 或 yearRange 覆盖该年龄的事件。`,
    year: state.age,
    options,
    priority: -1,
    _meta: { placeholder: true },
  };
}

/* ------------------------------------------------------------------ */
/* 事件选择                                                            */
/* ------------------------------------------------------------------ */

export function eventSeedKey(state: GameState, salt = 'event'): string {
  return `${state.saveSeed}|${state.age}|${state.worldLineId}|${state.rewindCount}|${salt}`;
}

/**
 * 事件选择：
 * 1. 特殊剧情池（精确年龄 / 世界线 / 状态条件）：priority 降序，同 priority 按 weight 稳定随机；
 * 2. 通用剧情池（只有 yearRange）：按 weight 稳定随机；
 * 3. 都没有 -> 占位事件。
 */
export function resolveEventFor(state: GameState, content: ContentPack): EventInstance {
  const eligible = (content.events ?? []).filter((event) => isEligible(event, state));

  const special = eligible.filter(isSpecialEvent);
  if (special.length > 0) {
    const maxPriority = Math.max(...special.map((e) => e.priority ?? 0));
    const top = special.filter((e) => (e.priority ?? 0) === maxPriority);
    const picked =
      top.length === 1
        ? top[0]
        : weightedPickStable(top, (e) => e.weight ?? 1, eventSeedKey(state, `special|${maxPriority}`));
    if (picked) {
      return {
        eventId: picked.id,
        event: picked,
        age: state.age,
        worldLineId: state.worldLineId,
        placeholder: false,
        source: 'special',
      };
    }
  }

  const general = eligible.filter((e) => !isSpecialEvent(e));
  if (general.length > 0) {
    const picked = weightedPickStable(general, (e) => e.weight ?? 1, eventSeedKey(state, 'general'));
    if (picked) {
      return {
        eventId: picked.id,
        event: picked,
        age: state.age,
        worldLineId: state.worldLineId,
        placeholder: false,
        source: 'general',
      };
    }
  }

  const placeholder = createPlaceholderEvent(state);
  return {
    eventId: placeholder.id,
    event: placeholder,
    age: state.age,
    worldLineId: state.worldLineId,
    placeholder: true,
    source: 'placeholder',
  };
}

/** 事件实例的稳定键（预知用）：hash(saveSeed, age, eventId, worldLineId, optionIds) */
export function foresightKey(state: GameState, instance: EventInstance): string {
  const optionIds = instance.event.options.map((o) => o.id).join(',');
  return [
    state.saveSeed,
    state.age,
    instance.eventId,
    state.worldLineId,
    optionIds,
  ].join('|');
}

export function optionSeed(instance: EventInstance): number {
  return stableSeed([instance.eventId, instance.age, instance.worldLineId]);
}
