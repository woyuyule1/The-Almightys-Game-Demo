import type {
  AchievementDef,
  TalentDef,
  BondTemplate,
  ContentPack,
  DebuffTemplate,
  DifficultyConfig,
  EndingConfig,
  GameEventDef,
  HealthMaxPolicy,
  ItemTemplate,
  NamePools,
} from '../engine/types';
import {
  type Issue,
  type RawContentFile,
  validateAchievements,
  validateTalents,
  lintAuthoredContent,
  validateBondTemplates,
  validateDebuffTemplates,
  validateDifficulty,
  validateEndings,
  validateEventDef,
  validateHealthPolicy,
  validateMarketConfig,
  validateItemTemplates,
  validateNamePools,
} from './schema/validator';

export type ContentFileKind =
  | 'event'
  | 'eventPack'
  | 'endings'
  | 'bonds'
  | 'items'
  | 'debuffs'
  | 'difficulty'
  | 'rules'
  | 'names'
  | 'achievements'
  | 'talents'
  | 'unknown';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function classifyContentFile(data: unknown): ContentFileKind {
  if (!isRecord(data)) return 'unknown';
  const explicit = data.kind;
  if (typeof explicit === 'string') {
    if (
      [
        'event',
        'eventPack',
        'endings',
        'bonds',
        'items',
        'debuffs',
        'difficulty',
        'rules',
        'names',
        'achievements',
        'talents',
      ].includes(
        explicit,
      )
    ) {
      return explicit as ContentFileKind;
    }
  }
  if (Array.isArray(data.options)) return 'event';
  if (Array.isArray(data.events)) return 'eventPack';
  if (Array.isArray(data.bonds)) return 'bonds';
  if (Array.isArray(data.items)) return 'items';
  if (Array.isArray(data.debuffs)) return 'debuffs';
  if (Array.isArray(data.endings)) return 'endings';
  if (Array.isArray(data.achievements)) return 'achievements';
  if (Array.isArray(data.talents)) return 'talents';
  if (data.cheatCards !== undefined || data.rewindCards !== undefined) return 'difficulty';
  if (data.healthPolicy !== undefined) return 'rules';
  if (data.surnames !== undefined) return 'names';
  return 'unknown';
}

export interface BuildResult {
  pack: ContentPack;
  issues: Issue[];
}

export const EMPTY_ENDINGS: EndingConfig = {
  endings: [],
  mapping: {
    statMax: 'stat_max',
    statMin: 'stat_min',
    healthZero: 'health_zero',
    ageHundred: 'age_hundred',
    debtPrison: 'debt_prison',
  },
};

const DEFAULT_DIFFICULTY: DifficultyConfig = { cheatCards: 3, rewindCards: 5, id: 'fallback' };

/**
 * 把原始 JSON 文件组装成内容包，并返回全部校验问题。
 * UI 会根据 error 级别问题直接拒绝进入游戏。
 */
export function buildContentPack(files: RawContentFile[], opts: { strictAuthorship?: boolean } = {}): BuildResult {
  const issues: Issue[] = [];
  const events: GameEventDef[] = [];
  const eventIds = new Map<string, string>();
  let endings: EndingConfig | null = null;
  const bonds: BondTemplate[] = [];
  const items: ItemTemplate[] = [];
  const debuffs: DebuffTemplate[] = [];
  let difficulty: DifficultyConfig | undefined;
  let healthPolicy: HealthMaxPolicy | undefined;
  let market: ContentPack['market'];
  let names: NamePools | undefined;
  const achievements: AchievementDef[] = [];
  const talents: TalentDef[] = [];
  let difficultyPresets: DifficultyConfig[] | undefined;

  // 先收集 endings，便于后续校验 triggerEnding 指向
  for (const file of files) {
    if (classifyContentFile(file.data) !== 'endings') continue;
    issues.push(...validateEndings(file.data, file.path));
    if (isRecord(file.data) && Array.isArray(file.data.endings)) {
      endings = file.data as unknown as EndingConfig;
    }
  }
  const endingIds = new Set((endings?.endings ?? []).map((e) => e.id));

  for (const file of files) {
    const kind = classifyContentFile(file.data);
    switch (kind) {
      case 'event': {
        const list = [file.data];
        list.forEach((raw, index) => {
          const path = list.length > 1 ? `${file.path}#${index}` : file.path;
          issues.push(...validateEventDef(raw, path, { endingIds }));
          if (opts.strictAuthorship) issues.push(...lintAuthoredContent(raw, path));
          if (isRecord(raw) && typeof raw.id === 'string') {
            if (eventIds.has(raw.id)) {
              issues.push({
                level: 'error',
                path,
                code: 'event.idDuplicate',
                message: `事件 id 重复: ${raw.id}（已在 ${eventIds.get(raw.id)} 定义）`,
              });
            } else {
              eventIds.set(raw.id, path);
              events.push(raw as unknown as GameEventDef);
            }
          }
        });
        break;
      }
      case 'eventPack': {
        const data = file.data as Record<string, unknown>;
        if (!Array.isArray(data.events)) {
          issues.push({ level: 'error', path: file.path, code: 'eventPack.events', message: 'eventPack 缺少 events 数组' });
          break;
        }
        data.events.forEach((raw, index) => {
          const path = `${file.path}#events[${index}]`;
          issues.push(...validateEventDef(raw, path, { endingIds }));
          if (opts.strictAuthorship) issues.push(...lintAuthoredContent(raw, path));
          if (isRecord(raw) && typeof raw.id === 'string') {
            if (eventIds.has(raw.id)) {
              issues.push({
                level: 'error',
                path,
                code: 'event.idDuplicate',
                message: `事件 id 重复: ${raw.id}`,
              });
            } else {
              eventIds.set(raw.id, path);
              events.push(raw as unknown as GameEventDef);
            }
          }
        });
        break;
      }
      case 'bonds': {
        issues.push(...validateBondTemplates(file.data, file.path));
        const list = (file.data as { bonds?: BondTemplate[] }).bonds;
        if (Array.isArray(list)) bonds.push(...list);
        break;
      }
      case 'items': {
        issues.push(...validateItemTemplates(file.data, file.path));
        const list = (file.data as { items?: ItemTemplate[] }).items;
        if (Array.isArray(list)) items.push(...list);
        break;
      }
      case 'debuffs': {
        issues.push(...validateDebuffTemplates(file.data, file.path));
        const list = (file.data as { debuffs?: DebuffTemplate[] }).debuffs;
        if (Array.isArray(list)) debuffs.push(...list);
        break;
      }
      case 'difficulty': {
        issues.push(...validateDifficulty(file.data, file.path));
        if (isRecord(file.data)) {
          difficulty = file.data as unknown as DifficultyConfig;
          const presets = (file.data as { presets?: DifficultyConfig[] }).presets;
          if (Array.isArray(presets) && presets.length > 0) difficultyPresets = presets;
        }
        break;
      }
      case 'rules': {
        const data = file.data as Record<string, unknown>;
        if (data.market !== undefined) {
          issues.push(...validateMarketConfig(data.market, `${file.path}.market`));
          if (isRecord(data.market)) {
            const m = data.market as Record<string, unknown>;
            market = {
              halvingEveryYears: Number(m.halvingEveryYears ?? 4),
              halvingOffsetYears: m.halvingOffsetYears === undefined ? 0 : Number(m.halvingOffsetYears),
            };
          }
        }
        if (data.healthPolicy !== undefined) {
          issues.push(...validateHealthPolicy(data.healthPolicy, `${file.path}.healthPolicy`));
          healthPolicy = { ...(healthPolicy ?? {}), ...(data.healthPolicy as HealthMaxPolicy) };
        } else {
          issues.push({ level: 'warn', path: file.path, code: 'rules.empty', message: 'rules 文件没有可用配置' });
        }
        break;
      }
      case 'achievements': {
        issues.push(...validateAchievements(file.data, file.path));
        const list = (file.data as { achievements?: AchievementDef[] }).achievements;
        if (Array.isArray(list)) achievements.push(...list);
        break;
      }
      case 'talents': {
        issues.push(...validateTalents(file.data, file.path));
        const list = (file.data as { talents?: TalentDef[] }).talents;
        if (Array.isArray(list)) talents.push(...list);
        break;
      }
      case 'names': {
        issues.push(...validateNamePools(file.data, file.path));
        if (isRecord(file.data)) names = file.data as unknown as NamePools;
        break;
      }
      case 'endings':
        break; // 已在第一轮处理
      case 'unknown':
      default:
        issues.push({
          level: 'error',
          path: file.path,
          code: 'content.unknownFile',
          message: '无法识别的内容文件（缺少 kind / options / endings / cheatCards 等特征）',
        });
    }
  }

  const pack: ContentPack = {
    events,
    bonds,
    items,
    debuffs,
    endings: endings ?? EMPTY_ENDINGS,
    difficulty: difficulty ?? DEFAULT_DIFFICULTY,
    difficulties: difficultyPresets,
    healthPolicy,
    market,
    names,
    achievements: achievements.length > 0 ? achievements : undefined,
    talents: talents.length > 0 ? talents : undefined,
  };

  // 跨文件校验：彩蛋的替身事件必须存在
  for (const event of events) {
    const egg = event.easterEgg;
    if (!egg) continue;
    if (!events.some((e) => e.id === egg.variantEventId)) {
      issues.push({
        level: 'error',
        path: `${event.id}.easterEgg.variantEventId`,
        code: 'event.easterEgg.variantMissing',
        message: `彩蛋替身事件不存在：${egg.variantEventId}`,
      });
    }
    if (egg.worldLineId === egg.returnWorldLineId) {
      issues.push({
        level: 'warn',
        path: `${event.id}.easterEgg.worldLineId`,
        code: 'event.easterEgg.sameLine',
        message: 'worldLineId 与 returnWorldLineId 相同，彩蛋不会生效',
      });
    }
  }

  return { pack, issues };
}

export function hasBlockingIssues(issues: Issue[]): boolean {
  return issues.some((i) => i.level === 'error');
}

export function formatIssues(issues: Issue[]): string {
  return issues
    .map((i) => `[${i.level}] ${i.path} (${i.code}) ${i.message}`)
    .join('\n');
}
