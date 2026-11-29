import { findItemTemplate } from './collection';
import { readTarget } from './state';
import {
  type ContentPack,
  type Effect,
  type GameState,
  type StatKey,
  STAT_KEYS,
  STAT_LABELS,
  type ValueTarget,
} from './types';

/** interpolate 支持的变量（除 stat: / asset: / flag: 前缀） */
export const TEMPLATE_KEYS = [
  'fullName',
  'surname',
  'givenName',
  'age',
  'coins',
  'luck',
  'spiritSight',
  'worldLineId',
  'rewindCount',
  'health',
] as const;

export function isKnownTemplateKey(key: string): boolean {
  if ((TEMPLATE_KEYS as readonly string[]).includes(key)) return true;
  if (key.startsWith('stat:')) return (STAT_KEYS as readonly string[]).includes(key.slice(5));
  return /^(asset|flag):[A-Za-z0-9_]+$/.test(key);
}

/** 文本模板变量替换：{{fullName}}、{{age}} … 只做系统变量，不含剧情逻辑 */
export function interpolate(template: string, state: GameState): string {
  if (!template) return '';
  return template.replace(/\{\{\s*([a-zA-Z0-9_:]+)\s*\}\}/g, (whole, key: string) => {
    switch (key) {
      case 'fullName':
        return state.player.fullName;
      case 'surname':
        return state.player.surname;
      case 'givenName':
        return state.player.givenName;
      case 'age':
        return String(state.age);
      case 'coins':
        return String(state.assets.coins);
      case 'luck':
        return String(state.luck);
      case 'spiritSight':
        return String(state.spiritSight);
      case 'worldLineId':
        return String(state.worldLineId);
      case 'rewindCount':
        return String(state.rewindCount);
      case 'health':
        return `${state.health.current}/${state.health.max}`;
      default:
        if (key.startsWith('stat:') || key.startsWith('asset:') || key.startsWith('flag:')) {
          if (key.startsWith('flag:')) return String(state.flags[key.slice(5)] ?? '');
          return String(readTarget(state, key as ValueTarget));
        }
        return whole;
    }
  });
}

function signed(n: number): string {
  return n >= 0 ? `+${n}` : `${n}`;
}

/** 效果的可读描述（按配置原样翻译成系统语言） */
export function describeEffect(effect: Effect): string {
  switch (effect.type) {
    case 'addStat':
      return `${STAT_LABELS[effect.key]} ${signed(effect.delta)}`;
    case 'setStat':
      return `${STAT_LABELS[effect.key]} = ${effect.value}`;
    case 'multiplyStat':
      return `${STAT_LABELS[effect.key]} ×${effect.factor}`;
    case 'addHealth':
      return `生命 ${signed(effect.delta)}`;
    case 'setHealth':
      return `生命 = ${effect.value}`;
    case 'addMaxHealth':
      return `生命上限 ${signed(effect.delta)}`;
    case 'addLuck':
      return `幸运 ${signed(effect.delta)}`;
    case 'addSpiritSight':
      return `灵视 ${signed(effect.delta)}`;
    case 'addCoins':
      return `金币 ${signed(effect.delta)}`;
    case 'addAsset':
      return `资产[${effect.key}] ${signed(effect.delta)}`;
    case 'addCard':
      return `${effect.card === 'cheat' ? '作弊卡' : '回溯卡'} ${signed(effect.delta)}`;
    // 以下属于内部设定，玩家不可感知，不进效果日志
    case 'setFlag':
    case 'clearFlag':
      return '';
    case 'addItem':
      return `获得道具 ${effect.itemId} ×${effect.count}`;
    case 'addBond':
      return `获得羁绊 ${effect.bondId}`;
    case 'removeBond':
      return `失去羁绊 ${effect.bondId}`;
    case 'addDebuff':
      return `感染 ${effect.debuffId}`;
    case 'removeDebuff':
      return `解除 ${effect.debuffId}`;
    case 'cureAll':
      return '治愈全部疾病';
    case 'enterWorldLine':
      return '';
    case 'triggerEnding':
      return '结局';
    default:
      return '未知效果';
  }
}

/** 前后状态对比摘要：用于预知（模拟计算）与结算摘要 */
/**
 * 玩家可感知的状态变化摘要（预知、结果预览都用它）。
 * 只输出：六维 / 生命 / 幸运 / 灵视 / 金币 / 资产 / 卡牌 / 道具 / 羁绊 / debuff。
 * flag、世界线、结局 id 这类内部设定一律不出现在这里。
 */
export function summarizeStateDiff(
  before: GameState,
  after: GameState,
  content?: ContentPack,
): string[] {
  const lines: string[] = [];

  for (const key of STAT_KEYS) {
    const delta = after.stats[key] - before.stats[key];
    if (delta !== 0) lines.push(`${STAT_LABELS[key as StatKey]} ${signed(delta)}`);
  }
  if (after.spiritSight !== before.spiritSight) {
    lines.push(`灵视 ${signed(after.spiritSight - before.spiritSight)}`);
  }
  if (after.luck !== before.luck) lines.push(`幸运 ${signed(after.luck - before.luck)}`);
  if (after.health.max !== before.health.max) {
    lines.push(`生命上限 ${before.health.max} → ${after.health.max}`);
  }
  if (after.health.current !== before.health.current) {
    lines.push(`生命 ${before.health.current} → ${after.health.current}`);
  }
  if (after.assets.coins !== before.assets.coins) {
    lines.push(`金币 ${signed(after.assets.coins - before.assets.coins)}`);
  }
  for (const key of Object.keys(after.assets)) {
    if (key === 'coins') continue;
    const prev = before.assets[key] ?? 0;
    const next = after.assets[key] ?? 0;
    if (next !== prev) lines.push(`资产[${key}] ${signed(next - prev)}`);
  }
  if (after.godCards.cheat !== before.godCards.cheat) {
    lines.push(`作弊卡 ${signed(after.godCards.cheat - before.godCards.cheat)}`);
  }
  if (after.godCards.rewind !== before.godCards.rewind) {
    lines.push(`回溯卡 ${signed(after.godCards.rewind - before.godCards.rewind)}`);
  }
  // 道具：按 itemId 比较数量
  const beforeItems = new Map(before.items.map((item) => [item.itemId, item.count]));
  const afterItems = new Map(after.items.map((item) => [item.itemId, item.count]));
  for (const [itemId, count] of afterItems) {
    const delta = count - (beforeItems.get(itemId) ?? 0);
    if (delta === 0) continue;
    const name = content ? findItemTemplate(content, itemId)?.name ?? itemId : itemId;
    lines.push(`${delta > 0 ? '获得' : '失去'} ${name} ×${Math.abs(delta)}`);
  }
  for (const [itemId, count] of beforeItems) {
    if (afterItems.has(itemId)) continue;
    const name = content ? findItemTemplate(content, itemId)?.name ?? itemId : itemId;
    lines.push(`失去 ${name} ×${count}`);
  }

  // 羁绊
  const beforeBonds = new Set(before.bonds.map((bond) => bond.uid));
  const afterBonds = new Set(after.bonds.map((bond) => bond.uid));
  for (const bond of after.bonds) {
    if (!beforeBonds.has(bond.uid)) lines.push(`结下羁绊 ${bond.name}`);
  }
  for (const bond of before.bonds) {
    if (!afterBonds.has(bond.uid)) lines.push(`失去羁绊 ${bond.name}`);
  }

  // debuff
  const beforeDebuffs = new Set(before.debuffs.map((debuff) => debuff.id));
  const afterDebuffs = new Set(after.debuffs.map((debuff) => debuff.id));
  for (const debuff of after.debuffs) {
    if (!beforeDebuffs.has(debuff.id)) lines.push(`感染 ${debuff.name}`);
  }
  for (const debuff of before.debuffs) {
    if (!afterDebuffs.has(debuff.id)) lines.push(`解除 ${debuff.name}`);
  }

  return lines;
}
