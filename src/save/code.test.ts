import { describe, expect, it } from 'vitest';
import {
  base32Decode,
  base32Encode,
  codeBundle,
  decodeContainer,
  decodeSaveCode,
  decodeSaveFile,
  encodeContainer,
  encodeSaveCode,
  encodeSaveFile,
  formatCode,
  parseCode,
} from './code';
import { SAVE_V1 } from './fixtures/v1';
import { SAVE_V2 } from './fixtures/v2';
import { migrateToCurrent } from './migrate';
import { freshSave, playthrough, rng } from './testkit';
import type { SaveBundle, SaveGame } from './types';

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

function midGame(seed = 4, night = 6): SaveGame {
  let last: SaveGame | null = null;
  for (const step of playthrough(seed)) {
    last = step.save;
    if (step.night === night && step.scene === 'fog') break;
  }
  return last!;
}

function loaded(text: string): SaveGame {
  const r = decodeSaveCode(text);
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.detail}`);
  return r.value.lines[0]!.save;
}

describe('base32', () => {
  it('round-trips every length', () => {
    const r = rng(8);
    for (let n = 0; n < 70; n++) {
      const bytes = new Uint8Array(n);
      for (let i = 0; i < n; i++) bytes[i] = Math.floor(r() * 256);
      const text = base32Encode(bytes);
      expect(text).toMatch(/^[0-9A-HJKMNP-TV-Z]*$/);
      expect(base32Decode(text)).toEqual(bytes);
    }
  });
});

describe('export code', () => {
  it('export then import gives the same save, at every scene boundary of a playthrough', async () => {
    let count = 0;
    for (const step of playthrough(21)) {
      const want = { ...step.save, thumbnail: null };
      expect(loaded(await encodeSaveCode(step.save))).toEqual(want);
      if (count % 6 === 0) expect(loaded(await encodeSaveCode(step.save, { native: false }))).toEqual(want);
      count++;
    }
    expect(count).toBe(12 * 7);
  });

  it('looks like FERRY1-XXXXX-XXXXX in short lines', async () => {
    const code = await encodeSaveCode(midGame());
    const lines = code.split('\n');
    expect(lines[0]).toMatch(/^FERRY1(-[0-9A-HJKMNP-TV-Z]{5}){8}$/);
    for (const line of lines.slice(1, -1)) expect(line).toMatch(/^[0-9A-HJKMNP-TV-Z]{5}(-[0-9A-HJKMNP-TV-Z]{5}){7}$/);
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(54);
  });

  it('reports the size of a typical code', async () => {
    const early = await encodeSaveCode(midGame(4, 1));
    const mid = await encodeSaveCode(midGame(4, 6));
    const late = await encodeSaveCode(midGame(4, 12));
    const fallback = await encodeSaveCode(midGame(4, 6), { native: false });
    const chars = (c: string): number => c.replace(/[\s-]/g, '').length;
    console.info(
      `export code size (letters and digits): night 1 ${chars(early)}, night 6 ${chars(mid)}, night 12 ${chars(late)}; ` +
        `night 6 with the built-in compressor ${chars(fallback)}; night 6 save is ${JSON.stringify(midGame(4, 6)).length} characters of JSON`,
    );
    expect(chars(mid)).toBeLessThan(JSON.stringify(midGame(4, 6)).length);
  });

  it('tolerates lower case, spaces, line breaks, missing dashes and look-alike letters', async () => {
    const save = midGame(4, 2);
    const want = { ...save, thumbnail: null };
    const code = await encodeSaveCode(save);
    expect(loaded(code.toLowerCase())).toEqual(want);
    expect(loaded(code.replace(/-/g, ' '))).toEqual(want);
    expect(loaded(code.replace(/[-\n]/g, ''))).toEqual(want);
    expect(loaded(`  \n\t${code.replace(/\n/g, '\r\n\r\n')}\n\n `)).toEqual(want);
    expect(loaded(code.replace(/-/g, ' - ').replace(/\n/g, ' \n> '.replace('>', '')))).toEqual(want);
    const body = code.slice(6);
    expect(loaded(`FERRY1${body.replace(/0/g, 'O').replace(/1/g, 'l')}`)).toEqual(want);
    expect(loaded(`ferry1${body.replace(/0/g, 'o').replace(/1/g, 'I')}`)).toEqual(want);
    expect(loaded(`"${code}"`)).toEqual(want);
  });

  it('rejects a changed character anywhere in the code', async () => {
    const code = await encodeSaveCode(freshSave(rng(6)));
    const start = code.indexOf('-') + 1;
    const r = rng(17);
    let tested = 0;
    for (let i = start; i < code.length; i++) {
      const ch = code[i]!;
      if (ch === '-' || ch === '\n') continue;
      let other = ch;
      while (other === ch) other = ALPHABET[Math.floor(r() * 32)]!;
      const result = decodeSaveCode(code.slice(0, i) + other + code.slice(i + 1));
      expect(result.ok, `position ${i}`).toBe(false);
      if (!result.ok) {
        expect(['code-checksum', 'code-truncated', 'code-version', 'code-malformed', 'too-large']).toContain(result.error.code);
        expect(result.error.message.length).toBeGreaterThan(10);
      }
      tested++;
    }
    expect(tested).toBeGreaterThan(500);
  });

  it('rejects swapped, missing and added characters', async () => {
    const code = (await encodeSaveCode(freshSave(rng(6)))).replace(/[-\n]/g, '');
    const r = rng(3);
    for (let n = 0; n < 300; n++) {
      const i = 8 + Math.floor(r() * (code.length - 10));
      const variants = [
        code.slice(0, i) + code.slice(i + 1),
        code.slice(0, i) + ALPHABET[Math.floor(r() * 32)] + code.slice(i),
        code[i] === code[i + 1] ? null : code.slice(0, i) + code[i + 1] + code[i] + code.slice(i + 2),
      ];
      for (const v of variants) if (v !== null) expect(decodeSaveCode(v).ok).toBe(false);
    }
  });

  it('says a cut-off code is cut off, at every length', async () => {
    const code = await encodeSaveCode(freshSave(rng(6)));
    for (let n = 1; n < code.length - 1; n++) {
      const cut = code.slice(0, n);
      if (cut.replace(/[-\n]/g, '') === code.replace(/[-\n]/g, '')) continue;
      const result = decodeSaveCode(cut);
      expect(result.ok, `length ${n}`).toBe(false);
      if (!result.ok) expect(result.error.code, `length ${n}`).toBe('code-truncated');
    }
  });

  it('gives a clear, typed error for things that are not codes, and never throws', () => {
    const cases: [unknown, string][] = [
      ['', 'code-empty'],
      ['   \n ', 'code-empty'],
      ['hello there', 'code-malformed'],
      ['https://example.com/?code=FERRY1', 'code-malformed'],
      ['FERRY', 'code-truncated'],
      ['FER', 'code-truncated'],
      ['FERRY1', 'code-truncated'],
      ['FERRY1-ABCDE', 'code-malformed'],
      ['FERRY2-ABCDE-FGHJK', 'code-truncated'],
      ['FERRY2', 'code-truncated'],
      ['FERRY3-ABCDE-FGHJK', 'code-version'],
      ['FERRY9-ABCDE-FGHJK', 'code-version'],
      ['FERRY1-ABCDE-ÉÉÉÉÉ', 'code-malformed'],
      ['FERRY1-UUUUU-UUUUU', 'code-malformed'],
      ['FERRY1-<script>alert(1)</script>', 'code-malformed'],
      [null, 'code-malformed'],
      [undefined, 'code-malformed'],
      [42, 'code-malformed'],
      [{ toString: () => 'FERRY1' }, 'code-malformed'],
      ['A'.repeat(5_000_000), 'too-large'],
    ];
    for (const [input, code] of cases) {
      const r = decodeSaveCode(input);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.code, String(input).slice(0, 30)).toBe(code);
    }
  });

  it('survives random text and random bytes', () => {
    const r = rng(1234);
    for (let n = 0; n < 2000; n++) {
      let text = r() < 0.7 ? 'FERRY1' : '';
      const len = Math.floor(r() * 200);
      for (let i = 0; i < len; i++) text += r() < 0.9 ? ALPHABET[Math.floor(r() * 32)] : String.fromCharCode(Math.floor(r() * 0x3000));
      expect(decodeSaveCode(text).ok).toBe(false);
      const bytes = new Uint8Array(Math.floor(r() * 120));
      for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(r() * 256);
      if (r() < 0.7 && bytes.length > 3) bytes.set([0x4c, 0x46, 1, r() < 0.5 ? 1 : 0]);
      expect(decodeContainer(bytes).ok).toBe(false);
    }
  });
});

/** Builds a container with a correct checksum around any JSON, to test what is inside. */
async function forge(payload: unknown): Promise<string> {
  return formatCode(await encodeContainer(payload as SaveBundle));
}

describe('what is inside an imported code is checked too', () => {
  it('rejects valid containers with wrong content', async () => {
    const good = freshSave(rng(2));
    const cases: [unknown, string][] = [
      [{}, 'invalid'],
      [[], 'invalid'],
      ['text', 'invalid'],
      [{ lines: [] }, 'invalid'],
      [{ lines: [{ save: good }] }, 'invalid'],
      [{ lines: [{ save: { ...good, night: 500 }, checkpoints: [] }] }, 'invalid'],
      [{ lines: [{ save: { ...good, slot: 7 }, checkpoints: [] }] }, 'invalid'],
      [{ lines: [{ save: { ...good, id: '__proto__' }, checkpoints: [] }] }, 'invalid'],
      [{ lines: [{ save: good, checkpoints: [{ night: 2, save: good }] }] }, 'invalid'],
      [{ lines: [{ save: good, checkpoints: [] }, { save: good, checkpoints: [] }] }, 'invalid'],
      [{ lines: Array.from({ length: 30 }, () => ({ save: good, checkpoints: [] })) }, 'invalid'],
      [{ lines: [{ save: { ...good, version: 4 }, checkpoints: [] }] }, 'too-new'],
      [{ lines: [{ save: { ...good, version: 99, shape: 'unknown' }, checkpoints: [] }] }, 'too-new'],
    ];
    for (const [payload, code] of cases) {
      const r = decodeSaveCode(await forge(payload));
      expect(r.ok, JSON.stringify(payload).slice(0, 60)).toBe(false);
      if (!r.ok) expect(r.error.code).toBe(code);
    }
  });

  it('imports codes that carry old save versions', async () => {
    const r1 = decodeSaveCode(await forge({ lines: [{ save: SAVE_V1, checkpoints: [] }] }));
    const r2 = decodeSaveCode(await forge({ lines: [{ save: SAVE_V2, checkpoints: [] }] }));
    expect(r1.ok && r1.value.lines[0]!.save).toEqual(migrateToCurrent(SAVE_V1).ok && (migrateToCurrent(SAVE_V1) as { value: SaveGame }).value);
    expect(r2.ok && r2.value.lines[0]!.save.nightTitle).toBe('Gate Nine');
  });

  it('refuses a container that claims a huge size', async () => {
    const bytes = await encodeContainer(codeBundle(freshSave(rng(2))));
    const lie = bytes.slice();
    lie[4] = 0xff; // raw length field
    expect(decodeContainer(lie).ok).toBe(false);
  });

  it('refuses a newer container version', async () => {
    const bytes = (await encodeContainer(codeBundle(freshSave(rng(2))))).slice();
    bytes[2] = 2;
    const r = decodeContainer(bytes);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('code-version');
  });
});

describe('.ferry files', () => {
  it('round-trips a bundle with checkpoints through a Blob', async () => {
    const steps = [...playthrough(5)].slice(0, 20);
    const main = steps[steps.length - 1]!.save;
    const bundle: SaveBundle = {
      lines: [{ save: main, checkpoints: steps.filter((s) => s.boundary === 'begin').map((s) => ({ night: s.night, save: s.save })) }],
    };
    const file = await encodeSaveFile(bundle, 'x.ferry');
    expect(file.filename).toBe('x.ferry');
    const back = await decodeSaveFile(file.blob);
    expect(back.ok).toBe(true);
    if (back.ok) expect(back.value).toEqual(bundle);
  });

  it('also accepts a text file that holds a code', async () => {
    const save = freshSave(rng(2));
    const back = await decodeSaveFile(new Blob([`${await encodeSaveCode(save)}\n`], { type: 'text/plain' }));
    expect(back.ok && back.value.lines[0]!.save).toEqual(save);
  });

  it('rejects damaged, cut-off, empty and foreign files without throwing', async () => {
    const bytes = await encodeContainer(codeBundle(freshSave(rng(2))));
    const flipped = bytes.slice();
    flipped[40] = flipped[40]! ^ 0x10;
    const cases: [unknown, string[]][] = [
      [new Blob([flipped]), ['code-checksum']],
      [new Blob([bytes.slice(0, bytes.length - 9)]), ['code-truncated']],
      [new Blob([bytes.slice(0, 5)]), ['code-truncated']],
      [new Blob([]), ['file-unreadable']],
      [new Blob(['just some notes']), ['file-unreadable']],
      [new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0xff, 0xfe, 0x00])]), ['file-unreadable']],
      [new Blob([new Uint8Array(9_000_000)]), ['too-large']],
      [null, ['file-unreadable']],
      ['a string', ['file-unreadable']],
      [{ size: 3, arrayBuffer: () => Promise.reject(new Error('gone')) }, ['file-unreadable']],
      [{ size: 3, arrayBuffer: () => { throw new Error('gone'); } }, ['file-unreadable']],
    ];
    for (const [file, codes] of cases) {
      const r = await decodeSaveFile(file);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(codes).toContain(r.error.code);
    }
    for (let i = 0; i < bytes.length; i++) {
      const one = bytes.slice();
      one[i] = one[i]! ^ (1 << (i % 8));
      expect(decodeContainer(one).ok, `byte ${i}`).toBe(false);
    }
  });
});

describe('parseCode', () => {
  it('returns the container bytes', async () => {
    const bytes = await encodeContainer(codeBundle(freshSave(rng(2))));
    const r = parseCode(formatCode(bytes));
    expect(r.ok && r.value).toEqual(bytes);
  });
});
