// The SHORT export code: FERRY2-XXXXX-XXXXX-...
//
// A few hundred characters instead of several thousand, so it can be read
// out, typed, or sent in a message. It gets there by carrying no words and no
// opaque engine state:
//
//   * the story variables as a DIFF against the story's defaults. A variable
//     is named by its place in the sorted list of default names; a changed
//     true/false costs no bits beyond that, a changed number a few;
//   * the ledger as row numbers of storyTable.ts (generated from the story),
//     not as text. A line that is not in the table is carried as text;
//   * the picture of the scene (seats, clock, radio...) as small numbers;
//   * no dialogue log, no list of choices made, no thumbnail, no replays.
//
// It continues from the START OF THE CURRENT SCENE (the story's last
// `# save:` point), not from the exact line. The .ferry file and the long
// FERRY1 code still carry everything.
//
// Both ends must agree on the tables. A 24-bit hash of them travels in the
// code; when it does not match, the code is refused with a clear message
// ('code-story') and nothing is guessed.
//
//   bytes
//     0      flags: bit 0 = the body is raw DEFLATE
//     1..    length of the body (LEB128)
//     ..     body: the bit-packed payload described by `write` below
//     last 4 CRC-32 of everything before them
//
// Every code is checked when it is made: it is decoded again and compared
// with what it should say. If the two differ in any way the short form is
// not used and the caller falls back to the long one.
import { PEOPLE, nightTitle as bibleTitle } from '../story/people';
import { crc32 } from './crc';
import { InflateError, deflateRawFixed, inflateRaw } from './deflate';
import type { StoryContract } from './migrate';
import { describe, fail } from './result';
import { CAMS, DAWN_LABELS, LEDGER_ROWS, SHOWN, TITLES } from './storyTable';
import {
  SAVE_VERSION,
  type ClueEntry,
  type FareEntry,
  type NightRecord,
  type ObjectEntry,
  type Result,
  type SaveGame,
  type StoryGlobals,
  type StoryValue,
  type TownState,
} from './types';
import { validateSaveGame } from './validate';

export const SHORT_VERSION = 2;
/** Raise when the layout of the payload changes: old short codes are then refused cleanly. */
const FORMAT_REVISION = 1;
const TRAILER = 4;
const MAX_BODY = 200_000;
const MAX_PAYLOAD = 1_000_000;

// ------------------------------------------------------------------ vocabulary

const KINDS = ['fare', 'clue', 'item', 'drop', 'note'] as const;
const HANDS = ['tari', 'preye'] as const;
const PHASES = ['recap', 'jetty', 'boarding', 'crossing', 'fog', 'shore', 'dawn', 'lastbeat'] as const;
const PLACES = ['old_jetty', 'crossing', 'fog', 'far_shore'] as const;
const RADIOS = ['off', 'on', 'cut', 'static'] as const;
const PERSON_IDS: readonly string[] = PEOPLE.map((p) => p.id);
const MARK_IDS: readonly string[] = ['', 'none', ...PERSON_IDS];
const TITLE_REFS: readonly string[] = ['', ...TITLES];
const CAM_REFS: readonly string[] = ['', ...CAMS];
const DAWN_REFS: readonly string[] = ['', ...DAWN_LABELS];
const TOWN_KEYS = ['shop', 'water', 'radio', 'wedding', 'nengi', 'resort', 'boats', 'school', 'clinic', 'crowd'] as const;
/** Marks of the town summary that are not derived from the story variables. `year`: src/game/year.ts. */
const MARK_NAMES = ['year'] as const;
const SCENE_KEYS = ['cam', 'clock', 'night', 'phase', 'place', 'radio', 'route', 'seats', 'shown', 'town', 'waiting'];

// ------------------------------------------------- the game's resume blob (v1)
// Mirrors `ResumeBlob` of src/game/game.ts, which is what the game keeps in
// `save.resume.inkState`. Only what a short code needs is named here.

/** One thing written in the ledger (LedgerEntry of src/story/types.ts). */
export interface LogEntry {
  night: number;
  kind: string;
  id: string;
  text: string;
  hand: string;
}

interface BlobPoint {
  path: string;
  globals: StoryGlobals;
  scene: unknown;
  ledgerLen: number;
  logLen: number;
  choicesLen: number;
}

interface Blob {
  v: 1;
  night: number;
  hash: string;
  point: BlobPoint | null;
  exact: null;
  patch: Record<string, never>;
  ledger: LogEntry[];
  log: never[];
  facts: { choices: string[]; mark: string; dawn: string };
  finished: { nextNight: number | null; nextTitle: string } | null;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const safeInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && Math.abs(v) <= 2 ** 50 && !Object.is(v, -0);

/** Reads what the game stored, tolerantly. null when it is not a resume blob. */
function readBlob(text: string): { night: number; point: BlobPoint | null; ledger: LogEntry[]; facts: { mark: string; dawn: string }; finished: Blob['finished'] } | null {
  let o: unknown;
  try {
    o = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObj(o) || o['v'] !== 1 || typeof o['night'] !== 'number' || !Array.isArray(o['ledger'])) return null;
  const p = o['point'];
  const point =
    isObj(p) && typeof p['path'] === 'string' && p['path'] !== '' && isObj(p['globals']) && isObj(p['scene']) && typeof p['ledgerLen'] === 'number'
      ? (p as unknown as BlobPoint)
      : null;
  const f = isObj(o['facts']) ? o['facts'] : {};
  const fin = o['finished'];
  const finished =
    isObj(fin) && (fin['nextNight'] === null || typeof fin['nextNight'] === 'number')
      ? { nextNight: fin['nextNight'] as number | null, nextTitle: typeof fin['nextTitle'] === 'string' ? fin['nextTitle'] : '' }
      : null;
  return {
    night: o['night'],
    point,
    ledger: o['ledger'] as LogEntry[],
    facts: { mark: typeof f['mark'] === 'string' ? f['mark'] : '', dawn: typeof f['dawn'] === 'string' ? f['dawn'] : '' },
    finished,
  };
}

function makeBlob(night: number, point: BlobPoint | null, ledger: LogEntry[], facts: { mark: string; dawn: string }, finished: Blob['finished']): Blob {
  return { v: 1, night, hash: '', point, exact: null, patch: {}, ledger, log: [], facts: { choices: [], mark: facts.mark, dawn: facts.dawn }, finished };
}

// ------------------------------------------- what the game derives (replicas)
// These repeat small formulas of src/game/game.ts. They only make codes
// shorter: every use is guarded by "is the real value equal to the derived
// one?", and when it is not the real value travels in full.

function townView(g: StoryGlobals): Record<(typeof TOWN_KEYS)[number], StoryValue> {
  const n = (k: string, d: number): number => (typeof g[k] === 'number' ? (g[k] as number) : d);
  const b = (k: string): boolean => g[k] === true;
  return {
    shop: n('town_shop', 0),
    water: n('town_water', 1),
    radio: n('town_radio', 0),
    wedding: n('town_wedding', 0),
    nengi: n('town_nengi', 0),
    resort: n('town_resort', 0),
    boats: b('town_boats'),
    school: b('town_school'),
    clinic: b('town_clinic'),
    crowd: n('town_crowd', 1),
  };
}

function townState(g: StoryGlobals, night: number): TownState {
  const t = townView(g) as Record<string, number | boolean>;
  const lights = Math.max(0.2, 1 - (t['shop'] === 1 ? 0.12 : 0) - (t['resort'] === 2 ? 0.18 : 0) - Math.max(0, night - 8) * 0.06);
  return {
    lights,
    fog: 0.35,
    water: Math.min(1, Math.max(-1, (((t['water'] as number) - 1) / 6) * 2 - 1)),
    marks: { night, ...t },
  };
}

/**
 * The marks of a town summary beyond the ones the game derives (the story's
 * year, src/game/year.ts, is one). null when the summary is not the derived
 * one at all.
 */
function townExtras(town: TownState, g: StoryGlobals, night: number): [string, StoryValue][] | null {
  const derived = townState(g, night);
  if (!isObj(town) || !isObj(town.marks) || Object.keys(town).length !== 4) return null;
  if (!Object.is(town.lights, derived.lights) || !Object.is(town.fog, derived.fog) || !Object.is(town.water, derived.water)) return null;
  for (const k of Object.keys(derived.marks)) if (!Object.is(town.marks[k], derived.marks[k])) return null;
  return Object.keys(town.marks)
    .filter((k) => !Object.prototype.hasOwnProperty.call(derived.marks, k))
    .sort()
    .map((k) => [k, town.marks[k]!]);
}

function townWith(g: StoryGlobals, night: number, extras: [string, StoryValue][]): TownState {
  const t = townState(g, night);
  for (const [k, v] of extras) t.marks[k] = v;
  return t;
}

const faresOf = (log: readonly LogEntry[]): FareEntry[] =>
  log.filter((e) => e.kind === 'fare').map((e) => ({ night: e.night, passenger: e.id, amount: 0, note: String(e.text).slice(0, 400) }));

const cluesOf = (log: readonly LogEntry[]): { id: string; night: number }[] => log.filter((e) => e.kind === 'clue').map((e) => ({ id: e.id, night: e.night }));

function objectsOf(log: readonly LogEntry[]): { id: string; night: number }[] {
  const first = new Map<string, number>();
  for (const e of log) if (e.kind === 'item' && !first.has(e.id)) first.set(e.id, e.night);
  return [...first].map(([id, night]) => ({ id, night }));
}

const personLabel = (id: string): string => (PEOPLE.find((p) => p.id === id)?.name ?? id).replace(/^The /, 'the ');

/** The one line the game keeps for a finished night. mark: 0 = unmarked, n = PEOPLE[n-1]. dawn: 0 = none, n = DAWN_LABELS[n-1]. */
function summaryOf(mark: number, dawn: number): string {
  const parts = [mark === 0 ? 'Left the page unmarked.' : `Marked ${personLabel(PERSON_IDS[mark - 1]!)}.`];
  if (dawn > 0) {
    const label = DAWN_LABELS[dawn - 1]!;
    parts.push(`Before dawn: ${label.charAt(0).toLowerCase()}${label.slice(1)}.`);
  }
  return parts.join(' ');
}

/** Who the story variables say was marked on a night (`nNN_mark` holds a person's number), in `summaryOf` terms. */
function markInGlobals(g: StoryGlobals, night: number): number {
  const v = g[`n${String(night).padStart(2, '0')}_mark`];
  return typeof v === 'number' ? PEOPLE.findIndex((p) => p.n === v) + 1 : 0;
}

let summaryIndex: Map<string, [number, number]> | null = null;
function findSummary(text: string): [number, number] | null {
  if (!summaryIndex) {
    summaryIndex = new Map();
    for (let m = PERSON_IDS.length; m >= 0; m--) for (let d = DAWN_LABELS.length; d >= 0; d--) summaryIndex.set(summaryOf(m, d), [m, d]);
  }
  return summaryIndex.get(text) ?? null;
}

// --------------------------------------------------------------------- equality

/** Deep equality of JSON-like values; the order of an object's keys does not matter. */
export function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  const aArr = Array.isArray(a);
  if (aArr !== Array.isArray(b)) return false;
  if (aArr) {
    const x = a as unknown[];
    const y = b as unknown[];
    return x.length === y.length && x.every((v, i) => sameValue(v, y[i]));
  }
  const x = a as Obj;
  const y = b as Obj;
  const keys = Object.keys(x).filter((k) => x[k] !== undefined);
  if (keys.length !== Object.keys(y).filter((k) => y[k] !== undefined).length) return false;
  return keys.every((k) => Object.prototype.hasOwnProperty.call(y, k) && sameValue(x[k], y[k]));
}

// -------------------------------------------------------- the state at the save point

/**
 * What a short code says: the save as it was at the START OF THE CURRENT
 * SCENE (the last `# save:` point), with everything a short code does not
 * carry taken out. Importing a short code gives exactly this, with a new id
 * and new dates.
 *
 *   - story variables, ledger and scene: as they were at the save point
 *   - a finished night: as it is (the next night starts from it)
 *   - no dialogue log, no choices lists, no thumbnail, `finishedAt` not kept
 *   - a save whose `resume.inkState` the game did not write (an old save):
 *     the same save with no resume state, which the game opens at the start
 *     of its night
 */
export function atSavePoint(save: SaveGame): SaveGame {
  const nights: NightRecord[] = save.ledger.nights.map((n) => ({ ...n, choices: [] }));
  const base: SaveGame = { ...save, playtimeMs: Math.max(0, Math.round(save.playtimeMs)), thumbnail: null };
  const blob = readBlob(save.resume.inkState);
  if (!blob) return { ...base, resume: { inkState: '', marker: save.resume.marker }, ledger: { ...save.ledger, nights } };

  const full = blob.ledger;
  const point = blob.finished ? null : blob.point;
  const log = point ? full.slice(0, Math.max(0, Math.min(full.length, Math.floor(point.ledgerLen)))) : full;
  const globals = point ? point.globals : save.story.globals;

  // The parts of the save's own ledger and town that the game derives from the log and the variables are wound back with them.
  const fares = sameValue(save.ledger.fares, faresOf(full)) ? faresOf(log) : save.ledger.fares;
  const clueCount = cluesOf(log).length;
  const clues = sameValue(save.ledger.clues.map((c) => ({ id: c.id, night: c.night })), cluesOf(full)) ? save.ledger.clues.slice(0, clueCount) : save.ledger.clues;
  const kept = new Map(save.ledger.objects.map((o) => [o.id, o.kept]));
  const objects = sameValue(save.ledger.objects.map((o) => ({ id: o.id, night: o.night })), objectsOf(full))
    ? objectsOf(log).map((o) => ({ ...o, kept: kept.get(o.id) ?? false }))
    : save.ledger.objects;
  const extras = townExtras(save.town, save.story.globals, save.night);
  const town = extras ? townWith(globals, save.night, extras) : save.town;

  const phase = point && isObj(point.scene) && typeof point.scene['phase'] === 'string' ? point.scene['phase'] : null;
  const canonical = makeBlob(
    save.night,
    point ? { path: point.path, globals, scene: point.scene, ledgerLen: log.length, logLen: 0, choicesLen: 0 } : null,
    log,
    blob.facts,
    blob.finished,
  );
  return {
    ...base,
    scene: phase !== null && /^[a-z][a-z0-9_-]{0,31}$/.test(phase) ? phase : save.scene,
    resume: { inkState: JSON.stringify(canonical), marker: point ? point.path : save.resume.marker },
    story: { schema: save.story.schema, globals },
    ledger: { fares, clues, objects, nights },
    town,
  };
}

/** True when two saves say the same thing as far as a short code goes (ids, slot, dates and picture aside). */
export function sameShortContent(a: SaveGame, b: SaveGame): boolean {
  const blobOf = (s: SaveGame): unknown => {
    if (s.resume.inkState === '') return '';
    try {
      return JSON.parse(s.resume.inkState);
    } catch {
      return s.resume.inkState;
    }
  };
  const nights = (s: SaveGame): unknown => s.ledger.nights.map((n) => ({ night: n.night, title: n.title, finished: n.finished, summary: n.summary, choices: n.choices }));
  return (
    a.playtimeMs === b.playtimeMs &&
    a.night === b.night &&
    a.nightTitle === b.nightTitle &&
    a.scene === b.scene &&
    a.resume.marker === b.resume.marker &&
    a.story.schema === b.story.schema &&
    sameValue(a.story.globals, b.story.globals) &&
    sameValue(blobOf(a), blobOf(b)) &&
    sameValue(a.ledger.fares, b.ledger.fares) &&
    sameValue(a.ledger.clues, b.ledger.clues) &&
    sameValue(a.ledger.objects, b.ledger.objects) &&
    sameValue(nights(a), nights(b)) &&
    sameValue(a.town, b.town)
  );
}

// ------------------------------------------------------------------------ bits

class Unsupported extends Error {}
class Malformed extends Error {}

const IDENT = 'abcdefghijklmnopqrstuvwxyz0123456789_.-: ABCDEFGHIJKLMNOPQRSTUVW';
const IDENT_AT = /* @__PURE__ */ (() => new Map([...IDENT].map((c, i) => [c, i] as const)))();
const utf8 = /* @__PURE__ */ (() => new TextEncoder())();

class BitWriter {
  private readonly out: number[] = [];
  private cur = 0;
  private n = 0;

  bit(b: boolean | number): void {
    this.cur = (this.cur << 1) | (b ? 1 : 0);
    if (++this.n === 8) {
      this.out.push(this.cur);
      this.cur = 0;
      this.n = 0;
    }
  }
  bits(v: number, count: number): void {
    for (let i = count - 1; i >= 0; i--) this.bit((v >>> i) & 1);
  }
  /** A whole number from 0 up: three bits at a time, low first, with a "more" bit. 0 to 7 cost four bits. */
  uvar(v: number): void {
    if (!safeInt(v) || v < 0) throw new Unsupported(`not a count: ${v}`);
    let rest = v;
    do {
      const low = rest % 8;
      rest = Math.floor(rest / 8);
      this.bits(low | (rest > 0 ? 8 : 0), 4);
    } while (rest > 0);
  }
  svar(v: number): void {
    if (!safeInt(v)) throw new Unsupported(`not a whole number: ${v}`);
    this.uvar(v >= 0 ? v * 2 : -v * 2 - 1);
  }
  /** Like `uvar`, but `width` bits at a time (2 to 5) instead of three. */
  uvarW(v: number, width: number): void {
    if (!safeInt(v) || v < 0) throw new Unsupported(`not a count: ${v}`);
    const base = 2 ** width;
    let rest = v;
    do {
      const low = rest % base;
      rest = Math.floor(rest / base);
      this.bits(low | (rest > 0 ? base : 0), width + 1);
    } while (rest > 0);
  }
  f64(v: number): void {
    const b = new Uint8Array(new Float64Array([v]).buffer);
    for (let i = 0; i < 8; i++) this.bits(b[i]!, 8);
  }
  /** Short ids cost six bits a letter; anything else goes as UTF-8. */
  str(s: string): void {
    if (typeof s !== 'string') throw new Unsupported('not text');
    let ident = s.length <= 64;
    for (let i = 0; ident && i < s.length; i++) ident = IDENT_AT.has(s[i]!);
    this.bit(!ident);
    if (ident) {
      this.uvar(s.length);
      for (let i = 0; i < s.length; i++) this.bits(IDENT_AT.get(s[i]!)!, 6);
    } else {
      const b = utf8.encode(s);
      this.uvar(b.length);
      for (let i = 0; i < b.length; i++) this.bits(b[i]!, 8);
    }
  }
  /** A word from a list by its number (0 = not in the list, the word follows). */
  ref(s: string, table: readonly string[]): void {
    const i = typeof s === 'string' ? table.indexOf(s) : -1;
    this.uvar(i + 1);
    if (i < 0) this.str(s);
  }
  json(v: unknown): void {
    this.str(JSON.stringify(v));
  }
  get bitLength(): number {
    return this.out.length * 8 + this.n;
  }
  finish(): Uint8Array {
    const out = this.out.slice();
    if (this.n > 0) out.push(this.cur << (8 - this.n));
    return Uint8Array.from(out);
  }
}

class BitReader {
  private at = 0;
  constructor(private readonly src: Uint8Array) {}

  bit(): number {
    const byte = this.at >>> 3;
    if (byte >= this.src.length) throw new Malformed('ran out of bits');
    const v = (this.src[byte]! >>> (7 - (this.at & 7))) & 1;
    this.at++;
    return v;
  }
  bits(count: number): number {
    let v = 0;
    for (let i = 0; i < count; i++) v = v * 2 + this.bit();
    return v;
  }
  uvar(): number {
    let v = 0;
    let scale = 1;
    for (let i = 0; i < 18; i++) {
      const g = this.bits(4);
      v += (g & 7) * scale;
      if ((g & 8) === 0) return v;
      scale *= 8;
    }
    throw new Malformed('number too long');
  }
  uvarW(width: number): number {
    const base = 2 ** width;
    let v = 0;
    let scale = 1;
    for (let i = 0; i < 27; i++) {
      const g = this.bits(width + 1);
      v += (g % base) * scale;
      if (g < base) return v;
      scale *= base;
      if (scale > 2 ** 52) break;
    }
    throw new Malformed('number too long');
  }
  /** A count of things that each take at least one bit: more than the bits left is nonsense. */
  count(): number {
    const v = this.uvar();
    if (v > this.src.length * 8 - this.at) throw new Malformed('count larger than the code');
    return v;
  }
  svar(): number {
    const u = this.uvar();
    return u % 2 === 0 ? u / 2 : -(u + 1) / 2;
  }
  f64(): number {
    const b = new Uint8Array(8);
    for (let i = 0; i < 8; i++) b[i] = this.bits(8);
    return new Float64Array(b.buffer)[0]!;
  }
  str(): string {
    const raw = this.bit() === 1;
    const len = this.count();
    if (!raw) {
      let s = '';
      for (let i = 0; i < len; i++) s += IDENT[this.bits(6)]!;
      return s;
    }
    const b = new Uint8Array(len);
    for (let i = 0; i < len; i++) b[i] = this.bits(8);
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(b);
    } catch {
      throw new Malformed('bad text');
    }
  }
  ref(table: readonly string[]): string {
    const i = this.uvar();
    if (i === 0) return this.str();
    const s = table[i - 1];
    if (s === undefined) throw new Malformed('no such word');
    return s;
  }
  json(): unknown {
    try {
      return JSON.parse(this.str());
    } catch {
      throw new Malformed('bad JSON');
    }
  }
  /** What is left must be the zero padding of the last byte. */
  end(): void {
    const left = this.src.length * 8 - this.at;
    if (left >= 8) throw new Malformed('extra bytes');
    for (let i = 0; i < left; i++) if (this.bit() !== 0) throw new Malformed('bad padding');
  }
}

// ---------------------------------------------------------------- story table

interface Names {
  names: string[];
  hash: number;
}
const namesCache = /* @__PURE__ */ (() => new WeakMap<StoryGlobals, Names>())();

/** The sorted names of the story's variables, and the 24-bit hash of everything both ends must agree on. */
function namesOf(story: StoryContract): Names {
  const hit = namesCache.get(story.defaults);
  if (hit) return hit;
  const names = Object.keys(story.defaults).sort();
  const text = JSON.stringify([
    FORMAT_REVISION,
    names.map((n) => [n, story.defaults[n]]),
    Array.from({ length: 14 }, (_, n) => bibleTitle(n)),
    LEDGER_ROWS,
    DAWN_LABELS,
    TITLES,
    CAMS,
    SHOWN,
    PERSON_IDS,
    PEOPLE.map((p) => p.name),
    MARK_NAMES,
  ]);
  const b = utf8.encode(text);
  const c = crc32(b);
  const made = { names, hash: ((c >>> 8) ^ (c & 0xff)) & 0xffffff };
  namesCache.set(story.defaults, made);
  return made;
}

/** The 24-bit number that says which story tables a short code was made with. */
export function storyTableHash(story: StoryContract): number {
  return namesOf(story).hash;
}

// ---------------------------------------------------------------------- values

function writeValue(w: BitWriter, v: StoryValue): void {
  if (typeof v === 'boolean') w.bits(v ? 1 : 0, 2);
  else if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw new Unsupported('not a finite number');
    w.bits(2, 2);
    const whole = safeInt(v);
    w.bit(whole);
    if (whole) w.svar(v);
    else w.f64(v);
  } else if (typeof v === 'string') {
    w.bits(3, 2);
    w.str(v);
  } else throw new Unsupported('not a story value');
}

function readValue(r: BitReader): StoryValue {
  const tag = r.bits(2);
  if (tag < 2) return tag === 1;
  if (tag === 3) return r.str();
  if (r.bit() === 1) return r.svar();
  const v = r.f64();
  if (!Number.isFinite(v)) throw new Malformed('not a finite number');
  return v;
}

function writeGlobals(w: BitWriter, g: StoryGlobals, story: StoryContract, names: string[]): void {
  const d = story.defaults;
  const changed: number[] = [];
  names.forEach((name, i) => {
    if (!Object.prototype.hasOwnProperty.call(g, name)) throw new Unsupported(`variable ${name} is missing`);
    if (!Object.is(g[name], d[name])) changed.push(i);
  });
  const regular = (i: number): boolean => {
    const v = g[names[i]!];
    const dv = d[names[i]!];
    return (typeof dv === 'boolean' && typeof v === 'boolean') || (safeInt(dv) && safeInt(v));
  };
  const delta = (i: number): number => (g[names[i]!] as number) - (d[names[i]!] as number);
  const irregular = changed.some((i) => !regular(i));
  const signed = changed.some((i) => regular(i) && typeof d[names[i]!] === 'number' && delta(i) < 0);
  // Which variables changed: a list of gaps when few did, one bit each when many did.
  const list = new BitWriter();
  list.uvar(changed.length);
  changed.forEach((i, k) => list.uvar(i - (k === 0 ? -1 : changed[k - 1]!) - 1));
  const asList = list.bitLength <= names.length;
  // How wide a step the changed numbers are written in: whichever of 2 to 5 bits makes this code shortest.
  const code = (i: number): number => (signed ? (delta(i) >= 0 ? delta(i) * 2 : -delta(i) * 2 - 1) : delta(i));
  const numbers = changed.filter((i) => regular(i) && typeof d[names[i]!] === 'number').map(code);
  let width = 3;
  let best = Infinity;
  for (let k = 2; k <= 5; k++) {
    const trial = new BitWriter();
    for (const v of numbers) trial.uvarW(v, k);
    if (trial.bitLength < best) {
      best = trial.bitLength;
      width = k;
    }
  }
  w.bit(irregular);
  w.bit(signed);
  w.bits(width - 2, 2);
  w.bit(asList);
  if (asList) {
    w.uvar(changed.length);
    changed.forEach((i, k) => w.uvar(i - (k === 0 ? -1 : changed[k - 1]!) - 1));
  } else {
    let k = 0;
    for (let i = 0; i < names.length; i++) {
      const on = changed[k] === i;
      w.bit(on);
      if (on) k++;
    }
  }
  for (const i of changed) {
    const ok = regular(i);
    if (irregular) w.bit(!ok);
    if (!ok) writeValue(w, g[names[i]!]!);
    else if (typeof d[names[i]!] === 'number') w.uvarW(code(i), width);
  }
  const known = new Set(names);
  const extras = Object.keys(g)
    .filter((n) => !known.has(n))
    .sort();
  w.uvar(extras.length);
  for (const name of extras) {
    w.str(name);
    writeValue(w, g[name]!);
  }
}

function readGlobals(r: BitReader, story: StoryContract, names: string[]): StoryGlobals {
  const d = story.defaults;
  const g: StoryGlobals = { ...d };
  const irregular = r.bit() === 1;
  const signed = r.bit() === 1;
  const width = r.bits(2) + 2;
  const changed: number[] = [];
  if (r.bit() === 1) {
    const n = r.count();
    let prev = -1;
    for (let k = 0; k < n; k++) {
      prev += r.uvar() + 1;
      if (prev >= names.length) throw new Malformed('no such variable');
      changed.push(prev);
    }
  } else {
    for (let i = 0; i < names.length; i++) if (r.bit() === 1) changed.push(i);
  }
  for (const i of changed) {
    const name = names[i]!;
    const dv = d[name];
    if (irregular && r.bit() === 1) g[name] = readValue(r);
    else if (typeof dv === 'boolean') g[name] = !dv;
    else if (typeof dv === 'number') {
      const u = r.uvarW(width);
      g[name] = dv + (!signed ? u : u % 2 === 0 ? u / 2 : -(u + 1) / 2);
    }
    else throw new Malformed('a value is missing');
  }
  const extras = r.count();
  for (let k = 0; k < extras; k++) {
    const name = r.str();
    if (name === '__proto__') throw new Malformed('bad name');
    g[name] = readValue(r);
  }
  return g;
}

// --------------------------------------------------------------------- ledger

const rowKey = (kind: number, id: string, hand: number, text: string): string => `${kind}|${hand}|${id}|${text}`;
let rowIndex: Map<string, number[]> | null = null;
function rowsFor(key: string): number[] | undefined {
  if (!rowIndex) {
    rowIndex = new Map();
    LEDGER_ROWS.forEach((r, i) => {
      const k = rowKey(r[0], r[1], r[2], r[3]);
      const hit = rowIndex!.get(k);
      if (hit) hit.push(i);
      else rowIndex!.set(k, [i]);
    });
  }
  return rowIndex.get(key);
}

function writeLog(w: BitWriter, log: readonly LogEntry[]): { literal: number } {
  // Runs of entries of the same night.
  const groups: LogEntry[][] = [];
  for (const e of log) {
    if (!isObj(e) || Object.keys(e).length !== 5) throw new Unsupported('ledger entry of another shape');
    const last = groups[groups.length - 1];
    if (last && last[0]!.night === e.night) last.push(e);
    else groups.push([e]);
  }
  let literal = 0;
  let night = 0;
  let expect = 0;
  w.uvar(groups.length);
  for (const group of groups) {
    w.svar(group[0]!.night - night);
    night = group[0]!.night;
    w.uvar(group.length - 1);
    for (const e of group) {
      const kind = (KINDS as readonly string[]).indexOf(e.kind);
      const hand = (HANDS as readonly string[]).indexOf(e.hand);
      if (kind < 0 || hand < 0 || typeof e.id !== 'string' || typeof e.text !== 'string') throw new Unsupported('ledger entry of another kind');
      const rows = rowsFor(rowKey(kind, e.id, hand, e.text));
      if (rows) {
        // The row nearest to where the last one was: usually the very next.
        let row = rows[0]!;
        for (const c of rows) if (Math.abs(c - expect) < Math.abs(row - expect)) row = c;
        // 1 = the very next row, 2 = one row skipped, ...; 0 = something else follows.
        if (row >= expect) w.uvar(row - expect + 1);
        else {
          w.uvar(0);
          w.bit(0);
          w.uvar(expect - row - 1);
        }
        expect = row + 1;
      } else {
        literal++;
        w.uvar(0);
        w.bit(1);
        w.bits(kind, 3);
        w.bit(hand);
        w.str(e.id);
        w.str(e.text);
      }
    }
  }
  return { literal };
}

function readLog(r: BitReader): LogEntry[] {
  const out: LogEntry[] = [];
  let night = 0;
  let expect = 0;
  const groups = r.count();
  for (let gi = 0; gi < groups; gi++) {
    night += r.svar();
    const n = r.count() + 1;
    for (let k = 0; k < n; k++) {
      const step = r.uvar();
      if (step > 0 || r.bit() === 0) {
        const at = step > 0 ? expect + step - 1 : expect - 1 - r.uvar();
        const row = LEDGER_ROWS[at];
        if (!row) throw new Malformed('no such ledger line');
        out.push({ night, text: row[3], hand: HANDS[row[2]]!, kind: KINDS[row[0]]!, id: row[1] });
        expect = at + 1;
      } else {
        const kind = KINDS[r.bits(3)];
        if (!kind) throw new Malformed('no such kind');
        const hand = HANDS[r.bit()]!;
        const id = r.str();
        out.push({ night, text: r.str(), hand, kind, id });
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------- scene

/** The picture at the save point (SceneState of src/game/ports.ts), as small numbers when it has the usual shape. */
function writeScene(w: BitWriter, scene: unknown, night: number, globals: StoryGlobals): void {
  const s = scene as Obj;
  const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
  const usual =
    isObj(scene) &&
    sameValue(Object.keys(s).sort(), SCENE_KEYS) &&
    s['night'] === night &&
    typeof s['phase'] === 'string' &&
    safeInt(s['route']) &&
    (s['route'] as number) >= 0 &&
    (s['clock'] === '' || (typeof s['clock'] === 'string' && /^\d{4}$/.test(s['clock']))) &&
    typeof s['place'] === 'string' &&
    typeof s['cam'] === 'string' &&
    typeof s['radio'] === 'string' &&
    Array.isArray(s['seats']) &&
    (s['seats'] as unknown[]).every((x) => x === null || typeof x === 'string') &&
    strings(s['waiting']) &&
    strings(s['shown']);
  w.bit(usual);
  if (!usual) {
    w.json(scene);
    return;
  }
  w.ref(s['phase'] as string, PHASES);
  w.uvar(s['route'] as number);
  w.uvar(s['clock'] === '' ? 0 : Number(s['clock']) + 1);
  w.ref(s['place'] as string, PLACES);
  w.ref(s['cam'] as string, CAM_REFS);
  w.ref(s['radio'] as string, RADIOS);
  const seats = s['seats'] as (string | null)[];
  w.uvar(seats.length);
  for (const who of seats) {
    w.bit(who !== null);
    if (who !== null) w.ref(who, PERSON_IDS);
  }
  const waiting = s['waiting'] as string[];
  w.uvar(waiting.length);
  for (const who of waiting) w.ref(who, PERSON_IDS);
  const shown = s['shown'] as string[];
  w.uvar(shown.length);
  for (const thing of shown) w.ref(thing, SHOWN);
  const derived = sameValue(s['town'], townView(globals));
  w.bit(derived);
  if (!derived) w.json(s['town']);
}

function readScene(r: BitReader, night: number, globals: StoryGlobals): unknown {
  if (r.bit() === 0) return r.json();
  const phase = r.ref(PHASES);
  const route = r.uvar();
  const clockN = r.uvar();
  if (clockN > 10_000) throw new Malformed('no such time');
  const clock = clockN === 0 ? '' : String(clockN - 1).padStart(4, '0');
  const place = r.ref(PLACES);
  const cam = r.ref(CAM_REFS);
  const radio = r.ref(RADIOS);
  const seats: (string | null)[] = [];
  for (let i = r.count(); i > 0; i--) seats.push(r.bit() === 1 ? r.ref(PERSON_IDS) : null);
  const waiting: string[] = [];
  for (let i = r.count(); i > 0; i--) waiting.push(r.ref(PERSON_IDS));
  const shown: string[] = [];
  for (let i = r.count(); i > 0; i--) shown.push(r.ref(SHOWN));
  const town = r.bit() === 1 ? townView(globals) : r.json();
  return { night, phase, route, clock, place, cam, radio, seats, waiting, shown, town };
}

// -------------------------------------------------------------------- payload

const RESUME_NONE = 0;
const RESUME_FRESH = 1;
const RESUME_POINT = 2;
const RESUME_FINISHED = 3;

function write(target: SaveGame, story: StoryContract): { bytes: Uint8Array; literal: number } {
  const { names, hash } = namesOf(story);
  const w = new BitWriter();
  w.uvar(target.story.schema);
  w.bits(hash, 24);
  w.uvar(target.night);
  w.uvar(target.playtimeMs);
  const usualTitle = target.nightTitle === bibleTitle(target.night);
  w.bit(usualTitle);
  if (!usualTitle) w.ref(target.nightTitle, TITLE_REFS);
  w.ref(target.scene, PHASES);
  const globals = target.story.globals;
  writeGlobals(w, globals, story, names);

  const blob = target.resume.inkState === '' ? null : (JSON.parse(target.resume.inkState) as Blob);
  const log = blob ? blob.ledger : [];
  let literal = 0;
  const marker = target.resume.marker;
  if (!blob) {
    w.bits(RESUME_NONE, 2);
    w.str(marker);
  } else {
    const kind = blob.finished ? RESUME_FINISHED : blob.point ? RESUME_POINT : RESUME_FRESH;
    w.bits(kind, 2);
    literal = writeLog(w, log).literal;
    w.ref(blob.facts.mark, MARK_IDS);
    w.ref(blob.facts.dawn, DAWN_REFS);
    if (blob.point) {
      if (marker !== blob.point.path || !sameValue(blob.point.globals, globals)) throw new Unsupported('save point does not match the save');
      w.ref(blob.point.path, PHASES);
      writeScene(w, blob.point.scene, target.night, globals);
    } else {
      // '' at the start of a night, 'night-end' after it; anything else is spelled out.
      const usual = marker === (blob.finished ? 'night-end' : '');
      w.bit(usual);
      if (!usual) w.str(marker);
    }
    if (blob.finished) {
      if (blob.finished.nextNight === 0) throw new Unsupported('night 0');
      w.uvar(blob.finished.nextNight === null ? 0 : blob.finished.nextNight);
      w.ref(blob.finished.nextTitle, TITLE_REFS);
    }
  }

  // The save's own ledger pages. With a log they are almost always what the log says.
  const L = target.ledger;
  const faresDerived = blob !== null && sameValue(L.fares, faresOf(log));
  w.bit(faresDerived);
  if (!faresDerived) w.json(L.fares);
  const cluesDerived = blob !== null && sameValue(L.clues.map((c) => ({ id: c.id, night: c.night })), cluesOf(log));
  w.bit(cluesDerived);
  if (cluesDerived) {
    const marked = L.clues.map((c, i) => (c.marked ? i : -1)).filter((i) => i >= 0);
    w.uvar(marked.length);
    marked.forEach((i, k) => w.uvar(i - (k === 0 ? -1 : marked[k - 1]!) - 1));
  } else w.json(L.clues);
  const objectsDerived = blob !== null && sameValue(L.objects.map((o) => ({ id: o.id, night: o.night })), objectsOf(log));
  w.bit(objectsDerived);
  if (objectsDerived) for (const o of L.objects) w.bit(o.kept);
  else w.json(L.objects);

  w.uvar(L.nights.length);
  let prevNight = 0;
  let prevDawn = 0;
  for (const n of L.nights) {
    const next = n.night === prevNight + 1;
    w.bit(next);
    if (!next) w.uvar(n.night - prevNight - 1);
    prevNight = n.night;
    const usualTitle = n.title === bibleTitle(n.night);
    w.bit(usualTitle);
    if (!usualTitle) w.ref(n.title, TITLE_REFS);
    w.bit(n.finished);
    const found = n.summary === '' ? null : findSummary(n.summary);
    w.bits(n.summary === '' ? 0 : found ? 1 : 2, 2);
    if (found) {
      // The dawn choices are listed night by night, so the next one is a short step from the last.
      // Who was marked is nearly always what the night's own variable says.
      const asVariable = found[0] === markInGlobals(globals, n.night);
      w.bit(asVariable);
      if (!asVariable) w.uvar(found[0]);
      w.bit(found[1] > 0);
      if (found[1] > 0) {
        w.svar(found[1] - prevDawn);
        prevDawn = found[1];
      }
    } else if (n.summary !== '') w.str(n.summary);
  }

  const extras = townExtras(target.town, globals, target.night);
  w.bit(extras !== null);
  if (extras) {
    w.uvar(extras.length);
    for (const [name, value] of extras) {
      w.ref(name, MARK_NAMES);
      // A year is a small step from 2000; anything else is written in full.
      const year = name === 'year' && safeInt(value);
      w.bit(year);
      if (year) w.svar((value as number) - 2000);
      else writeValue(w, value);
    }
  } else w.json(target.town);
  return { bytes: w.finish(), literal };
}

function read(payload: Uint8Array, story: StoryContract, now: number): Result<SaveGame> {
  const { names, hash } = namesOf(story);
  const r = new BitReader(payload);
  const schema = r.uvar();
  const theirs = r.bits(24);
  if (schema > story.schema) return fail('story-too-new', `story schema ${schema}, this game has ${story.schema}`);
  if (theirs !== hash) return fail('code-story', `story table ${theirs.toString(16)}, this game has ${hash.toString(16)}`);
  const night = r.uvar();
  const playtimeMs = r.uvar();
  const nightTitle = r.bit() === 1 ? bibleTitle(night) : r.ref(TITLE_REFS);
  const scene = r.ref(PHASES);
  const globals = readGlobals(r, story, names);

  const kind = r.bits(2);
  let inkState = '';
  let marker: string;
  let log: LogEntry[] = [];
  if (kind === RESUME_NONE) marker = r.str();
  else {
    log = readLog(r);
    const facts = { mark: r.ref(MARK_IDS), dawn: r.ref(DAWN_REFS) };
    let point: BlobPoint | null = null;
    if (kind === RESUME_POINT) {
      const path = r.ref(PHASES);
      point = { path, globals, scene: readScene(r, night, globals), ledgerLen: log.length, logLen: 0, choicesLen: 0 };
      marker = path;
    } else {
      const usual = kind === RESUME_FINISHED ? 'night-end' : '';
      marker = r.bit() === 1 ? usual : r.str();
    }
    let finished: Blob['finished'] = null;
    if (kind === RESUME_FINISHED) {
      const next = r.uvar();
      finished = { nextNight: next === 0 ? null : next, nextTitle: r.ref(TITLE_REFS) };
    }
    inkState = JSON.stringify(makeBlob(night, point, log, facts, finished));
  }

  const hasLog = kind !== RESUME_NONE;
  const derived = (): boolean => {
    const yes = r.bit() === 1;
    if (yes && !hasLog) throw new Malformed('nothing to derive from');
    return yes;
  };
  const fares = derived() ? faresOf(log) : (r.json() as FareEntry[]);
  let clues: ClueEntry[];
  if (derived()) {
    clues = cluesOf(log).map((c) => ({ ...c, marked: false }));
    let prev = -1;
    for (let k = r.count(); k > 0; k--) {
      prev += r.uvar() + 1;
      const c = clues[prev];
      if (!c) throw new Malformed('no such clue');
      c.marked = true;
    }
  } else clues = r.json() as ClueEntry[];
  const objects: ObjectEntry[] = derived() ? objectsOf(log).map((o) => ({ ...o, kept: r.bit() === 1 })) : (r.json() as ObjectEntry[]);

  const nights: NightRecord[] = [];
  let prevNight = 0;
  let prevDawn = 0;
  for (let k = r.count(); k > 0; k--) {
    prevNight += r.bit() === 1 ? 1 : r.uvar() + 1;
    const title = r.bit() === 1 ? bibleTitle(prevNight) : r.ref(TITLE_REFS);
    const finished = r.bit() === 1;
    const mode = r.bits(2);
    let summary = '';
    if (mode === 1) {
      const mark = r.bit() === 1 ? markInGlobals(globals, prevNight) : r.uvar();
      let dawn = 0;
      if (r.bit() === 1) {
        prevDawn += r.svar();
        dawn = prevDawn;
      }
      if (mark > PERSON_IDS.length || dawn < 0 || dawn > DAWN_LABELS.length) throw new Malformed('no such summary');
      summary = summaryOf(mark, dawn);
    } else if (mode === 2) summary = r.str();
    else if (mode === 3) throw new Malformed('no such summary');
    nights.push({ night: prevNight, title, finished, choices: [], summary, finishedAt: finished ? now : null });
  }
  let town: TownState;
  if (r.bit() === 1) {
    const extras: [string, StoryValue][] = [];
    for (let k = r.count(); k > 0; k--) {
      const name = r.ref(MARK_NAMES);
      if (name === '__proto__') throw new Malformed('bad name');
      extras.push([name, r.bit() === 1 ? 2000 + r.svar() : readValue(r)]);
    }
    town = townWith(globals, night, extras);
  } else town = r.json() as TownState;
  r.end();

  // Everything read is checked like any other imported save before it is used.
  return validateSaveGame({
    version: SAVE_VERSION,
    id: 'm-shortcode',
    slot: 0,
    kind: 'main',
    branch: null,
    createdAt: now,
    updatedAt: now,
    playtimeMs,
    night,
    nightTitle,
    scene,
    resume: { inkState, marker },
    story: { schema, globals },
    ledger: { fares, clues, objects, nights },
    town,
    thumbnail: null,
  });
}

// ------------------------------------------------------------------ container

function leb(n: number): number[] {
  const out: number[] = [];
  let v = n;
  do {
    out.push((v & 0x7f) | (v > 0x7f ? 0x80 : 0));
    v >>>= 7;
  } while (v > 0);
  return out;
}

/** Reads a LEB128 number at `at`. null when it is cut off. */
function unleb(bytes: Uint8Array, at: number): { value: number; next: number } | null {
  let value = 0;
  for (let i = 0; i < 4; i++) {
    const b = bytes[at + i];
    if (b === undefined) return null;
    value += (b & 0x7f) * 2 ** (7 * i);
    if ((b & 0x80) === 0) return { value, next: at + i + 1 };
  }
  return { value: Infinity, next: at + 4 };
}

function u32(bytes: Uint8Array, at: number): number {
  return ((bytes[at]! << 24) | (bytes[at + 1]! << 16) | (bytes[at + 2]! << 8) | bytes[at + 3]!) >>> 0;
}

/** How many bytes a short code should have, going by its own length field. Infinity when even that is cut off. */
export function shortExpectedLength(bytes: Uint8Array): number {
  const len = bytes.length >= 1 ? unleb(bytes, 1) : null;
  return len ? len.next + len.value + TRAILER : Infinity;
}

export interface ShortEncoded {
  bytes: Uint8Array;
  /** What the code says: `atSavePoint(save)`. */
  target: SaveGame;
  /** Ledger lines that were not in the story table and travel as text. */
  literalLines: number;
}

/**
 * Packs a save into the bytes of a short code. null when the save cannot be
 * said exactly in the short form (the caller then uses the long form).
 */
export function encodeShortBytes(save: SaveGame, story: StoryContract): ShortEncoded | null {
  try {
    const target = atSavePoint(save);
    const { bytes: payload, literal } = write(target, story);
    const packed = deflateRawFixed(payload);
    const deflated = packed.length + leb(payload.length).length < payload.length;
    const body = deflated ? Uint8Array.from([...leb(payload.length), ...packed]) : payload;
    if (body.length > MAX_BODY) return null;
    const head = [deflated ? 1 : 0, ...leb(body.length)];
    const bytes = new Uint8Array(head.length + body.length + TRAILER);
    bytes.set(head, 0);
    bytes.set(body, head.length);
    const c = crc32(bytes, 0, bytes.length - TRAILER);
    bytes.set([c >>> 24, (c >>> 16) & 0xff, (c >>> 8) & 0xff, c & 0xff], bytes.length - TRAILER);
    // Proof before use: the code must read back as exactly what it should say.
    const back = decodeShortBytes(bytes, story, target.updatedAt);
    if (!back.ok || !sameShortContent(back.value, target)) return null;
    return { bytes, target, literalLines: literal };
  } catch {
    return null;
  }
}

/** Unpacks and fully checks the bytes of a short code. Never throws. */
export function decodeShortBytes(bytes: Uint8Array, story: StoryContract | null | undefined, now: number = Date.now()): Result<SaveGame> {
  try {
    if (bytes.length < 1) return fail('code-truncated', 'nothing after FERRY2');
    const len = unleb(bytes, 1);
    if (!len) return fail('code-truncated', 'shorter than its header');
    if (len.value > MAX_BODY) return fail('code-checksum', 'length field out of range');
    const total = len.next + len.value + TRAILER;
    if (bytes.length < total) return fail('code-truncated', `have ${bytes.length} of ${total} bytes`);
    if (bytes.length > total) return fail('code-checksum', 'extra bytes after the end');
    if (crc32(bytes, 0, total - TRAILER) !== u32(bytes, total - TRAILER)) return fail('code-checksum', 'checksum does not match');
    if ((bytes[0]! & ~1) !== 0) return fail('code-version', 'unknown flags');
    const body = bytes.subarray(len.next, total - TRAILER);
    let payload = body;
    if (bytes[0]! & 1) {
      const rawLen = unleb(body, 0);
      if (!rawLen || rawLen.value > MAX_PAYLOAD) return fail('corrupt', 'bad length');
      try {
        payload = inflateRaw(body.subarray(rawLen.next), rawLen.value);
      } catch (e) {
        if (e instanceof InflateError) return fail(e.reason === 'too-large' ? 'too-large' : 'corrupt', e.message);
        return fail('corrupt', describe(e));
      }
      if (payload.length !== rawLen.value) return fail('corrupt', 'length does not match');
    }
    if (!story) return fail('code-story', 'this game has no story table to read a short code with');
    try {
      return read(payload, story, Math.max(0, Math.floor(now)));
    } catch (e) {
      return fail(e instanceof Malformed ? 'corrupt' : 'invalid', describe(e));
    }
  } catch (e) {
    return fail('corrupt', describe(e));
  }
}
