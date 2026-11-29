import type { ContentPack, GameState, TalentDef, TalentEffect } from './types';
import { clampHealthCurrent } from './state';

/** 开局基础槽位：初始最多同时激活 3 个天赋 */
export const BASE_TALENT_SLOTS = 3;

export function findTalent(content: ContentPack, id: string): TalentDef | null {
  return (content.talents ?? []).find((talent) => talent.id === id) ?? null;
}

/** 当前这套天赋能开几个槽（含「奇人异士」这类加槽天赋） */
export function talentSlots(activeIds: readonly string[], content: ContentPack): number {
  let slots = BASE_TALENT_SLOTS;
  for (const id of activeIds) {
    const talent = findTalent(content, id);
    for (const effect of talent?.effects ?? []) {
      if (effect.type === 'slotBonus') slots += effect.delta;
    }
  }
  return slots;
}

/** 开局生效的天赋效果（年龄型的留给 advanceYear） */
function applyStartEffect(state: GameState, effect: TalentEffect, content: ContentPack): string | null {
  switch (effect.type) {
    case 'initStat':
      state.stats[effect.key] += effect.delta;
      return null;
    case 'initSpiritSight': {
      state.spiritSightBase += effect.delta;
      state.spiritSight += effect.delta;
      return null;
    }
    case 'initCoins':
      state.assets.coins += effect.delta;
      return null;
    case 'initLuck':
      state.luck += effect.delta;
      return null;
    case 'initCard':
      if (effect.card === 'cheat') state.godCards.cheat += effect.delta;
      else state.godCards.rewind += effect.delta;
      return null;
    case 'initHealth':
      state.health.current += effect.delta;
      clampHealthCurrent(state);
      return null;
    case 'initMaxHealth':
      state.health.max = Math.max(0, state.health.max + effect.delta);
      clampHealthCurrent(state);
      return null;
    case 'initItem': {
      if (!content.items?.some((item) => item.id === effect.itemId)) return null;
      const existing = state.items.find((item) => item.itemId === effect.itemId);
      if (existing) existing.count += effect.count;
      else state.items.push({ itemId: effect.itemId, count: effect.count, acquiredAtAge: state.age });
      return null;
    }
    default:
      return null;
  }
}

/** 开局把天赋的「初始」效果写进状态；年龄型效果不在这里处理 */
export function applyTalentStart(state: GameState, content: ContentPack, activeIds: readonly string[]): string[] {
  const lines: string[] = [];
  for (const id of activeIds) {
    const talent = findTalent(content, id);
    if (!talent) continue;
    let touched = false;
    for (const effect of talent.effects) {
      if (effect.type === 'ageStat' || effect.type === 'ageItem' || effect.type === 'slotBonus') continue;
      applyStartEffect(state, effect, content);
      touched = true;
    }
    if (touched) lines.push(`天赋「${talent.name}」生效`);
  }
  return lines;
}

/** 某个年龄结算完之后才生效的天赋（莫欺少年穷这种） */
export function applyTalentAgeEffects(
  state: GameState,
  content: ContentPack,
  age: number,
): string[] {
  const active = state.talents ?? [];
  if (active.length === 0) return [];
  const lines: string[] = [];
  for (const id of active) {
    const talent = findTalent(content, id);
    if (!talent) continue;
    for (const effect of talent.effects) {
      if (effect.type === 'ageStat' && effect.age === age) {
        state.stats[effect.key] += effect.delta;
        lines.push(`天赋「${talent.name}」：${effect.key} ${effect.delta >= 0 ? '+' : ''}${effect.delta}`);
      }
      if (effect.type === 'ageItem' && effect.age === age) {
        if (!content.items?.some((item) => item.id === effect.itemId)) continue;
        const existing = state.items.find((item) => item.itemId === effect.itemId);
        if (existing) existing.count += effect.count;
        else state.items.push({ itemId: effect.itemId, count: effect.count, acquiredAtAge: age });
        lines.push(`天赋「${talent.name}」：获得道具`);
      }
    }
  }
  return lines;
}
