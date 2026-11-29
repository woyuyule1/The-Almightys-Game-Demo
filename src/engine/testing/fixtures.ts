import { DEFAULT_HEALTH_POLICY } from '../state';
import { FALLBACK_NAME_POOLS } from '../names';
import type {
  BondTemplate,
  ContentPack,
  DebuffTemplate,
  EndingConfig,
  EventInstance,
  GameEventDef,
  GameState,
  ItemTemplate,
  PlayerIdentity,
} from '../types';

export const TEST_PLAYER: PlayerIdentity = {
  surname: '张',
  givenName: '三',
  fullName: '张三',
};

export const TEST_ENDINGS: EndingConfig = {
  endings: [
    { id: 'end_stat_max', text: '六维到顶' },
    { id: 'end_stat_min', text: '六维见底' },
    { id: 'end_death', text: '生命归零' },
    { id: 'end_100', text: '一百岁' },
    { id: 'end_prison', text: '被起诉监禁' },
  ],
  mapping: {
    statMax: 'end_stat_max',
    statMin: 'end_stat_min',
    healthZero: 'end_death',
    ageHundred: 'end_100',
    debtPrison: 'end_prison',
  },
};

/** 一个覆盖全年龄的通用事件，保证 advanceYear 不会落到占位事件 */
export function genericEvent(id = 'test.generic'): GameEventDef {
  return {
    id,
    title: '通用事件',
    text: 'TODO 通用事件',
    yearRange: [0, 100],
    weight: 1,
    options: ['A', 'B', 'C', 'D'].map((letter) => ({
      id: letter,
      text: `选项 ${letter}`,
      successEffects: [],
    })),
  };
}

export const TEST_ITEMS: ItemTemplate[] = [
  {
    id: 'panacea',
    name: '万灵药',
    description: '唯一道具，主动治愈一切疾病，被动六维 +5，使用后消失，不可卖出。',
    stackable: false,
    unique: true,
    sellable: false,
    passive: [{ target: 'all', value: 5 }],
    active: { id: 'cure', label: '使用', effects: [{ type: 'cureAll' }] },
  },
  {
    id: 'bitcoin',
    name: '比特币',
    description: '可卖出，价格随年份波动，最多 99 枚。',
    stackable: true,
    maxStack: 99,
    sellable: true,
    price: { type: 'yearWave', base: 1000, amplitude: 800, periodYears: 8 },
  },
];

export const TEST_BONDS: BondTemplate[] = [
  {
    id: 'child.boy',
    kind: 'child',
    nameRule: { type: 'child' },
    description: '孩子：焦虑判定临时 +20，每年消耗 10 金币。',
    upkeep: 10,
    bonuses: [{ target: 'stat:anxiety', value: 20 }],
  },
];

export const TEST_DEBUFFS: DebuffTemplate[] = [
  {
    id: 'cold',
    name: '风寒',
    description: '持续期间体能判定必定失败。',
    defaultDurationYears: 3,
    rules: [{ type: 'autoFail', target: 'stat:stamina' }],
  },
];

export function basePack(overrides: Partial<ContentPack> = {}): ContentPack {
  return {
    events: [genericEvent()],
    endings: TEST_ENDINGS,
    bonds: TEST_BONDS,
    items: TEST_ITEMS,
    debuffs: TEST_DEBUFFS,
    difficulty: { cheatCards: 2, rewindCards: 5 },
    healthPolicy: DEFAULT_HEALTH_POLICY,
    names: FALLBACK_NAME_POOLS,
    ...overrides,
  };
}

let eventCounter = 0;

export function makeEvent(overrides: Partial<GameEventDef> = {}): GameEventDef {
  eventCounter += 1;
  const base = genericEvent(`test.event${eventCounter}`);
  return { ...base, ...overrides, options: overrides.options ?? base.options };
}

/** 注入一个指定事件实例，绕过事件选择（用于精确测试判定/效果） */
export function injectEvent(state: GameState, event: GameEventDef): GameState {
  const next = structuredClone(state);
  const instance: EventInstance = {
    eventId: event.id,
    event,
    age: next.age,
    worldLineId: next.worldLineId,
    placeholder: false,
    source: 'special',
  };
  next.pendingEvent = instance;
  next.foresight = null;
  return next;
}

export function optionOf(event: GameEventDef, id: string) {
  const option = event.options.find((o) => o.id === id);
  if (!option) throw new Error(`option ${id} not found`);
  return option;
}
