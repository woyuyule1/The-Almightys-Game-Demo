import { ensureMarketPrice, findItemTemplate } from "./collection";
import { mulberry32, stableSeed } from "./rng";
import type { ContentPack, GameState } from "./types";

export interface MarketMove {
  key: string;
  label: string;
  /** 价格乘数 */
  factor: number;
  /** 权重（百分比） */
  weight: number;
}

/** 平常年份 */
export const NORMAL_MOVES: MarketMove[] = [
  { key: "bear", label: "熊市", factor: 0.8, weight: 25 },
  { key: "bull", label: "牛市", factor: 2, weight: 15 },
  { key: "rage", label: "狂暴牛", factor: 5, weight: 5 },
  { key: "swan", label: "黑天鹅", factor: 0.2, weight: 5 },
  { key: "flat", label: "平淡", factor: 1, weight: 50 },
];

/** 产量减半的当年：只剩两个档位——狂暴牛 65 / 黑天鹅 35（作者定稿：越刺激越好） */
export const HALVING_MOVES: MarketMove[] = [
  { key: "bear", label: "熊市", factor: 0.8, weight: 0 },
  { key: "bull", label: "牛市", factor: 2, weight: 0 },
  { key: "rage", label: "狂暴牛", factor: 5, weight: 65 },
  { key: "swan", label: "黑天鹅", factor: 0.2, weight: 35 },
  { key: "flat", label: "平淡", factor: 1, weight: 0 },
];

/**
 * 某一年的行情判定：只跟存档种子、道具 id、年份有关，与其他数值无关。
 * 同一年无论看多少次结果都一样（回溯、存档恢复都一致）。
 */
export function rollMarketMove(
  state: GameState,
  itemId: string,
  halving: boolean,
): MarketMove {
  const table = halving ? HALVING_MOVES : NORMAL_MOVES;
  const total = table.reduce((sum, move) => sum + move.weight, 0);
  const rand = mulberry32(
    stableSeed([state.saveSeed, "market", itemId, state.yearIndex]),
  );
  let roll = rand() * total;
  for (const move of table) {
    roll -= move.weight;
    if (roll <= 0) return move;
  }
  return table[table.length - 1];
}

/**
 * 减半年：按现实世界的比特币减半节奏，每 4 年一次，**跟玩家有没有矿机无关**。
 * yearIndex 0 = 2000 年，所以 12 / 16 / 20 岁正好是 2012 / 2016 / 2020。
 */
export function isHalvingYearAt(yearIndex: number, content: ContentPack): boolean {
  const every = content.market?.halvingEveryYears ?? 4;
  const offset = content.market?.halvingOffsetYears ?? 0;
  if (every <= 0) return false;
  const year = yearIndex - offset;
  return year >= 0 && year % every === 0;
}

export function isHalvingYear(state: GameState, content: ContentPack): boolean {
  return isHalvingYearAt(state.yearIndex, content);
}

/**
 * (fromYear, toYear] 之间发生过几次减半。
 * 矿机产量就按这个走：买在 10 岁，12 岁那年就掉一半，不用等机器"满 4 年"。
 */
export function countHalvingsBetween(fromYear: number, toYear: number, content: ContentPack): number {
  const every = content.market?.halvingEveryYears ?? 4;
  if (every <= 0) return 0;
  let count = 0;
  for (let year = Math.floor(fromYear) + 1; year <= Math.floor(toYear); year += 1) {
    if (isHalvingYearAt(year, content)) count += 1;
  }
  return count;
}

/**
 * 结算所有行情类道具的价格。价格保留小数继续参与下一次波动，展示/成交时再向下取整。
 */
export function settleMarket(state: GameState, content: ContentPack): string[] {
  const lines: string[] = [];
  const halving = isHalvingYear(state, content);
  for (const template of content.items ?? []) {
    const rule = template.price;
    if (rule?.type !== "market") continue;
    if (state.market?.[template.id] === undefined) continue;

    const move = rollMarketMove(state, template.id, halving);
    const raw = state.market[template.id] * move.factor;
    state.market[template.id] = raw;
    lines.push(
      `${template.name}行情：${move.label}（×${move.factor}）→ ${Math.floor(raw)}${halving ? "（减半年）" : ""}`,
    );
  }
  return lines;
}

/** 产出道具时确保行情价已初始化（第一次拿到就是初始价） */
export function ensureMarketForItem(
  state: GameState,
  content: ContentPack,
  itemId: string,
): void {
  if (!findItemTemplate(content, itemId)) return;
  ensureMarketPrice(state, itemId, content);
}
