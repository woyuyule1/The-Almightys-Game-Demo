import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildContentPack } from '../../data/contentLoader';
import type { RawContentFile } from '../../data/schema/validator';
import type { ContentPack } from '../types';

const contentDir = fileURLToPath(new URL('../../../content/', import.meta.url));

/** 读取真实 content/ 目录，用于端到端验证序章流程 */
export function loadRealContentPack(): ContentPack {
  const files = walk(contentDir)
    .filter((full) => !full.includes(`${path.sep}_templates${path.sep}`) && !full.endsWith('.template.json'))
    .map<RawContentFile>((full) => ({
      path: path.relative(path.resolve(contentDir, '..'), full).replace(/\\/g, '/'),
      data: JSON.parse(fs.readFileSync(full, 'utf8')) as unknown,
    }));
  const { pack } = buildContentPack(files);
  return pack;
}

function walk(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(full));
    else if (entry.name.endsWith('.json')) files.push(full);
  }
  return files;
}
