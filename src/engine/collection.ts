import { interpolate } from './text';
import { evalCondition } from './events';
import { SPIRIT_MAX } from './types';
import type {
  BondInstance,
  ItemYearly,
  BondTemplate,
  ContentPack,
  DebuffInstance,
  DebuffTemplate,
  GameState,
  ItemTemplate,
  ItemRecord,
  JudgementBonus,
  StatKey,
} from './types';
import { STAT_KEYS as STAT_LIST, STAT_LABELS } from './types';

/* ------------------------------------------------------------------ */
/* 判定临时加成                                                        */
/* ------------------------------------------------------------------ */

export function emptyBonus(): Record<StatKey, number> {
  const result = {} as Record<StatKey, number>;
  for (const key of STAT_LIST) result[key] = 0;
  return result;
}

export function applyBonusList(target: Record<StatKey, number>, list: JudgementBonus[] | undefined): void {
  if (!list) return;
  for (const bonus of list) {
    if (bonus.target === 'all') {
      for (const key of STAT_LIST) target[key] += bonus.value;
    } else if (bonus.target.startsWith('stat:')) {
      const key = bonus.target.slice(5) as StatKey;
      if (STAT_LIST.includes(key)) target[key] += bonus.value;
    }
  }
}

export function findBondTemplate(content: ContentPack, bondId: string): BondTemplate | null {
  return content.bonds?.find((b) => b.id === bondId) ?? null;
}

export function findItemTemplate(content: ContentPack, itemId: string): ItemTemplate | null {
  return content.items?.find((i) => i.id === itemId) ?? null;
}

export function findDebuffTemplate(content: ContentPack, debuffId: string): DebuffTemplate | null {
  return content.debuffs?.find((d) => d.id === debuffId) ?? null;
}

/** 当前年份仍然生效的 debuff（appliedYear <= yearIndex < expiresAtYear） */
export function activeDebuffs(state: GameState): DebuffInstance[] {
  return (state.debuffs ?? []).filter(
    (debuff) => state.yearIndex >= debuff.appliedYear && state.yearIndex < debuff.expiresAtYear,
  );
}

/** 某个数值目标是否被 debuff 强制判负 */
export function debuffBlocking(state: GameState, target: string): DebuffInstance | null {
  for (const debuff of activeDebuffs(state)) {
    for (const rule of debuff.rules ?? []) {
      if (rule.type === 'autoFail' && rule.target === target) return debuff;
    }
  }
  return null;
}

/** debuff 对某个数值判定的扣分（按层数累计），只影响判定，不改面板数值 */
export function debuffJudgePenalty(state: GameState, target: string): number {
  let sum = 0;
  for (const debuff of activeDebuffs(state)) {
    const layer = debuff.layer ?? 1;
    for (const rule of debuff.rules ?? []) {
      if (rule.type === 'judgePenalty' && rule.target === target) sum += rule.perLayer * layer;
    }
  }
  return sum;
}

/** 同时最多激活的羁绊数量 */
export const MAX_ACTIVE_BONDS = 3;

/** 当前激活的、带 autoSuccess 效果的羁绊 */
export function activeAutoSuccessBond(state: GameState): BondInstance | null {
  return state.bonds.find((bond) => bond.active && bond.activeEffect?.type === 'autoSuccess') ?? null;
}

/** 当前同时激活的羁绊数 */
export function activeBondCount(state: GameState): number {
  return state.bonds.filter((bond) => bond.active).length;
}

export function findItemRecord(state: GameState, itemId: string): ItemRecord | null {
  return state.items.find((i) => i.itemId === itemId) ?? null;
}

/**
 * 汇总「判定阶段」的六维临时加成：羁绊 + 道具被动。
 * 只影响判定，不写回状态，因此永远不会触发结局。
 */
export function collectJudgementBonus(state: GameState, content: ContentPack): Record<StatKey, number> {
  const bonus = emptyBonus();
  // 羁绊的加成也要手动激活才生效（孩子 / 小青 / 流浪商人）
  for (const bond of state.bonds) {
    if (!bond.active) continue;
    applyBonusList(bonus, bond.bonuses);
  }
  for (const record of state.items) {
    const template = findItemTemplate(content, record.itemId);
    if (!template?.passive) continue;
    // 已过有效期的道具仍留在藏品栏里，但被动加成一并失效（校园卡）
    if (itemExpired(record, template, state.yearIndex)) continue;
    applyBonusList(bonus, template.passive);
  }
  return bonus;
}

/** 剩余年数（含当前年） */
export function debuffRemainingYears(debuff: DebuffInstance, yearIndex: number): number {
  return Math.max(0, debuff.expiresAtYear - Math.max(yearIndex, debuff.appliedYear));
}

/**
 * 一个羁绊「激活后能拿到什么」的一句话说明。
 * 主动效果优先；没有就按被动加成 / 年收入拼出来；都没有返回 null（不可激活）。
 */
export function bondEffectLabel(bond: BondInstance): string | null {
  if (bond.activeEffect) return bond.activeEffect.label;
  const parts: string[] = [];
  for (const bonus of bond.bonuses ?? []) {
    const raw = String(bonus.target);
    const key = raw.startsWith('stat:') ? raw.slice(5) : raw;
    const label = key === 'all' ? '六维' : (STAT_LABELS[key as StatKey] ?? raw);
    parts.push(`${label} ${bonus.value >= 0 ? '+' : ''}${bonus.value}`);
  }
  if (bond.income?.fixed) parts.push(`每年 +${bond.income.fixed} 金币`);
  if (bond.income?.byAge) parts.push('每年收入 = 当前年龄');
  return parts.length > 0 ? parts.join('、') : null;
}

/**
 * 条件达成后自动结下的羁绊（小丽：三次都出卖过身体就自动到手）。
 * 只在真实结算里调用，预知预览不结。
 */
export function grantAutoBonds(state: GameState, content: ContentPack): string[] {
  const lines: string[] = [];
  for (const template of content.bonds ?? []) {
    const conditions = template.autoGrant;
    if (!conditions || conditions.length === 0) continue;
    if (state.bonds.some((bond) => bond.bondId === template.id)) continue;
    if (!conditions.every((cond) => evalCondition(state, cond))) continue;
    const uid = `${template.id}@${state.worldLineId}@${state.age}@${state.bonds.length}`;
    const bond = createBondInstance(template, state, uid);
    state.bonds.push(bond);
    lines.push(`自动结下羁绊 ${bond.name}`);
  }
  return lines;
}

/** 羁绊每年的金币收入（小青 10、流浪商人 = 年龄） */
export function bondIncomeTotal(state: GameState): number {
  let total = 0;
  for (const bond of state.bonds) {
    if (!bond.active) continue;
    const income = bond.income;
    if (!income) continue;
    if (income.byAge) total += state.age;
    if (income.fixed) total += income.fixed;
  }
  return total;
}

export function bondUpkeepTotal(state: GameState): number {
  // 负数 upkeep = 倒贴（小丽的包养费），照实累加
  return state.bonds.reduce((sum, bond) => sum + bond.upkeep, 0);
}

export function formatBonusList(list: JudgementBonus[] | undefined): string | null {
  if (!list || list.length === 0) return null;
  return list
    .map((b) => {
      const label =
        b.target === 'all' ? '六维' : b.target.startsWith('stat:') ? statLabel(b.target.slice(5)) : b.target;
      return `${label} ${b.value >= 0 ? '+' : ''}${b.value}`;
    })
    .join('，');
}

/** 唯一来源是 types.ts 的 STAT_LABELS，避免同一個维度出现两种写法 */
function statLabel(key: string): string {
  return STAT_LABELS[key as StatKey] ?? key;
}

/* ------------------------------------------------------------------ */
/* 羁绊                                                                */
/* ------------------------------------------------------------------ */

/** 孩子命名：主角的姓 + “小” + 主角的名（李四 -> 李小四） */
export function bondName(template: BondTemplate, state: GameState): string {
  const rule = template.nameRule;
  if (!rule) return template.name ?? template.id;
  if (rule.type === 'child') return `${state.player.surname}小${state.player.givenName}`;
  if (rule.type === 'fixed') return rule.value ?? template.name ?? template.id;
  return interpolate(rule.value ?? template.name ?? template.id, state);
}

export function createBondInstance(
  template: BondTemplate,
  state: GameState,
  uid: string,
): BondInstance {
  return {
    uid,
    bondId: template.id,
    name: bondName(template, state),
    kind: template.kind,
    description: template.description,
    // upkeep 允许为负：小丽那种「倒给你钱」的伙伴
    upkeep: template.upkeep ?? 0,
    ...(template.income ? { income: { ...template.income } } : {}),
    bonuses: [...(template.bonuses ?? [])],
    // 有些羁绊（母亲那 1 金币）默认就开着，免得玩家忘了激活
    active: Boolean(template.autoActive),
    createdAtAge: state.age,
    worldLineId: state.worldLineId,
    activeEffect: template.activeEffect ? { ...template.activeEffect } : undefined,
  };
}

/* ------------------------------------------------------------------ */
/* 道具价格                                                            */
/* ------------------------------------------------------------------ */

/** 比特币这类「随年份波动」的价格：确定性正弦波，不依赖随机种子 */
export function itemPrice(
  template: ItemTemplate | null,
  yearIndex: number,
  acquiredAtAge?: number,
): number | null {
  if (!template || !template.sellable || !template.price) return null;
  const rule = template.price;
  if (rule.type === 'fixed') {
    // 固定价：允许 base=0（售价可为 0）
    return Math.max(0, Math.round(rule.base));
  }
  if (rule.type === 'yearLinear') {
    // 每年涨价：以入手年份为起点，越放越值钱；base 可为 0（工卡公积金从 0 攒起）
    const held = acquiredAtAge === undefined ? 0 : Math.max(0, yearIndex - acquiredAtAge);
    return Math.max(0, Math.round(rule.base + rule.perYear * held));
  }
  if (rule.type === 'market') {
    // 行情价存在 state.market，这里只兜底成初始值
    return Math.max(0, Math.floor(rule.initial));
  }
  const period = rule.periodYears > 0 ? rule.periodYears : 1;
  const phase = rule.phase ?? 0;
  const wave = Math.sin(((yearIndex + phase) / period) * Math.PI * 2);
  return Math.max(1, Math.round(rule.base + rule.amplitude * wave));
}

/**
 * 当前实际售价：
 * - 行情类（market）：取 state.market 的原始值向下取整，没有记录时用初始价；
 * - 其余：按模板规则算（yearLinear 需要入手年份）。
 */
export function currentPrice(state: GameState, template: ItemTemplate | null): number | null {
  if (!template || !template.sellable || !template.price) return null;
  const rule = template.price;
  if (rule.type === 'market') {
    return Math.max(0, Math.floor(state.market?.[template.id] ?? rule.initial));
  }
  const record = state.items.find((item) => item.itemId === template.id);
  return itemPrice(template, state.yearIndex, record?.acquiredAtAge);
}

/** 是否已过有效期（有 lifespanYears 且持有时长超出） */
export function itemExpired(
  record: { acquiredAtAge: number },
  template: ItemTemplate | null,
  yearIndex: number,
): boolean {
  if (!template?.lifespanYears) return false;
  return yearIndex - record.acquiredAtAge >= template.lifespanYears;
}

/** 失效年龄；没有有效期则 null */
export function itemExpireAtAge(
  record: { acquiredAtAge: number },
  template: ItemTemplate | null,
): number | null {
  if (!template?.lifespanYears) return null;
  return record.acquiredAtAge + template.lifespanYears;
}

/**
 * 藏品给的六维硬上限（同一维度取最严的那个）。过期道具不生效。
 * 返回的是「绝对值不超过」的上限，例如 anxiety: 90 表示 |焦虑| <= 90。
 */
export function itemStatCaps(
  state: GameState,
  content: ContentPack,
): Partial<Record<StatKey, number>> {
  const caps: Partial<Record<StatKey, number>> = {};
  for (const record of state.items) {
    const template = findItemTemplate(content, record.itemId);
    if (!template?.statCaps) continue;
    if (itemExpired(record, template, state.yearIndex)) continue;
    for (const [key, cap] of Object.entries(template.statCaps)) {
      if (typeof cap !== 'number') continue;
      const statKey = key as StatKey;
      const limit = Math.abs(cap);
      const prev = caps[statKey];
      caps[statKey] = prev === undefined ? limit : Math.min(prev, limit);
    }
  }
  return caps;
}

/** 把六维按藏品上限压回去（在边界判定之前调用，避免误触发结局） */
export function applyItemStatCaps(state: GameState, content: ContentPack): string[] {
  const caps = itemStatCaps(state, content);
  const lines: string[] = [];
  for (const [key, limit] of Object.entries(caps)) {
    const statKey = key as StatKey;
    const value = state.stats[statKey];
    if (value > limit) {
      state.stats[statKey] = limit;
      lines.push(`${STAT_LABELS[statKey]} 被压回 ${limit}`);
    } else if (value < -limit) {
      state.stats[statKey] = -limit;
      lines.push(`${STAT_LABELS[statKey]} 被压回 ${-limit}`);
    }
  }
  return lines;
}

/**
 * 腐败之眼：把超出上限的灵视转成生命上限。
 * 灵视本身仍然封顶 100（页面显示不变），溢出部分只结算一次，靠 flag 记住已转换的量。
 */
export function applySpiritOverflow(state: GameState, content: ContentPack): string[] {
  const hasEye = state.items.some((record) => {
    const template = findItemTemplate(content, record.itemId);
    return Boolean(template?.spiritOverflowToMaxHealth) && !itemExpired(record, template!, state.yearIndex);
  });
  if (!hasEye) return [];

  const base = typeof state.spiritSightBase === 'number' ? state.spiritSightBase : state.spiritSight;
  const overflow = Math.max(0, base - SPIRIT_MAX);
  const converted = Number(state.flags['spirit.overflowConverted'] ?? 0);
  const delta = overflow - converted;
  if (delta <= 0) return [];

  state.health.max += delta;
  state.flags['spirit.overflowConverted'] = overflow;
  return [`腐败之眼：溢出的灵视 ${delta} 转成了生命上限`];
}

/** 第一次拿到行情类道具时，把价格初始化成初始值 */
export function ensureMarketPrice(state: GameState, itemId: string, content?: ContentPack): void {
  if (state.market?.[itemId] !== undefined) return;
  const template = content ? findItemTemplate(content, itemId) : null;
  const rule = template?.price;
  if (rule?.type !== 'market') return;
  state.market = state.market ?? {};
  state.market[itemId] = rule.initial;
}

/**
 * 产量已经减半了几次：
 * - `halveWithMarket`：跟随日历减半（矿机，现实里的比特币越来越难挖）；
 * - 否则按持有年数 / halveEveryYears。
 */
export function itemHalvings(yearly: ItemYearly, heldYears: number, calendarHalvings: number): number {
  if (yearly.halveWithMarket) return Math.max(0, calendarHalvings);
  const step = yearly.halveEveryYears && yearly.halveEveryYears > 0 ? yearly.halveEveryYears : 0;
  return step === 0 ? 0 : Math.floor(Math.max(0, heldYears) / step);
}

/** 每年产出：基础产量除以 2 的「减半次数」次方，向下取整，小于 1 视为 0 */
export function itemYearlyOutput(yearly: ItemYearly, halvings: number): number {
  const base = Math.max(0, yearly.produceCount ?? 0);
  if (base <= 0) return 0;
  return Math.floor(base / 2 ** Math.max(0, halvings));
}
