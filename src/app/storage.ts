import { SAVE_KEY, deserializeSave, serializeSave } from '../engine/save';
import type { GameState } from '../engine/types';

const LAST_NAME_KEY = 'life-engine:last-name:v1';
const ACHIEVEMENT_KEY = 'life-engine:achievements:v1';
const ACHIEVEMENT_CLAIM_KEY = 'life-engine:achievement-claims:v1';
const TALENT_POINTS_KEY = 'life-engine:talent-points:v1';
const TALENT_ACTIVE_KEY = 'life-engine:active-talents:v1';
const NOTIFY_KEY = 'life-engine:notify:v1';
const RUNS_KEY = 'life-engine:runs:v1';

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

/* ------------------------------------------------------------------ */
/* 成就：跨存档继承                                                     */
/* ------------------------------------------------------------------ */

export function loadAchievements(): string[] {
  try {
    const raw = localStorage.getItem(ACHIEVEMENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function saveAchievements(ids: string[]): void {
  try {
    localStorage.setItem(ACHIEVEMENT_KEY, JSON.stringify([...new Set(ids)]));
  } catch {
    /* 存储不可用时静默失败 */
  }
}

/** 把历史上解锁过的成就并进这一局 */
export function mergeAchievements(state: GameState): GameState {
  const saved = loadAchievements();
  if (saved.length === 0) return state;
  const merged = [...new Set([...(state.achievements ?? []), ...saved])];
  return { ...state, achievements: merged };
}

/* ------------------------------------------------------------------ */
/* 天赋点与天赋激活                                                     */
/* ------------------------------------------------------------------ */

export function loadClaimedRewards(): string[] {
  try {
    const raw = localStorage.getItem(ACHIEVEMENT_CLAIM_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function saveClaimedRewards(ids: string[]): void {
  try {
    localStorage.setItem(ACHIEVEMENT_CLAIM_KEY, JSON.stringify([...new Set(ids)]));
  } catch {
    /* ignore */
  }
}

export function loadTalentPoints(): number {
  try {
    const raw = localStorage.getItem(TALENT_POINTS_KEY);
    const value = Number(raw ?? 0);
    return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
  } catch {
    return 0;
  }
}

export function saveTalentPoints(points: number): void {
  try {
    localStorage.setItem(TALENT_POINTS_KEY, String(Math.max(0, Math.floor(points))));
  } catch {
    /* ignore */
  }
}

export function loadActiveTalents(): string[] {
  try {
    const raw = localStorage.getItem(TALENT_ACTIVE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function saveActiveTalents(ids: string[]): void {
  try {
    localStorage.setItem(TALENT_ACTIVE_KEY, JSON.stringify([...new Set(ids)]));
  } catch {
    /* ignore */
  }
}

/* ------------------------------------------------------------------ */
/* 新羁绊 / 新藏品的提醒开关（全局设置，跟存档无关）                     */
/* ------------------------------------------------------------------ */

export interface NotifySettings {
  bond: boolean;
  item: boolean;
}

const DEFAULT_NOTIFY: NotifySettings = { bond: true, item: true };

export function loadNotifySettings(): NotifySettings {
  try {
    const raw = localStorage.getItem(NOTIFY_KEY);
    if (!raw) return { ...DEFAULT_NOTIFY };
    const parsed = JSON.parse(raw) as Partial<NotifySettings>;
    return {
      bond: parsed.bond !== false,
      item: parsed.item !== false,
    };
  } catch {
    return { ...DEFAULT_NOTIFY };
  }
}

export function saveNotifySettings(settings: NotifySettings): void {
  try {
    localStorage.setItem(NOTIFY_KEY, JSON.stringify(settings));
  } catch {
    /* ignore */
  }
}

/* ------------------------------------------------------------------ */
/* 结算回顾：只留最近 10 局                                              */
/* ------------------------------------------------------------------ */

export const MAX_RUN_RECORDS = 10;

export function loadRuns<T>(): T[] {
  try {
    const raw = localStorage.getItem(RUNS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]).slice(0, MAX_RUN_RECORDS) : [];
  } catch {
    return [];
  }
}

export function pushRun<T>(record: T, existing: T[]): T[] {
  const next = [record, ...existing].slice(0, MAX_RUN_RECORDS);
  try {
    localStorage.setItem(RUNS_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
}
