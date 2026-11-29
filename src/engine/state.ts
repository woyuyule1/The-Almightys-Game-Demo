import {
  type AssetsState,
  type ContentPack,
  type DifficultyConfig,
  type GameState,
  type HealthMaxPolicy,
  type PlayerIdentity,
  type StatKey,
  type ValueTarget,
  INITIAL_HEALTH_CURRENT,
  INITIAL_HEALTH_MAX,
  SPIRIT_DISABLE_THRESHOLD,
  SPIRIT_MAX,
  SPIRIT_MIN,
  STAT_KEYS,
  STAT_LABELS,
  STAT_MAX,
  STAT_MIN,
} from './types';

export const DEFAULT_HEALTH_POLICY: HealthMaxPolicy = {
  interval: 5,
  youngMaxAge: 40,
  youngDelta: 5,
  oldDelta: -5,
  floor: 0,
  // 每 5 年上限 +5 时，当前生命同步回 5 点（回血手段少，靠这个续命）
  applyToCurrentOnIncrease: true,
  // 40 岁后上限下降：当前生命只在上限以下时才动（20/30 → 20/25，满血 30/30 → 25/25）
  clampCurrentOnDecrease: true,
};

export const DEFAULT_DIFFICULTY: DifficultyConfig = {
  cheatCards: 3,
  rewindCards: 5,
  id: 'default',
};

export function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function clampStat(value: number): number {
  return clamp(Math.round(value), STAT_MIN, STAT_MAX);
}

export function clampSpirit(value: number): number {
  return clamp(Math.round(value), SPIRIT_MIN, SPIRIT_MAX);
}

/** 当前生命钳在 [0, 上限] 之间；上限归零 = 必死，当前生命一起清空 */
export function clampHealthCurrent(state: GameState): void {
  if (state.health.max <= 0) {
    state.health.current = 0;
    return;
  }
  state.health.current = clamp(state.health.current, 0, Math.max(0, state.health.max));
}

/** 创建初始状态。注意：不加载事件、不写快照，那是 startGame 的职责。 */
export function createInitialState(params: {
  player: PlayerIdentity;
  difficulty: DifficultyConfig;
  seed: number;
  healthPolicy?: HealthMaxPolicy;
}): GameState {
  const { player, difficulty, seed } = params;
  const assets: AssetsState = { coins: 0 };
  const stats = {} as Record<StatKey, number>;
  for (const key of STAT_KEYS) stats[key] = 0;

  return {
    player,
    age: 0,
    yearIndex: 0,
    health: { current: INITIAL_HEALTH_CURRENT, max: INITIAL_HEALTH_MAX },
    stats,
    luck: 0,
    spiritSight: 0,
    spiritSightBase: 0,
    assets,
    godCards: {
      cheat: Math.floor(difficulty.cheatCards ?? 0),
      rewind: Math.floor(difficulty.rewindCards ?? 0),
    },
    godCardsDisabled: Boolean(difficulty.disableGodCards),
    godCardsDisabledReason: difficulty.disableGodCards
      ? `${difficulty.label ?? '本难度'}：全程禁用神权卡`
      : undefined,
    debtYears: 0,
    achievements: [],
    worldLineId: 0,
    rewindCount: 0,
    flags: {},
    history: [],
    bonds: [],
    items: [],
    debuffs: [],
    lastResolution: null,
    pendingChoice: null,
    market: {},
    knownOptions: {},
    saveSeed: seed >>> 0,
    randomSeed: seed >>> 0,
    difficulty: { ...difficulty },
    healthPolicy: { ...(params.healthPolicy ?? DEFAULT_HEALTH_POLICY) },
    worldLines: {},
    ending: null,
    pendingEvent: null,
    foresight: null,
    version: 1,
  };
}

/** 每次回溯带来的灵视固定加成 */
export const SPIRIT_PER_REWIND = 5;

/**
 * 灵视是派生值：事件/道具给的基数 + 5 × 已回溯次数。
 * 这样回溯不需要回滚状态，也不会因为反复回溯而线性堆叠。
 */
export function syncSpiritFromBase(state: GameState): void {
  const base = typeof state.spiritSightBase === 'number' ? state.spiritSightBase : state.spiritSight;
  state.spiritSight = clampSpirit(base + SPIRIT_PER_REWIND * state.rewindCount);
  if (state.spiritSight >= SPIRIT_DISABLE_THRESHOLD) {
    state.godCardsDisabled = true;
    state.godCardsDisabledReason = '灵视已满，神权卡被永久禁用';
  }
}

/** 只改「基数」的灵视增减（回溯奖励由 syncSpiritSight 统一算） */
export function addSpiritSightBase(state: GameState, delta: number): void {
  const base = typeof state.spiritSightBase === 'number' ? state.spiritSightBase : state.spiritSight;
  state.spiritSightBase = base + delta;
  syncSpiritFromBase(state);
}

export function setSpiritSightBase(state: GameState, value: number): void {
  state.spiritSightBase = value - SPIRIT_PER_REWIND * state.rewindCount;
  syncSpiritFromBase(state);
}

/** 深拷贝（GameState 只含纯数据） */
export function cloneState(state: GameState): GameState {
  return structuredClone(state);
}

/** 快照用拷贝：先摘掉 worldLines，避免自身递归嵌套 */
export function cloneStateForSnapshot(state: GameState): GameState {
  const shell: GameState = { ...state, worldLines: {} };
  return structuredClone(shell);
}

export function readTarget(state: GameState, target: ValueTarget): number {
  if (target.startsWith('stat:')) {
    const key = target.slice(5) as StatKey;
    return state.stats[key] ?? 0;
  }
  if (target.startsWith('asset:')) {
    const key = target.slice(6);
    return state.assets[key] ?? 0;
  }
  if (target.startsWith('market:')) {
    // 没有行情记录 = 玩家还没持有过，返回 NaN 让所有比较都判否
    // （否则「价格 <= 0.2」这种条件会在开局就成立）
    return state.market?.[target.slice(7)] ?? Number.NaN;
  }
  switch (target) {
    case 'luck':
      return state.luck;
    case 'spiritSight':
      return state.spiritSight;
    case 'health':
      return state.health.current;
    case 'healthMax':
      return state.health.max;
    case 'age':
      return state.age;
    case 'yearIndex':
      return state.yearIndex;
    case 'debtYears':
      return state.debtYears;
    case 'rewindCount':
      return state.rewindCount;
    case 'worldLineId':
      return state.worldLineId;
    default:
      return 0;
  }
}

export function targetLabel(target: string): string {
  if (target.startsWith('stat:')) {
    const key = target.slice(5) as StatKey;
    return STAT_LABELS[key] ?? target;
  }
  if (target.startsWith('asset:')) {
    const key = target.slice(6);
    return key === 'coins' ? '金币' : `资产:${key}`;
  }
  if (target.startsWith('flag:')) return `flag:${target.slice(5)}`;
  if (target.startsWith('market:')) return '行情';
  const labels: Record<string, string> = {
    luck: '幸运',
    spiritSight: '灵视',
    health: '生命',
    healthMax: '生命上限',
    age: '年龄',
    yearIndex: '年份',
    debtYears: '连续负债',
    rewindCount: '回溯次数',
    worldLineId: '世界线',
  };
  return labels[target] ?? target;
}

export function contentHealthPolicy(content: ContentPack): HealthMaxPolicy {
  return { ...DEFAULT_HEALTH_POLICY, ...(content.healthPolicy ?? {}) };
}
