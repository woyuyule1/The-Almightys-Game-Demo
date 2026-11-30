import {
  applyBonusList,
  applyItemStatCaps,
  applySpiritOverflow,
  createBondInstance,
  ensureMarketPrice,
  findBondTemplate,
  findDebuffTemplate,
  findItemTemplate,
} from './collection';
import { forkWorldLine } from './snapshots';
import {
  addSpiritSightBase,
  clampHealthCurrent,
  clampStat,
  setSpiritSightBase,
  syncSpiritFromBase,
} from './state';
import { describeEffect, interpolate } from './text';
import {
  type ContentPack,
  type Effect,
  type EndingConfig,
  type EndingState,
  type EndingTriggerKind,
  type GameState,
  type StatKey,
  SPIRIT_DISABLE_THRESHOLD,
  SPIRIT_MAX,
  STAT_KEYS,
  STAT_LABELS,
  STAT_MAX,
  STAT_MIN,
} from './types';

export interface EffectOutcome {
  /** 已应用效果的可读列表 */
  log: string[];
  /** 系统提示（上限 clamp、卡牌禁用、边界触发等） */
  notices: string[];
  /** 触发的结局（若为脚本结局） */
  endingId: string | null;
  endingKind: EndingTriggerKind | null;
  reason?: string;
  /** 六维边界触发时，具体是哪一维（避免结算时再猜一次） */
  statKey?: StatKey;
}

/** 按六维顺序找第一个到达边界的维度 */
export function firstStatBoundary(state: GameState): { key: StatKey; kind: 'statMax' | 'statMin' } | null {
  for (const key of STAT_KEYS) {
    if (state.stats[key] >= STAT_MAX) return { key, kind: 'statMax' };
    if (state.stats[key] <= STAT_MIN) return { key, kind: 'statMin' };
  }
  return null;
}

/** 灵视满值 -> 永久禁用神权卡 */
export function syncSpiritSight(state: GameState, notices: string[]): void {
  if (state.spiritSight >= SPIRIT_DISABLE_THRESHOLD && !state.godCardsDisabled) {
    state.godCardsDisabled = true;
    notices.push(`灵视达到 ${SPIRIT_MAX}：神权卡已永久禁用`);
  }
}

/**
 * 执行效果列表。
 * 顺序：逐条应用 -> clamp -> 边界检查（六维边界 / 灵视满值 / 生命归零）。
 * 遇到 triggerEnding 立即停止后续效果（结局优先级最高）。
 */
/** 这些效果属于内部设定（标记 / 世界线），不进玩家可见的效果日志 */
const HIDDEN_LOG_EFFECTS = new Set(['setFlag', 'clearFlag', 'enterWorldLine']);

export function applyEffects(
  state: GameState,
  effects: Effect[],
  content?: ContentPack,
): EffectOutcome {
  const log: string[] = [];
  const notices: string[] = [];
  let endingId: string | null = null;
  let endingKind: EndingTriggerKind | null = null;
  let reason: string | undefined;
  let boundaryKey: StatKey | undefined;

  for (const effect of effects) {
    if (effect.type === 'triggerEnding') {
      endingId = effect.endingId;
      endingKind = 'scripted';
      reason = effect.reason;
      log.push(describeEffect(effect));
      break;
    }
    const message = applyOne(state, effect, content);
    if (HIDDEN_LOG_EFFECTS.has(effect.type)) continue;
    // null = 用默认描述；'' = 空操作，不记录
    if (message === null) log.push(describeEffect(effect));
    else if (message !== '') log.push(message);
  }

  normalize(state, notices);
  // 藏品的六维硬上限（养老金账户之类）要在边界判定之前生效，否则会先触发结局
  if (content) {
    notices.push(...applyItemStatCaps(state, content));
    notices.push(...applySpiritOverflow(state, content));
  }

  if (!endingId) {
    const boundary = firstStatBoundary(state);
    if (boundary) {
      endingKind = boundary.kind;
      endingId = '__mapped__';
      boundaryKey = boundary.key;
      reason = `${STAT_LABELS[boundary.key]} ${boundary.kind === 'statMax' ? '达到 100' : '降到 -100'}`;
      notices.push(
        `六维边界触发：${STAT_LABELS[boundary.key]} = ${state.stats[boundary.key]}`,
      );
    }
  }

  if (!endingId && state.health.current <= 0) {
    endingKind = 'healthZero';
    endingId = '__mapped__';
    reason = '生命归零';
    notices.push('生命归零');
  }

  return { log, notices, endingId, endingKind, reason, statKey: boundaryKey };
}

function applyOne(state: GameState, effect: Effect, content?: ContentPack): string | null {
  switch (effect.type) {
    case 'addStat': {
      state.stats[effect.key] = (state.stats[effect.key] ?? 0) + effect.delta;
      break;
    }
    case 'setStat': {
      state.stats[effect.key] = effect.value;
      break;
    }
    case 'multiplyStat': {
      state.stats[effect.key] = (state.stats[effect.key] ?? 0) * effect.factor;
      break;
    }
    case 'addHealth': {
      state.health.current += effect.delta;
      break;
    }
    case 'setHealth': {
      state.health.current = effect.value;
      break;
    }
    case 'addMaxHealth': {
      state.health.max = Math.max(0, state.health.max + effect.delta);
      break;
    }
    case 'addLuck': {
      state.luck += effect.delta;
      break;
    }
    case 'addSpiritSight': {
      addSpiritSightBase(state, effect.delta);
      break;
    }
    case 'addCoins': {
      state.assets.coins = (state.assets.coins ?? 0) + effect.delta;
      break;
    }
    case 'addAsset': {
      state.assets[effect.key] = (state.assets[effect.key] ?? 0) + effect.delta;
      break;
    }
    case 'addCard': {
      state.godCards[effect.card] = Math.max(0, state.godCards[effect.card] + effect.delta);
      break;
    }
    case 'setFlag': {
      state.flags[effect.key] = effect.value;
      break;
    }
    case 'clearFlag': {
      delete state.flags[effect.key];
      break;
    }
    case 'enterWorldLine': {
      // 某些世界线（彩蛋线）不该被这个选项拽走，原地不动即可
      if (effect.unlessWorldLines?.includes(state.worldLineId)) return '';
      const from = state.worldLineId;
      if (from === effect.worldLineId) return '';
      forkWorldLine(state, from, effect.worldLineId);
      state.worldLineId = effect.worldLineId;
      return `进入世界线 ${effect.worldLineId}（原世界线 ${from}）`;
    }
    case 'addItem': {
      const template = content ? findItemTemplate(content, effect.itemId) : null;
      if (content) ensureMarketPrice(state, effect.itemId, content);
      const record = state.items.find((item) => item.itemId === effect.itemId);
      const cap = template
        ? template.unique
          ? 1
          : Math.max(1, template.maxStack ?? 999)
        : 999;
      const current = record?.count ?? 0;
      const next = Math.min(cap, current + Math.max(0, effect.count));
      if (record) record.count = next;
      else state.items.push({ itemId: effect.itemId, count: next, acquiredAtAge: state.age });
      return `获得 ${template?.name ?? effect.itemId} ×${next - current}（共 ${next}）`;
    }
    case 'addBond': {
      const template = content ? findBondTemplate(content, effect.bondId) : null;
      if (!template) return `羁绊内容未配置：${effect.bondId}`;
      if (template.unique && state.bonds.some((bond) => bond.bondId === effect.bondId)) {
        return `${template.name ?? template.id} 已存在`;
      }
      const uid = `${effect.bondId}@${state.worldLineId}@${state.age}@${state.bonds.length}`;
      const bond = createBondInstance(template, state, uid);
      state.bonds.push(bond);
      return `获得羁绊 ${bond.name}`;
    }
    case 'removeBond': {
      const index = state.bonds.findIndex((bond) => bond.bondId === effect.bondId);
      if (index >= 0) {
        const [removed] = state.bonds.splice(index, 1);
        return `失去羁绊 ${removed.name}`;
      }
      return `羁绊不存在：${effect.bondId}`;
    }
    case 'addDebuff': {
      const template = content ? findDebuffTemplate(content, effect.debuffId) : null;
      if (!template) return `debuff 内容未配置：${effect.debuffId}`;
      // 有羁绊要求的中招：没这个羁绊就不生效
      if (effect.requiresBondId && !state.bonds.some((bond) => bond.bondId === effect.requiresBondId)) {
        return null;
      }
      const appliedYear = state.yearIndex + 1;
      const existing = state.debuffs.find((debuff) => debuff.id === template.id);
      // 已经过期的那条不算数：再次获得仍然从第一层开始
      const active = existing && state.yearIndex < existing.expiresAtYear ? existing : null;
      if (existing && !active) {
        state.debuffs = state.debuffs.filter((debuff) => debuff.id !== template.id);
      }

      if (template.stacks) {
        const { durations, descriptions, overflowEndingId } = template.stacks;
        const layer = (active?.layer ?? 0) + 1;
        if (layer > durations.length) {
          state.debuffs = state.debuffs.filter((debuff) => debuff.id !== template.id);
          if (content) {
            setEnding(state, content.endings, 'scripted', overflowEndingId, `${template.name}涨到了第三层`);
          }
          return `${template.name}：${descriptions[descriptions.length - 1]}`;
        }
        const years = Math.max(1, Math.floor(durations[layer - 1]));
        const expiresAtYear = appliedYear + years;
        const description = descriptions[layer - 1] ?? template.description;
        if (active) {
          active.layer = layer;
          active.description = description;
          active.appliedYear = appliedYear;
          active.expiresAtYear = expiresAtYear;
        } else {
          state.debuffs.push({
            id: template.id,
            name: template.name,
            description,
            appliedYear,
            expiresAtYear,
            rules: structuredClone(template.rules ?? []),
            layer,
          });
        }
        return `${template.name}（第 ${layer} 层）：${appliedYear}-${expiresAtYear - 1} 岁期间持续`;
      }

      const years = Math.max(1, Math.floor(effect.durationYears ?? template.defaultDurationYears ?? 1));
      // 授予发生在「当年事件已结算之后」，所以真正生效的是下一年起算的 N 年
      const expiresAtYear = appliedYear + years;
      if (active) {
        active.appliedYear = appliedYear;
        active.expiresAtYear = expiresAtYear;
        return `刷新 ${template.name}：${appliedYear}-${expiresAtYear - 1} 岁期间持续（共 ${years} 年）`;
      }
      state.debuffs.push({
        id: template.id,
        name: template.name,
        description: template.description,
        appliedYear,
        expiresAtYear,
        rules: structuredClone(template.rules ?? []),
      });
      return `感染 ${template.name}：${appliedYear}-${expiresAtYear - 1} 岁期间持续（共 ${years} 年）`;
    }
    case 'removeDebuff': {
      const target = state.debuffs.find((debuff) => debuff.id === effect.debuffId);
      if (!target) return '';
      state.debuffs = state.debuffs.filter((debuff) => debuff.id !== effect.debuffId);
      return `解除 ${target.name}`;
    }
    case 'cureAll': {
      if (state.debuffs.length === 0) return '没有需要治愈的疾病';
      const names = state.debuffs.map((debuff) => debuff.name).join('、');
      state.debuffs = [];
      return `治愈全部疾病（${names}）`;
    }
    default:
      break;
  }
  return null;
}

/** clamp：六维 [-100,100]、灵视 [0,100]、生命 [0, max]、上限不低于 0 */
export function normalize(state: GameState, notices: string[] = []): void {
  for (const key of STAT_KEYS) {
    const raw = state.stats[key] ?? 0;
    const next = clampStat(raw);
    if (next !== raw) notices.push(`${STAT_LABELS[key as StatKey] ?? key} 已修正为 ${next}`);
    state.stats[key] = next;
  }
  // 灵视是派生值：基数 + 5 × 回溯次数
  syncSpiritFromBase(state);
  state.health.max = Math.max(0, Math.round(state.health.max));
  state.health.current = Math.round(state.health.current);
  clampHealthCurrent(state);
  syncSpiritSight(state, notices);
}

/** 解析结局 id：byStat 覆盖 > 通用映射 */
export function resolveEndingId(
  config: EndingConfig,
  kind: EndingTriggerKind,
  statKey?: StatKey,
): string {
  const mapping = config.mapping ?? {};
  if (kind === 'statMax' && statKey) {
    return mapping.byStat?.[statKey]?.max ?? mapping.statMax ?? 'stat_max';
  }
  if (kind === 'statMin' && statKey) {
    return mapping.byStat?.[statKey]?.min ?? mapping.statMin ?? 'stat_min';
  }
  if (kind === 'healthZero') return mapping.healthZero ?? 'health_zero';
  if (kind === 'ageHundred') return mapping.ageHundred ?? 'age_hundred';
  if (kind === 'debtPrison') return mapping.debtPrison ?? 'debt_prison';
  return 'unknown_ending';
}

export function findEndingText(config: EndingConfig, endingId: string, state?: GameState): {
  text: string;
  missing: boolean;
} {
  const def = config.endings?.find((e) => e.id === endingId);
  if (!def || !def.text || def.text.trim() === '') {
    return { text: `内容未配置：请填写 ending id ${endingId}`, missing: true };
  }
  const text = state ? interpolate(def.text, state) : def.text;
  return { text, missing: false };
}

/** 写入结局（文案缺失时给出占位提示） */
export function setEnding(
  state: GameState,
  config: EndingConfig,
  kind: EndingTriggerKind,
  endingId: string,
  reason?: string,
): EndingState {
  const { text, missing } = findEndingText(config, endingId, state);
  const title = config.endings?.find((item) => item.id === endingId)?.title ?? '';
  const endingType = config.endings?.find((item) => item.id === endingId)?.type ?? 'neutral';
  const ending: EndingState = {
    id: endingId,
    kind,
    type: endingType,
    title,
    text,
    missing,
    reason,
    age: state.age,
    worldLineId: state.worldLineId,
  };
  state.ending = ending;
  return ending;
}

/**
 * 把一次效果结算的结局落到状态上，返回最终结局 id。
 * 六维边界用 __mapped__ 占位，由 endings.mapping 解析成真实 id。
 */
export function commitEndingFromOutcome(
  state: GameState,
  config: EndingConfig,
  outcome: EffectOutcome,
): string | null {
  if (!outcome.endingId) return null;
  // 用结算时检测到的维度，不重新猜（同时触多个边界时以这里的结果为准）
  const statKey = outcome.statKey ?? firstStatBoundary(state)?.key;
  const endingId =
    outcome.endingId === '__mapped__'
      ? resolveEndingId(config, outcome.endingKind ?? 'scripted', statKey)
      : outcome.endingId;
  setEnding(state, config, outcome.endingKind ?? 'scripted', endingId, outcome.reason);
  return endingId;
}
