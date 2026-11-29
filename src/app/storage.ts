import { SAVE_KEY, deserializeSave, serializeSave } from '../engine/save';
import type { GameState } from '../engine/types';

const LAST_NAME_KEY = 'life-engine:last-name:v1';

export function loadSaveRaw(): string | null {
  try {
    return localStorage.getItem(SAVE_KEY);
  } catch {
    return null;
  }
}

export function writeSave(state: GameState): void {
  try {
    localStorage.setItem(SAVE_KEY, serializeSave(state));
  } catch {
    /* 存储不可用时静默失败，不影响本局游戏 */
  }
}

export function clearSave(): void {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    /* ignore */
  }
}

export function readSave(): GameState | null {
  const raw = loadSaveRaw();
  if (!raw) return null;
  const result = deserializeSave(raw);
  return result.ok ? result.state : null;
}

export interface NameDraft {
  surname: string;
  givenName: string;
}

export function loadLastName(): NameDraft | null {
  try {
    const raw = localStorage.getItem(LAST_NAME_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as NameDraft;
    if (typeof parsed?.surname === 'string' && typeof parsed?.givenName === 'string') return parsed;
    return null;
  } catch {
    return null;
  }
}

export function saveLastName(draft: NameDraft): void {
  try {
    localStorage.setItem(LAST_NAME_KEY, JSON.stringify(draft));
  } catch {
    /* ignore */
  }
}
