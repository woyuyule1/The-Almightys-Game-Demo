import type { NamePools, PlayerIdentity } from './types';

/** 中文姓名：姓 1-2 字，名 1-2 字，只允许汉字 */
export const NAME_PART_PATTERN = /^[\u4e00-\u9fa5]{1,2}$/;

export function validateSurname(value: string): string | null {
  if (!value) return '请输入姓';
  if (!/^[\u4e00-\u9fa5]+$/.test(value)) return '姓只能填汉字';
  if (value.length > 2) return '姓最多 2 个字';
  if (!NAME_PART_PATTERN.test(value)) return '姓需要 1-2 个汉字';
  return null;
}

export function validateGivenName(value: string): string | null {
  if (!value) return '请输入名';
  if (!/^[\u4e00-\u9fa5]+$/.test(value)) return '名只能填汉字';
  if (value.length > 2) return '名最多 2 个字';
  if (!NAME_PART_PATTERN.test(value)) return '名需要 1-2 个汉字';
  return null;
}

export function createPlayer(surname: string, givenName: string): PlayerIdentity {
  return { surname, givenName, fullName: `${surname}${givenName}` };
}

/** 随机姓名素材（占位用的通用字库，可由 content/names.json 覆盖） */
export const FALLBACK_NAME_POOLS: NamePools = {
  surnames: ['王', '李', '张', '刘', '陈', '杨', '黄', '赵', '吴', '周', '徐', '孙', '马', '朱', '胡', '林'],
  givenChars: ['子', '涵', '宇', '轩', '然', '悦', '欣', '嘉', '宁', '思', '远', '晨', '曦', '昊', '语', '彤', '若', '瑶', '沐', '辰', '一', '诺', '安', '澜'],
};

export function randomPlayer(
  pools: NamePools = FALLBACK_NAME_POOLS,
  rand: () => number = Math.random,
): PlayerIdentity {
  const surnames = pools.surnames.length > 0 ? pools.surnames : FALLBACK_NAME_POOLS.surnames;
  const chars = pools.givenChars.length > 0 ? pools.givenChars : FALLBACK_NAME_POOLS.givenChars;
  const pick = (arr: string[]) => arr[Math.floor(rand() * arr.length) % arr.length];

  const surname = pick(surnames);
  const length = rand() < 0.3 ? 1 : 2;
  let given = '';
  const used = new Set<string>();
  while (given.length < length) {
    const ch = pick(chars);
    if (length > 1 && used.has(ch)) continue;
    used.add(ch);
    given += ch;
    if (used.size >= chars.length) break;
  }
  return createPlayer(surname, given);
}

/**
 * 彩蛋限制：全名里同时出现「上」和「帝」就视为被占用（上帝 / 帝上 / 上帝老儿…）。
 * 只认这两个字的组合，所以「上官婉儿」（只有上）和「玉皇帝帝」（只有帝）都合法。
 */
export function isReservedName(fullName: string): boolean {
  return fullName.includes('上') && fullName.includes('帝');
}

/** 取名输入框的清洗：只留汉字，最多两个字 */
export function sanitizeNameField(value: string): string {
  return value.replace(/[^\u4e00-\u9fa5]/g, '').slice(0, 2);
}
