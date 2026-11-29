import { DEFAULT_HEALTH_POLICY } from './state';
import type { GameState } from './types';

export const SAVE_VERSION = 1;
export const SAVE_KEY = 'life-engine:save:v1';

export interface SaveEnvelope {
  version: number;
  savedAt: string;
  game: GameState;
}

export function serializeSave(state: GameState, savedAt = new Date().toISOString()): string {
  const envelope: SaveEnvelope = { version: SAVE_VERSION, savedAt, game: state };
  return JSON.stringify(envelope);
}

export type DeserializeResult =
  | { ok: true; state: GameState; savedAt: string }
  | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const REQUIRED_NUMBERS = ['age', 'yearIndex', 'luck', 'spiritSight', 'debtYears', 'worldLineId', 'rewindCount', 'saveSeed'];

/** 存档结构校验（只做「能否安全继续」的检查，不做内容校验） */
export function validateSaveShape(raw: unknown): string[] {
  const errors: string[] = [];
  if (!isRecord(raw)) return ['存档不是对象'];
  if (typeof raw.version !== 'number') errors.push('缺少 version');
  else if (raw.version > SAVE_VERSION) errors.push(`存档版本 ${raw.version} 高于当前支持的 ${SAVE_VERSION}`);
  const game = raw.game;
  if (!isRecord(game)) return [...errors, '缺少 game 状态'];

  for (const key of REQUIRED_NUMBERS) {
    if (typeof game[key] !== 'number' || !Number.isFinite(game[key] as number)) {
      errors.push(`字段 ${key} 不是有效数字`);
    }
  }
  if (!isRecord(game.health)) errors.push('缺少 health');
  else {
    if (typeof (game.health as Record<string, unknown>).current !== 'number') errors.push('health.current 无效');
    if (typeof (game.health as Record<string, unknown>).max !== 'number') errors.push('health.max 无效');
  }
  if (!isRecord(game.stats)) errors.push('缺少 stats');
  if (!isRecord(game.assets)) errors.push('缺少 assets');
  if (!isRecord(game.godCards)) errors.push('缺少 godCards');
  if (!isRecord(game.flags)) errors.push('缺少 flags');
  if (!Array.isArray(game.history)) errors.push('缺少 history');
  if (!isRecord(game.worldLines)) errors.push('缺少 worldLines');
  if (!isRecord(game.player)) errors.push('缺少 player');
  return errors;
}

export function deserializeSave(json: string): DeserializeResult {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return { ok: false, error: '存档 JSON 解析失败' };
  }
  const errors = validateSaveShape(raw);
  if (errors.length > 0) return { ok: false, error: errors.join('；') };

  const envelope = raw as SaveEnvelope;
  const state: GameState = {
    ...envelope.game,
    healthPolicy: { ...DEFAULT_HEALTH_POLICY, ...(envelope.game.healthPolicy ?? {}) },
    version: SAVE_VERSION,
    lastResolution: envelope.game.lastResolution ?? null,
    foresight: envelope.game.foresight ?? null,
    pendingEvent: envelope.game.pendingEvent ?? null,
    ending: envelope.game.ending ?? null,
    pendingChoice: envelope.game.pendingChoice ?? null,
    knownOptions: envelope.game.knownOptions ?? {},
    market: envelope.game.market ?? {},
    // 老存档没有基数：用「当前灵视 - 5×回溯次数」反推，保证派生关系成立
    spiritSightBase:
      typeof envelope.game.spiritSightBase === 'number'
        ? envelope.game.spiritSightBase
        : (envelope.game.spiritSight ?? 0) - 5 * (envelope.game.rewindCount ?? 0),
  };
  return { ok: true, state, savedAt: envelope.savedAt ?? '' };
}

/* ------------------------------------------------------------------ */
/* 浏览器存档（UI 使用；引擎本身不依赖 localStorage）                   */
/* ------------------------------------------------------------------ */

export interface SaveSummary {
  savedAt: string;
  age: number;
  /** 已经过界面伪装处理的世界线号（彩蛋线会显示成它伪装的那条线） */
  worldLineId: number;
  ended: boolean;
  fullName: string;
}

export function readSaveSummary(json: string | null): SaveSummary | null {
  if (!json) return null;
  const result = deserializeSave(json);
  if (!result.ok) return null;
  const state = result.state;
  const realLineId = state.worldLineId;
  const line = state.worldLines?.[String(realLineId)];
  return {
    savedAt: result.savedAt,
    age: state.age,
    // 与游戏内头部保持一致：彩蛋线的 displayAs 要跟着伪装，避免存档卡片剧透
    worldLineId: line?.displayAs ?? realLineId,
    ended: Boolean(state.ending),
    fullName: state.player?.fullName ?? '',
  };
}
