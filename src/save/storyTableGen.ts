// Builds storyTable.ts from the story files. Node only: used by
// storyTable.test.ts, which fails when the table on disk is stale, and
// rewrites it when run with UPDATE_STORY_TABLE=1. Not used by the game.
//
// The short export code (short.ts) does not carry ledger text. It carries the
// number of a row of this table, and the importing game looks the text up.
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

export interface StoryTable {
  /** [kind index into LEDGER_KINDS, id, 0 tari | 1 preye, text] */
  ledger: [number, string, number, string][];
  dawn: string[];
  titles: string[];
  cams: string[];
  shown: string[];
}

export const KINDS = ['fare', 'clue', 'item', 'drop', 'note'] as const;

function storyFiles(dir: string): string[] {
  const all = readdirSync(dir).filter((f) => f.endsWith('.ink'));
  const nights = all.filter((f) => /^night\d+\.ink$/.test(f)).sort();
  // Nights first and in order, so rows met in play order are next to each other.
  return [...nights, ...all.filter((f) => !nights.includes(f) && f !== 'state.ink').sort()];
}

/** `One {cond:tray|basket}.` -> both sentences. */
function variants(text: string): string[] {
  const m = /\{[^{}:]*:([^{}|]*)(?:\|([^{}]*))?\}/.exec(text);
  if (!m) return [text.replace(/\s+/g, ' ').trim()];
  const head = text.slice(0, m.index);
  const tail = text.slice(m.index + m[0].length);
  return [...variants(head + m[1] + tail), ...variants(head + (m[2] ?? '') + tail)];
}

function tagsOf(rest: string): { key: string; value: string }[] {
  return rest
    .split('#')
    .slice(1)
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => {
      const c = t.indexOf(':');
      return c < 0 ? { key: t.toLowerCase(), value: '' } : { key: t.slice(0, c).trim().toLowerCase(), value: t.slice(c + 1).trim() };
    });
}

export function buildStoryTable(dir = resolve(process.cwd(), 'story')): StoryTable {
  const table: StoryTable = { ledger: [], dawn: [], titles: [], cams: [], shown: [] };
  const seenRow = new Set<string>();
  const add = (list: string[], v: string): void => {
    if (v && !list.includes(v)) list.push(v);
  };
  for (const file of storyFiles(dir)) {
    for (const rawLine of readFileSync(resolve(dir, file), 'utf8').split(/\r?\n/)) {
      const line = rawLine.replace(/\/\/.*$/, '');
      const tags = tagsOf(line);
      for (const t of tags) {
        if (t.key === 'cam') add(table.cams, t.value.replace(/\].*$/, '').trim());
        if (t.key === 'show') add(table.shown, t.value.split(':')[0]!.replace(/\].*$/, '').trim());
      }
      const title = /^\s*(?:[-*+]\s*)*TITLE:\s*([^#]*)/.exec(line);
      if (title) add(table.titles, title[1]!.trim());
      const dawn = /^\s*[*+]+\s*(?:\{[^}]*\}\s*)*([^[\]#]*)\[([^\]#]*)#[^\]]*\bdawn:/.exec(line);
      if (dawn) add(table.dawn, `${dawn[1]}${dawn[2]}`.replace(/\s+/g, ' ').trim());
      const led = /^\s*(?:[-*+]\s*)*LEDGER:\s*(.*)$/.exec(line);
      if (!led) {
        // `# drop:key` on a line that is not a LEDGER line still goes in the log, with no words.
        if (/^\s*[*+]/.test(line)) continue; // a choice's tags are not a line's
        for (const t of tags) {
          const kind = (KINDS as readonly string[]).indexOf(t.key);
          const id = t.value.split(':')[0]!.trim();
          if (kind < 0 || kind === 4 || !id || !/^[a-z0-9_]+$/.test(id)) continue;
          const hand = tags.some((x) => x.key === 'hand' && x.value === 'preye') ? 1 : 0;
          const key = `${kind}|${id}|${hand}|`;
          if (seenRow.has(key)) continue;
          seenRow.add(key);
          table.ledger.push([kind, id, hand, '']);
        }
        continue;
      }
      const body = led[1]!;
      const hash = body.indexOf('#');
      const text = hash < 0 ? body : body.slice(0, hash);
      const hand = tags.some((t) => t.key === 'hand' && t.value === 'preye') ? 1 : 0;
      const ids = tags.filter((t) => (KINDS as readonly string[]).includes(t.key) && t.key !== 'note' && t.value);
      for (const v of variants(text)) {
        if (!v) continue;
        const rows: [number, string][] = ids.length > 0 ? ids.map((t) => [KINDS.indexOf(t.key as (typeof KINDS)[number]), t.value.split(':')[0]!.trim()]) : [[4, '']];
        // The game lists them fare, clue, item, drop whatever the order of the tags.
        rows.sort((a, b) => a[0] - b[0]);
        for (const [kind, id] of rows) {
          const key = `${kind}|${id}|${hand}|${v}`;
          if (seenRow.has(key)) continue;
          seenRow.add(key);
          table.ledger.push([kind, id, hand, v]);
        }
      }
    }
  }
  return table;
}

export function renderStoryTable(t: StoryTable): string {
  const list = (name: string, items: string[]): string => `export const ${name}: readonly string[] = [\n${items.map((s) => `  ${JSON.stringify(s)},\n`).join('')}];\n`;
  return (
    '// GENERATED from story/*.ink by storyTableGen.ts. Do not edit by hand.\n' +
    '// To rebuild after the story changes: UPDATE_STORY_TABLE=1 npx vitest run src/save/storyTable.test.ts\n' +
    '//\n' +
    '// What a short export code points into, so that it need not carry the words\n' +
    '// themselves. Changing anything here changes STORY_TABLE_HASH (short.ts), and\n' +
    '// short codes made before the change are then refused with a clear message.\n' +
    '\n' +
    '/** Every line Tari (or Captain Preye) can write: [kind, id, hand, text]. kind: 0 fare, 1 clue, 2 item, 3 drop, 4 note. hand: 0 tari, 1 preye. */\n' +
    `export const LEDGER_ROWS: readonly (readonly [number, string, number, string])[] = [\n${t.ledger.map((r) => `  ${JSON.stringify(r)},\n`).join('')}];\n\n` +
    '/** The label of every choice Tari has before dawn. */\n' +
    list('DAWN_LABELS', t.dawn) +
    '\n/** Every title card. */\n' +
    list('TITLES', t.titles) +
    '\n/** Every camera shot the story asks for. */\n' +
    list('CAMS', t.cams) +
    '\n/** Every one-off thing the story shows. */\n' +
    list('SHOWN', t.shown)
  );
}
