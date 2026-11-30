import { checkAchievements } from './achievements';
import { collectJudgementBonus, currentPrice, findItemTemplate } from './collection';
import { evalCondition, readAnyTarget } from './events';
import { mulberry32, stableSeed } from './rng';
import { targetLabel } from './state';
import { applyEffects, commitEndingFromOutcome, setEnding } from './effects';
import { cloneState } from './state';
import { STAT_KEYS, STAT_LABELS } from './types';
import type { Condition, ContentPack, GameState, StatKey } from './types';

export interface ItemActionResult {
  ok: boolean;
  state: GameState;
  logs: string[];
  message: string;
  endingId?: string | null;
}

function fail(state: GameState, message: string): ItemActionResult {
  return { ok: false, state, logs: [], message };
}

/**
 * 扣减道具数量。默认数量降到 0 时删除记录；
 * `keepZero` 为 true 时保留一条 count=0 的记录（行情类道具卖完仍留在藏品栏显示 ×0）。
 */
function takeOne(state: GameState, itemId: string, count: number, keepZero = false): void {
  const record = state.items.find((item) => item.itemId === itemId);
  if (!record) return;
  record.count -= count;
  if (record.count <= 0) {
    if (keepZero) {
      record.count = 0;
      return;
    }
    state.items = state.items.filter((item) => item.itemId !== itemId);
  }
}

/** 卖出道具（可堆叠的按 count 卖，默认 1 个） */
export function sellItem(
  state: GameState,
  content: ContentPack,
  itemId: string,
  count = 1,
): ItemActionResult {
  if (state.ending) return fail(state, '本局已结束，无法操作道具');
  const template = findItemTemplate(content, itemId);
  if (!template) return fail(state, `内容未配置：请填写 item id ${itemId}`);
  if (!template.sellable || !template.price) return fail(state, `${template.name} 不可卖出`);

  const record = state.items.find((item) => item.itemId === itemId);
  if (!record || record.count <= 0) return fail(state, `没有 ${template.name}`);

  const price = currentPrice(state, template) ?? 0;
  const sellCount = Math.max(1, Math.min(Math.floor(count), record.count));
  const draft = cloneState(state);
  // 行情类道具卖完仍留在藏品栏（显示 ×0），因为行情独立于持有量、之后还能再买回
  const keepZero = template.price?.type === 'market';
  takeOne(draft, itemId, sellCount, keepZero);
  const gain = price * sellCount;
  draft.assets.coins = (draft.assets.coins ?? 0) + gain;

  const logs = [
    `卖出 ${template.name} ×${sellCount}`,
    `金币 +${gain}（单价 ${price}）`,
  ];
  checkAchievements(draft, content);
  return { ok: true, state: draft, logs, message: logs.join('，') };
}

/**
 * 买入道具：只允许行情类道具（market），按当前行情价买入。
 * 前提是玩家曾经获得过该道具（从未获得则不可买），对应「潜心投入股市解锁买入」。
 * 行情类道具通常可堆叠，买入即按 maxStack clamp 加数量。
 */
export function buyItem(
  state: GameState,
  content: ContentPack,
  itemId: string,
  count = 1,
): ItemActionResult {
  if (state.ending) return fail(state, '本局已结束，无法操作道具');
  const template = findItemTemplate(content, itemId);
  if (!template) return fail(state, `内容未配置：请填写 item id ${itemId}`);
  if (template.price?.type !== 'market') return fail(state, `${template.name} 不按行情买入`);
  // 买入是独立的巨大收益：只有 19 岁选过「潜心投入股市」（D）才解锁。
  // 与「是否拥有过比特币」是两回事——拥有过（挖矿）只是能选 D 的门槛，解锁买入靠这个 flag。
  if (state.flags.unlockBitcoinBuy !== true) {
    return fail(state, `尚未解锁买入（需在 19 岁选择「潜心投入股市」）`);
  }

  const record = state.items.find((item) => item.itemId === itemId);
  const price = currentPrice(state, template) ?? 0;
  // 取整后的成交价为 0（如黑天鹅连发跌到不足 1）时禁止买入，防止 0 成本囤币
  if (price <= 0) {
    return fail(state, `${template.name} 当前行情价为 0，无法买入`);
  }
  const buyCount = Math.max(1, Math.floor(count));
  const cost = price * buyCount;
  if ((state.assets.coins ?? 0) < cost) {
    return fail(state, `金币不足：买入 ${buyCount} 枚需要 ${cost}，当前 ${state.assets.coins ?? 0}`);
  }

  const draft = cloneState(state);
  const cap = template.stackable ? Math.max(1, template.maxStack ?? 999) : 1;
  const current = record ? record.count : 0;
  const next = Math.min(cap, current + buyCount);
  const target = draft.items.find((item) => item.itemId === itemId);
  if (target) target.count = next;
  else draft.items.push({ itemId, count: next, acquiredAtAge: draft.age });
  draft.assets.coins = (draft.assets.coins ?? 0) - cost;

  const logs = [
    `买入 ${template.name} ×${buyCount}`,
    `金币 -${cost}（单价 ${price}）`,
  ];
  checkAchievements(draft, content);
  return { ok: true, state: draft, logs, message: logs.join('，') };
}

/**
 * 神秘藏品：花金币解锁，解锁前不知道是什么。
 * 三个槽位在同一存档里对应三件不同藏品，顺序由 saveSeed 决定（读档不会变）。
 */
export function unlockMysteryItem(
  state: GameState,
  content: ContentPack,
  itemId: string,
): ItemActionResult {
  if (state.ending) return fail(state, '本局已结束，无法操作道具');
  const template = findItemTemplate(content, itemId);
  if (!template) return fail(state, `内容未配置：请填写 item id ${itemId}`);
  const mystery = template.mystery;
  if (!mystery) return fail(state, `${template.name} 不是神秘藏品`);

  const record = state.items.find((item) => item.itemId === itemId);
  if (!record || record.count <= 0) return fail(state, `没有 ${template.name}`);
  const coins = state.assets.coins ?? 0;
  if (coins < mystery.unlockCost) {
    return fail(state, `金币不足：解锁需要 ${mystery.unlockCost}，当前 ${coins}`);
  }

  const pool = mystery.pool ?? [];
  const targetId = mysteryPermutation(state, pool)[mystery.slot - 1];
  const targetTemplate = targetId ? findItemTemplate(content, targetId) : null;
  if (!targetTemplate) return fail(state, '神秘藏品的内容池没有配置');

  const draft = cloneState(state);
  draft.assets.coins = coins - mystery.unlockCost;
  draft.items = draft.items.filter((item) => item.itemId !== itemId);
  const existing = draft.items.find((item) => item.itemId === targetId);
  if (existing) existing.count += 1;
  else draft.items.push({ itemId: targetId, count: 1, acquiredAtAge: draft.age });

  const logs = [
    `解锁 ${template.name}`,
    `金币 -${mystery.unlockCost} → ${draft.assets.coins}`,
    `里面是：${targetTemplate.name}`,
  ];
  checkAchievements(draft, content);
  return { ok: true, state: draft, logs, message: logs.join('，') };
}

/** 同一存档里稳定的洗牌：三个槽位对应三件不同藏品 */
function mysteryPermutation(state: GameState, pool: string[]): string[] {
  const rand = mulberry32(stableSeed([state.saveSeed, 'mystery', pool.join('|')]));
  const arr = [...pool];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * 升级藏品：花金币把当前道具换成 `upgrade.toItemId`。
 * 保留原记录的入手年份，所以「每年产出衰减」的计时不会因为升级而重置。
 */
export function upgradeItem(state: GameState, content: ContentPack, itemId: string): ItemActionResult {
  if (state.ending) return fail(state, '本局已结束，无法操作道具');
  const template = findItemTemplate(content, itemId);
  if (!template) return fail(state, `内容未配置：请填写 item id ${itemId}`);
  const upgrade = template.upgrade;
  if (!upgrade) return fail(state, `${template.name} 不能升级`);
  const record = state.items.find((item) => item.itemId === itemId);
  if (!record || record.count <= 0) return fail(state, `没有 ${template.name}`);
  if ((state.assets.coins ?? 0) < upgrade.cost) {
    return fail(state, `金币不足：升级需要 ${upgrade.cost}，当前 ${state.assets.coins ?? 0}`);
  }
  // 持有年限门槛：需要持有满 N 年才能升级（不算入手当年）
  const minHeldYears = Math.max(0, Math.floor(upgrade.minHeldYears ?? 0));
  if (minHeldYears > 0) {
    const heldYears = state.yearIndex - record.acquiredAtAge;
    if (heldYears < minHeldYears) {
      return fail(state, `持有未满 ${minHeldYears} 年（已持有 ${heldYears} 年），暂不能升级`);
    }
  }

  const nextTemplate = findItemTemplate(content, upgrade.toItemId);
  if (!nextTemplate) return fail(state, `内容未配置：请填写 item id ${upgrade.toItemId}`);

  // 跳槽：升级前先把旧证按当前售价卖掉，攒下的公积金一并拿到手
  const payout = upgrade.payoutPrice ? (currentPrice(state, template) ?? 0) : 0;

  const draft = cloneState(state);
  const target = draft.items.find((item) => item.itemId === itemId);
  // 默认保留入手年份（矿机衰减计时跟着走）；劳动合同类升级后重新起算持有年限
  const acquiredAtAge = upgrade.resetHeldYears ? draft.age : target?.acquiredAtAge ?? draft.age;
  draft.items = draft.items.filter((item) => item.itemId !== itemId);
  const existing = draft.items.find((item) => item.itemId === upgrade.toItemId);
  if (existing) existing.count += 1;
  else draft.items.push({ itemId: upgrade.toItemId, count: 1, acquiredAtAge });
  draft.assets.coins = (draft.assets.coins ?? 0) - upgrade.cost;

  const logs = [`升级 ${template.name} → ${nextTemplate.name}`];
  if (payout > 0) {
    draft.assets.coins += payout;
    logs.push(`旧证按售价卖出 +${payout}（公积金）`);
  }
  logs.push(`金币 -${upgrade.cost}${payout > 0 ? ` +${payout}` : ''} → ${draft.assets.coins}`);
  checkAchievements(draft, content);
  return { ok: true, state: draft, logs, message: logs.join('，') };
}

/* ------------------------------------------------------------------ */
/* 弑神：六维全满 + 羁绊判定                                            */
/* ------------------------------------------------------------------ */

/** 六维要「到顶」才过判定；到顶本身会触发结局，所以这里靠羁绊/道具的临时加成来凑 */
export const GOD_STAT_TARGET = 100;

export interface GodSlayerResult {
  endingId: 'god_slain_true' | 'god_slain' | 'erased';
  failed: string[];
  hasXiaoqing: boolean;
  hasMerchant: boolean;
  /** 六维加起来差了多少 */
  totalGap: number;
  /** 靠幸运抵扣掉了多少（通过时才有） */
  luckSpent: number;
}

export function resolveGodSlayer(state: GameState, content: ContentPack): GodSlayerResult {
  const bonus = collectJudgementBonus(state, content);
  const hasXiaoqing = state.bonds.some((bond) => bond.bondId === 'bond.xiaoqing');
  const hasMerchant = state.bonds.some((bond) => bond.bondId === 'bond.merchant');

  // 六维各自差多少，缺口可以拿幸运补——但幸运是**一个池子**，
  // 所以「六维都差 15」和「只有一维差 15」在 15 点幸运下结果完全不同。
  let totalGap = 0;
  const shortfall: string[] = [];
  for (const key of STAT_KEYS) {
    const actual = (state.stats[key] ?? 0) + (bonus[key] ?? 0);
    const gap = Math.max(0, GOD_STAT_TARGET - actual);
    totalGap += gap;
    if (gap > 0) shortfall.push(`${STAT_LABELS[key]} ${actual}/${GOD_STAT_TARGET}（差 ${gap}）`);
  }

  const passed = totalGap === 0 || state.luck >= totalGap;
  const luckSpent = passed ? totalGap : 0;

  if (!passed) {
    return {
      endingId: 'erased',
      failed: shortfall,
      hasXiaoqing,
      hasMerchant,
      totalGap,
      luckSpent: 0,
    };
  }

  return {
    endingId: hasXiaoqing && hasMerchant ? 'god_slain_true' : 'god_slain',
    failed: [],
    hasXiaoqing,
    hasMerchant,
    totalGap,
    luckSpent,
  };
}

/** 通用判定：逐条检查（含羁绊/道具的临时加成），缺口可以用幸运一次性补掉 */
export function resolveStatJudgement(
  state: GameState,
  content: ContentPack,
  checks: Condition[],
): { passed: boolean; totalGap: number; luckSpent: number; shortfall: string[] } {
  const bonus = collectJudgementBonus(state, content);
  let totalGap = 0;
  const shortfall: string[] = [];
  for (const cond of checks) {
    const raw = String(cond.target);
    const key = raw.startsWith('stat:') ? raw.slice(5) : raw;
    const base = Number(readAnyTarget(state, cond.target)) || 0;
    const boosted = base + (bonus[key as StatKey] ?? 0);
    const need = Number(cond.value);
    const gap =
      cond.op === '>=' ? Math.max(0, need - boosted) : cond.op === '>' ? Math.max(0, need + 1 - boosted) : 0;
    totalGap += gap;
    if (gap > 0) {
      shortfall.push(`${STAT_LABELS[key as StatKey] ?? raw} ${boosted}/${need}（差 ${gap}）`);
    }
  }
  const passed = totalGap === 0 || state.luck >= totalGap;
  return { passed, totalGap, luckSpent: passed ? totalGap : 0, shortfall };
}

/** 主动使用道具：执行主动效果、消耗道具（被动随之失效） */
export function useItem(state: GameState, content: ContentPack, itemId: string): ItemActionResult {
  if (state.ending) return fail(state, '本局已结束，无法操作道具');
  const template = findItemTemplate(content, itemId);
  if (!template) return fail(state, `内容未配置：请填写 item id ${itemId}`);
  const action = template.active;
  if (!action) return fail(state, `${template.name} 没有主动效果`);

  if (action.requires && !evalCondition(state, action.requires)) {
    const need = action.requires;
    return fail(
      state,
      `使用前提未满足：${targetLabel(need.target)}需要 ${String(need.value)}（当前 ${String(
        readAnyTarget(state, need.target),
      )}）`,
    );
  }

  const record = state.items.find((item) => item.itemId === itemId);
  if (!record || record.count <= 0) return fail(state, `没有 ${template.name}`);

  // 使用成本：消耗一张神权卡（不触发它的效果，也不扣幸运）
  let costCardKey: 'cheat' | 'rewind' | null = null;
  if (action.costCard) {
    const { cheat, rewind } = state.godCards;
    if (action.costCard === 'cheat') costCardKey = cheat > 0 ? 'cheat' : null;
    else if (action.costCard === 'rewind') costCardKey = rewind > 0 ? 'rewind' : null;
    else costCardKey = cheat > 0 ? 'cheat' : rewind > 0 ? 'rewind' : null;
    if (!costCardKey) return fail(state, `没有可消耗的${action.costCard === 'cheat' ? '作弊卡' : '回溯卡'}，用不了 ${template.name}`);
  }

  const draft = cloneState(state);
  if (costCardKey) draft.godCards[costCardKey] -= 1;

  // 普通判定式结局：全过走 success，否则 failure
  if (action.judgement) {
    const { checks, successEndingId, failureEndingId } = action.judgement;
    const result = resolveStatJudgement(draft, content, checks);
    if (result.luckSpent > 0) draft.luck -= result.luckSpent;
    takeOne(draft, itemId, Math.max(1, action.consumes ?? 1));
    const endingId = result.passed ? successEndingId : failureEndingId;
    const ending = setEnding(draft, content.endings, 'scripted', endingId);
    const logs = [
      `使用 ${template.name}`,
      ...(result.luckSpent > 0 ? [`幸运抵扣 ${result.luckSpent} 点`] : []),
      ...result.shortfall,
    ];
    checkAchievements(draft, content);
    return {
      ok: true,
      state: draft,
      logs,
      message: `使用 ${template.name}：结局已达成`,
      endingId,
    };
  }

  // 弑神：直接判定并落结局
  if (action.kind === 'godSlayer') {
    const result = resolveGodSlayer(draft, content);
    if (result.luckSpent > 0) {
      draft.luck -= result.luckSpent;
    }
    takeOne(draft, itemId, Math.max(1, action.consumes ?? 1));
    const ending = setEnding(draft, content.endings, 'scripted', result.endingId);
    const logs = [
      `使用 ${template.name}`,
      ...(result.luckSpent > 0 ? [`幸运抵扣 ${result.luckSpent} 点`] : []),
      ...result.failed,
    ];
    checkAchievements(draft, content);
    return {
      ok: true,
      state: draft,
      logs,
      message: `使用 ${template.name}：结局已达成`,
      endingId: result.endingId,
    };
  }

  const outcome = applyEffects(draft, action.effects, content);
  const endingId = commitEndingFromOutcome(draft, content.endings, outcome);

  const consumes = Math.max(1, action.consumes ?? 1);
  takeOne(draft, itemId, consumes);

  // 条件隐藏：使用前该维度 <= 阈值时，效果仍执行，但结果文案换成「看不懂说明书」这类隐藏文案
  const hidden =
    action.hideWhen && (state.stats[action.hideWhen.stat] ?? 0) <= action.hideWhen.le
      ? action.hideWhen.text
      : null;

  const logs = hidden
    ? [`使用 ${template.name}`, hidden]
    : [`使用 ${template.name}`, ...outcome.log, ...outcome.notices];
  const message = hidden
    ? hidden
    : action.outcomeText
      ? action.outcomeText
      : logs.join('，');

  checkAchievements(draft, content);
  return { ok: true, state: draft, logs, message, endingId };
}
