// Strict checking of anything that comes from storage, a code or a file.
// Nothing from outside is used until it has passed through here, and what
// comes out is a fresh object built only from the fields we know.
import { fail, ok } from './result';
import {
  LIMITS,
  MAX_NIGHT,
  SAVE_VERSION,
  SLOT_COUNT,
  type BranchInfo,
  type ClueEntry,
  type FareEntry,
  type Ledger,
  type NightCheckpoint,
  type NightRecord,
  type ObjectEntry,
  type Result,
  type SaveBundle,
  type SaveGame,
  type SlotIndex,
  type StoryGlobals,
  type StoryValue,
  type TownState,
} from './types';

/** Thrown inside validators only; always caught and turned into a Result. */
export class Invalid extends Error {
  constructor(
    readonly path: string,
    readonly why: string,
  ) {
    super(`${path}: ${why}`);
  }
}

export const ID_PATTERN = /^[a-z0-9][a-z0-9-]{2,47}$/;
const NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_.-]{0,63}$/;
export const SCENE_PATTERN = /^[a-z][a-z0-9_-]{0,31}$/;
const THUMBNAIL_PATTERN = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export type Raw = Record<string, unknown>;

export function obj(v: unknown, path: string): Raw {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Invalid(path, 'expected an object');
  return v as Raw;
}

export function arr(v: unknown, path: string, max: number): unknown[] {
  if (!Array.isArray(v)) throw new Invalid(path, 'expected a list');
  if (v.length > max) throw new Invalid(path, `more than ${max} entries`);
  return v;
}

export function str(v: unknown, path: string, max: number, pattern?: RegExp): string {
  if (typeof v !== 'string') throw new Invalid(path, 'expected text');
  if (v.length > max) throw new Invalid(path, `longer than ${max}`);
  if (pattern && !pattern.test(v)) throw new Invalid(path, 'unexpected characters');
  return v;
}

export function num(v: unknown, path: string, min: number, max: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Invalid(path, 'expected a number');
  if (v < min || v > max) throw new Invalid(path, `outside ${min}..${max}`);
  return v;
}

export function int(v: unknown, path: string, min: number, max: number): number {
  const n = num(v, path, min, max);
  if (!Number.isInteger(n)) throw new Invalid(path, 'expected a whole number');
  return n;
}

export function bool(v: unknown, path: string): boolean {
  if (typeof v !== 'boolean') throw new Invalid(path, 'expected true or false');
  return v;
}

const TIME_MAX = 8.64e15; // largest Date value
export const time = (v: unknown, path: string): number => int(v, path, 0, TIME_MAX);
export const night = (v: unknown, path: string): number => int(v, path, 1, MAX_NIGHT);
export const slotIndex = (v: unknown, path: string): SlotIndex => int(v, path, 0, SLOT_COUNT - 1) as SlotIndex;

export function storyValue(v: unknown, path: string): StoryValue {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw new Invalid(path, 'not a finite number');
    return v;
  }
  if (typeof v === 'string') return str(v, path, LIMITS.globalStringChars);
  throw new Invalid(path, 'expected a number, text, or true/false');
}

/** A flat map of story values with safe keys. Unknown names are kept. */
export function valueMap(v: unknown, path: string, max: number): Record<string, StoryValue> {
  const src = obj(v, path);
  const keys = Object.keys(src);
  if (keys.length > max) throw new Invalid(path, `more than ${max} entries`);
  const out: Record<string, StoryValue> = {};
  for (const key of keys) {
    if (FORBIDDEN_KEYS.has(key) || !NAME_PATTERN.test(key)) throw new Invalid(`${path}.${key.slice(0, 40)}`, 'name not allowed');
    out[key] = storyValue(src[key], `${path}.${key}`);
  }
  return out;
}

export const globalsMap = (v: unknown, path: string): StoryGlobals => valueMap(v, path, LIMITS.globals);

export function list<T>(v: unknown, path: string, max: number, item: (v: unknown, path: string) => T): T[] {
  return arr(v, path, max).map((entry, i) => item(entry, `${path}[${i}]`));
}

export function thumbnail(v: unknown, path: string): string | null {
  if (v === null || v === undefined) return null;
  return str(v, path, LIMITS.thumbnailChars, THUMBNAIL_PATTERN);
}

/** For callers: a thumbnail that is too big or not a small image is dropped, not an error. */
export function sanitizeThumbnail(v: string | null | undefined): string | null {
  if (typeof v !== 'string') return null;
  return v.length <= LIMITS.thumbnailChars && THUMBNAIL_PATTERN.test(v) ? v : null;
}

function fare(v: unknown, path: string): FareEntry {
  const o = obj(v, path);
  return {
    night: night(o.night, `${path}.night`),
    passenger: str(o.passenger, `${path}.passenger`, 64),
    amount: num(o.amount, `${path}.amount`, -1e9, 1e9),
    note: str(o.note, `${path}.note`, 400),
  };
}

function clue(v: unknown, path: string): ClueEntry {
  const o = obj(v, path);
  return { id: str(o.id, `${path}.id`, 64), night: night(o.night, `${path}.night`), marked: bool(o.marked, `${path}.marked`) };
}

function objectEntry(v: unknown, path: string): ObjectEntry {
  const o = obj(v, path);
  return { id: str(o.id, `${path}.id`, 64), night: night(o.night, `${path}.night`), kept: bool(o.kept, `${path}.kept`) };
}

function nightRecord(v: unknown, path: string): NightRecord {
  const o = obj(v, path);
  return {
    night: night(o.night, `${path}.night`),
    title: str(o.title, `${path}.title`, 120),
    finished: bool(o.finished, `${path}.finished`),
    choices: list(o.choices, `${path}.choices`, LIMITS.choicesPerNight, (c, p) => str(c, p, 120)),
    summary: str(o.summary, `${path}.summary`, 600),
    finishedAt: o.finishedAt === null ? null : time(o.finishedAt, `${path}.finishedAt`),
  };
}

function ledger(v: unknown, path: string): Ledger {
  const o = obj(v, path);
  const nights = list(o.nights, `${path}.nights`, MAX_NIGHT, nightRecord);
  for (let i = 1; i < nights.length; i++) {
    if (nights[i]!.night <= nights[i - 1]!.night) throw new Invalid(`${path}.nights[${i}]`, 'nights out of order');
  }
  return {
    fares: list(o.fares, `${path}.fares`, LIMITS.ledgerEntries, fare),
    clues: list(o.clues, `${path}.clues`, LIMITS.ledgerEntries, clue),
    objects: list(o.objects, `${path}.objects`, LIMITS.ledgerEntries, objectEntry),
    nights,
  };
}

function town(v: unknown, path: string): TownState {
  const o = obj(v, path);
  return {
    lights: num(o.lights, `${path}.lights`, 0, 1),
    fog: num(o.fog, `${path}.fog`, 0, 1),
    water: num(o.water, `${path}.water`, -1, 1),
    marks: valueMap(o.marks, `${path}.marks`, LIMITS.marks),
  };
}

function branch(v: unknown, path: string): BranchInfo {
  const o = obj(v, path);
  return {
    parentId: str(o.parentId, `${path}.parentId`, 48, ID_PATTERN),
    fromNight: night(o.fromNight, `${path}.fromNight`),
    label: str(o.label, `${path}.label`, 200),
    createdAt: time(o.createdAt, `${path}.createdAt`),
  };
}

function saveGame(v: unknown, path: string): SaveGame {
  const o = obj(v, path);
  if (o.version !== SAVE_VERSION) throw new Invalid(`${path}.version`, `expected ${SAVE_VERSION}`);
  const kind = o.kind;
  if (kind !== 'main' && kind !== 'replay') throw new Invalid(`${path}.kind`, 'expected main or replay');
  const branchInfo = o.branch === null ? null : branch(o.branch, `${path}.branch`);
  if ((kind === 'replay') !== (branchInfo !== null)) throw new Invalid(`${path}.branch`, 'does not match kind');
  const resume = obj(o.resume, `${path}.resume`);
  const story = obj(o.story, `${path}.story`);
  return {
    version: SAVE_VERSION,
    id: str(o.id, `${path}.id`, 48, ID_PATTERN),
    slot: slotIndex(o.slot, `${path}.slot`),
    kind,
    branch: branchInfo,
    createdAt: time(o.createdAt, `${path}.createdAt`),
    updatedAt: time(o.updatedAt, `${path}.updatedAt`),
    playtimeMs: num(o.playtimeMs, `${path}.playtimeMs`, 0, 1e12),
    night: night(o.night, `${path}.night`),
    nightTitle: str(o.nightTitle, `${path}.nightTitle`, 120),
    scene: str(o.scene, `${path}.scene`, 32, SCENE_PATTERN),
    resume: {
      inkState: str(resume.inkState, `${path}.resume.inkState`, LIMITS.inkStateChars),
      marker: str(resume.marker, `${path}.resume.marker`, 200),
    },
    story: {
      schema: int(story.schema, `${path}.story.schema`, 0, 1_000_000),
      globals: globalsMap(story.globals, `${path}.story.globals`),
    },
    ledger: ledger(o.ledger, `${path}.ledger`),
    town: town(o.town, `${path}.town`),
    thumbnail: thumbnail(o.thumbnail, `${path}.thumbnail`),
  };
}

/** Runs a validator and turns a failure into a typed, friendly error. */
export function checked<T>(fn: () => T): Result<T> {
  try {
    return ok(fn());
  } catch (e) {
    if (e instanceof Invalid) return fail('invalid', e.message);
    return fail('invalid', 'unexpected shape');
  }
}

/** Checks a current-version save. Returns a fresh copy; the input is not kept or changed. */
export function validateSaveGame(raw: unknown): Result<SaveGame> {
  return checked(() => saveGame(raw, 'save'));
}

/**
 * Checks the outer shape of a bundle. The saves inside are left raw so each
 * can go through migration (they may be older versions).
 */
export function bundleShape(raw: unknown): Result<{ save: unknown; checkpoints: { night: number; save: unknown }[] }[]> {
  return checked(() => {
    const o = obj(raw, 'bundle');
    const lines = arr(o.lines, 'bundle.lines', LIMITS.bundleLines);
    if (lines.length === 0) throw new Invalid('bundle.lines', 'empty');
    return lines.map((line, i) => {
      const l = obj(line, `bundle.lines[${i}]`);
      const cps = arr(l.checkpoints, `bundle.lines[${i}].checkpoints`, MAX_NIGHT);
      return {
        save: l.save,
        checkpoints: cps.map((cp, j) => {
          const c = obj(cp, `bundle.lines[${i}].checkpoints[${j}]`);
          return { night: night(c.night, `bundle.lines[${i}].checkpoints[${j}].night`), save: c.save };
        }),
      };
    });
  });
}

export type { NightCheckpoint, SaveBundle };
