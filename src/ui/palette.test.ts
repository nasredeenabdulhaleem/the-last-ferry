/**
 * The UI's colours, checked from the stylesheet itself.
 *
 * One exact yellow belongs to Nengi (her boots): #f2c230. The UI may show it
 * only through --lf-nengi, on things that are hers. The UI's own accent, the
 * lantern amber of buttons and focus rings, must stay clearly apart from it.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (file: string): string => readFileSync(`${process.cwd()}/${file}`, 'utf8');
const css = read('src/ui/ui.css');
const UI_FILES = ['context', 'dialogs', 'dom', 'index', 'ledger', 'menus', 'play', 'prefs', 'start', 'townPicture', 'viewer'].map((f) => `src/ui/${f}.ts`);
const NENGI = '#f2c230';

function oklab(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  const lin = (c: number): number => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const r = lin(n >> 16);
  const g = lin((n >> 8) & 255);
  const b = lin(n & 255);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
const deltaE = (a: string, b: string): number => {
  const x = oklab(a);
  const y = oklab(b);
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) * 100;
};
const hue = (hex: string): number => {
  const [, a, b] = oklab(hex);
  return (Math.atan2(b, a) * 180) / Math.PI;
};

describe('the UI palette', () => {
  it('declares Nengi’s yellow as the one exact value, once', () => {
    expect(css.match(/--lf-nengi:\s*(#[0-9a-f]{6})/i)?.[1]?.toLowerCase()).toBe(NENGI);
  });

  it('never hard-codes her yellow, old or new, anywhere in the UI', () => {
    const sources = ['src/ui/ui.css', 'src/engine/input.ts', ...UI_FILES].map((f) => [f, read(f)] as const);
    for (const [file, text] of sources) {
      const body = text.replace(/--lf-nengi:\s*#[0-9a-f]{6}/gi, '').replace(/\/\*[\s\S]*?\*\//g, '');
      expect(/ffd400|f2c230|255,\s*212,\s*0\b|242,\s*194,\s*48\b/i.test(body), file).toBe(false);
    }
  });

  it('uses her yellow only for what is hers', () => {
    const uses = css.split('\n').filter((l) => l.includes('var(--lf-nengi)'));
    expect(uses.length).toBeGreaterThan(0);
    // The tick beside her name, and the thread of the note she paid with.
    for (const l of uses) expect(/\.lf-name\.hers|\.lf-note-face \.thread/.test(l), l).toBe(true);
  });

  it('keeps the UI accent clearly apart from her yellow', () => {
    const gold = css.match(/--lf-gold:\s*(#[0-9a-f]{6})/i)?.[1] ?? '';
    expect(gold).not.toBe('');
    // Side by side, a difference of 2 can be seen; 8 and a hue 25 degrees away cannot be confused.
    expect(deltaE(gold, NENGI)).toBeGreaterThan(8);
    expect(Math.abs(hue(gold) - hue(NENGI))).toBeGreaterThan(25);
  });
});
