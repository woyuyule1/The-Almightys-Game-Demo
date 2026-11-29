import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildContentPack, classifyContentFile, hasBlockingIssues } from '../../data/contentLoader';
import { allowsAgentText, looksLikeTodo, type RawContentFile } from '../../data/schema/validator';
import { STAT_LABELS } from '../types';

const contentDir = fileURLToPath(new URL('../../../content/', import.meta.url));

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

interface LoadedFile extends RawContentFile {
  isTemplate: boolean;
}

function loadFiles(): LoadedFile[] {
  return walk(contentDir)
    .map((full) => ({
      path: path.relative(path.resolve(contentDir, '..'), full).replace(/\\/g, '/'),
      data: JSON.parse(fs.readFileSync(full, 'utf8')) as unknown,
      isTemplate: full.includes(`${path.sep}_templates${path.sep}`) || full.endsWith('.template.json'),
    }))
    .sort((a, b) => a.path.localeCompare(b.path));
}

describe('10. 正式内容目录扫描', () => {
  it('content/ 目录存在且包含 JSON 文件', () => {
    expect(fs.existsSync(contentDir)).toBe(true);
    expect(walk(contentDir).length).toBeGreaterThan(0);
  });

  it('六维标签统一：stamina 只叫「体能」，内容里不再出现旧译名', () => {
    expect(STAT_LABELS.stamina).toBe('体能');

    const offenders: string[] = [];
    for (const file of loadFiles()) {
      const raw = fs.readFileSync(file.path, 'utf8');
      if (raw.includes('体魄')) offenders.push(file.path);
    }
    expect(offenders).toEqual([]);
  });

  it('没有 agent 自行创作的剧情：正文要么是 TODO，要么标注 authoredBy=user', () => {
    const offenders: string[] = [];
    for (const file of loadFiles()) {
      if (file.isTemplate) continue;
      const kind = classifyContentFile(file.data);
      const events =
        kind === 'event'
          ? [file.data]
          : kind === 'eventPack'
            ? ((file.data as { events: unknown[] }).events ?? [])
            : [];
      for (const raw of events) {
        const event = raw as {
          id?: string;
          text?: string;
          worldLineConditions?: { worldLineId?: number };
          _meta?: { authoredBy?: string };
        };
        const authoredBy = event._meta?.authoredBy;
        if (!looksLikeTodo(event.text ?? '') && authoredBy !== 'user' && !allowsAgentText(raw)) {
          offenders.push(`${file.path} -> ${event.id ?? '(no id)'}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('正式内容包加载时没有 error 级校验问题', () => {
    const files = loadFiles().filter((f) => !f.isTemplate);
    const { issues } = buildContentPack(files, { strictAuthorship: true });
    const errors = issues.filter((i) => i.level === 'error');
    expect(errors.map((e) => `${e.path}: ${e.message}`)).toEqual([]);
    expect(hasBlockingIssues(issues)).toBe(false);
  });

  it('序章事件的结构符合约定', () => {
    const files = loadFiles().filter((f) => !f.isTemplate);
    const { pack } = buildContentPack(files);
    const ids = pack.events.map((e) => e.id);
    expect(ids).toContain('prologue.worldline0');
    expect(ids).toContain('prologue.worldline1');

    const v0 = pack.events.find((e) => e.id === 'prologue.worldline0');
    expect(v0?.options).toHaveLength(4);
    expect(v0?.options.map((o) => o.text)).toEqual([
      '流落街头的乞丐少女',
      '富甲一方的地主豪强',
      '平平无奇的家庭主妇',
      '量子力学的前沿学者',
    ]);
    expect(v0?.previewAll).toBe(true);
    // 只校验结构（结局存在、类型正确、有正文），不锁死具体文案——文案会改
    const bookClosed = pack.endings.endings.find((e) => e.id === 'prologue_book_closed');
    expect(bookClosed).toBeTruthy();
    expect(['failure', 'neutral', 'success']).toContain(bookClosed?.type);
    expect((bookClosed?.text ?? '').length).toBeGreaterThan(0);
    expect(bookClosed?.text.startsWith('TODO')).toBe(false);
  });
});
