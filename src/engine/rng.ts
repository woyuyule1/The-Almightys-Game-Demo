/**
 * 稳定随机：同一 (saveSeed, age, eventId, worldLineId, optionIds) 永远得到同一结果。
 * 不使用 Math.random，保证预知、事件抽取、存档恢复三者一致。
 */

export function hashString(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function stableSeed(parts: (string | number)[]): number {
  return hashString(parts.join('|'));
}

/** 从 total 个候选中稳定抽取 count 个不重复下标（升序返回） */
export function pickIndicesStable(total: number, count: number, key: string): number[] {
  const n = Math.max(0, Math.min(total, Math.floor(count)));
  if (n === 0) return [];
  if (n >= total) return Array.from({ length: total }, (_, i) => i);
  const rand = mulberry32(stableSeed([key]));
  const pool = Array.from({ length: total }, (_, i) => i);
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  return pool.slice(0, n).sort((a, b) => a - b);
}

/** 按权重稳定抽取一个元素 */
export function weightedPickStable<T>(items: T[], weightOf: (item: T) => number, key: string): T | null {
  if (items.length === 0) return null;
  const total = items.reduce((sum, item) => sum + Math.max(0, weightOf(item)), 0);
  const rand = mulberry32(stableSeed([key]));
  if (total <= 0) {
    const idx = Math.min(items.length - 1, Math.floor(rand() * items.length));
    return items[idx];
  }
  let roll = rand() * total;
  for (const item of items) {
    roll -= Math.max(0, weightOf(item));
    if (roll <= 0) return item;
  }
  return items[items.length - 1];
}
