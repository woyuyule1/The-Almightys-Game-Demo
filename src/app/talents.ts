import type { ContentPack, TalentDef } from '../engine/types';
import { BASE_TALENT_SLOTS, findTalent, talentSlots } from '../engine/talents';

export interface TalentState {
  points: number;
  active: string[];
}

export interface TalentActionResult extends TalentState {
  ok: boolean;
  message?: string;
}

/** 一套天赋的总点数（负消耗会倒找钱） */
export function talentCost(active: readonly string[], content: ContentPack): number {
  return active.reduce((sum, id) => sum + (findTalent(content, id)?.cost ?? 0), 0);
}

export function talentSlotsOf(active: readonly string[], content: ContentPack): number {
  return talentSlots(active, content);
}

export function canActivate(
  id: string,
  state: TalentState,
  content: ContentPack,
): { ok: boolean; reason?: string } {
  const talent = findTalent(content, id);
  if (!talent) return { ok: false, reason: '天赋不存在' };
  if (state.active.includes(id)) return { ok: false, reason: '已经激活了' };
  if (state.active.length >= talentSlotsOf(state.active, content)) {
    return { ok: false, reason: '激活位已满' };
  }
  // 负消耗的天赋不需要点数，正消耗的必须够
  if (talent.cost > 0 && state.points < talent.cost) {
    return { ok: false, reason: `天赋点不足（需要 ${talent.cost}，当前 ${state.points}）` };
  }
  return { ok: true };
}

export function activateTalent(id: string, state: TalentState, content: ContentPack): TalentActionResult {
  const check = canActivate(id, state, content);
  if (!check.ok) return { ...state, ok: false, message: check.reason };
  const talent = findTalent(content, id) as TalentDef;
  const active = [...state.active, id];
  const points = Math.max(0, state.points - talent.cost);
  return { points, active, ok: true };
}

export function deactivateTalent(id: string, state: TalentState, content: ContentPack): TalentActionResult {
  const talent = findTalent(content, id);
  if (!talent) return { ...state, ok: false, message: '天赋不存在' };
  if (!state.active.includes(id)) return { ...state, ok: false, message: '没有激活' };
  // 取消＝把消耗还回去（负消耗的天赋则是把白拿的点数扣回去）
  const points = state.points + talent.cost;
  if (points < 0) {
    return { ...state, ok: false, message: `天赋点不足，无法取消（需要 ${-talent.cost}）` };
  }
  return { points, active: state.active.filter((item) => item !== id), ok: true };
}

/** 一键重置：全部取消并返还点数；如果返还后点数会变负，则整体拒绝 */
export function resetTalents(state: TalentState, content: ContentPack): TalentActionResult {
  if (state.active.length === 0) return { ...state, ok: true };
  const points = state.points + talentCost(state.active, content);
  if (points < 0) {
    return { ...state, ok: false, message: `天赋点不足，无法全部重置（需要 ${-points} 点）` };
  }
  return { points, active: [], ok: true };
}

/** 天赋卡片视图 */
export function talentList(state: TalentState, content: ContentPack) {
  const slots = talentSlotsOf(state.active, content);
  return (content.talents ?? []).map((talent) => {
    const active = state.active.includes(talent.id);
    const check = active ? { ok: true } : canActivate(talent.id, state, content);
    return {
      id: talent.id,
      name: talent.name,
      quality: talent.quality,
      description: talent.description,
      cost: talent.cost,
      active,
      usable: check.ok,
      reason: check.reason,
    };
  });
}

export { BASE_TALENT_SLOTS };
