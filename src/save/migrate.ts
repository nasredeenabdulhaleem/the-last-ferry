// Upgrading old saves. Each step is a pure function from one version to the
// next: it checks its input strictly, never changes it, and returns a new
// object. To change the save shape: bump SAVE_VERSION in types.ts, describe
// the old shape here, and add one step to STEPS.
import { crc32Text } from './crc';
import { fail, ok } from './result';
import {
  SAVE_VERSION,
  type NightRecord,
  type Result,
  type SaveGame,
  type SlotIndex,
  type StoryGlobals,
} from './types';
import {
  ID_PATTERN,
  Invalid,
  SCENE_PATTERN,
  checked,
  globalsMap,
  int,
  list,
  night,
  num,
  obj,
  slotIndex,
  str,
  time,
  validateSaveGame,
} from './validate';
import { LIMITS } from './types';

// ---- version 1: the first prototype. Flat, no ids, time as text. ----
export interface SaveV1 {
  v: 1;
  slot: number;
  night: number;
  scene: string;
  /** ink state JSON */
  ink: string;
  vars: StoryGlobals;
  fares: { night: number; who: string; amount: number }[];
  /** "night/clue-id", e.g. "1/note-date" */
  clues: string[];
  /** ISO date text */
  savedAt: string;
  playSeconds: number;
}

// ---- version 2: ids, night titles, a ledger object, a first town summary. ----
export interface SaveV2 {
  version: 2;
  id: string;
  slot: SlotIndex;
  night: number;
  nightTitle: string;
  scene: string;
  inkState: string;
  globals: StoryGlobals;
  storySchema: number;
  ledger: {
    fares: { night: number; passenger: string; paid: number }[];
    clues: { id: string; night: number }[];
    /** ids of objects Tari is holding */
    objects: string[];
  };
  playtimeMs: number;
  updatedAt: number;
  town: { lights: number };
}

function parseV1(raw: unknown): SaveV1 {
  const o = obj(raw, 'save');
  if (o.v !== 1) throw new Invalid('save.v', 'expected 1');
  return {
    v: 1,
    slot: slotIndex(o.slot, 'save.slot'),
    night: night(o.night, 'save.night'),
    scene: str(o.scene, 'save.scene', 32, SCENE_PATTERN),
    ink: str(o.ink, 'save.ink', LIMITS.inkStateChars),
    vars: globalsMap(o.vars, 'save.vars'),
    fares: list(o.fares, 'save.fares', LIMITS.ledgerEntries, (v, p) => {
      const f = obj(v, p);
      return { night: night(f.night, `${p}.night`), who: str(f.who, `${p}.who`, 64), amount: num(f.amount, `${p}.amount`, -1e9, 1e9) };
    }),
    clues: list(o.clues, 'save.clues', LIMITS.ledgerEntries, (v, p) => str(v, p, 80)),
    savedAt: str(o.savedAt, 'save.savedAt', 40),
    playSeconds: num(o.playSeconds, 'save.playSeconds', 0, 1e9),
  };
}

function parseV2(raw: unknown): SaveV2 {
  const o = obj(raw, 'save');
  if (o.version !== 2) throw new Invalid('save.version', 'expected 2');
  const l = obj(o.ledger, 'save.ledger');
  const t = obj(o.town, 'save.town');
  return {
    version: 2,
    id: str(o.id, 'save.id', 48, ID_PATTERN),
    slot: slotIndex(o.slot, 'save.slot'),
    night: night(o.night, 'save.night'),
    nightTitle: str(o.nightTitle, 'save.nightTitle', 120),
    scene: str(o.scene, 'save.scene', 32, SCENE_PATTERN),
    inkState: str(o.inkState, 'save.inkState', LIMITS.inkStateChars),
    globals: globalsMap(o.globals, 'save.globals'),
    storySchema: int(o.storySchema, 'save.storySchema', 0, 1_000_000),
    ledger: {
      fares: list(l.fares, 'save.ledger.fares', LIMITS.ledgerEntries, (v, p) => {
        const f = obj(v, p);
        return {
          night: night(f.night, `${p}.night`),
          passenger: str(f.passenger, `${p}.passenger`, 64),
          paid: num(f.paid, `${p}.paid`, -1e9, 1e9),
        };
      }),
      clues: list(l.clues, 'save.ledger.clues', LIMITS.ledgerEntries, (v, p) => {
        const c = obj(v, p);
        return { id: str(c.id, `${p}.id`, 64), night: night(c.night, `${p}.night`) };
      }),
      objects: list(l.objects, 'save.ledger.objects', LIMITS.ledgerEntries, (v, p) => str(v, p, 64)),
    },
    playtimeMs: num(o.playtimeMs, 'save.playtimeMs', 0, 1e12),
    updatedAt: time(o.updatedAt, 'save.updatedAt'),
    town: { lights: num(t.lights, 'save.town.lights', 0, 1) },
  };
}

/** v1 -> v2: give the save an id, split clue text, turn times into numbers. */
export function migrateV1toV2(old: SaveV1): SaveV2 {
  const stamp = Date.parse(old.savedAt);
  const updatedAt = Number.isFinite(stamp) && stamp > 0 ? stamp : 0;
  // v1 had no id. Derive one from the content so the same old save always
  // becomes the same line (migrations must not depend on chance or the clock).
  const id = `legacy-${old.slot}-${crc32Text(`${old.savedAt}|${old.night}|${old.scene}|${old.ink}`).toString(16).padStart(8, '0')}`;
  return {
    version: 2,
    id,
    slot: old.slot as SlotIndex,
    night: old.night,
    nightTitle: '',
    scene: old.scene,
    inkState: old.ink,
    globals: { ...old.vars },
    storySchema: 1,
    ledger: {
      fares: old.fares.map((f) => ({ night: f.night, passenger: f.who, paid: f.amount })),
      clues: old.clues.map((text) => {
        const cut = text.indexOf('/');
        const n = cut > 0 ? Number(text.slice(0, cut)) : NaN;
        const known = Number.isInteger(n) && n >= 1 && n <= old.night;
        return { id: known ? text.slice(cut + 1) : text, night: known ? n : old.night };
      }),
      objects: [],
    },
    playtimeMs: Math.round(old.playSeconds * 1000),
    updatedAt,
    town: { lights: 1 },
  };
}

/** v2 -> v3: lines and replay branches, resume point, per-night history, fuller town. */
export function migrateV2toV3(old: SaveV2): SaveGame {
  const nights: NightRecord[] = [];
  for (let n = 1; n <= old.night; n++) {
    nights.push({
      night: n,
      title: n === old.night ? old.nightTitle : '',
      finished: n < old.night,
      choices: [],
      summary: '',
      finishedAt: null,
    });
  }
  return {
    version: 3,
    id: old.id,
    slot: old.slot,
    kind: 'main',
    branch: null,
    createdAt: Math.max(0, Math.round(old.updatedAt - old.playtimeMs)),
    updatedAt: old.updatedAt,
    playtimeMs: old.playtimeMs,
    night: old.night,
    nightTitle: old.nightTitle,
    scene: old.scene,
    resume: { inkState: old.inkState, marker: '' },
    story: { schema: old.storySchema, globals: { ...old.globals } },
    ledger: {
      fares: old.ledger.fares.map((f) => ({ night: f.night, passenger: f.passenger, amount: f.paid, note: '' })),
      clues: old.ledger.clues.map((c) => ({ id: c.id, night: c.night, marked: false })),
      // v2 did not record when an object was picked up; the current night is the best guess.
      objects: old.ledger.objects.map((id) => ({ id, night: old.night, kept: true })),
      nights,
    },
    town: { lights: old.town.lights, fog: 0, water: 0, marks: {} },
    thumbnail: null,
  };
}

/** One step per old version: check the old shape, then produce the next one. */
const STEPS: Record<number, (raw: unknown) => unknown> = {
  1: (raw) => migrateV1toV2(parseV1(raw)),
  2: (raw) => migrateV2toV3(parseV2(raw)),
};

/** The version a raw save claims to be, or null if it does not say. */
export function detectVersion(raw: unknown): number | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const v = 'version' in o ? o.version : o.v;
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 ? v : null;
}

/**
 * Brings a raw save of any known version up to the current one.
 * Never changes `raw`. A save from a newer game is refused ('too-new').
 */
export function migrateToCurrent(raw: unknown): Result<SaveGame> {
  const from = detectVersion(raw);
  if (from === null) return fail('invalid', 'no version number');
  if (from > SAVE_VERSION) return fail('too-new', `save version ${from}, this game reads up to ${SAVE_VERSION}`);
  let current: unknown = raw;
  for (let v = from; v < SAVE_VERSION; v++) {
    const step = STEPS[v];
    if (!step) return fail('invalid', `no migration from version ${v}`);
    const next = checked(() => step(current));
    if (!next.ok) return fail('invalid', `version ${v}: ${next.error.detail ?? ''}`);
    current = next.value;
  }
  return validateSaveGame(current);
}

export interface StoryContract {
  /** Current `story_schema` of the ink story. */
  schema: number;
  /** Default value of every ink global variable. */
  defaults: StoryGlobals;
}

/**
 * Makes saved story variables safe for the current story: variables the save
 * does not have take the story's defaults, variables the story no longer
 * declares are kept. Returns a new save. Refuses a save from a newer story.
 */
export function applyStoryContract(save: SaveGame, story: StoryContract): Result<SaveGame> {
  if (save.story.schema > story.schema) {
    return fail('story-too-new', `story schema ${save.story.schema}, this game has ${story.schema}`);
  }
  return ok({ ...save, story: { schema: save.story.schema, globals: { ...story.defaults, ...save.story.globals } } });
}
