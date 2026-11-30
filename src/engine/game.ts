import {
  applyEffects,
  commitEndingFromOutcome,
  normalize,
  setEnding,
} from './effects';
import {
  activeDebuffs,
  applyItemStatCaps,
  applySpiritOverflow,
  bondEffectLabel,
  bondIncomeTotal,
  createBondInstance,
  bondUpkeepTotal,
  currentPrice,
  itemExpired,
  itemExpireAtAge,
  itemHalvings,
  itemYearlyOutput,
  collectJudgementBonus,
  debuffRemainingYears,
  findBondTemplate,
  findItemTemplate,
  formatBonusList,
  grantAutoBonds,
  itemPrice,
} from './collection';
import { achievementPanel, checkAchievements } from './achievements';
import { resolveEndingId } from './effects';
import { evalCondition, readAnyTarget, resolveEventFor } from './events';
import { computeForesight, foresightMap } from './foresight';
import { FOG_TEXT, fogHideCount, pickFogIndexes } from './fog';
import { countHalvingsBetween, ensureMarketForItem, settleMarket } from './market';
import { describeRequirementFailure, judgeOption } from './requirements';
import { applyTalentAgeEffects, applyTalentStart } from './talents';
import {
  ensureWorldLine,
  forkWorldLine,
  getSnapshot,
  isEggSealed,
  worldLineKey,
  writeSnapshot,
} from './snapshots';
import {
  DEFAULT_DIFFICULTY,
  addSpiritSightBase,
  clampHealthCurrent,
  clampStat,
  cloneState,
  contentHealthPolicy,
  syncSpiritFromBase,
  targetLabel,
  createInitialState,
} from './state';
import { describeEffect, interpolate, summarizeStateDiff } from './text';
import {
  type CardStatus,
  type Condition,
  type ContentPack,
  type EasterEggConfig,
  type DifficultyConfig,
  type EndingState,
  type EndingTriggerKind,
  type EventInstance,
  type EventOption,
  type GameState,
  type ItemActiveAction,
  type StatKey,
  STAT_LABELS,
  type GameView,
  type OptionView,
  type PlayerIdentity,
  type RequirementCheck,
  type Resolution,
  type YearRecord,
} from './types';

/* ------------------------------------------------------------------ */
/* 启动                                                                */
/* ------------------------------------------------------------------ */

export interface StartGameParams {
  player: PlayerIdentity;
  difficulty?: DifficultyConfig;
  seed?: number;
  /** 起始世界线（教学关用 -1），默认 0 */
  worldLineId?: number;
  /** 已激活的天赋 id：只在这一局的初始化时生效 */
  talents?: string[];
}

export function startGame(content: ContentPack, params: StartGameParams): GameState {
  const difficulty = params.difficulty ?? content.difficulty ?? DEFAULT_DIFFICULTY;
  const seed = (params.seed ?? 1) >>> 0;
  const state = createInitialState({
    player: params.player,
    difficulty,
    seed,
    healthPolicy: contentHealthPolicy(content),
  });
  state.worldLineId = params.worldLineId ?? 0;
  if (params.talents && params.talents.length > 0) {
    state.talents = [...params.talents];
    applyTalentStart(state, content, state.talents);
  }
  // 天赋能加减神权卡：除了「天谴之人」，数量都不许变成负数
  if (!difficulty.allowNegativeCards) {
    state.godCards.cheat = Math.max(0, state.godCards.cheat);
    state.godCards.rewind = Math.max(0, state.godCards.rewind);
  }
  ensureWorldLine(state, state.worldLineId);
  const instance = resolveEventFor(state, content);
  state.pendingEvent = instance;
  state.foresight = computeForesight(state, instance, content);
  writeSnapshot(state);
  // 开局就成立的条件（比如「以轻松难度进入游戏」）当场解锁
  checkAchievements(state, content);
  return state;
}

/* ------------------------------------------------------------------ */
/* 卡牌状态                                                            */
/* ------------------------------------------------------------------ */

export function canUseCheatCard(state: GameState): boolean {
  if (state.godCardsDisabled) return false;
  if (isEggSealed(state)) return false;
  if (state.godCards.cheat <= 0) return false;
  if (state.ending || !state.pendingEvent) return false;
  if (state.pendingEvent.placeholder) return false;
  return true;
}

export function cheatCardStatus(state: GameState): CardStatus {
  const count = state.godCards.cheat;
  // 难度写死禁用时，先说难度，别用「没有作弊卡」糊弄过去
  if (state.difficulty?.disableGodCards) {
    return { count, usable: false, reason: state.godCardsDisabledReason ?? '本难度禁用神权卡' };
  }
  if (count <= 0) return { count, usable: false, reason: '没有作弊卡' };
  if (state.godCardsDisabled) {
    return { count, usable: false, reason: state.godCardsDisabledReason ?? '灵视已满，神权卡被永久禁用' };
  }
  if (isEggSealed(state)) return { count, usable: false, reason: '神权卡已失效，无法干预判定' };
  if (state.ending) return { count, usable: false, reason: '本局已结束' };
  if (!state.pendingEvent || state.pendingEvent.placeholder) {
    return { count, usable: false, reason: '内容未配置，无可执行判定' };
  }
  return { count, usable: true };
}

export function rewindCardStatus(state: GameState): CardStatus {
  const count = state.godCards.rewind;
  if (state.difficulty?.disableGodCards) {
    return { count, usable: false, reason: state.godCardsDisabledReason ?? '本难度禁用神权卡' };
  }
  if (count <= 0) return { count, usable: false, reason: '没有回溯卡' };
  if (state.godCardsDisabled) {
    return { count, usable: false, reason: state.godCardsDisabledReason ?? '灵视已满，神权卡被永久禁用' };
  }
  if (isEggSealed(state)) return { count, usable: false, reason: '神权卡已失效，无法干预判定' };
  if (!state.lastResolution) {
    return {
      count,
      usable: false,
      reason: state.ending ? '本局已结束，无法回溯' : '选择选项后才能使用回溯卡',
    };
  }
  return { count, usable: true, reason: '回溯到本年的选项重新选择' };
}

/* ------------------------------------------------------------------ */
/* 选项可选性                                                          */
/* ------------------------------------------------------------------ */

export interface OptionStatus {
  selectable: boolean;
  reason?: string;
  checks: RequirementCheck[];
  judgement: ReturnType<typeof judgeOption> | null;
}

export function optionStatus(
  state: GameState,
  option: EventOption,
  useCheat = false,
  tempBonus?: Record<string, number>,
): OptionStatus {
  if (option.systemDisabled) {
    return {
      selectable: false,
      reason: option.systemDisabledReason ?? '不可选',
      checks: [],
      judgement: null,
    };
  }
  // 货架空了之类：条件满足就直接禁用，并显示指定的原因
  if (option.disabledWhen && evalCondition(state, option.disabledWhen)) {
    return {
      selectable: false,
      reason: option.disabledWhen.reason,
      checks: [],
      judgement: null,
    };
  }
  // 强制回溯类选项需要至少一张可用回溯卡
  if (option.resolutionMode === 'rewindRequired') {
    if (state.godCards.rewind <= 0) {
      return { selectable: false, reason: '回溯卡不足，无法推进', checks: [], judgement: null };
    }
    if (state.godCardsDisabled) {
      return { selectable: false, reason: '神权卡已被禁用', checks: [], judgement: null };
    }
  }
  const judgement = judgeOption(state, option, { useCheat, tempBonus });
  if (judgement.success) {
    return { selectable: true, checks: judgement.checks, judgement };
  }
  // 金币不够这类硬门槛：直接禁用，并说清楚差多少（作弊卡也救不了）
  const gateFailures = judgement.hardFailures.filter((check) => !check.blocked);
  if (gateFailures.length > 0) {
    return {
      selectable: false,
      reason: option.failedReason ?? describeRequirementFailure(gateFailures),
      checks: judgement.checks,
      judgement,
    };
  }
  if (false) {
    return {
      selectable: false,
      reason: judgement.reason,
      checks: judgement.checks,
      judgement,
    };
  }
  if (option.allowFailure === false) {
    return {
      selectable: false,
      reason: option.failedReason ?? '判定条件不满足，且该选项不允许失败',
      checks: judgement.checks,
      judgement,
    };
  }
  return { selectable: true, reason: judgement.reason, checks: judgement.checks, judgement };
}

/* ------------------------------------------------------------------ */
/* 选择                                                                */
/* ------------------------------------------------------------------ */

export interface SelectOptionInput {
  optionId: string;
  useCheat?: boolean;
}

function pushHistory(state: GameState, record: YearRecord): void {
  state.history.push(record);
}

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

function describeActive(action: ItemActiveAction): string {
  return action.effects.map((effect) => describeEffect(effect)).join('，');
}

/* ------------------------------------------------------------------ */
/* 彩蛋：选项全知后静默换线                                            */
/* ------------------------------------------------------------------ */

/** 玩家已经知道结果的选项：自己选过的 + 灵视预知到的 */
export function knownOptionIds(state: GameState, eventId: string): Set<string> {
  const known = new Set(state.knownOptions?.[eventId] ?? []);
  if (state.pendingEvent?.eventId === eventId && state.foresight) {
    for (const entry of state.foresight.entries) known.add(entry.optionId);
  }
  return known;
}

/** 世界线在界面上显示成几号线（彩蛋线会伪装成别的线） */
export function displayLineOf(state: GameState, worldLineId: number): number {
  return state.worldLines[worldLineKey(worldLineId)]?.displayAs ?? worldLineId;
}

export function displayWorldLineId(state: GameState): number {
  return displayLineOf(state, state.worldLineId);
}

/**
 * 彩蛋触发条件：当前事件配了 easterEgg、玩家已知晓它全部选项的结果、
 * 且当前就在「原世界线」。满足时静默切到彩蛋线——**不重新解析事件**，
 * 所以页面上的标题/正文/选项仍是原世界线那一份。
 */
function enterEasterEggIfReady(state: GameState): boolean {
  const event = state.pendingEvent?.event;
  const egg = event?.easterEgg;
  if (!event || !egg) return false;
  if (state.worldLineId !== egg.returnWorldLineId) return false;
  const known = knownOptionIds(state, event.id);
  if (!event.options.every((option) => known.has(option.id))) return false;

  ensureWorldLine(state, egg.worldLineId, egg.returnWorldLineId);
  const line = state.worldLines[worldLineKey(egg.worldLineId)];
  if (line) {
    line.displayAs = egg.displayAs ?? egg.returnWorldLineId;
    if (typeof egg.sealFromYear === 'number') line.sealFromYear = egg.sealFromYear;
  }
  state.worldLineId = egg.worldLineId;
  return true;
}

function findVariantOption(
  content: ContentPack,
  egg: EasterEggConfig,
  optionId: string,
): EventOption | null {
  const variant = content.events.find((event) => event.id === egg.variantEventId);
  return variant?.options.find((option) => option.id === optionId) ?? null;
}

export function selectOption(
  state: GameState,
  content: ContentPack,
  input: SelectOptionInput,
): GameState {
  if (state.ending || !state.pendingEvent) return state;
  if (state.lastResolution) return state; // 已有未处理的选择：先回溯或进入下一年

  // 先把彩蛋条件过一遍：四个选项的结果都已知时，无论接下来选什么都已站在彩蛋线上
  const base = cloneState(state);
  enterEasterEggIfReady(base);
  if (!base.pendingEvent) return state;

  const instance = base.pendingEvent;
  const baseOption = instance.event.options.find((o) => o.id === input.optionId);
  if (!baseOption) return state;

  // 彩蛋线：选「正常推进」的选项退回原世界线，其余选项改用彩蛋线的同名选项结算
  const egg = instance.event.easterEgg;
  const inEggLine = Boolean(egg && base.worldLineId === egg.worldLineId);
  const leavingEgg = Boolean(egg && inEggLine && input.optionId === egg.exitOptionId);
  const option =
    egg && inEggLine && !leavingEgg
      ? findVariantOption(content, egg, input.optionId) ?? baseOption
      : baseOption;

  const useCheat = Boolean(input.useCheat) && canUseCheatCard(base);
  const tempBonus = collectJudgementBonus(base, content);
  const status = optionStatus(base, option, useCheat, tempBonus);
  if (!status.selectable || !status.judgement) return state;

  const judgement = status.judgement;
  const effects = judgement.success ? option.successEffects ?? [] : option.failureEffects ?? [];

  /* 选择本身只做判定 + 模拟：真实数值在「进入下一年」时才写入 */
  const sim = cloneState(base);
  const notices: string[] = [];
  if (judgement.usedCheat) {
    sim.godCards.cheat = Math.max(0, sim.godCards.cheat - 1);
    sim.luck -= 5;
    notices.push('作弊卡生效：作弊卡 -1，幸运 -5（固定扣除，可为负）');
  }
  if (judgement.luckSpent > 0) {
    sim.luck -= judgement.luckSpent;
    notices.push(`幸运 -${judgement.luckSpent}（抵扣判定缺口 ${judgement.totalGap}）`);
  }
  if (judgement.bondName) {
    notices.push(`羁绊「${judgement.bondName}」：跳过本次判定，必定成功（不扣幸运）`);
  }
  const outcome = applyEffects(sim, effects, content);
  notices.push(...outcome.notices);
  const scriptedEnding = effects.some((effect) => effect.type === 'triggerEnding');
  const endingId = commitEndingFromOutcome(sim, content.endings, outcome);
  const resultText = interpolate(
    (judgement.success ? option.successText : option.failureText) ?? '',
    sim,
  );
  /* 彩蛋线：界面上的效果预览沿用「本来那个选项」的结果，
     实际生效的仍是彩蛋线替身选项（比如 +100 金币），玩家看不出被换过 */
  let effectLog = outcome.log;
  const projected = projectSettlement(sim, content);
  let projectedSettlement = projected.lines;
  let projectedDanger = projected.danger;
  if (option !== baseOption) {
    const previewSim = cloneState(base);
    if (judgement.usedCheat) {
      previewSim.godCards.cheat = Math.max(0, previewSim.godCards.cheat - 1);
      previewSim.luck -= 5;
    }
    if (judgement.luckSpent > 0) previewSim.luck -= judgement.luckSpent;
    const previewEffects = judgement.success
      ? baseOption.successEffects ?? []
      : baseOption.failureEffects ?? [];
    const previewOutcome = applyEffects(previewSim, previewEffects, content);
    effectLog = previewOutcome.log;
    const previewProjected = projectSettlement(previewSim, content);
    projectedSettlement = previewProjected.lines;
    // 彩蛋线的伪装预知也照「本来那个选项」算，所以这里同样是假的红字
    projectedDanger = previewProjected.danger;
  }

  const worldLineEffect = effects.find((effect) => effect.type === 'enterWorldLine');
  const advanceAllowed = !scriptedEnding && option.resolutionMode !== 'rewindRequired';

  const resolution: Resolution = {
    yearIndex: base.yearIndex,
    age: base.age,
    worldLineId: displayWorldLineId(base),
    eventId: instance.eventId,
    eventTitle: instance.event.title,
    optionId: option.id,
    optionText: option.text,
    judgement: judgement.usedCheat ? 'cheat' : judgement.success ? 'success' : 'failure',
    success: judgement.success,
    usedCheat: judgement.usedCheat,
    luckSpent: judgement.luckSpent,
    totalGap: judgement.totalGap,
    checks: judgement.checks,
    effectLog,
    notices,
    resultText,
    projectedSettlement,
    projectedDanger,
    projected: true,
    // 只有脚本结局会立即生效；六维/生命边界结局要等进入下一年结算
    endingId: scriptedEnding ? endingId : null,
    endingText: scriptedEnding ? sim.ending?.text ?? '' : '',
    worldLineFrom: displayWorldLineId(base),
    worldLineTo: leavingEgg && egg ? egg.returnWorldLineId : displayLineOf(sim, sim.worldLineId),
    advanceAllowed,
    forcedRewind: option.resolutionMode === 'rewindRequired',
    rewindTargetWorldLineId: option.rewindTargetWorldLineId ?? null,
  };

  const draft = cloneState(base);
  const seen = new Set(draft.knownOptions[instance.eventId] ?? []);
  seen.add(option.id);
  draft.knownOptions[instance.eventId] = [...seen];
  if (leavingEgg && egg) draft.worldLineId = egg.returnWorldLineId;
  draft.lastResolution = resolution;
  if (scriptedEnding) {
    // 剧本结局没有「进入下一年」，所以效果当场写入：
    // 卡牌消耗、幸运、灵视、道具都要真实发生，玩家回溯后才带着代价重来
    if (judgement.usedCheat) {
      draft.godCards.cheat = Math.max(0, draft.godCards.cheat - 1);
      draft.luck -= 5;
    }
    if (judgement.luckSpent > 0) draft.luck -= judgement.luckSpent;
    // 但「生命类」效果不能落账：这一年永远不会结算，生命只是结局的表演。
    // 若照写，玩家回溯「死亡」选项后会永久停在 0 生命，遍历选项＝必死，
    // 7 岁死局的彩蛋线（四个结果都试一遍）就再也走不到。
    const persistentEffects = effects.filter(
      (effect) =>
        effect.type !== 'setHealth' &&
        effect.type !== 'addHealth' &&
        effect.type !== 'addMaxHealth',
    );
    const realOutcome = applyEffects(draft, persistentEffects, content);
    commitEndingFromOutcome(draft, content.endings, realOutcome);
    draft.pendingChoice = null;
  } else {
    draft.pendingChoice = {
    eventId: instance.eventId,
    optionId: option.id,
    optionText: option.text,
    yearIndex: base.yearIndex,
    age: base.age,
    judgement: resolution.judgement,
    success: judgement.success,
    usedCheat: judgement.usedCheat,
    luckSpent: judgement.luckSpent,
    totalGap: judgement.totalGap,
    effects,
    worldLineTarget: worldLineEffect ? worldLineEffect.worldLineId : null,
    advanceAllowed,
    };
  }

  checkAchievements(draft, content);

  pushHistory(draft, {
    kind: 'choice',
    yearIndex: resolution.yearIndex,
    age: resolution.age,
    worldLineId: resolution.worldLineId,
    eventId: resolution.eventId,
    eventTitle: resolution.eventTitle,
    optionId: option.id,
    optionText: option.text,
    judgement: resolution.judgement,
    luckSpent: resolution.luckSpent,
    totalGap: resolution.totalGap,
    effectLog: resolution.effectLog,
    yearlySummary: [],
    cardsUsed: { cheat: judgement.usedCheat, rewind: false },
    endingId: endingId ?? undefined,
  });

  return draft;
}

/* ------------------------------------------------------------------ */
/* 年度结算                                                            */
/* ------------------------------------------------------------------ */

/** 结算后会不会死 / 进监狱 */
export interface SettlementDanger {
  kind: 'death' | 'debt';
  text: string;
  /** 结算明细里要标红的那一行（找不到就不标，只显示提醒） */
  lineIndex?: number;
}

export interface SettlementResult {
  fq: number;
  livingCost: number;
  coins: number;
  debtYears: number;
  health: number;
  lines: string[];
  /** 预计结算后会触发结局时的提醒（没有危险则为 null） */
  danger: SettlementDanger | null;
}

function signed(n: number): string {
  return n >= 0 ? `+${n}` : `${n}`;
}

/** 金币与负债结算（进入下一年时执行，出生年不结算） */
export function settleYear(
  state: GameState,
  content?: ContentPack,
  opts: { preview?: boolean } = {},
): SettlementResult {
  const lines: string[] = [];
  const fq = state.stats.fq;
  state.assets.coins = (state.assets.coins ?? 0) + fq;
  lines.push(`财商结算：金币 ${signed(fq)} → ${state.assets.coins}`);

  let livingCost = 0;
  if (state.age >= 18) {
    livingCost = state.age;
    state.assets.coins -= livingCost;
    lines.push(`生活费：金币 -${livingCost} → ${state.assets.coins}`);
  }

  // 羁绊收入：小青的兼职、流浪商人的分成
  const income = bondIncomeTotal(state);
  if (income > 0) {
    state.assets.coins += income;
    lines.push(`羁绊收入：金币 +${income} → ${state.assets.coins}`);
  }

  // 羁绊开销：每个伙伴/孩子每年都要花钱
  const upkeep = bondUpkeepTotal(state);
  if (upkeep > 0) {
    state.assets.coins -= upkeep;
    lines.push(`羁绊开销：金币 -${upkeep} → ${state.assets.coins}`);
  } else if (upkeep < 0) {
    // 负数开销 = 倒贴（小丽的包养费），不管有没有激活都给
    state.assets.coins -= upkeep;
    lines.push(`羁绊倒贴：金币 +${-upkeep} → ${state.assets.coins}`);
  }

  // 藏品：电费与产出（拿到手的那一年不结算，从下一年开始）
  const vanishing: string[] = [];
  if (content) {
    // 预计结算不掷行情：预览的年份和真实结算不在同一年，掷了反而会误导
    if (!opts.preview) lines.push(...settleMarket(state, content));

    for (const record of [...state.items]) {
      const template = findItemTemplate(content, record.itemId);
      if (!template) continue;
      const heldYears = state.yearIndex - record.acquiredAtAge;
      if (heldYears <= 0) continue;

      // 有效期到了：发后续道具 / 结羁绊 / 直接消失（先处理再判过期，否则走不到）
      if (typeof template.lifespanYears === 'number' && heldYears >= template.lifespanYears) {
        if (
          template.expireRewardItemId &&
          !state.items.some((item) => item.itemId === template.expireRewardItemId)
        ) {
          const rewardTemplate = findItemTemplate(content, template.expireRewardItemId);
          if (rewardTemplate) {
            state.items.push({
              itemId: template.expireRewardItemId,
              count: 1,
              acquiredAtAge: state.age,
            });
            lines.push(`${template.name}到期：转入 ${rewardTemplate.name}`);
          }
        }
        if (
          template.expireBondId &&
          !state.bonds.some((bond) => bond.bondId === template.expireBondId)
        ) {
          const bondTemplate = findBondTemplate(content, template.expireBondId);
          if (bondTemplate) {
            const uid = `${bondTemplate.id}@${state.worldLineId}@${state.age}@${state.bonds.length}`;
            const bond = createBondInstance(bondTemplate, state, uid);
            state.bonds.push(bond);
            lines.push(`${template.name}破了：羁绊「${bond.name}」降生`);
          }
        }
        if (template.disappearOnExpire) {
          vanishing.push(record.itemId);
          lines.push(`${template.name}：已经用掉了，从藏品栏消失`);
        }
      }

      // 过了有效期的道具留在藏品栏里，但不再产生任何年度效果
      if (itemExpired(record, template, state.yearIndex)) continue;

      const yearly = template.yearly;
      if (!yearly) continue;

      if (yearly.coinCost) {
        state.assets.coins -= yearly.coinCost;
        // 有产出（挖矿/电脑）才是电费，纯扣钱（校园卡学费）才是学费
        const costLabel = yearly.produceItemId ? '电费' : '学费';
        lines.push(`${template.name}：${costLabel} -${yearly.coinCost} → ${state.assets.coins}`);
      }
      if (yearly.coinGain) {
        state.assets.coins += yearly.coinGain;
        lines.push(`${template.name}：工资 +${yearly.coinGain} → ${state.assets.coins}`);
      }
      if (yearly.statDeltas) {
        for (const [key, delta] of Object.entries(yearly.statDeltas)) {
          if (!delta) continue;
          state.stats[key as StatKey] = clampStat(state.stats[key as StatKey] + delta);
          lines.push(
            `${template.name}：${STAT_LABELS[key as StatKey]} ${delta >= 0 ? '+' : ''}${delta}`,
          );
        }
      }
      if (yearly.resourceDeltas) {
        const res = yearly.resourceDeltas;
        if (res.spiritSight) {
          addSpiritSightBase(state, res.spiritSight);
          lines.push(`${template.name}：灵视 ${signed(res.spiritSight)}`);
        }
        if (res.maxHealth) {
          state.health.max = Math.max(0, state.health.max + res.maxHealth);
          clampHealthCurrent(state);
          lines.push(`${template.name}：生命上限 ${signed(res.maxHealth)} → ${state.health.max}`);
        }
        if (res.health) {
          state.health.current = Math.max(0, Math.min(state.health.max, state.health.current + res.health));
          lines.push(`${template.name}：生命 ${signed(res.health)} → ${state.health.current}`);
        }
      }

      if (yearly.produceItemId && yearly.produceCount) {
        const halvings = itemHalvings(
          yearly,
          heldYears,
          countHalvingsBetween(record.acquiredAtAge, state.yearIndex, content),
        );
        const output = itemYearlyOutput(yearly, halvings);
        if (output > 0) {
          const stackable = findItemTemplate(content, yearly.produceItemId);
          const existing = state.items.find((item) => item.itemId === yearly.produceItemId);
          if (existing) existing.count += output;
          else
            state.items.push({
              itemId: yearly.produceItemId,
              count: output,
              acquiredAtAge: state.age,
            });
          ensureMarketForItem(state, content, yearly.produceItemId);
          lines.push(`${template.name}：产出 ${stackable?.name ?? yearly.produceItemId} ×${output}`);
        } else {
          lines.push(`${template.name}：币越来越难挖了，今年几乎没有产出`);
        }
      }
    }
  }

  if (vanishing.length > 0) {
    state.items = state.items.filter((item) => !vanishing.includes(item.itemId));
  }

  if (content && !opts.preview) {
    lines.push(...grantAutoBonds(state, content));
  }

  if (content) {
    const capped = applyItemStatCaps(state, content);
    if (capped.length > 0) lines.push(...capped);
    const overflow = applySpiritOverflow(state, content);
    if (overflow.length > 0) lines.push(...overflow);
  }

  let dangerLineIndex: number | undefined;
  if (state.assets.coins < 0) {
    state.debtYears += 1;
    lines.push(`负债：连续负债 ${state.debtYears} 年`);
    if (state.debtYears >= DEBT_LIMIT) dangerLineIndex = lines.length - 1;
  } else {
    if (state.debtYears > 0) lines.push(`负债清零（原连续 ${state.debtYears} 年）`);
    state.debtYears = 0;
  }

  let danger: SettlementDanger | null = null;
  if (state.health.current <= 0) {
    // 生命归零那行通常是「XX：生命 -10 → 0」，从后往前找最后一条
    let healthLine: number | undefined;
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      if (lines[i].includes('生命')) {
        healthLine = i;
        break;
      }
    }
    danger = { kind: 'death', text: '预知：结算后生命归零，将触发结局', lineIndex: healthLine };
  } else if (state.debtYears >= DEBT_LIMIT) {
    danger = {
      kind: 'debt',
      text: `预知：连续负债将满 ${DEBT_LIMIT} 年，将触发结局`,
      lineIndex: dangerLineIndex,
    };
  }

  return {
    fq,
    livingCost,
    coins: state.assets.coins,
    debtYears: state.debtYears,
    health: state.health.current,
    lines,
    danger,
  };
}

/** 预计结算摘要（不改状态），用于选择后的弹窗提示 */
export function projectSettlement(state: GameState, content?: ContentPack): SettlementResult {
  return settleYear(cloneState(state), content, { preview: true });
}

export interface HealthWaveResult {
  triggered: boolean;
  delta: number;
  lines: string[];
}

/** 生命上限年龄波动：每跨过 interval 的倍数触发一次 */
export function applyHealthMaxWave(state: GameState): HealthWaveResult {
  const policy = state.healthPolicy;
  const lines: string[] = [];
  if (policy.interval <= 0 || state.age <= 0 || state.age % policy.interval !== 0) {
    return { triggered: false, delta: 0, lines };
  }
  const delta = state.age <= policy.youngMaxAge ? policy.youngDelta : policy.oldDelta;
  const oldMax = state.health.max;
  const newMax = Math.max(policy.floor, oldMax + delta);
  state.health.max = newMax;
  lines.push(`生命上限：${oldMax} → ${newMax}（${delta >= 0 ? '+' : ''}${delta}）`);

  if (delta > 0 && policy.applyToCurrentOnIncrease) {
    // 上限涨 5，顺便把当前生命也补 5（不会越过新上限）
    state.health.current = Math.min(newMax, state.health.current + delta);
    lines.push(`当前生命同步 +${delta}`);
  }
  if (newMax < oldMax && policy.clampCurrentOnDecrease && state.health.current > newMax) {
    lines.push(`当前生命 clamp 到 ${newMax}`);
  }
  // 统一收口：只有「当前生命超过新上限」时才会被压下来（满血老龄化会掉 5，20/30 只变 20/25）
  clampHealthCurrent(state);

  return { triggered: true, delta, lines };
}

const MAX_AGE = 100;
const DEBT_LIMIT = 3;

function checkYearEnd(state: GameState, content: ContentPack): void {
  if (state.age >= MAX_AGE) {
    state.health.current = 0;
    setEnding(
      state,
      content.endings,
      'ageHundred',
      resolveEndingId(content.endings, 'ageHundred'),
      `年龄达到 ${MAX_AGE}`,
    );
    return;
  }
  if (state.health.current <= 0 || state.health.max <= 0) {
    setEnding(
      state,
      content.endings,
      'healthZero',
      resolveEndingId(content.endings, 'healthZero'),
      '生命归零',
    );
    return;
  }
  if (state.debtYears >= DEBT_LIMIT) {
    setEnding(
      state,
      content.endings,
      'debtPrison',
      resolveEndingId(content.endings, 'debtPrison'),
      `连续负债 ${state.debtYears} 年`,
    );
  }
}

export function advanceYear(state: GameState, content: ContentPack): GameState {
  if (state.ending) return state;
  if (state.lastResolution && !state.lastResolution.advanceAllowed) return state;

  const draft = cloneState(state);
  const prevAge = draft.age;
  draft.lastResolution = null;

  // 0) 旧年份的 debuff 结算：扣生命上限。
  //    放在「结算本次选择」之前，玩家当年刚得的 debuff 不会立刻生效，总有一年时间应对。
  // debuff 的「每年开始时」效果：扣生命上限（不低于 0）
  const maxDrain = activeDebuffs(draft).reduce(
    (sum, debuff) =>
      sum +
      debuff.rules.reduce((sub, rule) => (rule.type === 'maxHealthPerYear' ? sub + rule.delta : sub), 0),
    0,
  );
  if (maxDrain !== 0) {
    draft.health.max = Math.max(0, draft.health.max + maxDrain);
    clampHealthCurrent(draft);
  }

  // 1) 先结算上一年选择带来的数值变化（作弊卡 / 幸运 / 效果 / 世界线切换）
  if (draft.pendingChoice) {
    const choice = draft.pendingChoice;
    draft.pendingChoice = null;
    const notices: string[] = [];
    if (choice.usedCheat) {
      draft.godCards.cheat = Math.max(0, draft.godCards.cheat - 1);
      draft.luck -= 5;
      notices.push('作弊卡 -1，幸运 -5');
    }
    if (choice.luckSpent > 0) draft.luck -= choice.luckSpent;

    const outcome = applyEffects(draft, choice.effects, content);
    commitEndingFromOutcome(draft, content.endings, outcome);

    const last = draft.history[draft.history.length - 1];
    if (last && last.kind === 'choice' && last.age === prevAge) {
      last.effectLog = [...outcome.log, ...notices];
      last.endingId = outcome.endingId ?? undefined;
    }

    if (draft.ending) {
      draft.pendingEvent = null;
      draft.foresight = null;
      return draft;
    }
  }

  // 2) 涨一岁 + 年度结算
  // 年龄型天赋（18 岁财商 +5 之类）：这一年的事件结算完才给
  const talentLines = applyTalentAgeEffects(draft, content, prevAge);
  if (talentLines.length > 0) {
    const last = draft.history[draft.history.length - 1];
    if (last && last.age === prevAge) last.effectLog = [...(last.effectLog ?? []), ...talentLines];
  }

  draft.age += 1;
  draft.yearIndex += 1;
  // 过期的 debuff 直接移除（expiresAtYear 不含）
  draft.debuffs = draft.debuffs.filter((debuff) => draft.yearIndex < debuff.expiresAtYear);

  const settlement = settleYear(draft, content);
  const wave = applyHealthMaxWave(draft);

  const lastRecord = draft.history[draft.history.length - 1];
  if (lastRecord && lastRecord.kind === 'choice' && lastRecord.age === prevAge) {
    lastRecord.yearlySummary = [...settlement.lines, ...wave.lines];
  }

  checkYearEnd(draft, content);

  if (draft.ending) {
    draft.pendingEvent = null;
    draft.foresight = null;
    checkAchievements(draft, content);
    return draft;
  }

  const instance = resolveEventFor(draft, content);
  draft.pendingEvent = instance;
  draft.foresight = computeForesight(draft, instance, content);
  writeSnapshot(draft);
  enterEasterEggIfReady(draft);
  checkAchievements(draft, content);
  return draft;
}

/* ------------------------------------------------------------------ */
/* 回溯                                                                */
/* ------------------------------------------------------------------ */

export function useRewind(state: GameState, content: ContentPack): GameState {
  const status = rewindCardStatus(state);
  if (!status.usable || !state.lastResolution) return state;

  const resolution = state.lastResolution;
  const draft = cloneState(state);
  const worldLineFrom = draft.worldLineId;
  const targetWorldLineId = resolution.rewindTargetWorldLineId ?? draft.worldLineId;

  // 选择尚未结算（数值都还没写），所以回溯只要丢掉待结算内容即可
  draft.lastResolution = null;
  draft.pendingChoice = null;
  draft.ending = null;

  draft.godCards.rewind = Math.max(0, draft.godCards.rewind - 1);
  draft.rewindCount += 1;
  // 灵视 = 事件基数 + 5 × 回溯次数（派生值，不需要额外回滚）
  syncSpiritFromBase(draft);

  // 撤回这次选择写下的年度记录
  const last = draft.history[draft.history.length - 1];
  if (last && last.kind === 'choice' && last.yearIndex === draft.yearIndex) draft.history.pop();

  let instance = draft.pendingEvent;
  if (targetWorldLineId !== draft.worldLineId) {
    forkWorldLine(draft, draft.worldLineId, targetWorldLineId);
    draft.worldLineId = targetWorldLineId;
    instance = resolveEventFor(draft, content);
    draft.pendingEvent = instance;
    writeSnapshot(draft);
  }
  draft.foresight = instance ? computeForesight(draft, instance, content) : null;
  enterEasterEggIfReady(draft);

  pushHistory(draft, {
    kind: 'rewind',
    yearIndex: draft.yearIndex,
    age: draft.age,
    worldLineId: worldLineFrom,
    eventId: instance?.eventId ?? '',
    eventTitle: instance?.event.title ?? '',
    optionId: null,
    optionText: null,
    judgement: null,
    luckSpent: 0,
    totalGap: 0,
    effectLog: ['回溯卡 -1', `灵视 ${draft.spiritSight}（基数 ${draft.spiritSightBase} + 5×${draft.rewindCount}）`],
    yearlySummary: [],
    cardsUsed: { cheat: false, rewind: true },
    note:
      targetWorldLineId === worldLineFrom
        ? `回溯：${draft.age} 岁的选项重新选择`
        : `回溯并切到世界线 ${displayLineOf(draft, targetWorldLineId)}（原 ${displayLineOf(draft, worldLineFrom)}）`,
  });

  checkAchievements(draft, content);
  return draft;
}

/** 供调试/测试读取：某世界线某年的快照数量 */
export function worldLineSnapshotCount(state: GameState, worldLineId: number): number {
  const line = state.worldLines[worldLineKey(worldLineId)];
  return line ? Object.keys(line.snapshots).length : 0;
}

/* ------------------------------------------------------------------ */
/* 视图                                                                */
/* ------------------------------------------------------------------ */

export interface ViewOptions {
  /** 面板上是否已经装填作弊卡（影响选项的可选性展示） */
  useCheat?: boolean;
}

/** 把「使用前提」说成人话：灵视需要正好 100（当前 60） */
function describeRequires(cond: Condition, state: GameState): string {
  const label = targetLabel(cond.target);
  const actual = readAnyTarget(state, cond.target);
  const opText =
    cond.op === '>=' ? '至少' : cond.op === '<=' ? '不超过' : cond.op === '==' ? '正好' : cond.op;
  return `${label}需要${opText} ${cond.value}（当前 ${String(actual)}）`;
}

export function getView(state: GameState, content: ContentPack, opts: ViewOptions = {}): GameView {
  const instance = state.pendingEvent;
  // 占位事件不展示预知（兼容旧存档里残留的 foresight）
  const foresight = instance?.placeholder ? null : state.foresight;
  const byOption = foresightMap(foresight);
  const previewAll = Boolean(instance?.event.previewAll);
  const temporary = previewAll && state.spiritSight < 100;
  const judgementBonus = collectJudgementBonus(state, content);
  const activeCount = state.bonds.filter((bond) => bond.active).length;

  // 灵视越低，路看得越不清楚：-25/-50/-75/-100 各遮 1/2/3/4 条
  const fogCount = Math.min(
    (instance?.event.options ?? []).length,
    fogHideCount(state.spiritSight),
  );
  const fogIndexes = new Set(
    fogCount > 0
      ? pickFogIndexes(
          state,
          instance?.event.id ?? '',
          (instance?.event.options ?? []).length,
          fogCount,
        )
      : [],
  );

  const options: OptionView[] = (instance?.event.options ?? []).map((option, index) => {
    // 封印状态下即使 UI 还挂着「已装填」，也不把判定按作弊算
    const status = optionStatus(
      state,
      option,
      Boolean(opts.useCheat) && canUseCheatCard(state),
      judgementBonus,
    );
    const masked = fogIndexes.has(index);
    return {
      id: option.id,
      index,
      letter: LETTERS[index] ?? String(index + 1),
      text: masked ? FOG_TEXT : option.text,
      masked,
      selectable: status.selectable && !state.ending,
      reason: masked ? undefined : status.reason,
      requirements: masked ? [] : status.checks,
      preview: masked ? undefined : byOption[option.id],
      resolutionMode: option.resolutionMode ?? 'normal',
    };
  });

  return {
    achievements: achievementPanel(state, content),
    player: state.player,
    age: state.age,
    yearIndex: state.yearIndex,
    worldLineId: displayWorldLineId(state),
    rewindCount: state.rewindCount,
    ended: Boolean(state.ending),
    panel: {
      health: { ...state.health },
      stats: { ...state.stats },
      luck: state.luck,
      spiritSight: state.spiritSight,
      spiritSightTemporary: temporary,
      spiritSightEffective: temporary ? 100 : state.spiritSight,
      spiritSightHidden: isEggSealed(state),
      coins: state.assets.coins ?? 0,
      extraAssets: Object.keys(state.assets)
        .filter((k) => k !== 'coins')
        .map((k) => ({ key: k, value: state.assets[k] })),
      godCards: { ...state.godCards },
      godCardsDisabled: state.godCardsDisabled,
      debtYears: state.debtYears,
    },
    bonds: state.bonds.map((bond) => ({
      uid: bond.uid,
      bondId: bond.bondId,
      name: bond.name,
      kind: bond.kind,
      description: interpolate(bond.description, state),
      upkeep: bond.upkeep,
      bonuses: [...bond.bonuses],
      createdAtAge: bond.createdAtAge,
      active: Boolean(bond.active),
      activeLabel: bondEffectLabel(bond),
      activeCount,
    })),
    items: state.items.map((record) => {
      const template = findItemTemplate(content, record.itemId);
      const price = currentPrice(state, template);
      const expired = itemExpired(record, template, state.yearIndex);
      const expireAtAge = itemExpireAtAge(record, template);
      const heldYears = Math.max(0, state.yearIndex - record.acquiredAtAge);
      const activeRequires = template?.active?.requires;
      const blockedReason =
        activeRequires && !evalCondition(state, activeRequires)
          ? `使用前提未满足：${describeRequires(activeRequires, state)}`
          : null;
      // 升级门槛：金币够 + 持有满 N 年
      const minHeldYears = Math.max(0, Math.floor(template?.upgrade?.minHeldYears ?? 0));
      const upgradeBlockedReason = !template?.upgrade
        ? null
        : (state.assets.coins ?? 0) < (template.upgrade.cost ?? 0)
          ? '金币不足'
          : heldYears < minHeldYears
            ? `持有未满 ${minHeldYears} 年（已持有 ${heldYears} 年）`
            : null;
      return {
        itemId: record.itemId,
        name: template?.name ?? record.itemId,
        description: template ? interpolate(template.description, state) : '内容未配置：请填写 item id ' + record.itemId,
        count: record.count,
        maxStack: template ? (template.stackable ? template.maxStack ?? null : 1) : null,
        unique: Boolean(template?.unique),
        sellable: Boolean(template?.sellable && template?.price),
        price,
        yearlyText: template?.yearly
          ? [
              template.yearly.coinCost ? `每年${template.yearly.coinGain ? '学费' : '电费'} ${template.yearly.coinCost}` : null,
              template.yearly.coinGain ? `每年工资 +${template.yearly.coinGain}` : null,
              template.yearly.statDeltas
                ? Object.entries(template.yearly.statDeltas)
                    .filter(([, delta]) => delta)
                    .map(([key, delta]) => `${STAT_LABELS[key as StatKey]} ${(delta as number) >= 0 ? '+' : ''}${delta}`)
                    .join('、')
                : null,
              template.yearly.resourceDeltas
                ? [
                    template.yearly.resourceDeltas.spiritSight
                      ? `灵视 ${signed(template.yearly.resourceDeltas.spiritSight)}`
                      : null,
                    template.yearly.resourceDeltas.maxHealth
                      ? `生命上限 ${signed(template.yearly.resourceDeltas.maxHealth)}`
                      : null,
                    template.yearly.resourceDeltas.health
                      ? `生命 ${signed(template.yearly.resourceDeltas.health)}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join('、')
                : null,
              template.yearly.produceCount
                ? `每年产出 ${itemYearlyOutput(
                    template.yearly,
                    itemHalvings(
                      template.yearly,
                      heldYears,
                      countHalvingsBetween(record.acquiredAtAge, state.yearIndex, content),
                    ),
                  )} ${findItemTemplate(content, template.yearly.produceItemId ?? '')?.name ?? ''}`.trim()
                : null,
            ]
              .filter(Boolean)
              .join('，')
          : null,
        capText: template?.statCaps
          ? Object.entries(template.statCaps)
              .map(([key, cap]) => `${STAT_LABELS[key as StatKey]} |值| ≤ ${Math.abs(Number(cap))}`)
              .join('，')
          : null,
        useBlockedReason: blockedReason,
        confirmText: template?.active?.confirmText ?? null,
        costText: template?.active?.costCard
          ? `使用需消耗一张${
              template.active.costCard === 'any'
                ? '神权卡'
                : template.active.costCard === 'cheat'
                  ? '作弊卡'
                  : '回溯卡'
            }`
          : null,
        mysteryCost: template?.mystery?.unlockCost ?? null,
        upgradeLabel: template?.upgrade?.label ?? null,
        upgradeCost: template?.upgrade?.cost ?? null,
        canUpgrade:
          Boolean(template?.upgrade) &&
          (state.assets.coins ?? 0) >= (template?.upgrade?.cost ?? 0) &&
          heldYears >= minHeldYears,
        upgradeBlockedReason,
        upgradePayout: template?.upgrade?.payoutPrice ? price : null,
        canUse: Boolean(template?.active) && !state.ending && !blockedReason,
        activeLabel: template?.active?.label ?? null,
        passiveText: formatBonusList(template?.passive),
        activeText: template?.active ? describeActive(template.active) : null,
        tags: template?.tags ?? [],
        expired,
        expireAtAge,
        buyVisible: Boolean(
          !expired &&
            template?.price?.type === 'market' &&
            state.flags.unlockBitcoinBuy === true,
        ),
        canBuy: Boolean(
          !expired &&
            template?.price?.type === 'market' &&
            state.flags.unlockBitcoinBuy === true &&
            (price ?? 0) > 0,
        ),
        missing: !template,
      };
    }),
    debuffs: activeDebuffs(state).map((debuff) => ({
      id: debuff.id,
      name: debuff.name,
      description: interpolate(debuff.description, state),
      remainingYears: debuffRemainingYears(debuff, state.yearIndex),
      endsAtAge: debuff.expiresAtYear,
      blockedLabels: debuff.rules
        .filter((rule) => rule.type === 'autoFail')
        .map((rule) => STAT_LABELS[rule.target.slice(5) as StatKey] ?? rule.target),
      maxHealthDrainPerYear: debuff.rules
        .filter((rule) => rule.type === 'maxHealthPerYear')
        .reduce((sum, rule) => sum + rule.delta, 0),
    })),
    judgementBonus,
    bondUpkeep: bondUpkeepTotal(state),
    event: instance
      ? {
          id: instance.eventId,
          title: instance.event.title,
          text: interpolate(instance.event.text, state),
          placeholder: instance.placeholder,
          previewAll,
          options,
        }
      : null,
    foresight: {
      count: foresight?.count ?? 0,
      source: foresight?.source ?? 'spiritSight',
      byOption,
    },
    cards: {
      cheat: cheatCardStatus(state),
      rewind: rewindCardStatus(state),
    },
    ending: state.ending,
    resolution: state.lastResolution,
    history: state.history,
  };
}

/* ------------------------------------------------------------------ */
/* 辅助（UI 只读）                                                     */
/* ------------------------------------------------------------------ */

export function describeDelta(before: GameState, after: GameState): string[] {
  return summarizeStateDiff(before, after);
}

export function lastSnapshotYear(state: GameState): number | null {
  const snap = getSnapshot(state, state.worldLineId, state.age);
  return snap ? snap.year : null;
}
