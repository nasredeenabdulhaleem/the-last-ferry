import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildStoryTable, renderStoryTable } from './storyTableGen';

const file = resolve(process.cwd(), 'src/save/storyTable.ts');

describe('the story table that short codes point into', () => {
  it('is up to date with story/*.ink', () => {
    const fresh = renderStoryTable(buildStoryTable());
    if ((globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env['UPDATE_STORY_TABLE'] === '1' || !existsSync(file)) writeFileSync(file, fresh);
    expect(readFileSync(file, 'utf8'), 'stale: run UPDATE_STORY_TABLE=1 npx vitest run src/save/storyTable.test.ts').toBe(fresh);
  });

  it('has the rows the story writes', () => {
    const t = buildStoryTable();
    expect(t.ledger.length).toBeGreaterThan(120);
    expect(t.ledger).toContainEqual([0, 'risi', 0, 'M. Risi. One ticket. One basket.']);
    expect(t.ledger).toContainEqual([2, 'banknote', 0, 'Child, hooded. One new note. No change given.']);
    expect(t.ledger).toContainEqual([4, '', 1, 'One fare too many again tonight.']);
    expect(t.dawn).toContain('Keep the note');
    expect(t.titles).toContain('Morning');
    expect(t.cams.length).toBeGreaterThan(5);
  });
});
