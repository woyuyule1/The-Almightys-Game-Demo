import type { AchievementQuality } from '../../engine/types';

const QUALITY_LABEL: Record<AchievementQuality, string> = {
  crazy: '疯狂',
  rare: '稀有',
  epic: '史诗',
  legendary: '传说',
};

export function qualityLabel(quality: AchievementQuality): string {
  return QUALITY_LABEL[quality] ?? '未知';
}
