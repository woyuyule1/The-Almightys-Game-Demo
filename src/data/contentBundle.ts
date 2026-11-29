import type { RawContentFile } from './schema/validator';
import { buildContentPack } from './contentLoader';

/**
 * 内容以 JSON 文件形式放在项目根目录的 content/ 下，
 * 通过 Vite 的 import.meta.glob 在构建期打包进来（仍然是「外部配置」，代码里没有任何剧情）。
 * 模板文件（_templates/ 与 *.template.json）不参与加载。
 */
const modules = import.meta.glob('../../content/**/*.json', {
  eager: true,
  import: 'default',
}) as Record<string, unknown>;

function isTemplate(path: string): boolean {
  return path.includes('/_templates/') || path.endsWith('.template.json');
}

export const rawContentFiles: RawContentFile[] = Object.entries(modules)
  .filter(([path]) => !isTemplate(path))
  .map(([path, data]) => ({ path: path.replace(/^(\.\.\/)+/, ''), data }))
  .sort((a, b) => a.path.localeCompare(b.path));

export const contentBundle = buildContentPack(rawContentFiles, { strictAuthorship: true });
