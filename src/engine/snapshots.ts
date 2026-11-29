import { cloneStateForSnapshot } from './state';
import type { GameState, Snapshot, WorldLine } from './types';

export function worldLineKey(id: number): string {
  return String(id);
}

export function ensureWorldLine(
  state: GameState,
  id: number,
  parentWorldLineId: number | null = null,
): WorldLine {
  const key = worldLineKey(id);
  if (!state.worldLines[key]) {
    state.worldLines[key] = {
      id,
      parentWorldLineId,
      createdAtAge: state.age,
      snapshots: {},
    };
  }
  return state.worldLines[key];
}

export function getSnapshot(state: GameState, worldLineId: number, year: number): Snapshot | null {
  const line = state.worldLines[worldLineKey(worldLineId)];
  if (!line) return null;
  return line.snapshots[String(year)] ?? null;
}

/** 每年事件生成后保存快照（完整状态深拷贝 + 事件实例 + 预知 + 种子 + 世界线） */
export function writeSnapshot(state: GameState): Snapshot {
  const line = ensureWorldLine(state, state.worldLineId);
  const snapshot: Snapshot = {
    year: state.age,
    yearIndex: state.yearIndex,
    worldLineId: state.worldLineId,
    seed: state.saveSeed,
    flags: { ...state.flags },
    state: cloneStateForSnapshot(state),
    event: state.pendingEvent ? structuredClone(state.pendingEvent) : null,
    foresight: state.foresight ? structuredClone(state.foresight) : null,
    takenAtAge: state.age,
  };
  line.snapshots[String(state.age)] = snapshot;
  return snapshot;
}

/**
 * 找可回溯的快照：
 * - 优先上一年；
 * - 年龄为 0（或上一年的快照不存在）时，退回当前年快照（用于序章脚本回溯 / 结局回溯）。
 */
export function findRewindSource(
  state: GameState,
  worldLineId = state.worldLineId,
): Snapshot | null {
  const prev = getSnapshot(state, worldLineId, state.age - 1);
  if (prev) return prev;
  return getSnapshot(state, worldLineId, state.age);
}

/**
 * 分叉世界线：把 fromId 已有的年度快照原样复制到 toId（缺失的年份才补）。
 * 这样子线能继承「分叉点之前的同一段历史」，旧世界线的快照不受影响。
 * 复制出的快照仍保留原 worldLineId，回溯时会按当前世界线重新解析事件。
 */
export function forkWorldLine(state: GameState, fromId: number, toId: number): void {
  if (fromId === toId) return;
  const target = ensureWorldLine(state, toId, fromId);
  const source = state.worldLines[worldLineKey(fromId)];
  if (!source) return;
  for (const [year, snapshot] of Object.entries(source.snapshots)) {
    if (!target.snapshots[year]) target.snapshots[year] = structuredClone(snapshot);
  }
}

/**
 * 当前是否处于「封印」状态（彩蛋线 8 岁起）：灵视隐藏、预知关闭、神权卡全禁。
 * 只看当前世界线的 sealFromYear 与年份，7 岁那一年不受影响。
 */
export function isEggSealed(state: GameState): boolean {
  const line = state.worldLines[worldLineKey(state.worldLineId)];
  if (!line || typeof line.sealFromYear !== 'number') return false;
  return state.yearIndex >= line.sealFromYear;
}

export function snapshotYears(state: GameState, worldLineId = state.worldLineId): number[] {
  const line = state.worldLines[worldLineKey(worldLineId)];
  if (!line) return [];
  return Object.keys(line.snapshots)
    .map((k) => Number(k))
    .sort((a, b) => a - b);
}
