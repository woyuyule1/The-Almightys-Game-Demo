/**
 * 引擎公共类型定义。
 *
 * 这一层只描述「规则」：状态、条件、效果、事件、结局映射。
 * 引擎内不出现任何剧情文本，所有文本都来自外部 content/ 配置。
 */

/* ------------------------------------------------------------------ */
/* 六维 / 常量                                                         */
/* ------------------------------------------------------------------ */

export type StatKey = 'iq' | 'eq' | 'fq' | 'stamina' | 'charm' | 'anxiety';

export const STAT_KEYS: readonly StatKey[] = ['iq', 'eq', 'fq', 'stamina', 'charm', 'anxiety'] as const;

/** 六维的界面名称（系统标签，不是剧情） */
export const STAT_LABELS: Record<StatKey, string> = {
  iq: '智商',
  eq: '情商',
  fq: '财商',
  stamina: '体能',
  charm: '魅力',
  anxiety: '焦虑',
};

export const STAT_MIN = -100;
export const STAT_MAX = 100;
export const SPIRIT_MIN = 0;
export const SPIRIT_MAX = 100;

/** 灵视满值：永久禁用神权卡 */
export const SPIRIT_DISABLE_THRESHOLD = 100;

/** 每 25 点灵视多预知一个选项 */
export const FORESIGHT_PER = 25;

/** 默认生命初值 */
export const INITIAL_HEALTH_CURRENT = 5;
export const INITIAL_HEALTH_MAX = 10;

/* ------------------------------------------------------------------ */
/* 条件 / 要求                                                         */
/* ------------------------------------------------------------------ */

export type NumericOp = '>=' | '<=' | '>' | '<' | '==';
export type CompareOp = NumericOp | '!=';

/** 可被读取的数值目标 */
export type ValueTarget =
  | `stat:${StatKey}`
  | `asset:${string}`
  | `market:${string}`
  | 'luck'
  | 'spiritSight'
  | 'health'
  | 'healthMax'
  | 'age'
  | 'yearIndex'
  | 'debtYears'
  | 'rewindCount'
  | 'worldLineId';

/** 成就专用的条件目标 */
export type AchievementTarget =
  | `item:${string}`
  | `bond:${string}`
  | `ending:${string}`
  | `event:${string}`
  | `difficulty:${string}`
  | `endingType:${string}`
  | 'difficultyRank'
  | 'endingGood';

/** 可被读取的任意目标（条件里还允许 flag / 成就目标） */
export type AnyTarget = ValueTarget | `flag:${string}` | AchievementTarget;

/**
 * 选项判定要求。只允许数值目标。
 * `luckFallback` 默认：stat:* 为 true，asset:* 为 false。
 */
export interface Requirement {
  target: ValueTarget;
  op: NumericOp;
  value: number;
  luckFallback?: boolean;
  /**
   * 分组：同一组的条件之间是「或」，不同组（以及未分组）之间是「且」。
   * 例：体能 ≥ 10 或 财商 ≥ 10 -> 两条都写 "group": "c"
   */
  group?: string;
}

/** 事件筛选条件（比 requirement 宽，可以比较字符串 / 布尔 flag） */
export interface Condition {
  target: AnyTarget;
  op: CompareOp;
  value: number | string | boolean;
}

/* ------------------------------------------------------------------ */
/* 效果 DSL                                                            */
/* ------------------------------------------------------------------ */

export type Effect =
  | { type: 'addStat'; key: StatKey; delta: number }
  | { type: 'setStat'; key: StatKey; value: number }
  | { type: 'multiplyStat'; key: StatKey; factor: number }
  | { type: 'addHealth'; delta: number }
  | { type: 'setHealth'; value: number }
  | { type: 'addMaxHealth'; delta: number }
  | { type: 'addLuck'; delta: number }
  | { type: 'addSpiritSight'; delta: number }
  | { type: 'addCoins'; delta: number }
  | { type: 'addAsset'; key: string; delta: number }
  | { type: 'addCard'; card: GodCardType; delta: number }
  | { type: 'setFlag'; key: string; value: string | number | boolean }
  /** 立即切换到另一条世界线（不消耗回溯卡）；本年度快照会 fork 过去 */
  | {
      type: 'enterWorldLine';
      worldLineId: number;
      /** 身处这些世界线时不切换（彩蛋线玩家照常上大学，但不被拽进大学线） */
      unlessWorldLines?: number[];
    }
  /** 取消/清除某个 flag */
  | { type: 'clearFlag'; key: string }
  /** 获得道具（自动按 unique / maxStack 约束） */
  | { type: 'addItem'; itemId: string; count: number }
  /** 获得羁绊（孩子 / 伙伴），名字由模板规则决定 */
  | { type: 'addBond'; bondId: string }
  /** 移除羁绊 */
  | { type: 'removeBond'; bondId: string }
  /** 施加 debuff，durationYears 省略时用模板默认值 */
  | {
      type: 'addDebuff';
      debuffId: string;
      durationYears?: number;
      /** 只有身上有这个羁绊时才会中招 */
      requiresBondId?: string;
    }
  | { type: 'removeDebuff'; debuffId: string }
  /** 治愈一切疾病：清空全部 debuff */
  | { type: 'cureAll' }
  | { type: 'triggerEnding'; endingId: string; reason?: string };

export type GodCardType = 'cheat' | 'rewind';

/* ------------------------------------------------------------------ */
/* 事件定义                                                            */
/* ------------------------------------------------------------------ */

export type ResolutionMode = 'normal' | 'rewindRequired';

export interface EventOption {
  id: string;
  text: string;
  /** 判定要求；空数组表示必成功 */
  requirements?: Requirement[];
  /** 判定成功（或使用作弊卡）时应用 */
  successEffects: Effect[];
  /** 判定失败时应用；缺省视为空数组 */
  failureEffects?: Effect[];
  /** 是否允许失败分支存在，默认 true；false 时判定不过则选项不可选 */
  allowFailure?: boolean;
  /** 判定成功后的结果文案（支持 {{fullName}} 等模板变量） */
  successText?: string;
  /** 判定失败后的结果文案 */
  failureText?: string;
  /** 预知时显示的系统摘要（原样输出，例如「六维全部 -5，灵视 +25」「回溯」「结局」） */
  previewText?: string;
  /** normal：正常结算；rewindRequired：结算后禁止进入下一年，只能使用回溯卡推进 */
  resolutionMode?: ResolutionMode;
  /** 使用回溯卡后要切换到的世界线（缺省：保持当前世界线） */
  rewindTargetWorldLineId?: number;
  /** 满足该条件时选项不可选，并显示 reason（例如货架空了） */
  disabledWhen?: Condition & { reason: string };
  /** 条件不满足且 allowFailure=false 时，用这句代替默认的「…且该选项不允许失败」 */
  failedReason?: string;
  /** 引擎内部使用：占位事件把选项置为不可选 */
  systemDisabled?: boolean;
  /** 引擎内部使用：占位事件的禁用原因 */
  systemDisabledReason?: string;
}

export interface WorldLineConditions {
  minRewindCount?: number;
  worldLineId?: number;
  /** 排除这些世界线（彩蛋线 99 之类） */
  excludeWorldLineIds?: number[];
  flags?: Record<string, string | number | boolean>;
}

/**
 * 彩蛋：当玩家「已知晓本事件全部选项的结果」时，静默把世界线切到另一条，
 * 页面显示仍然是原世界线（伪装），选项行为另算。
 */
export interface EasterEggConfig {
  /** 悄悄切过去的世界线 */
  worldLineId: number;
  /** 选「正常推进」的选项时退回的世界线 */
  returnWorldLineId: number;
  /** 视为正常推进的选项 id，其余选项留在彩蛋线 */
  exitOptionId: string;
  /** 彩蛋线里给这些选项结算用的事件 id（文案与效果） */
  variantEventId: string;
  /** 界面上伪装成哪条世界线，默认 returnWorldLineId */
  displayAs?: number;
  /**
   * 从这一岁起「封印」：隐藏灵视、关闭预知、禁用全部神权卡。
   * 留空则一直不封印；写 8 表示 8 岁及以后生效（7 岁那一年仍正常，避免露馅）。
   */
  sealFromYear?: number;
}

export interface GameEventDef {
  id: string;
  /** 事件标题（系统标题也可） */
  title: string;
  /** 事件正文（由内容作者填写；允许 TODO） */
  text: string;
  /** 年龄精确映射 */
  year?: number;
  /** 年龄区间（通用剧情池） */
  yearRange?: [number, number];
  /** 周期事件：从这一年首次出现，之后每隔 repeatEveryYears 年再来一次（货架商人） */
  yearStart?: number;
  repeatEveryYears?: number;
  /** 状态条件（全部满足） */
  conditions?: Condition[];
  /** 任一满足即可（用来表达「货架上还有货」这种 OR） */
  conditionsAny?: Condition[];
  priority?: number;
  weight?: number;
  /** 世界线约束（特殊剧情） */
  worldLineConditions?: WorldLineConditions;
  /** 本事件内所有选项的预知结果全部公开（不修改真实灵视） */
  previewAll?: boolean;
  /** 彩蛋：全部选项结果已知时静默换世界线 */
  easterEgg?: EasterEggConfig;
  options: EventOption[];
  /** 内容元信息（authorship、备注等） */
  _meta?: Record<string, unknown>;
}

/** 事件实例：本年度实际加载的事件 + 来源信息 */
export interface EventInstance {
  eventId: string;
  event: GameEventDef;
  age: number;
  worldLineId: number;
  placeholder: boolean;
  source: 'special' | 'general' | 'placeholder';
}

/* ------------------------------------------------------------------ */
/* 结局配置                                                            */
/* ------------------------------------------------------------------ */

export type EndingType = 'failure' | 'neutral' | 'success';

export interface EndingDef {
  id: string;
  /** 结算页显示的结局标题（作者待填，空着就只显示「结局」） */
  title?: string;
  /** 结局文案（允许空字符串表示未配置） */
  text: string;
  type?: EndingType;
  _meta?: Record<string, unknown>;
}

export type EndingTriggerKind =
  | 'statMax'
  | 'statMin'
  | 'healthZero'
  | 'ageHundred'
  | 'debtPrison'
  | 'scripted';

export interface EndingMapping {
  /** 任一六维到 +100 的默认结局 */
  statMax?: string;
  /** 任一六维到 -100 的默认结局 */
  statMin?: string;
  /** 针对单个六维的覆盖映射，例如 { "iq": { "max": "genius", "min": "..." } } */
  byStat?: Partial<Record<StatKey, { max?: string; min?: string }>>;
  healthZero?: string;
  ageHundred?: string;
  debtPrison?: string;
}

export interface EndingConfig {
  endings: EndingDef[];
  mapping: EndingMapping;
}

export interface EndingState {
  id: string;
  kind: EndingTriggerKind;
  /** 结局类型：success / failure / neutral（决定结算得分倍率） */
  type: EndingType;
  /** 结局标题（作者待填；为空时结算页只显示「结局」） */
  title: string;
  text: string;
  /** 配置里找不到该结局 id */
  missing: boolean;
  reason?: string;
  age: number;
  worldLineId: number;
}

/* ------------------------------------------------------------------ */
/* 难度 / 生命上限策略                                                  */
/* ------------------------------------------------------------------ */

export interface DifficultyConfig {
  cheatCards: number;
  rewindCards: number;
  id?: string;
  /** 显示名（轻松 / 凡人 / 困难 / 天谴之人） */
  label?: string;
  /** 档位（1 轻松 → 4 天谴），成就条件用 */
  rank?: number;
  /** 名称配色：green 轻松 / blue 凡人 / purple 困难 / red 天谴 */
  tone?: 'green' | 'blue' | 'purple' | 'red';
  /** 一句话说明 */
  desc?: string;
  /** 结算天赋点时再乘一次的倍率，缺省 1；0 表示这个难度不结算天赋点 */
  talentMultiplier?: number;
  /** 全局禁用神权卡（作弊 / 回溯）的使用权 */
  disableGodCards?: boolean;
  /** 神权卡数量允许为负（天赋里减卡时不会被夹到 0） */
  allowNegativeCards?: boolean;
  /** 选中时显示的提示 */
  hint?: string;
  _meta?: Record<string, unknown>;
}

export interface HealthMaxPolicy {
  /** 每多少岁触发一次波动 */
  interval: number;
  /** 小于等于该年龄时增加 */
  youngMaxAge: number;
  youngDelta: number;
  oldDelta: number;
  /** 上限下限（不小于该值） */
  floor: number;
  /** 上限增加时，当前生命是否同步增加（默认 false） */
  applyToCurrentOnIncrease: boolean;
  /** 上限减少时，当前生命是否 clamp（默认 true） */
  clampCurrentOnDecrease: boolean;
}

/* ------------------------------------------------------------------ */
/* 玩家 / 存档结构                                                      */
/* ------------------------------------------------------------------ */

export interface PlayerIdentity {
  surname: string;
  givenName: string;
  fullName: string;
}

export interface AssetsState {
  coins: number;
  [key: string]: number;
}

export interface GodCards {
  cheat: number;
  rewind: number;
}

export type FlagValue = string | number | boolean;

export type JudgementKind = 'success' | 'failure' | 'cheat';

export interface YearRecord {
  kind: 'choice' | 'rewind';
  yearIndex: number;
  age: number;
  worldLineId: number;
  eventId: string;
  eventTitle: string;
  optionId: string | null;
  optionText: string | null;
  judgement: JudgementKind | null;
  luckSpent: number;
  totalGap: number;
  effectLog: string[];
  yearlySummary: string[];
  cardsUsed: { cheat: boolean; rewind: boolean };
  endingId?: string;
  note?: string;
}

export interface RequirementCheck {
  target: ValueTarget;
  label: string;
  op: NumericOp;
  value: number;
  /** 有效数值（原始值 + 判定临时加成） */
  actual: number;
  /** 未加临时加成的原始数值 */
  raw: number;
  /** 判定临时加成（羁绊 / 道具被动），不参与结局判定 */
  tempBonus: number;
  ok: boolean;
  gap: number;
  luckFallback: boolean;
  /** 被 debuff 封锁（必定失败，且不可用幸运抵扣） */
  blocked?: boolean;
  /** 封锁来源的 debuff 名称，用于提示 */
  blockedBy?: string;
  /** 所属的「或」分组 */
  group?: string;
  /** 该分组的整体判定结果（未分组时等于 ok） */
  groupOk?: boolean;
}

/** 已选择但尚未结算的选项（效果在「进入下一年」时才写入状态） */
export interface PendingChoice {
  eventId: string;
  optionId: string;
  optionText: string;
  yearIndex: number;
  age: number;
  judgement: JudgementKind;
  success: boolean;
  usedCheat: boolean;
  luckSpent: number;
  totalGap: number;
  /** 结算时要执行的效果列表（已按成功/失败分支选好） */
  effects: Effect[];
  /** 结算后要切到的世界线（enterWorldLine） */
  worldLineTarget: number | null;
  advanceAllowed: boolean;
}

export interface Resolution {
  yearIndex: number;
  age: number;
  worldLineId: number;
  eventId: string;
  eventTitle: string;
  optionId: string;
  optionText: string;
  judgement: JudgementKind;
  success: boolean;
  usedCheat: boolean;
  luckSpent: number;
  totalGap: number;
  checks: RequirementCheck[];
  effectLog: string[];
  notices: string[];
  resultText: string;
  /** 预计的年度结算摘要（真正的结算发生在 advanceYear） */
  projectedSettlement: string[];
  /** 预计结算后会死 / 进监狱（彩蛋线的伪装预知也会给，但实际不会发生） */
  projectedDanger?: { kind: 'death' | 'debt'; text: string; lineIndex?: number } | null;
  /** true 表示 effectLog 是模拟结果，效果会在「进入下一年」时才真正写入 */
  projected: boolean;
  endingId: string | null;
  endingText: string;
  /** 本次选择发生的世界线 */
  worldLineFrom: number;
  /** 结算后的世界线（选项带 enterWorldLine 时会变化） */
  worldLineTo: number;
  advanceAllowed: boolean;
  /** 该选项结算后只能通过回溯卡推进 */
  forcedRewind: boolean;
  rewindTargetWorldLineId: number | null;
}

/* ------------------------------------------------------------------ */
/* 羁绊 / 道具 / 疾病                                                   */
/* ------------------------------------------------------------------ */

/** 判定阶段的临时加成：不写回状态，不触发任何结局 */
export interface JudgementBonus {
  /** 'all' 表示六维全部 */
  target: `stat:${StatKey}` | 'all';
  value: number;
}

export type BondKind = 'child' | 'companion' | 'spirit' | 'other';

export interface BondNameRule {
  /** child：主角的姓 + “小” + 主角的名（李四 -> 李小四） */
  type: 'child' | 'fixed' | 'template';
  /** fixed 用固定名字；template 用模板变量，如 "{{surname}}小{{givenName}}" */
  value?: string;
}

export interface BondTemplate {
  id: string;
  kind: BondKind;
  nameRule?: BondNameRule;
  name?: string;
  description: string;
  /** 每年额外消耗的金币 */
  upkeep: number;
  /** 每年带来的金币收入：fixed 固定值；byAge 按当年年龄 */
  income?: { fixed?: number; byAge?: boolean };
  bonuses: JudgementBonus[];
  /** 唯一羁绊：同一时刻只会存在一个 */
  unique?: boolean;
  /** 结下时默认就是激活状态（防止玩家忘了点，例如母亲的低保） */
  autoActive?: boolean;
  /** 条件全部满足时自动结下（不需要事件给 addBond） */
  autoGrant?: Condition[];
  /** 可主动激活的效果（每年重新激活一次，进入下一年自动解除） */
  activeEffect?: BondActiveEffect;
  _meta?: Record<string, unknown>;
}

/** 可激活的羁绊效果 */
export interface BondActiveEffect {
  /** autoSuccess：跳过判定，必定成功，且不扣幸运 */
  type: 'autoSuccess';
  /** 展示给玩家的一句话 */
  label: string;
}

export interface BondInstance {
  uid: string;
  bondId: string;
  name: string;
  kind: BondKind;
  description: string;
  upkeep: number;
  /** 每年带来的金币收入（fixed 固定 / byAge 按年龄） */
  income?: { fixed?: number; byAge?: boolean };
  bonuses: JudgementBonus[];
  createdAtAge: number;
  worldLineId: number;
  /** 是否处于激活状态（进入下一年时统一解除） */
  active: boolean;
  activeEffect?: BondActiveEffect;
}

export type PriceRule =
  | { type: 'fixed'; base: number }
  | { type: 'yearWave'; base: number; amplitude: number; periodYears: number; phase?: number }
  /** 每过一年涨价 perYear（蒙娜丽莎） */
  | { type: 'yearLinear'; base: number; perYear: number }
  /** 行情价：由每年结算时的随机波动决定，存在 state.market 里（比特币） */
  | { type: 'market'; initial: number };

export interface ItemActiveAction {
  id: string;
  /** 按钮文案，如「使用」 */
  label: string;
  effects: Effect[];
  /** 使用前消耗一张神权卡（不触发效果、不扣幸运） */
  costCard?: 'cheat' | 'rewind' | 'any';
  /** 使用前提（例如灵视必须满 100） */
  requires?: Condition;
  /** 使用前的二次确认文案（会直接结束本局的道具） */
  confirmText?: string;
  /** 特殊结算：godSlayer = 六维全满 + 羁绊判定，决定三个结局 */
  kind?: 'godSlayer';
  /** 普通判定式结局：三条（或更多）判定，全过走 success、否则 failure */
  judgement?: {
    checks: Condition[];
    successEndingId: string;
    failureEndingId: string;
  };
  /** 使用后的文案（缺省用效果摘要） */
  outcomeText?: string;
  /**
   * 条件隐藏：当指定六维 <= `le` 时，结果文案改用 `text`（效果仍照常执行）。
   * 用于「变聪明喷雾」这类智商越低越坑、但说明书看不懂的恶趣味。
   */
  hideWhen?: { stat: StatKey; le: number; text: string };
  /** 使用后消耗数量，默认 1 */
  consumes?: number;
}

export interface ItemTemplate {
  id: string;
  name: string;
  description: string;
  stackable: boolean;
  maxStack?: number;
  unique?: boolean;
  sellable: boolean;
  price?: PriceRule;
  /** 被动：任何判定都生效的临时六维加成 */
  passive?: JudgementBonus[];
  active?: ItemActiveAction;
  /** 每年结算时生效：电费 / 产出 */
  yearly?: ItemYearly;
  /** 有效期（年）：到期后失效但**仍然留在藏品栏**（校园卡） */
  lifespanYears?: number;
  /** 到期时发放的后续道具（只发一次，靠唯一性兜底） */
  expireRewardItemId?: string;
  /** 到期时自动结下的羁绊（例如肉球里蹦出哪吒） */
  expireBondId?: string;
  /** 到期后道具直接从藏品栏消失（不留纪念） */
  disappearOnExpire?: boolean;
  /** 持有期间给六维设的硬上限（取绝对值），养老金账户用 */
  statCaps?: Partial<Record<StatKey, number>>;
  /** 灵视超出上限的部分转成生命上限（腐败之眼） */
  spiritOverflowToMaxHealth?: boolean;
  /** 神秘藏品：需要花金币解锁，解锁前不知道是什么 */
  mystery?: { unlockCost: number; slot: number; pool: string[] };
  /** 可升级成另一件藏品 */
  upgrade?: ItemUpgrade;
  tags?: string[];
  _meta?: Record<string, unknown>;
}

/** 持有期间每年结算的效果（电费、产出） */
export interface ItemYearly {
  /** 每年扣的金币（电费 / 学费，可为 0） */
  coinCost?: number;
  /** 每年发的金币（工资） */
  coinGain?: number;
  /** 每年固定变化的六维（学费之外的「上学 / 上班」收益） */
  statDeltas?: Partial<Record<StatKey, number>>;
  /** 每年固定变化的其它资源：灵视 / 生命上限 / 当前生命（富婆线兼职） */
  resourceDeltas?: { spiritSight?: number; maxHealth?: number; health?: number };
  /** 每年产出的道具 id */
  produceItemId?: string;
  /** 基础年产量 */
  produceCount?: number;
  /** 每持有 N 年产量减半（向下取整，小于 1 视为 0） */
  halveEveryYears?: number;
  /** 产量跟着日历减半走（矿机）：买入后遇到的每个减半年产量减半 */
  halveWithMarket?: boolean;
}

/** 升级：花金币把当前道具换成另一件 */
export interface ItemUpgrade {
  label: string;
  cost: number;
  toItemId: string;
  /** 需要持有满 N 年才能升级（不算上刚入手的当年） */
  minHeldYears?: number;
  /** 升级后重新计算持有年数（劳动合同类药物）；默认保留（矿机衰减用） */
  resetHeldYears?: boolean;
  /** 升级时按当前售价把旧证卖掉（跳槽，公积金照拿） */
  payoutPrice?: boolean;
}

export interface ItemRecord {
  itemId: string;
  count: number;
  acquiredAtAge: number;
}

/** debuff 对判定的影响规则 */
export type DebuffRule =
  /** 需要该数值的判定必定失败（作弊卡仍可跳过） */
  | { type: 'autoFail'; target: `stat:${StatKey}` }
  /** 每年开始时扣生命上限（不低于 0） */
  | { type: 'maxHealthPerYear'; delta: number }
  /** 该数值参与判定时按层数扣（只影响判定，不改面板数值） */
  | { type: 'judgePenalty'; target: `stat:${StatKey}`; perLayer: number };

/** 可叠加的 debuff：重复获得不是刷新，而是加一层 */
export interface DebuffStacks {
  /** 每一层的持续年数，长度即最大层数 */
  durations: number[];
  /** 每一层的描述 */
  descriptions: string[];
  /** 超过最大层数时直接触发的结局 */
  overflowEndingId: string;
}

export interface DebuffTemplate {
  id: string;
  name: string;
  description: string;
  /** 默认持续年数（选项可用 durationYears 覆盖） */
  defaultDurationYears: number;
  rules: DebuffRule[];
  /** 写了就是可叠加的：重复获得加层，超出层数跳结局 */
  stacks?: DebuffStacks;
  _meta?: Record<string, unknown>;
}

export interface DebuffInstance {
  id: string;
  name: string;
  description: string;
  /** 生效年份（含） */
  appliedYear: number;
  /** 失效年份（不含），yearIndex >= 该值时不再生效 */
  expiresAtYear: number;
  rules: DebuffRule[];
  /** 当前层数（可叠加的 debuff 才有意义，缺省 1） */
  layer?: number;
}

/* ------------------------------------------------------------------ */
/* 快照 / 世界线                                                        */
/* ------------------------------------------------------------------ */

export interface Snapshot {
  year: number;
  yearIndex: number;
  worldLineId: number;
  seed: number;
  flags: Record<string, FlagValue>;
  /** GameState 深拷贝（worldLines 置空以避免递归） */
  state: GameState;
  event: EventInstance | null;
  foresight: ForesightResult | null;
  takenAtAge: number;
}

export interface WorldLine {
  id: number;
  parentWorldLineId: number | null;
  createdAtAge: number;
  snapshots: Record<string, Snapshot>;
  /** 界面伪装成哪条世界线（彩蛋线用，不写就是自己） */
  displayAs?: number;
  /** 从这一岁起封印灵视 / 预知 / 神权卡 */
  sealFromYear?: number;
}

export type WorldLines = Record<string, WorldLine>;

/* ------------------------------------------------------------------ */
/* 预知                                                                */
/* ------------------------------------------------------------------ */

export interface ForesightEntry {
  optionId: string;
  summary: string;
}

export interface ForesightResult {
  count: number;
  source: 'spiritSight' | 'eventConfig';
  entries: ForesightEntry[];
}

/* ------------------------------------------------------------------ */
/* GameState                                                           */
/* ------------------------------------------------------------------ */

export interface GameState {
  player: PlayerIdentity;
  /** 行情价（原始值，可为小数；展示时向下取整）：itemId -> 价格 */
  market: Record<string, number>;
  /** 出生为 0，每年 +1 */
  age: number;
  /** 与 age 同步递增，用于随机/快照键 */
  yearIndex: number;
  health: { current: number; max: number };
  stats: Record<StatKey, number>;
  luck: number;
  spiritSight: number;
  /** 事件 / 道具赋予的灵视基数（不含回溯奖励，见 syncSpiritFromBase） */
  spiritSightBase: number;
  assets: AssetsState;
  godCards: GodCards;
  godCardsDisabled: boolean;
  /** 禁用神权卡的原因（难度写死，或灵视满 100） */
  godCardsDisabledReason?: string;
  /** 连续负债年数 */
  debtYears: number;
  /** 已解锁的成就 id（跨存档继承，第一次解锁时写入） */
  achievements: string[];
  /** 这一局带着的天赋 id（开局快照，改天赋不影响进行中的存档） */
  talents?: string[];
  /** 当前世界线 */
  worldLineId: number;
  rewindCount: number;
  flags: Record<string, FlagValue>;
  history: YearRecord[];
  /** 羁绊：孩子 / 伙伴 / 其它关系 */
  bonds: BondInstance[];
  /** 藏品：道具及数量 */
  items: ItemRecord[];
  /** 当前 debuff（疾病 / 负面状态） */
  debuffs: DebuffInstance[];
  /** 上一次选择的结算摘要（弹窗用） */
  lastResolution: Resolution | null;
  /** 已选择、等待「进入下一年」时结算的选项 */
  pendingChoice: PendingChoice | null;
  /** 玩家已经看过结果的选项：eventId -> optionId[]（彩蛋判定用） */
  knownOptions: Record<string, string[]>;
  /** 用于稳定预知/抽事件的种子 */
  saveSeed: number;
  randomSeed: number;
  difficulty: DifficultyConfig;
  healthPolicy: HealthMaxPolicy;
  worldLines: WorldLines;
  ending: EndingState | null;
  /** 当前年度事件实例 */
  pendingEvent: EventInstance | null;
  foresight: ForesightResult | null;
  /** 存档格式版本 */
  version: number;
}

/* ------------------------------------------------------------------ */
/* 内容包                                                              */
/* ------------------------------------------------------------------ */

/** 行情日历：减半年按现实世界的比特币减半节奏走 */
export interface MarketConfig {
  /** 每隔几年一次减半年（现实：4 年） */
  halvingEveryYears: number;
  /** 第一次减半落在第几年（yearIndex 偏移，默认 0） */
  halvingOffsetYears?: number;
}

/** 成就品质：疯狂(红) / 稀有(蓝) / 史诗(紫) / 传说(金) */
export type AchievementQuality = 'crazy' | 'rare' | 'epic' | 'legendary';

export interface AchievementDef {
  id: string;
  name: string;
  quality: AchievementQuality;
  description: string;
  /** 条件全部满足即解锁（只在「第一次」时写入） */
  condition: Condition[];
  /** 奖励基础分，缺省按品质（稀有10 / 史诗20 / 疯狂25 / 传说50） */
  baseScore?: number;
  /** 难度倍率，缺省 1 */
  difficultyMultiplier?: number;
  _meta?: Record<string, unknown>;
}

/** 天赋效果：开局直接加的，或某个年龄结算后才给的 */
export type TalentEffect =
  | { type: 'initStat'; key: StatKey; delta: number }
  | { type: 'initSpiritSight'; delta: number }
  | { type: 'initCoins'; delta: number }
  | { type: 'initLuck'; delta: number }
  | { type: 'initCard'; card: 'cheat' | 'rewind'; delta: number }
  | { type: 'initHealth'; delta: number }
  | { type: 'initMaxHealth'; delta: number }
  | { type: 'initItem'; itemId: string; count: number }
  | { type: 'ageStat'; age: number; key: StatKey; delta: number }
  | { type: 'ageItem'; age: number; itemId: string; count: number }
  | { type: 'slotBonus'; delta: number };

export interface TalentDef {
  id: string;
  name: string;
  quality: AchievementQuality;
  description: string;
  /** 消耗天赋点，可以是负数（负数＝激活反而给点） */
  cost: number;
  effects: TalentEffect[];
  _meta?: Record<string, unknown>;
}

export interface AchievementView {
  id: string;
  name: string;
  quality: AchievementQuality;
  description: string;
  unlocked: boolean;
  /** 可领取的天赋点（基础分 × 难度倍率） */
  reward: number;
  /** 是否已经领过 */
  claimed: boolean;
}

export interface AchievementPanel {
  total: number;
  unlocked: number;
  items: AchievementView[];
}

export interface ContentPack {
  events: GameEventDef[];
  endings: EndingConfig;
  /** 羁绊模板 */
  bonds?: BondTemplate[];
  /** 道具模板 */
  items?: ItemTemplate[];
  /** 负面状态模板 */
  debuffs?: DebuffTemplate[];
  difficulty?: DifficultyConfig;
  healthPolicy?: HealthMaxPolicy;
  /** 行情日历（减半年节奏），缺省 4 年一次 */
  market?: MarketConfig;
  names?: NamePools;
  /** 成就定义 */
  achievements?: AchievementDef[];
  /** 天赋定义 */
  talents?: TalentDef[];
  /** 可选难度档位（第一条是默认） */
  difficulties?: DifficultyConfig[];
  /** 内容版本标记（仅用于提示，不参与判定） */
  contentVersion?: string;
}

export interface NamePools {
  surnames: string[];
  givenChars: string[];
}

/* ------------------------------------------------------------------ */
/* 视图模型（引擎 → UI 的唯一出口）                                     */
/* ------------------------------------------------------------------ */

export interface CardStatus {
  count: number;
  usable: boolean;
  reason?: string;
}

export interface OptionView {
  id: string;
  index: number;
  letter: string;
  text: string;
  /** 被迷雾遮蔽：文字与判定条件都看不到，但仍可选、效果不变 */
  masked: boolean;
  selectable: boolean;
  reason?: string;
  requirements: RequirementCheck[];
  preview?: string;
  resolutionMode: ResolutionMode;
}

export interface DebuffView {
  id: string;
  name: string;
  description: string;
  /** 还剩几年 */
  remainingYears: number;
  /** 到几岁解除（不含） */
  endsAtAge: number;
  /** 被封锁判定的维度标签，如 ["体能"] */
  blockedLabels: string[];
  /** 每年开始扣生命上限的总量（如 -20），没有则为 0 */
  maxHealthDrainPerYear: number;
}

export interface BondView {
  uid: string;
  bondId: string;
  name: string;
  kind: BondKind;
  description: string;
  upkeep: number;
  /** 每年带来的金币收入（fixed 固定 / byAge 按年龄） */
  income?: { fixed?: number; byAge?: boolean };
  bonuses: JudgementBonus[];
  createdAtAge: number;
  /** 是否已激活 */
  active: boolean;
  /** 可激活效果的一句话（没有则不可激活） */
  activeLabel: string | null;
  /** 当前同时激活的数量 */
  activeCount: number;
}

export interface ItemView {
  itemId: string;
  name: string;
  description: string;
  count: number;
  maxStack: number | null;
  unique: boolean;
  sellable: boolean;
  /** 当前年份的卖出价（不可卖时为 null） */
  price: number | null;
  canUse: boolean;
  activeLabel: string | null;
  passiveText: string | null;
  activeText: string | null;
  /** 每年结算的说明（电费 / 产出） */
  yearlyText: string | null;
  /** 升级信息 */
  upgradeLabel: string | null;
  upgradeCost: number | null;
  /** 金币是否够升级（含持有年数门槛） */
  canUpgrade: boolean;
  /** 升级还差什么（金币够但年数不够时用） */
  upgradeBlockedReason: string | null;
  /** 升级时能一并结算的旧证售价（跳槽拿公积金），没有则为 null */
  upgradePayout: number | null;
  /** 已过有效期（仍留在藏品栏做纪念） */
  expired: boolean;
  /** 失效年龄（没有有效期则为 null） */
  expireAtAge: number | null;
  /** 是否显示买入按钮（行情类道具 + 已解锁股市买入），与价格无关 */
  buyVisible: boolean;
  /** 能不能按行情买入（buyVisible 且取整成交价 > 0） */
  canBuy: boolean;
  /** 六维硬上限说明（养老金账户的焦虑 90） */
  capText: string | null;
  /** 使用前的二次确认文案 */
  confirmText: string | null;
  /** 使用需要消耗的神权卡说明 */
  costText: string | null;
  /** 神秘藏品：解锁花费（null 表示不是神秘藏品） */
  mysteryCost: number | null;
  /** 使用被拦下的原因（灵视不够之类） */
  useBlockedReason: string | null;
  tags: string[];
  /** 内容里找不到该道具模板 */
  missing: boolean;
}

export interface GameView {
  /** 成就面板：总数 / 已解锁 / 列表（未解锁的名字和描述都是 ？？？） */
  achievements: AchievementPanel;
  player: PlayerIdentity;
  age: number;
  yearIndex: number;
  worldLineId: number;
  rewindCount: number;
  ended: boolean;
  panel: {
    health: { current: number; max: number };
    stats: Record<StatKey, number>;
    luck: number;
    spiritSight: number;
    /** 事件临时赋予的灵视（previewAll），仅用于展示 */
    spiritSightTemporary: boolean;
    spiritSightEffective: number;
    /** 封印状态：界面上不显示灵视 */
    spiritSightHidden: boolean;
    coins: number;
    extraAssets: { key: string; value: number }[];
    godCards: GodCards;
    godCardsDisabled: boolean;
    debtYears: number;
  };
  /** 羁绊（羁绊分页） */
  bonds: BondView[];
  /** 藏品（藏品分页） */
  items: ItemView[];
  /** 当前 debuff（含剩余年数） */
  debuffs: DebuffView[];
  /** 判定阶段的临时六维加成（羁绊 + 道具被动） */
  judgementBonus: Record<StatKey, number>;
  /** 每年羁绊开销合计 */
  bondUpkeep: number;
  event: {
    id: string;
    title: string;
    text: string;
    placeholder: boolean;
    previewAll: boolean;
    options: OptionView[];
  } | null;
  foresight: {
    count: number;
    source: 'spiritSight' | 'eventConfig';
    byOption: Record<string, string>;
  };
  cards: { cheat: CardStatus; rewind: CardStatus };
  ending: EndingState | null;
  resolution: Resolution | null;
  history: YearRecord[];
}
