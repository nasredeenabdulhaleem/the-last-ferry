/**
 * The one yellow. `PALETTE.nengiYellow` is the yellow of the boots of Nengi
 * and the hooded girl, and nothing else in the game may use it or come near
 * it. This reads every colour written in the source (TypeScript, CSS, HTML,
 * the Blender scripts that paint the models, the icon) and fails if one does.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PALETTE } from './env';
import { tooCloseToNengiYellow } from './town';

const SOURCES: Record<string, string> = {
  ...import.meta.glob<string>('../**/*.ts', { query: '?raw', import: 'default', eager: true }),
  // (the test runner does not hand out style sheets as text: read from disk)
  '/src/ui/ui.css': readFileSync(`${process.cwd()}/src/ui/ui.css`, 'utf8'),
  ...import.meta.glob<string>('../../*.html', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob<string>('../../public/*.svg', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob<string>('../../tools/blender/**/*.py', { query: '?raw', import: 'default', eager: true }),
};

/** The only places the yellow may be written. Each must hold exactly the palette's value. */
const HERS: { file: string; line: RegExp; what: string }[] = [
  { file: '/env.ts', line: /^\s*nengiYellow: 0x[0-9a-f]{6},/, what: 'the palette' },
  { file: '/ui/ui.css', line: /^\s*--lf-nengi: #[0-9a-f]{6};/, what: "the tick beside her name" },
  { file: '/tools/blender/build_passenger_base.py', line: /^NENGI_YELLOW = srgb\("#[0-9a-f]{6}"\)/, what: 'the boots on the models' },
];

interface Found {
  file: string;
  line: number;
  text: string;
  color: number;
}

/** The file without its comments (line numbers kept): a comment may name the yellow, code may not use it. */
function code(file: string, body: string): string {
  const blank = (m: string): string => m.replace(/[^\n]/g, ' ');
  if (file.endsWith('.py')) return body.replace(/#(?![0-9a-fA-F]{3,6}\b)[^\n]*/g, blank);
  if (file.endsWith('.html') || file.endsWith('.svg')) return body.replace(/<!--[\s\S]*?-->/g, blank).replace(/\/\*[\s\S]*?\*\//g, blank);
  const noBlocks = body.replace(/\/\*[\s\S]*?\*\//g, blank);
  return file.endsWith('.css') ? noBlocks : noBlocks.replace(/(^|[^:'"`\\])\/\/[^\n]*/g, (m, lead: string) => lead + blank(m.slice(lead.length)));
}

function colours(): Found[] {
  const out: Found[] = [];
  const rx = /(?:#|0x)([0-9a-fA-F]{6})\b|#([0-9a-fA-F]{3})\b|rgba?\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})/g;
  for (const [file, body] of Object.entries(SOURCES)) {
    if (file.endsWith('.test.ts')) continue;
    code(file, body).split('\n').forEach((text, i) => {
      for (const m of text.matchAll(rx)) {
        let color: number;
        if (m[1]) color = parseInt(m[1], 16);
        else if (m[2]) color = parseInt([...m[2]].map((c) => c + c).join(''), 16);
        else color = (Number(m[3]) << 16) | (Number(m[4]) << 8) | Number(m[5]);
        out.push({ file, line: i + 1, text, color });
      }
    });
  }
  return out;
}

const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;

describe("Nengi's yellow", () => {
  const all = colours();

  it('is the yellow of the boots as modelled', () => {
    expect(hex(PALETTE.nengiYellow)).toBe('#f2c230');
  });

  it('reads the source (the scan is not empty)', () => {
    expect(Object.keys(SOURCES).length).toBeGreaterThan(40);
    expect(all.length).toBeGreaterThan(300);
    for (const h of HERS) expect(Object.keys(SOURCES).some((f) => f.endsWith(h.file)), h.file).toBe(true);
  });

  it('is written in exactly three places, the same value in each', () => {
    for (const h of HERS) {
      const at = all.filter((c) => c.file.endsWith(h.file) && h.line.test(c.text));
      expect(at.length, `${h.what} (${h.file})`).toBe(1);
      expect(hex(at[0]!.color), `${h.what} (${h.file})`).toBe(hex(PALETTE.nengiYellow));
    }
  });

  it('no other colour anywhere is that yellow or close to it', () => {
    const near = all
      .filter((c) => tooCloseToNengiYellow(c.color))
      .filter((c) => !HERS.some((h) => c.file.endsWith(h.file) && h.line.test(c.text)))
      .map((c) => `${c.file}:${c.line} ${hex(c.color)}`);
    expect(near).toEqual([]);
  });

  it('the guard itself: near yellows fail, the lantern gold passes', () => {
    for (const c of [PALETTE.nengiYellow, 0xffd400, 0xf5c838, 0xeebb2a, 0xffe14d, 0xe8c040]) expect(tooCloseToNengiYellow(c), hex(c)).toBe(true);
    for (const c of [PALETTE.lanternGold, 0xa8842f, 0xb58d42, 0xeadfc4]) expect(tooCloseToNengiYellow(c), hex(c)).toBe(false);
  });
});
