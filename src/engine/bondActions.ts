import { MAX_ACTIVE_BONDS, activeBondCount, bondEffectLabel } from './collection';
import { cloneState } from './state';
import type { GameState } from './types';

export interface BondToggleResult {
  ok: boolean;
  state: GameState;
  message: string;
}

/**
 * 激活 / 取消激活一个羁绊。
 * - 只有带 activeEffect 的羁绊可以激活。
 * - 同时最多激活 MAX_ACTIVE_BONDS 个；已达上限时给出提示，不改变状态。
 * - 激活状态在「进入下一年」时统一解除，所以每年要重新点一次。
 */
export function toggleBondActive(state: GameState, uid: string): BondToggleResult {
  const bond = state.bonds.find((b) => b.uid === uid);
  if (!bond) return { ok: false, state, message: '找不到这个羁绊' };
  const label = bondEffectLabel(bond);
  if (!label) {
    return { ok: false, state, message: `${bond.name} 没有可激活的效果` };
  }
  if (state.ending) return { ok: false, state, message: '本局已结束' };

  if (bond.active) {
    const next = cloneState(state);
    const target = next.bonds.find((b) => b.uid === uid);
    if (target) target.active = false;
    return { ok: true, state: next, message: `已取消「${bond.name}」的激活` };
  }

  const count = activeBondCount(state);
  if (count >= MAX_ACTIVE_BONDS) {
    return {
      ok: false,
      state,
      message: `同时最多激活 ${MAX_ACTIVE_BONDS} 个羁绊效果（当前 ${count} 个），先取消一个吧`,
    };
  }

  const next = cloneState(state);
  const target = next.bonds.find((b) => b.uid === uid);
  if (target) target.active = true;
  return {
    ok: true,
    state: next,
    message: `已激活「${bond.name}」：${label}`,
  };
}
