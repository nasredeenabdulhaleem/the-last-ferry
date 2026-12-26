import { describe, expect, it } from 'vitest';
import { SAVE_V1 } from './fixtures/v1';
import { SAVE_V2 } from './fixtures/v2';
import { applyStoryContract, detectVersion, migrateToCurrent } from './migrate';
import { freshSave, rng, STORY_DEFAULTS } from './testkit';
import { SAVE_VERSION, type SaveGame } from './types';
import { validateSaveGame } from './validate';

function deepFreeze<T>(v: T): T {
  if (typeof v === 'object' && v !== null) {
    for (const k of Object.keys(v)) deepFreeze((v as Record<string, unknown>)[k]);
    Object.freeze(v);
  }
  return v;
}

function must(raw: unknown): SaveGame {
  const r = migrateToCurrent(raw);
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.detail}`);
  return r.value;
}

describe('migration', () => {
  it('the current version is 3', () => {
    expect(SAVE_VERSION).toBe(3);
  });

  it('loads the version 1 fixture into the current version', () => {
    const before = JSON.stringify(SAVE_V1);
    const save = must(deepFreeze(structuredClone(SAVE_V1)));
    expect(JSON.stringify(SAVE_V1)).toBe(before);
    const v1 = SAVE_V1 as { ink: string; vars: Record<string, unknown> };
    expect(save.version).toBe(3);
    expect(save.id).toMatch(/^legacy-1-[0-9a-f]{8}$/);
    expect(save).toMatchObject({ slot: 1, kind: 'main', branch: null, night: 3, scene: 'crossing', nightTitle: '', playtimeMs: 3_125_000 });
    expect(save.updatedAt).toBe(Date.parse('2026-03-14T21:07:33.000Z'));
    expect(save.createdAt).toBe(save.updatedAt - 3_125_000);
    expect(save.resume).toEqual({ inkState: v1.ink, marker: '' });
    expect(save.story).toEqual({ schema: 1, globals: v1.vars });
    expect(save.ledger.fares).toEqual([
      { night: 1, passenger: 'banker', amount: 200, note: '' },
      { night: 2, passenger: 'shopkeeper', amount: 150, note: '' },
      { night: 3, passenger: 'groom', amount: 0, note: '' },
    ]);
    expect(save.ledger.clues).toEqual([
      { id: 'note-date', night: 1, marked: false },
      { id: 'shop-glow', night: 2, marked: false },
      { id: 'wet-umbrella', night: 3, marked: false },
    ]);
    expect(save.ledger.objects).toEqual([]);
    expect(save.ledger.nights.map((n) => [n.night, n.finished])).toEqual([[1, true], [2, true], [3, false]]);
    expect(save.town).toEqual({ lights: 1, fog: 0, water: 0, marks: {} });
    expect(validateSaveGame(save).ok).toBe(true);
  });

  it('gives the same result every time (no clock, no chance)', () => {
    expect(must(SAVE_V1)).toEqual(must(SAVE_V1));
  });

  it('loads the version 2 fixture into the current version', () => {
    const before = JSON.stringify(SAVE_V2);
    const save = must(deepFreeze(structuredClone(SAVE_V2)));
    expect(JSON.stringify(SAVE_V2)).toBe(before);
    const v2 = SAVE_V2 as { inkState: string; globals: Record<string, unknown> };
    expect(save).toMatchObject({
      version: 3, id: 'm-4t9x2k7p1', slot: 0, kind: 'main', branch: null, night: 5, nightTitle: 'Gate Nine', scene: 'fog',
      playtimeMs: 5_400_000, updatedAt: 1_780_000_000_000, createdAt: 1_780_000_000_000 - 5_400_000, thumbnail: null,
    });
    expect(save.resume.inkState).toBe(v2.inkState);
    expect(save.story).toEqual({ schema: 1, globals: v2.globals });
    expect(save.ledger.fares[3]).toEqual({ night: 4, passenger: 'hooded-girl', amount: 50, note: '' });
    expect(save.ledger.clues[2]).toEqual({ id: 'yellow-boots', night: 4, marked: false });
    expect(save.ledger.objects).toEqual([
      { id: 'banknote', night: 5, kept: true },
      { id: 'tin-whistle', night: 5, kept: true },
    ]);
    expect(save.ledger.nights).toHaveLength(5);
    expect(save.ledger.nights[4]).toMatchObject({ night: 5, title: 'Gate Nine', finished: false });
    expect(save.town).toEqual({ lights: 0.6, fog: 0, water: 0, marks: {} });
  });

  it('a current save passes through unchanged, as a copy', () => {
    const s = deepFreeze(freshSave(rng(1)));
    const out = must(s);
    expect(out).toEqual(s);
    expect(out).not.toBe(s);
  });

  it('refuses newer versions politely and does not touch them', () => {
    for (const version of [4, 5, 99]) {
      const future = deepFreeze({ ...freshSave(rng(1)), version, somethingNew: { a: 1 } });
      const r = migrateToCurrent(future);
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.error.code).toBe('too-new');
        expect(r.error.message).toMatch(/newer version of the game/);
      }
    }
  });

  it('refuses things that are not saves, without throwing', () => {
    const bad: unknown[] = [null, undefined, 3, 'save', [], {}, { version: 0 }, { version: '3' }, { version: 2.5 }, { v: 1 }, { version: 2 }, { version: 3 }, { version: 1 }];
    for (const raw of bad) {
      const r = migrateToCurrent(raw);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.code).toBe('invalid');
    }
    expect(detectVersion({ v: 1 })).toBe(1);
    expect(detectVersion({ version: 7 })).toBe(7);
    expect(detectVersion('x')).toBeNull();
  });

  it('rejects a damaged old save instead of guessing', () => {
    expect(migrateToCurrent({ ...(SAVE_V1 as object), night: 'three' }).ok).toBe(false);
    expect(migrateToCurrent({ ...(SAVE_V2 as object), ledger: null }).ok).toBe(false);
    expect(migrateToCurrent({ ...(SAVE_V2 as object), id: '../../etc' }).ok).toBe(false);
  });
});

describe('story variables', () => {
  it('missing variables take the story default, unknown ones are kept', () => {
    const save = deepFreeze({ ...freshSave(rng(1)), story: { schema: 1, globals: { proof: 3, removed_later: 'still here' } } });
    const r = applyStoryContract(save, { schema: 2, defaults: { ...STORY_DEFAULTS, added_in_v2: 12, added_text: 'hello' } });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.story.globals).toEqual({ ...STORY_DEFAULTS, added_in_v2: 12, added_text: 'hello', proof: 3, removed_later: 'still here' });
    expect(r.value.story.schema).toBe(1);
    expect(save.story.globals).toEqual({ proof: 3, removed_later: 'still here' });
  });

  it('refuses a save from a newer story', () => {
    const save = { ...freshSave(rng(1)), story: { schema: 5, globals: {} } };
    const r = applyStoryContract(save, { schema: 2, defaults: STORY_DEFAULTS });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('story-too-new');
  });
});

describe('validation', () => {
  const base = (): Record<string, unknown> => JSON.parse(JSON.stringify(freshSave(rng(3)))) as Record<string, unknown>;

  it('drops fields it does not know and returns a fresh object', () => {
    const raw = { ...base(), extra: 'x', onload: 'alert(1)' };
    const r = validateSaveGame(raw);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect('extra' in r.value).toBe(false);
      expect('onload' in r.value).toBe(false);
    }
  });

  it('rejects wrong shapes with a path', () => {
    const cases: [string, (s: Record<string, unknown>) => void][] = [
      ['save.slot', (s) => (s.slot = 3)],
      ['save.slot', (s) => (s.slot = -1)],
      ['save.night', (s) => (s.night = 0)],
      ['save.night', (s) => (s.night = 1.5)],
      ['save.scene', (s) => (s.scene = '<script>')],
      ['save.id', (s) => (s.id = 'a:b')],
      ['save.kind', (s) => (s.kind = 'other')],
      ['save.branch', (s) => (s.kind = 'replay')],
      ['save.playtimeMs', (s) => (s.playtimeMs = -5)],
      ['save.updatedAt', (s) => (s.updatedAt = Number.NaN)],
      ['save.resume.inkState', (s) => (s.resume = { inkState: 5, marker: '' })],
      ['save.story.globals', (s) => (s.story = { schema: 1, globals: [] })],
      ['save.story.globals.x', (s) => (s.story = { schema: 1, globals: { x: { nested: true } } })],
      ['save.story.globals.x', (s) => (s.story = { schema: 1, globals: { x: null } })],
      ['save.story.globals', (s) => (s.story = { schema: 1, globals: { 'bad key': 1 } })],
      ['save.ledger.fares', (s) => (s.ledger = { fares: 'none', clues: [], objects: [], nights: [] })],
      ['save.ledger.nights[1]', (s) => (s.ledger = { fares: [], clues: [], objects: [], nights: [2, 1].map((night) => ({ night, title: '', finished: false, choices: [], summary: '', finishedAt: null })) })],
      ['save.town.lights', (s) => (s.town = { lights: 2, fog: 0, water: 0, marks: {} })],
      ['save.thumbnail', (s) => (s.thumbnail = 'javascript:alert(1)')],
      ['save.thumbnail', (s) => (s.thumbnail = 'data:image/svg+xml;base64,AAAA')],
      ['save.thumbnail', (s) => (s.thumbnail = `data:image/png;base64,${'A'.repeat(40_000)}`)],
    ];
    for (const [path, change] of cases) {
      const s = base();
      change(s);
      const r = validateSaveGame(s);
      expect(r.ok, path).toBe(false);
      if (!r.ok) {
        expect(r.error.code).toBe('invalid');
        expect(r.error.detail).toContain(path);
      }
    }
  });

  it('cannot be used to reach object prototypes', () => {
    const raw = JSON.parse(JSON.stringify(freshSave(rng(3))).replace('"globals":{', '"globals":{"__proto__":{"polluted":true},')) as unknown;
    expect(validateSaveGame(raw).ok).toBe(false);
    const raw2 = JSON.parse(JSON.stringify(freshSave(rng(3))).replace('"marks":{}', '"marks":{"constructor":1}')) as unknown;
    expect(validateSaveGame(raw2).ok).toBe(false);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});
