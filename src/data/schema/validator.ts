/**
 * 内容校验器：纯手写，无第三方依赖。
 *
 * 目标：把「配置错误」在加载时挡下来，而不是在游戏中途崩掉。
 * 规则与 README 的 DSL 说明一一对应。
 */
import type {
  Condition,
  ContentPack,
  Effect,
  EventOption,
  GameEventDef,
  HealthMaxPolicy,
  Requirement,
  StatKey,
} from '../../engine/types';
import { isKnownTemplateKey } from '../../engine/text';
import { STAT_KEYS } from '../../engine/types';

export type IssueLevel = 'error' | 'warn';

export interface Issue {
  level: IssueLevel;
  path: string;
  code: string;
  message: string;
}

export interface RawContentFile {
  /** 相对项目根的文件路径，用于报错定位 */
  path: string;
  data: unknown;
}

export const REQUIRED_OPTION_COUNT = 4;

const NUMERIC_OPS = ['>=', '<=', '>', '<', '=='] as const;
const COMPARE_OPS = ['>=', '<=', '>', '<', '==', '!='] as const;

const EFFECT_FIELDS: Record<Effect['type'], string[]> = {
  addStat: ['key', 'delta'],
  setStat: ['key', 'value'],
  multiplyStat: ['key', 'factor'],
  addHealth: ['delta'],
  setHealth: ['value'],
  addMaxHealth: ['delta'],
  addLuck: ['delta'],
  addSpiritSight: ['delta'],
  addCoins: ['delta'],
  addAsset: ['key', 'delta'],
  addCard: ['card', 'delta'],
  setFlag: ['key', 'value'],
  clearFlag: ['key'],
  enterWorldLine: ['worldLineId'],
  addItem: ['itemId', 'count'],
  addBond: ['bondId'],
  removeBond: ['bondId'],
  addDebuff: ['debuffId'],
  removeDebuff: ['debuffId'],
  cureAll: [],
  triggerEnding: ['endingId'],
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function issue(level: IssueLevel, path: string, code: string, message: string): Issue {
  return { level, path, code, message };
}

export function isStatKey(value: unknown): value is StatKey {
  return typeof value === 'string' && (STAT_KEYS as readonly string[]).includes(value);
}

/** target 形如 stat:iq / asset:coins / luck / health ... */
export function validateTarget(
  target: unknown,
  path: string,
  options: { allowFlag: boolean; numericOnly: boolean },
): Issue[] {
  const issues: Issue[] = [];
  if (typeof target !== 'string' || target.length === 0) {
    return [issue('error', path, 'target.type', 'target 必须是非空字符串')];
  }
  if (target.startsWith('flag:')) {
    if (!options.allowFlag) {
      issues.push(issue('error', path, 'target.flag', 'requirement 不支持 flag 目标'));
    }
    if (target.length <= 5) {
      issues.push(issue('error', path, 'target.flagKey', 'flag 目标缺少 key'));
    }
    return issues;
  }
  if (target.startsWith('stat:')) {
    if (!isStatKey(target.slice(5))) {
      issues.push(issue('error', path, 'target.stat', `未知六维 key: ${target.slice(5)}`));
    }
    return issues;
  }
  if (target.startsWith('asset:')) {
    if (target.length <= 6) {
      issues.push(issue('error', path, 'target.assetKey', 'asset 目标缺少 key'));
    }
    return issues;
  }
  if (target.startsWith('market:')) {
    if (target.length <= 7) {
      issues.push(issue('error', path, 'target.marketKey', 'market 目标缺少 key'));
    }
    return issues;
  }
  if (target.startsWith('item:')) {
    if (target.length <= 5) {
      issues.push(issue('error', path, 'target.itemKey', 'item 目标缺少 id'));
    }
    return issues;
  }
  if (target.startsWith('bond:')) {
    if (target.length <= 5) {
      issues.push(issue('error', path, 'target.bondKey', 'bond 目标缺少 id'));
    }
    return issues;
  }
  if (target.startsWith('ending:')) {
    if (target.length <= 7) {
      issues.push(issue('error', path, 'target.endingKey', 'ending 目标缺少 id'));
    }
    return issues;
  }
  if (target.startsWith('difficulty:')) {
    if (target.length <= 11) {
      issues.push(issue('error', path, 'target.difficultyKey', 'difficulty 目标缺少 id'));
    }
    return issues;
  }
  if (target.startsWith('endingType:')) {
    if (target.length <= 11) {
      issues.push(issue('error', path, 'target.endingTypeKey', 'endingType 目标缺少类型'));
    }
    return issues;
  }
  if (target === 'difficultyRank' || target === 'endingGood') return issues;
  if (target.startsWith('event:')) {
    if (target.length <= 6) {
      issues.push(issue('error', path, 'target.eventKey', 'event 目标缺少 id'));
    }
    return issues;
  }
  const allowed = [
    'luck',
    'spiritSight',
    'health',
    'healthMax',
    'age',
    'yearIndex',
    'debtYears',
    'rewindCount',
    'worldLineId',
  ];
  if (!allowed.includes(target)) {
    issues.push(issue('error', path, 'target.unknown', `未知 target: ${target}`));
  }
  return issues;
}

export function validateRequirement(raw: unknown, path: string): Issue[] {
  if (!isRecord(raw)) return [issue('error', path, 'requirement.type', 'requirement 必须是对象')];
  const issues = validateTarget(raw.target, `${path}.target`, { allowFlag: false, numericOnly: true });
  if (typeof raw.op !== 'string' || !(NUMERIC_OPS as readonly string[]).includes(raw.op)) {
    issues.push(issue('error', `${path}.op`, 'requirement.op', `op 必须是 ${NUMERIC_OPS.join(' / ')}`));
  }
  if (!isNumber(raw.value)) {
    issues.push(issue('error', `${path}.value`, 'requirement.value', 'value 必须是数字'));
  }
  if (raw.luckFallback !== undefined && typeof raw.luckFallback !== 'boolean') {
    issues.push(issue('error', `${path}.luckFallback`, 'requirement.luckFallback', 'luckFallback 必须是布尔值'));
  }
  return issues;
}

export function validateCondition(raw: unknown, path: string): Issue[] {
  if (!isRecord(raw)) return [issue('error', path, 'condition.type', 'condition 必须是对象')];
  const issues = validateTarget(raw.target, `${path}.target`, { allowFlag: true, numericOnly: false });
  const op = raw.op;
  if (typeof op !== 'string' || !(COMPARE_OPS as readonly string[]).includes(op)) {
    issues.push(issue('error', `${path}.op`, 'condition.op', `op 必须是 ${COMPARE_OPS.join(' / ')}`));
    return issues;
  }
  const value = raw.value;
  if (op === '==' || op === '!=') {
    if (!['number', 'string', 'boolean'].includes(typeof value)) {
      issues.push(issue('error', `${path}.value`, 'condition.value', 'value 必须是数字/字符串/布尔'));
    }
  } else if (!isNumber(value)) {
    issues.push(issue('error', `${path}.value`, 'condition.value', '数值比较的 value 必须是数字'));
  }
  return issues;
}

export function validateEffect(raw: unknown, path: string, statKeysOnly = false): Issue[] {
  if (!isRecord(raw)) return [issue('error', path, 'effect.type', 'effect 必须是对象')];
  const type = raw.type;
  if (typeof type !== 'string' || !(type in EFFECT_FIELDS)) {
    return [issue('error', `${path}.type`, 'effect.unknown', `未知效果类型: ${String(type)}`)];
  }
  const issues: Issue[] = [];
  const effectiveType = type as Effect['type'];
  for (const field of EFFECT_FIELDS[effectiveType]) {
    if (raw[field] === undefined) {
      issues.push(issue('error', `${path}.${field}`, 'effect.missingField', `${effectiveType} 缺少字段 ${field}`));
    }
  }
  const numericFields = ['delta', 'value', 'count', 'worldLineId', 'durationYears', 'factor'];
  for (const field of numericFields) {
    if (raw[field] !== undefined && !isNumber(raw[field])) {
      // setFlag.value 允许字符串/布尔
      if (!(effectiveType === 'setFlag' && field === 'value')) {
        issues.push(issue('error', `${path}.${field}`, 'effect.fieldType', `${field} 必须是数字`));
      }
    }
  }
  if ((effectiveType === 'addStat' || effectiveType === 'setStat' || effectiveType === 'multiplyStat') && raw.key !== undefined) {
    if (!isStatKey(raw.key)) {
      issues.push(issue('error', `${path}.key`, 'effect.statKey', `未知六维 key: ${String(raw.key)}`));
    }
  }
  if (effectiveType === 'addCard' && raw.card !== undefined) {
    if (raw.card !== 'cheat' && raw.card !== 'rewind') {
      issues.push(issue('error', `${path}.card`, 'effect.card', 'card 只能是 cheat / rewind'));
    }
  }
  if (effectiveType === 'setFlag' && raw.key !== undefined) {
    if (typeof raw.key !== 'string' || raw.key.length === 0) {
      issues.push(issue('error', `${path}.key`, 'effect.flagKey', 'setFlag.key 必须是非空字符串'));
    }
    if (!['number', 'string', 'boolean'].includes(typeof raw.value) && raw.value !== undefined) {
      issues.push(issue('error', `${path}.value`, 'effect.flagValue', 'setFlag.value 必须是数字/字符串/布尔'));
    }
  }
  if ((effectiveType === 'addItem' || effectiveType === 'addBond' || effectiveType === 'removeBond') ) {
    const idField = effectiveType === 'addItem' ? 'itemId' : 'bondId';
    if (raw[idField] !== undefined && (typeof raw[idField] !== 'string' || (raw[idField] as string).length === 0)) {
      issues.push(issue('error', `${path}.${idField}`, 'effect.refId', `${idField} 必须是非空字符串`));
    }
  }
  if (effectiveType === 'triggerEnding' && raw.endingId !== undefined) {
    if (typeof raw.endingId !== 'string' || raw.endingId.length === 0) {
      issues.push(issue('error', `${path}.endingId`, 'effect.endingId', 'triggerEnding.endingId 必须是非空字符串'));
    }
  }
  if (statKeysOnly && effectiveType === 'triggerEnding') {
    issues.push(issue('warn', path, 'effect.endingInOption', '选项内触发结局：确认这是预期行为'));
  }
  return issues;
}

export function validateOption(raw: unknown, path: string): Issue[] {
  if (!isRecord(raw)) return [issue('error', path, 'option.type', 'option 必须是对象')];
  const issues: Issue[] = [];
  if (typeof raw.id !== 'string' || raw.id.length === 0) {
    issues.push(issue('error', `${path}.id`, 'option.id', 'option.id 必须是非空字符串'));
  }
  if (typeof raw.text !== 'string') {
    issues.push(issue('error', `${path}.text`, 'option.text', 'option.text 必须是字符串（可用 TODO 占位）'));
  }
  if (!Array.isArray(raw.successEffects)) {
    issues.push(issue('error', `${path}.successEffects`, 'option.successEffects', 'successEffects 必须是数组'));
  } else {
    raw.successEffects.forEach((effect, i) => {
      issues.push(...validateEffect(effect, `${path}.successEffects[${i}]`, true));
    });
  }
  if (raw.failureEffects !== undefined) {
    if (!Array.isArray(raw.failureEffects)) {
      issues.push(issue('error', `${path}.failureEffects`, 'option.failureEffects', 'failureEffects 必须是数组'));
    } else {
      raw.failureEffects.forEach((effect, i) => {
        issues.push(...validateEffect(effect, `${path}.failureEffects[${i}]`, true));
      });
    }
  }
  if (raw.requirements !== undefined) {
    if (!Array.isArray(raw.requirements)) {
      issues.push(issue('error', `${path}.requirements`, 'option.requirements', 'requirements 必须是数组'));
    } else {
      raw.requirements.forEach((req, i) => {
        issues.push(...validateRequirement(req, `${path}.requirements[${i}]`));
      });
    }
  }
  for (const field of ['allowFailure'] as const) {
    if (raw[field] !== undefined && typeof raw[field] !== 'boolean') {
      issues.push(issue('error', `${path}.${field}`, 'option.fieldType', `${field} 必须是布尔值`));
    }
  }
  if (raw.resolutionMode !== undefined && !['normal', 'rewindRequired'].includes(String(raw.resolutionMode))) {
    issues.push(issue('error', `${path}.resolutionMode`, 'option.resolutionMode', 'resolutionMode 只能是 normal / rewindRequired'));
  }
  if (raw.rewindTargetWorldLineId !== undefined && !isNumber(raw.rewindTargetWorldLineId)) {
    issues.push(issue('error', `${path}.rewindTargetWorldLineId`, 'option.rewindTarget', 'rewindTargetWorldLineId 必须是数字'));
  }
  return issues;
}

export interface EventValidationContext {
  /** 已知结局 id（用于提醒 triggerEnding 指向不存在的结局） */
  endingIds?: Set<string>;
  /** 严格模式：文件来自正式内容目录 */
  strict?: boolean;
}

export function validateEventDef(
  raw: unknown,
  path: string,
  ctx: EventValidationContext = {},
): Issue[] {
  if (!isRecord(raw)) return [issue('error', path, 'event.type', '事件必须是对象')];
  const issues: Issue[] = [];

  if (typeof raw.id !== 'string' || raw.id.trim() === '') {
    issues.push(issue('error', `${path}.id`, 'event.id', '事件缺少 id'));
  }
  if (typeof raw.title !== 'string') {
    issues.push(issue('error', `${path}.title`, 'event.title', '事件缺少 title'));
  }
  if (typeof raw.text !== 'string') {
    issues.push(issue('error', `${path}.text`, 'event.text', '事件缺少 text（允许 TODO 占位）'));
  }

  if (raw.year !== undefined && !isNumber(raw.year)) {
    issues.push(issue('error', `${path}.year`, 'event.year', 'year 必须是数字'));
  }
  if (raw.yearRange !== undefined) {
    if (!Array.isArray(raw.yearRange) || raw.yearRange.length !== 2 || !raw.yearRange.every(isNumber)) {
      issues.push(issue('error', `${path}.yearRange`, 'event.yearRange', 'yearRange 必须是 [min, max] 数字元组'));
    } else if (raw.yearRange[0] > raw.yearRange[1]) {
      issues.push(issue('error', `${path}.yearRange`, 'event.yearRangeOrder', 'yearRange 起点不能大于终点'));
    }
  }
  if (raw.year !== undefined && raw.yearRange !== undefined) {
    issues.push(issue('warn', `${path}`, 'event.bothAge', '同时配置 year 与 yearRange：year 优先'));
  }
  if (raw.priority !== undefined && !isNumber(raw.priority)) {
    issues.push(issue('error', `${path}.priority`, 'event.priority', 'priority 必须是数字'));
  }
  if (raw.weight !== undefined && !isNumber(raw.weight)) {
    issues.push(issue('error', `${path}.weight`, 'event.weight', 'weight 必须是数字'));
  }
  if (raw.previewAll !== undefined && typeof raw.previewAll !== 'boolean') {
    issues.push(issue('error', `${path}.previewAll`, 'event.previewAll', 'previewAll 必须是布尔值'));
  }

  if (raw.easterEgg !== undefined) {
    const egg = raw.easterEgg;
    if (!isRecord(egg)) {
      issues.push(issue('error', `${path}.easterEgg`, 'event.easterEgg', 'easterEgg 必须是对象'));
    } else {
      for (const field of ['worldLineId', 'returnWorldLineId'] as const) {
        if (!isNumber(egg[field])) {
          issues.push(issue('error', `${path}.easterEgg.${field}`, 'event.easterEgg', `${field} 必须是数字`));
        }
      }
      if (typeof egg.exitOptionId !== 'string' || egg.exitOptionId.length === 0) {
        issues.push(
          issue('error', `${path}.easterEgg.exitOptionId`, 'event.easterEgg', 'exitOptionId 必填，且必须是本事件里存在的选项'),
        );
      }
      if (typeof egg.variantEventId !== 'string' || egg.variantEventId.length === 0) {
        issues.push(issue('error', `${path}.easterEgg.variantEventId`, 'event.easterEgg', 'variantEventId 必填'));
      }
      if (
        typeof egg.exitOptionId === 'string' &&
        Array.isArray(raw.options) &&
        !raw.options.some((o) => isRecord(o) && o.id === egg.exitOptionId)
      ) {
        issues.push(
          issue('warn', `${path}.easterEgg.exitOptionId`, 'event.easterEgg', `exitOptionId ${egg.exitOptionId} 不是本事件的选项`),
        );
      }
    }
  }

  issues.push(...validateTemplateVars(raw, path));

  if (raw.conditions !== undefined) {
    if (!Array.isArray(raw.conditions)) {
      issues.push(issue('error', `${path}.conditions`, 'event.conditions', 'conditions 必须是数组'));
    } else {
      raw.conditions.forEach((c, i) => issues.push(...validateCondition(c, `${path}.conditions[${i}]`)));
    }
  }

  if (raw.worldLineConditions !== undefined) {
    const w = raw.worldLineConditions;
    if (!isRecord(w)) {
      issues.push(issue('error', `${path}.worldLineConditions`, 'event.worldLine', 'worldLineConditions 必须是对象'));
    } else {
      if (w.worldLineId !== undefined && !isNumber(w.worldLineId)) {
        issues.push(issue('error', `${path}.worldLineConditions.worldLineId`, 'event.worldLineId', 'worldLineId 必须是数字'));
      }
      if (w.minRewindCount !== undefined && !isNumber(w.minRewindCount)) {
        issues.push(issue('error', `${path}.worldLineConditions.minRewindCount`, 'event.minRewind', 'minRewindCount 必须是数字'));
      }
      if (w.flags !== undefined && !isRecord(w.flags)) {
        issues.push(issue('error', `${path}.worldLineConditions.flags`, 'event.worldLineFlags', 'flags 必须是对象'));
      }
    }
  }

  if (!Array.isArray(raw.options)) {
    issues.push(issue('error', `${path}.options`, 'event.options', 'options 必须是数组'));
    return issues;
  }
  if (raw.options.length !== REQUIRED_OPTION_COUNT) {
    issues.push(
      issue(
        'error',
        `${path}.options`,
        'event.options.length',
        `事件必须恰好 ${REQUIRED_OPTION_COUNT} 个选项，当前 ${raw.options.length} 个`,
      ),
    );
  }
  const seen = new Set<string>();
  raw.options.forEach((opt, i) => {
    issues.push(...validateOption(opt, `${path}.options[${i}]`));
    if (isRecord(opt) && typeof opt.id === 'string') {
      if (seen.has(opt.id)) {
        issues.push(issue('error', `${path}.options[${i}].id`, 'event.optionIdDuplicate', `选项 id 重复: ${opt.id}`));
      }
      seen.add(opt.id);
    }
  });

  if (ctx.endingIds && ctx.endingIds.size > 0) {
    const scan = (effects: unknown, p: string) => {
      if (!Array.isArray(effects)) return;
      effects.forEach((e, i) => {
        if (isRecord(e) && e.type === 'triggerEnding' && typeof e.endingId === 'string') {
          if (!ctx.endingIds!.has(e.endingId)) {
            issues.push(
              issue('warn', `${p}[${i}].endingId`, 'effect.endingNotFound', `结局 ${e.endingId} 未在 endings 配置中定义`),
            );
          }
        }
      });
    };
    raw.options.forEach((opt, i) => {
      if (!isRecord(opt)) return;
      scan(opt.successEffects, `${path}.options[${i}].successEffects`);
      scan(opt.failureEffects, `${path}.options[${i}].failureEffects`);
    });
  }

  return issues;
}

export function validateEndings(raw: unknown, path: string): Issue[] {
  if (!isRecord(raw)) return [issue('error', path, 'endings.type', 'endings 必须是对象')];
  const issues: Issue[] = [];
  if (!Array.isArray(raw.endings)) {
    return [issue('error', `${path}.endings`, 'endings.list', 'endings 必须是数组')];
  }
  const ids = new Set<string>();
  raw.endings.forEach((item, i) => {
    if (!isRecord(item)) {
      issues.push(issue('error', `${path}.endings[${i}]`, 'ending.type', '结局必须是对象'));
      return;
    }
    if (typeof item.id !== 'string' || item.id.length === 0) {
      issues.push(issue('error', `${path}.endings[${i}].id`, 'ending.id', '结局缺少 id'));
    } else if (ids.has(item.id)) {
      issues.push(issue('error', `${path}.endings[${i}].id`, 'ending.duplicate', `结局 id 重复: ${item.id}`));
    } else {
      ids.add(item.id);
    }
    if (typeof item.text !== 'string') {
      issues.push(issue('error', `${path}.endings[${i}].text`, 'ending.text', '结局 text 必须是字符串（可留空表示未配置）'));
    }
  });
  if (!isRecord(raw.mapping)) {
    issues.push(issue('error', `${path}.mapping`, 'endings.mapping', 'endings 缺少 mapping'));
  } else {
    for (const key of ['statMax', 'statMin', 'healthZero', 'ageHundred', 'debtPrison']) {
      const value = raw.mapping[key];
      if (value !== undefined && typeof value !== 'string') {
        issues.push(issue('error', `${path}.mapping.${key}`, 'endings.mappingValue', `${key} 必须是结局 id 字符串`));
      } else if (typeof value === 'string' && !ids.has(value)) {
        issues.push(issue('warn', `${path}.mapping.${key}`, 'endings.mappingMissing', `mapping.${key} 指向未定义结局 ${value}`));
      }
    }
    if (raw.mapping.byStat !== undefined && !isRecord(raw.mapping.byStat)) {
      issues.push(issue('error', `${path}.mapping.byStat`, 'endings.byStat', 'byStat 必须是对象'));
    }
  }
  return issues;
}

export function validateMarketConfig(value: unknown, path: string): Issue[] {
  const issues: Issue[] = [];
  if (!isRecord(value)) {
    return [issue('error', path, 'rules.market', 'market 必须是对象')];
  }
  if (!isNumber(value.halvingEveryYears) || (value.halvingEveryYears as number) <= 0) {
    issues.push(issue('error', `${path}.halvingEveryYears`, 'rules.market', 'halvingEveryYears 必须是 >0 的数字'));
  }
  if (value.halvingOffsetYears !== undefined && !isNumber(value.halvingOffsetYears)) {
    issues.push(issue('error', `${path}.halvingOffsetYears`, 'rules.market', 'halvingOffsetYears 必须是数字'));
  }
  return issues;
}

export function validateHealthPolicy(raw: unknown, path: string): Issue[] {
  if (!isRecord(raw)) return [issue('error', path, 'policy.type', 'healthPolicy 必须是对象')];
  const issues: Issue[] = [];
  const numeric: (keyof HealthMaxPolicy)[] = [
    'interval',
    'youngMaxAge',
    'youngDelta',
    'oldDelta',
    'floor',
  ];
  for (const key of numeric) {
    if (raw[key] !== undefined && !isNumber(raw[key])) {
      issues.push(issue('error', `${path}.${key}`, 'policy.field', `${key} 必须是数字`));
    }
  }
  for (const key of ['applyToCurrentOnIncrease', 'clampCurrentOnDecrease'] as const) {
    if (raw[key] !== undefined && typeof raw[key] !== 'boolean') {
      issues.push(issue('error', `${path}.${key}`, 'policy.field', `${key} 必须是布尔值`));
    }
  }
  return issues;
}

export function validateDifficulty(raw: unknown, path: string): Issue[] {
  if (!isRecord(raw)) return [issue('error', path, 'difficulty.type', '难度配置必须是对象')];
  const issues: Issue[] = [];
  for (const key of ['cheatCards', 'rewindCards'] as const) {
    if (!isNumber(raw[key]) || (raw[key] as number) < 0) {
      issues.push(issue('error', `${path}.${key}`, 'difficulty.field', `${key} 必须是非负数字`));
    }
  }
  if (raw.presets !== undefined) {
    if (!Array.isArray(raw.presets) || raw.presets.length === 0) {
      issues.push(issue('error', `${path}.presets`, 'difficulty.presets', 'presets 必须是非空数组'));
    } else {
      raw.presets.forEach((preset, index) => {
        const p = `${path}.presets[${index}]`;
        if (!isRecord(preset)) {
          issues.push(issue('error', p, 'difficulty.presetShape', '难度档位必须是对象'));
          return;
        }
        if (typeof preset.id !== 'string' || preset.id === '') {
          issues.push(issue('error', `${p}.id`, 'difficulty.presetId', '难度档位缺少 id'));
        }
        if (typeof preset.label !== 'string' || preset.label === '') {
          issues.push(issue('error', `${p}.label`, 'difficulty.presetLabel', '难度档位缺少 label'));
        }
        for (const key of ['cheatCards', 'rewindCards'] as const) {
          if (!isNumber(preset[key]) || (preset[key] as number) < 0) {
            issues.push(issue('error', `${p}.${key}`, 'difficulty.field', `${key} 必须是非负数字`));
          }
        }
        if (preset.talentMultiplier !== undefined && (!isNumber(preset.talentMultiplier) || (preset.talentMultiplier as number) < 0)) {
          issues.push(issue('error', `${p}.talentMultiplier`, 'difficulty.multiplier', 'talentMultiplier 必须是非负数字'));
        }
      });
    }
  }
  return issues;
}

export function validateNamePools(raw: unknown, path: string): Issue[] {
  if (!isRecord(raw)) return [issue('error', path, 'names.type', 'names 必须是对象')];
  const issues: Issue[] = [];
  for (const key of ['surnames', 'givenChars'] as const) {
    if (!Array.isArray(raw[key]) || (raw[key] as unknown[]).length === 0) {
      issues.push(issue('error', `${path}.${key}`, 'names.field', `${key} 必须是非空数组`));
    }
  }
  return issues;
}

/* ------------------------------------------------------------------ */
/* 内容授权 lint：不允许 agent 自创剧情                                 */
/* ------------------------------------------------------------------ */

export const TODO_MARKERS = ['TODO', 'todo', '待填写', '待补'];

export function looksLikeTodo(text: string): boolean {
  if (!text || text.trim() === '') return true;
  return TODO_MARKERS.some((marker) => text.includes(marker));
}

/**
 * 正式内容目录的剧情授权检查：
 * 事件的 text 要么是 TODO 占位，要么必须显式声明 _meta.authoredBy === 'user'。
 * 这样「引擎作者顺手编剧情」会被测试直接拦下来。
 */
/** 教学关（世界线 -1）由工具生成，允许 agent 文案 */
export function isTutorialEvent(event: unknown): boolean {
  if (!isRecord(event)) return false;
  const worldLine = isRecord(event.worldLineConditions) ? event.worldLineConditions : null;
  return worldLine?.worldLineId === -1;
}

/**
 * 允许 agent 写正文的两种情况：
 * 1. 教学关（世界线 -1）；
 * 2. 作者明确委托生成的内容（`_meta.commissioned === true`，待作者验收）。
 * 除此之外的正文必须 authoredBy: "user"。
 */
const TEMPLATE_RE = /\{\{\s*([a-zA-Z0-9_:]+)\s*\}\}/g;

/** 扫一遍事件里所有玩家可见文本，检查 {{变量}} 是否拼错（大小写敏感） */
export function validateTemplateVars(event: unknown, path: string): Issue[] {
  if (!isRecord(event)) return [];
  const issues: Issue[] = [];
  const scan = (value: unknown, where: string) => {
    if (typeof value !== 'string') return;
    for (const match of value.matchAll(TEMPLATE_RE)) {
      if (!isKnownTemplateKey(match[1])) {
        issues.push(
          issue('error', where, 'content.templateVar', `未知的模板变量 {{${match[1]}}}（大小写敏感）`),
        );
      }
    }
  };

  scan(event.text, `${path}.text`);
  const options = Array.isArray(event.options) ? event.options : [];
  options.forEach((option, i) => {
    if (!isRecord(option)) return;
    for (const field of ['text', 'successText', 'failureText', 'previewText'] as const) {
      scan(option[field], `${path}.options[${i}].${field}`);
    }
  });
  return issues;
}

export function allowsAgentText(event: unknown): boolean {
  if (isTutorialEvent(event)) return true;
  if (!isRecord(event)) return false;
  const meta = isRecord(event._meta) ? event._meta : {};
  return meta.authoredBy === 'agent' && meta.commissioned === true;
}

export function lintAuthoredContent(event: unknown, path: string): Issue[] {
  if (!isRecord(event)) return [];
  const issues: Issue[] = [];
  const text = typeof event.text === 'string' ? event.text : '';
  const meta = isRecord(event._meta) ? event._meta : {};
  const authoredBy = meta.authoredBy;
  const tutorial = allowsAgentText(event);
  if (!looksLikeTodo(text) && authoredBy !== 'user' && !tutorial) {
    issues.push(
      issue(
        'error',
        `${path}.text`,
        'content.unattributed',
        '非 TODO 的剧情文案必须在 _meta.authoredBy 标记为 "user"（正式内容只能由作者提供）',
      ),
    );
  }
  const options = Array.isArray(event.options) ? event.options : [];
  options.forEach((opt, i) => {
    if (!isRecord(opt)) return;
    for (const field of ['successText', 'failureText'] as const) {
      const value = opt[field];
      if (typeof value === 'string' && !looksLikeTodo(value) && authoredBy !== 'user' && !tutorial) {
        issues.push(
          issue(
            'error',
            `${path}.options[${i}].${field}`,
            'content.unattributed',
            '非 TODO 的结果文案必须在 _meta.authoredBy 标记为 "user"',
          ),
        );
      }
    }
  });
  return issues;
}

/* ------------------------------------------------------------------ */
/* 羁绊 / 道具                                                          */
/* ------------------------------------------------------------------ */

export function validateBonusList(raw: unknown, path: string): Issue[] {
  if (!Array.isArray(raw)) {
    return [issue('error', path, 'bonus.type', '加成一览必须是数组')];
  }
  const issues: Issue[] = [];
  raw.forEach((item, i) => {
    if (!isRecord(item)) {
      issues.push(issue('error', `${path}[${i}]`, 'bonus.type', '加成必须是对象'));
      return;
    }
    const target = item.target;
    if (typeof target !== 'string' || (target !== 'all' && !isStatKey(target.slice(5)))) {
      issues.push(issue('error', `${path}[${i}].target`, 'bonus.target', 'target 只能是 "all" 或 "stat:<key>"'));
    }
    if (!isNumber(item.value)) {
      issues.push(issue('error', `${path}[${i}].value`, 'bonus.value', 'value 必须是数字'));
    }
  });
  return issues;
}

const ACHIEVEMENT_QUALITIES = ['crazy', 'rare', 'epic', 'legendary'];

export function validateAchievements(raw: unknown, path: string): Issue[] {
  const issues: Issue[] = [];
  if (!isRecord(raw) || !Array.isArray(raw.achievements)) {
    return [issue('error', path, 'achievements.list', '成就文件缺少 achievements 数组')];
  }
  const ids = new Set<string>();
  raw.achievements.forEach((entry, index) => {
    const p = `${path}.achievements[${index}]`;
    if (!isRecord(entry)) {
      issues.push(issue('error', p, 'achievement.shape', '成就必须是对象'));
      return;
    }
    const id = entry.id;
    if (typeof id !== 'string' || id.trim() === '') {
      issues.push(issue('error', `${p}.id`, 'achievement.id', '成就缺少 id'));
    } else if (ids.has(id)) {
      issues.push(issue('error', `${p}.id`, 'achievement.idDuplicate', `成就 id 重复: ${id}`));
    } else {
      ids.add(id);
    }
    if (typeof entry.name !== 'string' || entry.name.trim() === '') {
      issues.push(issue('error', `${p}.name`, 'achievement.name', '成就缺少名字'));
    }
    if (!ACHIEVEMENT_QUALITIES.includes(String(entry.quality))) {
      issues.push(
        issue('error', `${p}.quality`, 'achievement.quality', '品质只能是 crazy / rare / epic / legendary'),
      );
    }
    if (entry.description !== undefined && typeof entry.description !== 'string') {
      issues.push(issue('error', `${p}.description`, 'achievement.description', '描述必须是字符串'));
    }
    if (!Array.isArray(entry.condition) || entry.condition.length === 0) {
      issues.push(issue('error', `${p}.condition`, 'achievement.condition', '成就缺少解锁条件'));
    } else {
      entry.condition.forEach((cond, i) => issues.push(...validateCondition(cond, `${p}.condition[${i}]`)));
    }
  });
  return issues;
}

const TALENT_EFFECT_TYPES = [
  'initStat',
  'initSpiritSight',
  'initCoins',
  'initLuck',
  'initCard',
  'initHealth',
  'initMaxHealth',
  'initItem',
  'ageStat',
  'ageItem',
  'slotBonus',
];

export function validateTalents(raw: unknown, path: string): Issue[] {
  const issues: Issue[] = [];
  if (!isRecord(raw) || !Array.isArray(raw.talents)) {
    return [issue('error', path, 'talents.list', '天赋文件缺少 talents 数组')];
  }
  const ids = new Set<string>();
  raw.talents.forEach((entry, index) => {
    const p = `${path}.talents[${index}]`;
    if (!isRecord(entry)) {
      issues.push(issue('error', p, 'talent.shape', '天赋必须是对象'));
      return;
    }
    const id = entry.id;
    if (typeof id !== 'string' || id.trim() === '') {
      issues.push(issue('error', `${p}.id`, 'talent.id', '天赋缺少 id'));
    } else if (ids.has(id)) {
      issues.push(issue('error', `${p}.id`, 'talent.idDuplicate', `天赋 id 重复: ${id}`));
    } else {
      ids.add(id);
    }
    if (typeof entry.name !== 'string' || entry.name.trim() === '') {
      issues.push(issue('error', `${p}.name`, 'talent.name', '天赋缺少名字'));
    }
    if (!ACHIEVEMENT_QUALITIES.includes(String(entry.quality))) {
      issues.push(
        issue('error', `${p}.quality`, 'talent.quality', '品质只能是 crazy / rare / epic / legendary'),
      );
    }
    if (typeof entry.description !== 'string') {
      issues.push(issue('error', `${p}.description`, 'talent.description', '天赋缺少描述'));
    }
    if (!isNumber(entry.cost)) {
      issues.push(issue('error', `${p}.cost`, 'talent.cost', '天赋缺少 cost（可以是负数）'));
    }
    if (!Array.isArray(entry.effects) || entry.effects.length === 0) {
      issues.push(issue('error', `${p}.effects`, 'talent.effects', '天赋缺少效果'));
    } else {
      entry.effects.forEach((effect, i) => {
        const ep = `${p}.effects[${i}]`;
        if (!isRecord(effect)) {
          issues.push(issue('error', ep, 'talent.effectShape', '效果必须是对象'));
          return;
        }
        if (!TALENT_EFFECT_TYPES.includes(String(effect.type))) {
          issues.push(issue('error', ep, 'talent.effectType', `未知天赋效果: ${String(effect.type)}`));
          return;
        }
        if ((effect.type === 'initStat' || effect.type === 'ageStat') && !isStatKey(String(effect.key))) {
          issues.push(
            issue(
              'error',
              `${ep}.key`,
              'talent.statKey',
              `六维 key 无效：「${String(effect.key)}」，可用的是 iq / eq / fq / stamina / charm / anxiety`,
            ),
          );
        }
        if ((effect.type === 'initItem' || effect.type === 'ageItem') && typeof effect.itemId !== 'string') {
          issues.push(issue('error', `${ep}.itemId`, 'talent.itemId', '天赋效果缺少 itemId'));
        }
        if ((effect.type === 'ageStat' || effect.type === 'ageItem') && !isNumber(effect.age)) {
          issues.push(issue('error', `${ep}.age`, 'talent.age', '年龄型天赋效果缺少 age'));
        }
      });
    }
  });
  return issues;
}

export function validateBondTemplates(raw: unknown, path: string): Issue[] {
  if (!isRecord(raw) || !Array.isArray(raw.bonds)) {
    return [issue('error', path, 'bonds.list', '羁绊文件需要 { "bonds": [...] }')];
  }
  const issues: Issue[] = [];
  const ids = new Set<string>();
  raw.bonds.forEach((bond, i) => {
    const p = `${path}.bonds[${i}]`;
    if (!isRecord(bond)) {
      issues.push(issue('error', p, 'bond.type', '羁绊模板必须是对象'));
      return;
    }
    if (typeof bond.id !== 'string' || bond.id.length === 0) {
      issues.push(issue('error', `${p}.id`, 'bond.id', '羁绊缺少 id'));
    } else if (ids.has(bond.id)) {
      issues.push(issue('error', `${p}.id`, 'bond.duplicate', `羁绊 id 重复: ${bond.id}`));
    } else {
      ids.add(bond.id);
    }
    if (typeof bond.description !== 'string') {
      issues.push(issue('error', `${p}.description`, 'bond.description', '羁绊缺少 description'));
    }
    // upkeep 允许为负：负数表示「倒贴」（小丽的包养费）
    if (!isNumber(bond.upkeep)) {
      issues.push(issue('error', `${p}.upkeep`, 'bond.upkeep', 'upkeep 必须是数字'));
    }
    if (bond.bonuses !== undefined) issues.push(...validateBonusList(bond.bonuses, `${p}.bonuses`));
    if (bond.kind !== undefined && !['child', 'companion', 'spirit', 'other'].includes(String(bond.kind))) {
      issues.push(issue('error', `${p}.kind`, 'bond.kind', 'kind 只能是 child / companion / spirit / other'));
    }
  });
  return issues;
}

export function validateItemTemplates(raw: unknown, path: string): Issue[] {
  if (!isRecord(raw) || !Array.isArray(raw.items)) {
    return [issue('error', path, 'items.list', '道具文件需要 { "items": [...] }')];
  }
  const issues: Issue[] = [];
  const ids = new Set<string>();
  raw.items.forEach((item, i) => {
    const p = `${path}.items[${i}]`;
    if (!isRecord(item)) {
      issues.push(issue('error', p, 'item.type', '道具模板必须是对象'));
      return;
    }
    if (typeof item.id !== 'string' || item.id.length === 0) {
      issues.push(issue('error', `${p}.id`, 'item.id', '道具缺少 id'));
    } else if (ids.has(item.id)) {
      issues.push(issue('error', `${p}.id`, 'item.duplicate', `道具 id 重复: ${item.id}`));
    } else {
      ids.add(item.id);
    }
    if (typeof item.name !== 'string' || item.name.length === 0) {
      issues.push(issue('error', `${p}.name`, 'item.name', '道具缺少 name'));
    }
    if (typeof item.description !== 'string') {
      issues.push(issue('error', `${p}.description`, 'item.description', '道具缺少 description'));
    }
    if (typeof item.stackable !== 'boolean') {
      issues.push(issue('error', `${p}.stackable`, 'item.stackable', 'stackable 必须是布尔值'));
    }
    if (typeof item.sellable !== 'boolean') {
      issues.push(issue('error', `${p}.sellable`, 'item.sellable', 'sellable 必须是布尔值'));
    }
    if (item.maxStack !== undefined && (!isNumber(item.maxStack) || (item.maxStack as number) < 1)) {
      issues.push(issue('error', `${p}.maxStack`, 'item.maxStack', 'maxStack 必须是 >=1 的数字'));
    }
    if (item.sellable === true && item.price === undefined) {
      issues.push(issue('warn', `${p}`, 'item.price', '可卖出的道具建议配置 price'));
    }
    if (item.price !== undefined) {
      const price = item.price;
      if (!isRecord(price)) {
        issues.push(issue('error', `${p}.price`, 'item.price', 'price 必须是对象'));
      } else if (!['fixed', 'yearWave', 'yearLinear', 'market'].includes(String(price.type))) {
        issues.push(
          issue(
            'error',
            `${p}.price.type`,
            'item.priceType',
            'price.type 只能是 fixed / yearWave / yearLinear / market',
          ),
        );
      } else {
        for (const field of ['base', 'amplitude', 'periodYears', 'perYear', 'initial']) {
          if (price[field] !== undefined && !isNumber(price[field])) {
            issues.push(issue('error', `${p}.price.${field}`, 'item.priceField', `${field} 必须是数字`));
          }
        }
      }
    }
    if (item.yearly !== undefined) {
      const yearly = item.yearly;
      if (!isRecord(yearly)) {
        issues.push(issue('error', `${p}.yearly`, 'item.yearly', 'yearly 必须是对象'));
      } else {
        for (const field of ['coinCost', 'coinGain', 'produceCount', 'halveEveryYears']) {
          if (yearly[field] !== undefined && !isNumber(yearly[field])) {
            issues.push(issue('error', `${p}.yearly.${field}`, 'item.yearly', `${field} 必须是数字`));
          }
        }
        if (yearly.produceItemId !== undefined && typeof yearly.produceItemId !== 'string') {
          issues.push(issue('error', `${p}.yearly.produceItemId`, 'item.yearly', 'produceItemId 必须是字符串'));
        }
        if (yearly.produceCount !== undefined && yearly.produceItemId === undefined) {
          issues.push(
            issue('warn', `${p}.yearly`, 'item.yearly', '配了 produceCount 但没有 produceItemId，不会产出任何东西'),
          );
        }
        if (yearly.statDeltas !== undefined) {
          if (!isRecord(yearly.statDeltas)) {
            issues.push(issue('error', `${p}.yearly.statDeltas`, 'item.yearly', 'statDeltas 必须是对象'));
          } else {
            for (const [key, delta] of Object.entries(yearly.statDeltas)) {
              if (!isStatKey(key)) {
                issues.push(issue('error', `${p}.yearly.statDeltas.${key}`, 'item.yearly', `未知六维 key: ${key}`));
              } else if (!isNumber(delta)) {
                issues.push(issue('error', `${p}.yearly.statDeltas.${key}`, 'item.yearly', `${key} 必须是数字`));
              }
            }
          }
        }
      }
    }
    if (item.upgrade !== undefined) {
      const upgrade = item.upgrade;
      if (!isRecord(upgrade)) {
        issues.push(issue('error', `${p}.upgrade`, 'item.upgrade', 'upgrade 必须是对象'));
      } else {
        if (typeof upgrade.label !== 'string') {
          issues.push(issue('error', `${p}.upgrade.label`, 'item.upgrade', 'upgrade.label 必须是字符串'));
        }
        if (!isNumber(upgrade.cost)) {
          issues.push(issue('error', `${p}.upgrade.cost`, 'item.upgrade', 'upgrade.cost 必须是数字'));
        }
        if (typeof upgrade.toItemId !== 'string') {
          issues.push(issue('error', `${p}.upgrade.toItemId`, 'item.upgrade', 'upgrade.toItemId 必须是字符串'));
        }
      }
    }
    if (item.passive !== undefined) issues.push(...validateBonusList(item.passive, `${p}.passive`));
    if (item.active !== undefined) {
      const active = item.active;
      if (!isRecord(active)) {
        issues.push(issue('error', `${p}.active`, 'item.active', 'active 必须是对象'));
      } else {
        if (typeof active.label !== 'string') {
          issues.push(issue('error', `${p}.active.label`, 'item.activeLabel', 'active.label 必须是字符串'));
        }
        if (!Array.isArray(active.effects)) {
          issues.push(issue('error', `${p}.active.effects`, 'item.activeEffects', 'active.effects 必须是数组'));
        } else {
          active.effects.forEach((effect, k) => {
            issues.push(...validateEffect(effect, `${p}.active.effects[${k}]`));
          });
        }
        if (active.hideWhen !== undefined) {
          const hide = active.hideWhen;
          if (!isRecord(hide)) {
            issues.push(issue('error', `${p}.active.hideWhen`, 'item.activeHideWhen', 'hideWhen 必须是对象'));
          } else {
            if (!isStatKey(hide.stat)) {
              issues.push(issue('error', `${p}.active.hideWhen.stat`, 'item.activeHideWhen', `未知六维 key: ${String(hide.stat)}`));
            }
            if (!isNumber(hide.le)) {
              issues.push(issue('error', `${p}.active.hideWhen.le`, 'item.activeHideWhen', 'hideWhen.le 必须是数字'));
            }
            if (typeof hide.text !== 'string') {
              issues.push(issue('error', `${p}.active.hideWhen.text`, 'item.activeHideWhen', 'hideWhen.text 必须是字符串'));
            }
          }
        }
      }
    }
  });
  return issues;
}

/* ------------------------------------------------------------------ */
/* 负面状态（debuff）                                                   */
/* ------------------------------------------------------------------ */

export function validateDebuffTemplates(raw: unknown, path: string): Issue[] {
  if (!isRecord(raw) || !Array.isArray(raw.debuffs)) {
    return [issue('error', path, 'debuffs.list', 'debuff 文件需要 { "debuffs": [...] }')];
  }
  const issues: Issue[] = [];
  const ids = new Set<string>();
  raw.debuffs.forEach((debuff, i) => {
    const p = `${path}.debuffs[${i}]`;
    if (!isRecord(debuff)) {
      issues.push(issue('error', p, 'debuff.type', 'debuff 模板必须是对象'));
      return;
    }
    if (typeof debuff.id !== 'string' || debuff.id.length === 0) {
      issues.push(issue('error', `${p}.id`, 'debuff.id', 'debuff 缺少 id'));
    } else if (ids.has(debuff.id)) {
      issues.push(issue('error', `${p}.id`, 'debuff.duplicate', `debuff id 重复: ${debuff.id}`));
    } else {
      ids.add(debuff.id);
    }
    if (typeof debuff.name !== 'string' || debuff.name.length === 0) {
      issues.push(issue('error', `${p}.name`, 'debuff.name', 'debuff 缺少 name'));
    }
    if (typeof debuff.description !== 'string') {
      issues.push(issue('error', `${p}.description`, 'debuff.description', 'debuff 缺少 description'));
    }
    if (!isNumber(debuff.defaultDurationYears) || (debuff.defaultDurationYears as number) < 1) {
      issues.push(issue('error', `${p}.defaultDurationYears`, 'debuff.duration', 'defaultDurationYears 必须是 >=1 的数字'));
    }
    if (debuff.stacks !== undefined) {
      const stacks = debuff.stacks;
      if (!isRecord(stacks)) {
        issues.push(issue('error', `${p}.stacks`, 'debuff.stacks', 'stacks 必须是对象'));
      } else {
        const durations = stacks.durations;
        const descriptions = stacks.descriptions;
        if (!Array.isArray(durations) || durations.length === 0 || !durations.every(isNumber)) {
          issues.push(issue('error', `${p}.stacks.durations`, 'debuff.stacksDuration', 'durations 必须是数字数组'));
        }
        if (!Array.isArray(descriptions) || descriptions.length !== (Array.isArray(durations) ? durations.length : 0)) {
          issues.push(
            issue('error', `${p}.stacks.descriptions`, 'debuff.stacksDesc', 'descriptions 数量要和 durations 一致'),
          );
        }
        if (typeof stacks.overflowEndingId !== 'string' || stacks.overflowEndingId === '') {
          issues.push(
            issue('error', `${p}.stacks.overflowEndingId`, 'debuff.stacksEnding', 'stacks 缺少 overflowEndingId'),
          );
        }
      }
    }
    if (!Array.isArray(debuff.rules)) {
      issues.push(issue('error', `${p}.rules`, 'debuff.rules', 'rules 必须是数组'));
    } else {
      debuff.rules.forEach((rule, k) => {
        if (!isRecord(rule)) {
          issues.push(issue('error', `${p}.rules[${k}]`, 'debuff.rule', 'rule 必须是对象'));
          return;
        }
        const autoFail = rule.type === 'autoFail' && isStatKey(String(rule.target).slice(5));
        const drain = rule.type === 'maxHealthPerYear' && isNumber(rule.delta);
        const penalty =
          rule.type === 'judgePenalty' &&
          isStatKey(String(rule.target).slice(5)) &&
          isNumber(rule.perLayer);
        if (!autoFail && !drain && !penalty) {
          issues.push(
            issue(
              'error',
              `${p}.rules[${k}]`,
              'debuff.rule',
              '支持 autoFail / maxHealthPerYear / judgePenalty 三种规则',
            ),
          );
        }
      });
    }
  });
  return issues;
}
