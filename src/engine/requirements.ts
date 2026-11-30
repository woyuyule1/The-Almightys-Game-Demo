import { activeAutoSuccessBond, debuffBlocking, debuffJudgePenalty } from './collection';
import { readTarget, targetLabel } from './state';
import type {
  EventOption,
  GameState,
  NumericOp,
  Requirement,
  RequirementCheck,
  StatKey,
} from './types';

/**
 * 默认 luckFallback：
 * - 六维 / 幸运 / 灵视 / 生命 等「自身状态」要求默认 true；
 * - 金币等资产要求默认 false（钱不够不能用幸运抵）。
 */
export function defaultLuckFallback(target: string): boolean {
  if (target.startsWith('asset:')) return false;
  if (target.startsWith('market:')) return false;
  // 幸运判定本身不能用幸运补差额
  if (target === 'luck') return false;
  return true;
}

/** 判定类目标：作弊卡可以跳过；其余（金币/道具/行情）是硬门槛，谁也迈不过去 */
export function isJudgeableTarget(target: string): boolean {
  return target.startsWith('stat:') || target === 'luck' || target === 'spiritSight';
}

export function resolveLuckFallback(req: Requirement): boolean {
  return req.luckFallback ?? defaultLuckFallback(req.target);
}

/** 把「迈不过去的门槛」说成人话：金币不足（需要 250，当前 30） */
export function describeRequirementFailure(failures: RequirementCheck[]): string {
  const first = failures[0];
  if (!first) return '条件不满足';
  if (first.blocked) {
    return `${targetLabel(first.target)}判定被「${first.blockedBy}」封住了`;
  }
  if (Number.isNaN(first.actual)) {
    return `尚未持有：${first.target}`;
  }
  if (first.target === 'asset:coins') {
    return `金币不足：需要 ${first.value}，当前 ${first.actual}`;
  }
  // 道具/羁绊这类没有统一中文名的，给个通称
  const raw = first.target;
  const label = raw.startsWith('item:')
    ? '道具'
    : raw.startsWith('bond:')
      ? '羁绊'
      : targetLabel(first.target);
  return `${label}不满足：需要 ${first.op} ${first.value}，当前 ${first.actual}`;
}

export function compare(actual: number, op: NumericOp, value: number): boolean {
  switch (op) {
    case '>=':
      return actual >= value;
    case '<=':
      return actual <= value;
    case '>':
      return actual > value;
    case '<':
      return actual < value;
    case '==':
      return actual === value;
    default:
      return false;
  }
}

/** 缺口计算：>=/> 用 value-actual；<=/< 用 actual-value；== 用绝对差 */
export function gapOf(actual: number, op: NumericOp, value: number): number {
  switch (op) {
    case '>=':
    case '>':
      return Math.max(0, value - actual);
    case '<=':
    case '<':
      return Math.max(0, actual - value);
    case '==':
      return Math.max(0, Math.abs(value - actual));
    default:
      return 0;
  }
}

/** 判定临时加成（羁绊 / 道具被动）只作用于六维 */
export type TempBonusMap = Partial<Record<StatKey, number>>;

export function tempBonusFor(target: string, tempBonus?: TempBonusMap): number {
  if (!tempBonus) return 0;
  if (!target.startsWith('stat:')) return 0;
  const key = target.slice(5) as StatKey;
  return tempBonus[key] ?? 0;
}

export function checkRequirement(
  state: GameState,
  req: Requirement,
  tempBonus?: TempBonusMap,
): RequirementCheck {
  const raw = readTarget(state, req.target);
  // 羁绊/道具被动（正）与 debuff 判定惩罚（负）都算进「临时加成」
  const bonus = tempBonusFor(req.target, tempBonus) + debuffJudgePenalty(state, req.target);
  const actual = raw + bonus;
  // debuff 的 autoFail：该维度参与判定时必定失败，且不能用幸运抵扣
  const blocker = debuffBlocking(state, req.target);
  const ok = blocker ? false : compare(actual, req.op, req.value);
  return {
    target: req.target,
    label: targetLabel(req.target),
    op: req.op,
    value: req.value,
    actual,
    raw,
    tempBonus: bonus,
    ok,
    gap: ok ? 0 : gapOf(actual, req.op, req.value),
    luckFallback: blocker ? false : resolveLuckFallback(req),
    group: req.group,
    groupOk: ok,
    blocked: Boolean(blocker),
    blockedBy: blocker?.name,
  };
}

export interface Judgement {
  success: boolean;
  checks: RequirementCheck[];
  /** 需要抵扣的总缺口 */
  totalGap: number;
  /** 实际扣除的幸运 */
  luckSpent: number;
  usedCheat: boolean;
  /** 触发「必定成功」的羁绊名（如 上帝） */
  bondName?: string;
  /** 无法用幸运兜底的要求（资产类） */
  hardFailures: RequirementCheck[];
  reason?: string;
}

/**
 * 判定一个选项。
 * - 使用作弊卡：跳过所有判定，直接成功（作弊卡自身消耗在 game.ts 里处理）。
 * - 同一 `group` 的条件之间是「或」，不同组 / 未分组的条件之间是「且」。
 * - 每个「单元」满足即通过；不满足时可以把缺口折成幸运 1:1 抵扣（资产类不可）。
 * - 幸运不足 => 失败，且本次不扣幸运（不做部分扣除）。
 */
export function judgeOption(
  state: GameState,
  option: EventOption,
  opts: { useCheat?: boolean; tempBonus?: TempBonusMap } = {},
): Judgement {
  const requirements = option.requirements ?? [];
  const checks = requirements.map((req) => checkRequirement(state, req, opts.tempBonus));

  // 激活的「必定成功」羁绊：直接跳过全部判定，且不扣幸运
  if (!opts.useCheat) {
    const bond = activeAutoSuccessBond(state);
    if (bond) {
      for (const check of checks) check.groupOk = true;
      return {
        success: true,
        checks,
        totalGap: 0,
        luckSpent: 0,
        usedCheat: false,
        hardFailures: [],
        bondName: bond.name,
        reason: `羁绊「${bond.name}」：跳过本次判定，必定成功`,
      };
    }
  }

  const units = buildUnits(checks);
  const outcomes = units.map((unit) => ({ unit, ...unitOutcome(unit.checks) }));

  const finish = (result: Omit<Judgement, 'checks'>): Judgement => {
    for (const outcome of outcomes) {
      for (const check of outcome.unit.checks) check.groupOk = result.success ? true : outcome.ok;
    }
    return { ...result, checks };
  };

  // 硬门槛：钱不够、东西没有这类要求，作弊卡和幸运都迈不过去
  const hardFailures = outcomes
    .filter((o) => !o.ok && !o.luckFallback)
    .flatMap((o) => o.unit.checks);

  // 作弊卡只能跳「判定类」（六维 / 幸运 / 灵视，含 debuff 封锁）；
  // 金币、道具、行情这类硬门槛谁也迈不过去
  const gateFailures = hardFailures.filter((check) => !isJudgeableTarget(check.target));

  if (opts.useCheat) {
    if (gateFailures.length > 0) {
      return finish({
        success: false,
        totalGap: 0,
        luckSpent: 0,
        usedCheat: false,
        hardFailures: gateFailures,
        reason: describeRequirementFailure(gateFailures),
      });
    }
    return finish({
      success: true,
      totalGap: 0,
      luckSpent: 0,
      usedCheat: true,
      hardFailures: [],
      reason: '作弊卡：无视全部判定条件',
    });
  }

  if (hardFailures.length > 0) {
    return finish({
      success: false,
      totalGap: 0,
      luckSpent: 0,
      usedCheat: false,
      hardFailures,
      reason: describeRequirementFailure(hardFailures),
    });
  }

  const totalGap = outcomes.filter((o) => !o.ok).reduce((sum, o) => sum + o.gap, 0);

  if (totalGap === 0) {
    return finish({ success: true, totalGap: 0, luckSpent: 0, usedCheat: false, hardFailures: [] });
  }

  if (state.luck >= totalGap) {
    return finish({
      success: true,
      totalGap,
      luckSpent: totalGap,
      usedCheat: false,
      hardFailures: [],
      reason: `幸运抵扣 ${totalGap} 点，判定转为成功`,
    });
  }

  return finish({
    success: false,
    totalGap,
    luckSpent: 0,
    usedCheat: false,
    hardFailures: [],
    reason: `幸运不足（需要 ${totalGap}，当前 ${state.luck}），本次不扣幸运`,
  });
}

interface Unit {
  key: string;
  checks: RequirementCheck[];
}

/** 未分组 = 每个条件独立成单元；同 group = 合并成一个「或」单元 */
function buildUnits(checks: RequirementCheck[]): Unit[] {
  const units: Unit[] = [];
  const grouped = new Map<string, Unit>();
  checks.forEach((check, index) => {
    if (!check.group) {
      units.push({ key: `single-${index}`, checks: [check] });
      return;
    }
    const existing = grouped.get(check.group);
    if (existing) existing.checks.push(check);
    else {
      const unit: Unit = { key: `group-${check.group}`, checks: [check] };
      grouped.set(check.group, unit);
      units.push(unit);
    }
  });
  return units;
}

/** 「或」单元的结果：任一满足即通过；否则取最容易补上的那个缺口 */
function unitOutcome(checks: RequirementCheck[]): { ok: boolean; gap: number; luckFallback: boolean } {
  if (checks.some((check) => check.ok)) return { ok: true, gap: 0, luckFallback: false };
  const savable = checks.filter((check) => check.luckFallback);
  const pool = savable.length > 0 ? savable : checks;
  const gap = Math.min(...pool.map((check) => check.gap));
  return { ok: false, gap, luckFallback: savable.length > 0 };
}
