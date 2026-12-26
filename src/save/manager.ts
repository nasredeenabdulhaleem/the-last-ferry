// The save manager: slots, autosave, checkpoints, replay branches, export
// and import. Everything here returns a Result; nothing throws.
//
// How a line (the main story of a slot, or a replay) is stored:
//
//   last-ferry:slot<N>:line:<id>:a     one copy of the save
//   last-ferry:slot<N>:line:<id>:b     the other copy
//   last-ferry:slot<N>:line:<id>:ptr   "a" or "b": which copy is current
//   last-ferry:slot<N>:cp:<id>:<night> the state at the start of a night
//
// A write goes to the copy that is NOT current, is read back, and only then
// is the pointer moved. So there is always one earlier good copy, and a write
// that is cut off half way never loses the line. Each copy is a record:
//
//   LF1 <sequence> <crc32 hex> <length>\n<JSON of the SaveGame>
import { NAMESPACE, SafeStorage, openDeviceStorage, type StorageStatus } from './backend';
import {
  decodeSaveCode,
  decodeSaveFile,
  encodeSaveCode,
  encodeSaveFile,
  FILE_EXTENSION,
  type EncodeOptions,
  type FerryFile,
} from './code';
import { crc32Text } from './crc';
import { applyStoryContract, detectVersion, migrateToCurrent, type StoryContract } from './migrate';
import { describe, fail, ok, saveError } from './result';
import { SettingsStore } from './settings';
import type { Settings } from './settings';
import { SAVE_TEXT } from './strings';
import {
  LIMITS,
  SAVE_VERSION,
  SLOTS,
  SLOT_COUNT,
  type NightCheckpoint,
  type NightRecord,
  type Result,
  type SaveBundle,
  type SaveError,
  type SaveGame,
  type SaveMeta,
  type SlotIndex,
  type StoryGlobals,
  type TownState,
} from './types';
import { ID_PATTERN, sanitizeThumbnail, validateSaveGame } from './validate';

type Copy = 'a' | 'b';

export interface LoadedGame {
  /** The save, upgraded to the current version, with story defaults filled in. */
  save: SaveGame;
  /** true when the newest copy was damaged and the one before it was used. */
  recovered: boolean;
  /** The older save version this was upgraded from, or null. */
  migratedFrom: number | null;
  /**
   * true when the save was written by an older `story_schema`. The ink state
   * may not load into the current story; if `story.state.LoadJson` fails,
   * restart the scene from `save.story.globals`.
   */
  storyChanged: boolean;
}

export interface SlotSummary {
  slot: SlotIndex;
  /** 'unreadable': something is stored but the main story cannot be opened (see `error`). */
  state: 'empty' | 'ready' | 'unreadable';
  main: SaveMeta | null;
  /** The line played most recently (the main story or a replay): what Continue opens. */
  latest: SaveMeta | null;
  branches: SaveMeta[];
  error: SaveError | null;
}

export interface ReplayableNight {
  night: number;
  title: string;
  summary: string;
  finishedAt: number | null;
}

export interface NewGameInit {
  /** `story.state.toJson()` at the very start. */
  inkState: string;
  nightTitle: string;
  night?: number;
  scene?: string;
  marker?: string;
  /** Defaults to the story contract's defaults. */
  globals?: StoryGlobals;
  town?: TownState;
  thumbnail?: string | null;
}

interface DocumentLike {
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
  visibilityState?: string;
}
interface WindowLike {
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
}

export interface SaveManagerOptions {
  /** Defaults to the browser's localStorage, checked once, with a memory fallback. */
  storage?: SafeStorage;
  /** The ink story's `story_schema` and the default of every global variable. */
  story?: StoryContract;
  now?: () => number;
  /** Returns a fresh random id part (lower-case letters and digits). */
  randomId?: () => string;
  /** How long autosave waits for things to settle. Default 600 ms. */
  autosaveDelayMs?: number;
  /** The longest autosave may be put off while changes keep coming. Default 2000 ms. */
  autosaveMaxWaitMs?: number;
  timers?: { set(fn: () => void, ms: number): unknown; clear(handle: unknown): void };
  /**
   * Where to listen for the page being hidden or closed, to write at once.
   * Defaults to the real document and window; pass null to listen to nothing.
   */
  lifecycle?: { document?: DocumentLike; window?: WindowLike } | null;
  /** Called when a background autosave fails. */
  onAutosaveError?: (error: SaveError) => void;
  /** Starting values for settings (for example reduced motion from the system). */
  settingsBase?: Settings;
  /** Passed to the export encoder. */
  encode?: EncodeOptions;
}

const DEFAULT_TOWN: TownState = { lights: 1, fog: 0, water: 0, marks: {} };

function encodeRecord(seq: number, data: string): string {
  return `LF1 ${seq} ${crc32Text(data).toString(16).padStart(8, '0')} ${data.length}\n${data}`;
}

function decodeRecord(text: string): { seq: number; data: string } | null {
  const nl = text.indexOf('\n');
  if (nl < 0 || nl > 64) return null;
  const head = /^LF1 (\d{1,15}) ([0-9a-f]{8}) (\d{1,9})$/.exec(text.slice(0, nl));
  if (!head) return null;
  const data = text.slice(nl + 1);
  if (data.length !== Number(head[3])) return null;
  if (crc32Text(data).toString(16).padStart(8, '0') !== head[2]) return null;
  return { seq: Number(head[1]), data };
}

function defaultRandomId(): string {
  const bytes = new Uint8Array(9);
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => unknown } }).crypto;
  if (c && typeof c.getRandomValues === 'function') c.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  let out = '';
  for (const b of bytes) out += (b % 36).toString(36);
  return out;
}

function isSlot(slot: unknown): slot is SlotIndex {
  return typeof slot === 'number' && Number.isInteger(slot) && slot >= 0 && slot < SLOT_COUNT;
}

function clone(save: SaveGame): SaveGame {
  return JSON.parse(JSON.stringify(save)) as SaveGame;
}

/** The light summary of a save, for lists. */
export function metaOf(save: SaveGame): SaveMeta {
  return {
    id: save.id,
    slot: save.slot,
    kind: save.kind,
    label: save.branch ? save.branch.label : '',
    parentId: save.branch ? save.branch.parentId : null,
    night: save.night,
    nightTitle: save.nightTitle,
    scene: save.scene,
    playtimeMs: save.playtimeMs,
    createdAt: save.createdAt,
    updatedAt: save.updatedAt,
    town: { ...save.town, marks: { ...save.town.marks } },
    thumbnail: save.thumbnail,
    finishedNights: save.ledger.nights.filter((n) => n.finished).map((n) => n.night),
  };
}

/** Returns a copy of the save with a ledger record for its current night. */
export function withNightRecord(save: SaveGame): SaveGame {
  if (save.ledger.nights.some((n) => n.night === save.night)) return save;
  const record: NightRecord = { night: save.night, title: save.nightTitle, finished: false, choices: [], summary: '', finishedAt: null };
  const nights = [...save.ledger.nights, record].sort((x, y) => x.night - y.night);
  return { ...save, ledger: { ...save.ledger, nights } };
}

/** Returns a copy of the save with its current night marked finished. A night already finished keeps its time. */
export function withNightFinished(save: SaveGame, finishedAt: number, summary?: string): SaveGame {
  const base = withNightRecord(save);
  const nights = base.ledger.nights.map((n) =>
    n.night === base.night
      ? { ...n, finished: true, finishedAt: n.finishedAt ?? finishedAt, summary: summary ?? n.summary, title: n.title || base.nightTitle }
      : n,
  );
  return { ...base, ledger: { ...base.ledger, nights } };
}

type CopyRead =
  | { state: 'missing' }
  | { state: 'bad'; error: SaveError }
  | { state: 'ok'; seq: number; save: SaveGame; from: number };

type LineRead = { ok: true; save: SaveGame; recovered: boolean; migratedFrom: number | null } | { ok: false; error: SaveError };

const LINE_KEY = /^slot([0-9]):(line|cp):([a-z0-9-]+):([a-z0-9]+)$/;

export class SaveManager {
  readonly storage: SafeStorage;
  readonly settings: SettingsStore;
  private readonly story: StoryContract | null;
  private readonly now: () => number;
  private readonly randomId: () => string;
  private readonly delayMs: number;
  private readonly maxWaitMs: number;
  private readonly timers: { set(fn: () => void, ms: number): unknown; clear(handle: unknown): void };
  private readonly onAutosaveError: ((error: SaveError) => void) | null;
  private readonly encodeOptions: EncodeOptions;

  private readonly pending = new Map<string, SaveGame>();
  private pendingSince: number | null = null;
  private timer: unknown = null;
  private readonly lineState = new Map<string, { seq: number; copy: Copy | null }>();
  private readonly detach: (() => void)[] = [];
  private lastError: SaveError | null = null;

  constructor(options: SaveManagerOptions = {}) {
    this.storage = options.storage ?? openDeviceStorage();
    this.settings = new SettingsStore(this.storage, options.settingsBase);
    this.story = options.story ?? null;
    this.now = options.now ?? (() => Date.now());
    this.randomId = options.randomId ?? defaultRandomId;
    this.delayMs = options.autosaveDelayMs ?? 600;
    this.maxWaitMs = options.autosaveMaxWaitMs ?? 2000;
    this.timers = options.timers ?? {
      set: (fn, ms) => setTimeout(fn, ms),
      clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
    };
    this.onAutosaveError = options.onAutosaveError ?? null;
    this.encodeOptions = options.encode ?? {};
    this.attach(options.lifecycle);
  }

  // ---------------------------------------------------------------- status

  /** Whether saves reach the device. Check `takeStorageWarning()` to warn the player once. */
  get storageStatus(): StorageStatus {
    return this.storage.status;
  }

  /** The warning text the first time there is a storage problem; null after that and when all is well. */
  takeStorageWarning(): string | null {
    return this.storage.takeWarning();
  }

  onStorageStatusChange(listener: (status: StorageStatus) => void): () => void {
    return this.storage.onStatusChange(listener);
  }

  /** The error from the most recent background autosave, if it failed. */
  get lastAutosaveError(): SaveError | null {
    return this.lastError;
  }

  // -------------------------------------------------------------- lifecycle

  private attach(lifecycle: SaveManagerOptions['lifecycle']): void {
    if (lifecycle === null) return;
    const g = globalThis as { document?: DocumentLike; window?: WindowLike };
    const doc = lifecycle?.document ?? (lifecycle ? undefined : g.document);
    const win = lifecycle?.window ?? (lifecycle ? undefined : g.window);
    try {
      if (doc && typeof doc.addEventListener === 'function') {
        const onVisibility = (): void => {
          if (doc.visibilityState === undefined || doc.visibilityState === 'hidden') this.flush();
        };
        doc.addEventListener('visibilitychange', onVisibility);
        this.detach.push(() => doc.removeEventListener('visibilitychange', onVisibility));
      }
      if (win && typeof win.addEventListener === 'function') {
        const onHide = (): void => {
          this.flush();
        };
        win.addEventListener('pagehide', onHide);
        this.detach.push(() => win.removeEventListener('pagehide', onHide));
      }
    } catch {
      // No page to listen to; autosave still runs on its timer.
    }
  }

  /** Writes anything waiting and stops listening to the page. */
  dispose(): void {
    this.flush();
    for (const d of this.detach.splice(0)) {
      try {
        d();
      } catch {
        // nothing to do
      }
    }
  }

  // ------------------------------------------------------------------- keys

  private key(slot: SlotIndex, kind: 'line' | 'cp', id: string, part: string): string {
    return `${NAMESPACE}slot${slot}:${kind}:${id}:${part}`;
  }

  /** Everything stored, by slot and line id. */
  private scan(): Map<string, { slot: SlotIndex; keys: string[] }> {
    const lines = new Map<string, { slot: SlotIndex; keys: string[] }>();
    for (const full of this.storage.keys()) {
      const m = LINE_KEY.exec(full.slice(NAMESPACE.length));
      if (!m) continue;
      const slot = Number(m[1]);
      const id = m[3]!;
      if (!isSlot(slot) || !ID_PATTERN.test(id)) continue;
      const entry = lines.get(id) ?? { slot, keys: [] };
      if (entry.slot !== slot) continue;
      entry.keys.push(full);
      lines.set(id, entry);
    }
    return lines;
  }

  private slotOf(id: string): SlotIndex | null {
    if (typeof id !== 'string' || !ID_PATTERN.test(id)) return null;
    for (const slot of SLOTS) {
      for (const part of ['ptr', 'a', 'b']) {
        if (this.storage.get(this.key(slot, 'line', id, part)) !== null) return slot;
      }
    }
    return null;
  }

  // ---------------------------------------------------------- reading lines

  private parseStored(text: string | null, slot: SlotIndex, id: string): CopyRead {
    if (text === null) return { state: 'missing' };
    const record = decodeRecord(text);
    if (!record) return { state: 'bad', error: saveError('corrupt', 'record header or checksum') };
    let raw: unknown;
    try {
      raw = JSON.parse(record.data);
    } catch (e) {
      return { state: 'bad', error: saveError('corrupt', describe(e)) };
    }
    const from = detectVersion(raw) ?? SAVE_VERSION;
    const migrated = migrateToCurrent(raw);
    if (!migrated.ok) return { state: 'bad', error: migrated.error };
    let save = migrated.value;
    if (from < SAVE_VERSION) {
      // Older versions had other id rules; where it is stored says what it is.
      save = { ...save, id, slot };
    } else if (save.id !== id || save.slot !== slot) {
      return { state: 'bad', error: saveError('invalid', 'save does not match where it is stored') };
    }
    return { state: 'ok', seq: record.seq, save, from };
  }

  private readLine(slot: SlotIndex, id: string): LineRead {
    const read = (copy: Copy): CopyRead => this.parseStored(this.storage.get(this.key(slot, 'line', id, copy)), slot, id);
    const refuse = (r: CopyRead): SaveError | null =>
      r.state === 'bad' && (r.error.code === 'too-new' || r.error.code === 'story-too-new') ? r.error : null;
    const done = (r: CopyRead & { state: 'ok' }, copy: Copy, recovered: boolean): LineRead => {
      this.lineState.set(id, { seq: r.seq, copy });
      return { ok: true, save: r.save, recovered, migratedFrom: r.from < SAVE_VERSION ? r.from : null };
    };

    const ptr = this.storage.get(this.key(slot, 'line', id, 'ptr'));
    if (ptr === 'a' || ptr === 'b') {
      const other: Copy = ptr === 'a' ? 'b' : 'a';
      const first = read(ptr);
      if (first.state === 'ok') return done(first, ptr, false);
      // A save from a newer game is never passed over in favour of an older copy.
      const newer = refuse(first);
      if (newer) return { ok: false, error: newer };
      const second = read(other);
      if (second.state === 'ok') return done(second, other, true);
      if (first.state === 'missing' && second.state === 'missing') return { ok: false, error: saveError('not-found') };
      return { ok: false, error: refuse(second) ?? (first.state === 'bad' ? first.error : second.state === 'bad' ? second.error : saveError('corrupt')) };
    }

    // No pointer (the very first write was cut off, or the pointer was lost): take the newest good copy.
    const a = read('a');
    const b = read('b');
    const newer = refuse(a) ?? refuse(b);
    if (newer) return { ok: false, error: newer };
    if (a.state === 'missing' && b.state === 'missing') return { ok: false, error: saveError('not-found') };
    const damaged = a.state === 'bad' || b.state === 'bad' || ptr !== null;
    if (a.state === 'ok' && (b.state !== 'ok' || a.seq >= b.seq)) return done(a, 'a', damaged);
    if (b.state === 'ok') return done(b, 'b', damaged);
    return { ok: false, error: a.state === 'bad' ? a.error : b.state === 'bad' ? b.error : saveError('corrupt') };
  }

  private readCheckpoint(slot: SlotIndex, id: string, night: number): Result<SaveGame> {
    const r = this.parseStored(this.storage.get(this.key(slot, 'cp', id, String(night))), slot, id);
    if (r.state === 'missing') return fail('not-found');
    if (r.state === 'bad') return { ok: false, error: r.error };
    if (r.save.night !== night) return fail('invalid', 'checkpoint does not match its night');
    return ok(r.save);
  }

  private checkpointNights(slot: SlotIndex, id: string): number[] {
    const prefix = this.key(slot, 'cp', id, '');
    const nights: number[] = [];
    for (const k of this.storage.keys()) {
      if (!k.startsWith(prefix)) continue;
      const n = Number(k.slice(prefix.length));
      if (Number.isInteger(n) && n >= 1) nights.push(n);
    }
    return nights.sort((x, y) => x - y);
  }

  // ---------------------------------------------------------- writing lines

  /** Checks a save the way an import is checked, so nothing unreadable is ever stored. */
  private prepare(save: SaveGame): Result<{ save: SaveGame; data: string }> {
    let candidate: unknown;
    try {
      candidate = { ...save, thumbnail: sanitizeThumbnail(save.thumbnail) };
    } catch (e) {
      return fail('invalid', describe(e));
    }
    const valid = validateSaveGame(candidate);
    if (!valid.ok) return valid;
    const s = valid.value;
    if (s.id[0] !== (s.kind === 'main' ? 'm' : 'r') || s.id[1] !== '-') return fail('invalid', 'id does not match kind');
    let data: string;
    try {
      data = JSON.stringify(s);
    } catch (e) {
      return fail('invalid', describe(e));
    }
    if (data.length > LIMITS.recordChars) return fail('too-large', `${data.length} characters`);
    return ok({ save: s, data });
  }

  private writeLine(input: SaveGame): Result<SaveGame> {
    const prepared = this.prepare(input);
    if (!prepared.ok) return prepared;
    const { save, data } = prepared.value;
    let state = this.lineState.get(save.id);
    if (!state) {
      const existing = this.readLine(save.slot, save.id);
      if (!existing.ok && (existing.error.code === 'too-new' || existing.error.code === 'story-too-new')) {
        return { ok: false, error: existing.error };
      }
      state = this.lineState.get(save.id) ?? { seq: 0, copy: null };
    }
    const target: Copy = state.copy === 'a' ? 'b' : 'a';
    const record = encodeRecord(state.seq + 1, data);
    const key = this.key(save.slot, 'line', save.id, target);
    this.storage.set(key, record);
    if (this.storage.get(key) !== record) return fail('write-failed', 'read back differs');
    this.storage.set(this.key(save.slot, 'line', save.id, 'ptr'), target);
    this.lineState.set(save.id, { seq: state.seq + 1, copy: target });
    return ok(save);
  }

  private writeCheckpoint(input: SaveGame): Result<void> {
    const prepared = this.prepare(input);
    if (!prepared.ok) return prepared;
    const { save, data } = prepared.value;
    const key = this.key(save.slot, 'cp', save.id, String(save.night));
    const record = encodeRecord(1, data);
    this.storage.set(key, record);
    if (this.storage.get(key) !== record) return fail('write-failed', 'read back differs');
    return ok(undefined);
  }

  private removeLine(slot: SlotIndex, id: string): void {
    this.pending.delete(id);
    this.lineState.delete(id);
    const linePrefix = this.key(slot, 'line', id, '');
    const cpPrefix = this.key(slot, 'cp', id, '');
    for (const k of this.storage.keys()) {
      if (k.startsWith(linePrefix) || k.startsWith(cpPrefix)) this.storage.remove(k);
    }
  }

  // --------------------------------------------------------------- autosave

  /**
   * Call after every choice and at every scene change with the whole current
   * save. Costs almost nothing: the write happens a moment later, at once if
   * the page is hidden or closed, and never later than `autosaveMaxWaitMs`.
   * Pass a fresh object each time (do not change it afterwards).
   */
  autosave(save: SaveGame): void {
    const now = this.now();
    this.pending.set(save.id, { ...save, updatedAt: now });
    if (this.pendingSince === null) this.pendingSince = now;
    if (this.timer !== null) this.timers.clear(this.timer);
    const wait = Math.max(0, Math.min(this.delayMs, this.pendingSince + this.maxWaitMs - now));
    this.timer = this.timers.set(() => {
      this.timer = null;
      this.flush();
    }, wait);
  }

  /** true while an autosave is waiting to be written. */
  get hasPendingSave(): boolean {
    return this.pending.size > 0;
  }

  /** Writes everything that is waiting, now. Safe to call at any time. */
  flush(): Result<void> {
    if (this.timer !== null) {
      this.timers.clear(this.timer);
      this.timer = null;
    }
    this.pendingSince = null;
    let first: SaveError | null = null;
    const waiting = [...this.pending.values()];
    this.pending.clear();
    for (const save of waiting) {
      let result: Result<SaveGame>;
      try {
        result = this.writeLine(save);
      } catch (e) {
        result = fail('write-failed', describe(e));
      }
      if (!result.ok) first ??= result.error;
    }
    if (waiting.length > 0) this.lastError = first;
    if (first) {
      try {
        this.onAutosaveError?.(first);
      } catch {
        // the game's error handler must not break saving
      }
      return { ok: false, error: first };
    }
    return ok(undefined);
  }

  /** Writes this save at once. Returns the save as stored (with `updatedAt` set). */
  saveNow(save: SaveGame): Result<SaveGame> {
    return this.guard(() => {
      this.pending.delete(save.id);
      return this.writeLine({ ...save, updatedAt: this.now() });
    });
  }

  private guard<T>(fn: () => Result<T>): Result<T> {
    try {
      return fn();
    } catch (e) {
      return fail('write-failed', describe(e));
    }
  }

  // ------------------------------------------------------------ slots, load

  /** Starts a new story in a slot and stores it. Refuses a slot in use unless `overwrite`. */
  newGame(slot: SlotIndex, init: NewGameInit, options: { overwrite?: boolean } = {}): Result<SaveGame> {
    return this.guard(() => {
      if (!isSlot(slot)) return fail('bad-slot');
      const old = [...this.scan()].filter(([, v]) => v.slot === slot).map(([id]) => id);
      if (old.length > 0 && !options.overwrite) return fail('slot-occupied');
      const now = this.now();
      const save: SaveGame = {
        version: SAVE_VERSION,
        id: `m-${this.randomId()}`,
        slot,
        kind: 'main',
        branch: null,
        createdAt: now,
        updatedAt: now,
        playtimeMs: 0,
        night: init.night ?? 1,
        nightTitle: init.nightTitle,
        scene: init.scene ?? 'recap',
        resume: { inkState: init.inkState, marker: init.marker ?? '' },
        story: { schema: this.story?.schema ?? 1, globals: { ...(this.story?.defaults ?? {}), ...(init.globals ?? {}) } },
        ledger: { fares: [], clues: [], objects: [], nights: [] },
        town: init.town ?? { ...DEFAULT_TOWN, marks: {} },
        thumbnail: init.thumbnail ?? null,
      };
      const begun = this.beginNight(save);
      if (!begun.ok) {
        this.removeLine(slot, save.id);
        return begun;
      }
      for (const id of old) this.removeLine(slot, id);
      return begun;
    });
  }

  /** The three slots, for the start screen and the load menu. Never fails. */
  listSlots(): SlotSummary[] {
    this.flush();
    const lines = this.safeScan();
    return SLOTS.map((slot) => {
      const metas: SaveMeta[] = [];
      let error: SaveError | null = null;
      let any = false;
      for (const [id, entry] of lines) {
        if (entry.slot !== slot) continue;
        any = true;
        const r = this.safeRead(slot, id);
        if (r.ok) metas.push(metaOf(r.save));
        else if (id.startsWith('m-') || error === null) error = r.error;
      }
      const main = metas.find((m) => m.kind === 'main') ?? null;
      const branches = metas.filter((m) => m.kind === 'replay').sort((x, y) => y.updatedAt - x.updatedAt);
      const latest = metas.reduce<SaveMeta | null>((best, m) => (best === null || m.updatedAt > best.updatedAt ? m : best), null);
      if (!any) return { slot, state: 'empty', main: null, latest: null, branches: [], error: null };
      if (!main) return { slot, state: 'unreadable', main: null, latest, branches, error: error ?? saveError('corrupt', 'main line missing') };
      return { slot, state: 'ready', main, latest, branches, error: null };
    });
  }

  /** What "Continue" should open: the line played most recently, on any slot. null when there is none. */
  getContinue(): SaveMeta | null {
    let best: SaveMeta | null = null;
    for (const s of this.listSlots()) {
      if (s.latest && (best === null || s.latest.updatedAt > best.updatedAt)) best = s.latest;
    }
    return best;
  }

  private safeScan(): Map<string, { slot: SlotIndex; keys: string[] }> {
    try {
      return this.scan();
    } catch {
      return new Map();
    }
  }

  private safeRead(slot: SlotIndex, id: string): LineRead {
    try {
      return this.readLine(slot, id);
    } catch (e) {
      return { ok: false, error: saveError('corrupt', describe(e)) };
    }
  }

  /** Loads a line by its id (from `listSlots`, `getContinue` or `listBranches`). */
  load(id: string): Result<LoadedGame> {
    return this.guard(() => {
      this.flush();
      const slot = this.slotOf(id);
      if (slot === null) return fail('not-found');
      const r = this.readLine(slot, id);
      if (!r.ok) return r;
      let save = r.save;
      let storyChanged = false;
      if (this.story) {
        const fitted = applyStoryContract(save, this.story);
        if (!fitted.ok) return fitted;
        save = fitted.value;
        storyChanged = save.story.schema < this.story.schema;
      }
      return ok({ save, recovered: r.recovered, migratedFrom: r.migratedFrom, storyChanged });
    });
  }

  /** Removes a slot's story, its checkpoints and all its replays. */
  deleteSlot(slot: SlotIndex): Result<void> {
    return this.guard(() => {
      if (!isSlot(slot)) return fail('bad-slot');
      for (const [id, entry] of this.scan()) if (entry.slot === slot) this.removeLine(slot, id);
      // Sweep anything else left under the slot (for example a checkpoint whose line is gone).
      const prefix = `${NAMESPACE}slot${slot}:`;
      for (const k of this.storage.keys()) if (k.startsWith(prefix)) this.storage.remove(k);
      return ok(undefined);
    });
  }

  // ------------------------------------------------------ nights and replay

  /**
   * Call when a night begins (at its first scene). Stores the save and keeps
   * a checkpoint of this moment so the night can be replayed once finished.
   * Calling it again for the same night keeps the first checkpoint.
   */
  beginNight(save: SaveGame): Result<SaveGame> {
    return this.guard(() => {
      this.pending.delete(save.id);
      const stored = this.writeLine({ ...withNightRecord(save), updatedAt: this.now() });
      if (!stored.ok) return stored;
      const s = stored.value;
      if (this.storage.get(this.key(s.slot, 'cp', s.id, String(s.night))) === null) {
        const cp = this.writeCheckpoint(s);
        if (!cp.ok) return cp;
      }
      return stored;
    });
  }

  /** Call when a night ends. Marks it finished in the ledger and stores the save. */
  finishNight(save: SaveGame, summary?: string): Result<SaveGame> {
    return this.guard(() => {
      const now = this.now();
      this.pending.delete(save.id);
      return this.writeLine({ ...withNightFinished(save, now, summary), updatedAt: now });
    });
  }

  /** The finished nights of a line that can be replayed, in order. */
  listReplayableNights(lineId: string): ReplayableNight[] {
    try {
      this.flush();
      const slot = this.slotOf(lineId);
      if (slot === null) return [];
      const r = this.readLine(slot, lineId);
      if (!r.ok) return [];
      const have = new Set(this.checkpointNights(slot, lineId));
      return r.save.ledger.nights
        .filter((n) => n.finished && have.has(n.night))
        .map((n) => ({ night: n.night, title: n.title, summary: n.summary, finishedAt: n.finishedAt }));
    } catch {
      return [];
    }
  }

  /**
   * Starts a replay of a finished night: a new, separate line that begins at
   * the start of that night. The line it comes from is only read, never
   * written. `fromLineId` defaults to the slot's main story.
   */
  startReplay(slot: SlotIndex, night: number, options: { fromLineId?: string } = {}): Result<SaveGame> {
    return this.guard(() => {
      if (!isSlot(slot)) return fail('bad-slot');
      this.flush();
      const lines = [...this.scan()].filter(([, v]) => v.slot === slot).map(([id]) => id);
      const sourceId = options.fromLineId ?? lines.find((id) => id.startsWith('m-'));
      if (sourceId === undefined || !lines.includes(sourceId)) return fail('not-found');
      const source = this.readLine(slot, sourceId);
      if (!source.ok) return source;
      const record = source.save.ledger.nights.find((n) => n.night === night);
      if (!record || !record.finished) return fail('night-not-replayable', 'night not finished');
      const cp = this.readCheckpoint(slot, sourceId, night);
      if (!cp.ok) return fail('night-not-replayable', cp.error.detail ?? cp.error.code);
      if (lines.filter((id) => id.startsWith('r-')).length >= LIMITS.branchesPerSlot) return fail('too-many-branches');
      const now = this.now();
      const title = record.title || cp.value.nightTitle;
      const replay: SaveGame = {
        ...clone(cp.value),
        id: `r-${this.randomId()}`,
        slot,
        kind: 'replay',
        branch: { parentId: sourceId, fromNight: night, label: SAVE_TEXT.replayLabel(night, title), createdAt: now },
        createdAt: now,
        updatedAt: now,
      };
      const stored = this.writeLine(replay);
      if (!stored.ok) return stored;
      const kept = this.writeCheckpoint(stored.value);
      if (!kept.ok) {
        this.removeLine(slot, replay.id);
        return kept;
      }
      return stored;
    });
  }

  /** The replays of a slot, newest first. */
  listBranches(slot: SlotIndex): SaveMeta[] {
    return this.listSlots()[slot]?.branches ?? [];
  }

  /** Deletes one replay. The main story can only go with `deleteSlot`. */
  deleteBranch(id: string): Result<void> {
    return this.guard(() => {
      const slot = this.slotOf(id);
      if (slot === null) return fail('not-found');
      if (!id.startsWith('r-')) return fail('not-a-branch');
      this.removeLine(slot, id);
      return ok(undefined);
    });
  }

  // ------------------------------------------------------ export and import

  private bundleOfSlot(slot: SlotIndex): Result<SaveBundle> {
    const out: SaveBundle = { lines: [] };
    for (const [id, entry] of this.scan()) {
      if (entry.slot !== slot) continue;
      const r = this.readLine(slot, id);
      if (!r.ok) {
        if (id.startsWith('m-')) return r;
        continue; // a damaged replay does not stop the rest from being exported
      }
      const checkpoints: NightCheckpoint[] = [];
      for (const night of this.checkpointNights(slot, id)) {
        const cp = this.readCheckpoint(slot, id, night);
        if (cp.ok) checkpoints.push({ night, save: cp.value });
      }
      if (r.save.kind === 'main') out.lines.unshift({ save: r.save, checkpoints });
      else out.lines.push({ save: r.save, checkpoints });
    }
    if (out.lines.length === 0 || out.lines[0]!.save.kind !== 'main') return fail('not-found');
    return ok(out);
  }

  /**
   * The code for one line, to type or paste on another device. Works when
   * device storage is blocked too.
   *
   * By default it is the SHORT code (FERRY2, a few hundred characters): the
   * story variables, the ledger and the scene as they were at the start of
   * the current scene, which is where the other device continues from. It has
   * no picture, no replays and no dialogue log; the .ferry file has those.
   * `{ format: 'full' }` gives the long code (FERRY1, thousands of characters,
   * the exact line). The long code is also what comes out when the manager
   * was made without the story's defaults.
   */
  async exportCode(lineId: string, options: { format?: 'short' | 'full' } = {}): Promise<Result<string>> {
    try {
      this.flush();
      const slot = this.slotOf(lineId);
      if (slot === null) return fail('not-found');
      const r = this.readLine(slot, lineId);
      if (!r.ok) return r;
      return ok(await encodeSaveCode(r.save, { ...this.encodeOptions, story: this.story, ...(options.format ? { format: options.format } : {}) }));
    } catch (e) {
      return fail('write-failed', describe(e));
    }
  }

  /** A .ferry file of a whole slot: the main story, its checkpoints and its replays. */
  async exportFile(slot: SlotIndex): Promise<Result<FerryFile>> {
    try {
      if (!isSlot(slot)) return fail('bad-slot');
      this.flush();
      const bundle = this.bundleOfSlot(slot);
      if (!bundle.ok) return bundle;
      const main = bundle.value.lines[0]!.save;
      return ok(await encodeSaveFile(bundle.value, `last-ferry-save${slot + 1}-night${main.night}${FILE_EXTENSION}`, this.encodeOptions));
    } catch (e) {
      return fail('write-failed', describe(e));
    }
  }

  /** Reads a pasted code and puts it in a slot. */
  importCode(text: unknown, slot: SlotIndex, options: { overwrite?: boolean } = {}): Result<SaveGame> {
    return this.guard(() => {
      const bundle = decodeSaveCode(text, this.story, this.now());
      if (!bundle.ok) return bundle;
      return this.importBundle(bundle.value, slot, options);
    });
  }

  /** Reads a .ferry file and puts it in a slot. */
  async importFile(file: unknown, slot: SlotIndex, options: { overwrite?: boolean } = {}): Promise<Result<SaveGame>> {
    try {
      const bundle = await decodeSaveFile(file, this.story, this.now());
      if (!bundle.ok) return bundle;
      return this.importBundle(bundle.value, slot, options);
    } catch (e) {
      return fail('file-unreadable', describe(e));
    }
  }

  /** Upgrades one raw save object of any known version and puts it in a slot. */
  importRaw(raw: unknown, slot: SlotIndex, options: { overwrite?: boolean } = {}): Result<SaveGame> {
    return this.guard(() => {
      const save = migrateToCurrent(raw);
      if (!save.ok) return save;
      return this.importBundle({ lines: [{ save: save.value, checkpoints: [] }] }, slot, options);
    });
  }

  /**
   * Puts a checked bundle in a slot. Every line gets a new id, so importing
   * can never collide with, or overwrite, a line already on this device. What
   * was in the slot is removed only after the new story is safely stored.
   * Returns the main story of the slot.
   */
  importBundle(bundle: SaveBundle, slot: SlotIndex, options: { overwrite?: boolean } = {}): Result<SaveGame> {
    return this.guard(() => {
      if (!isSlot(slot)) return fail('bad-slot');
      this.flush();
      const old = [...this.scan()].filter(([, v]) => v.slot === slot).map(([id]) => id);
      if (old.length > 0 && !options.overwrite) return fail('slot-occupied');
      if (!bundle || !Array.isArray(bundle.lines) || bundle.lines.length === 0) return fail('invalid', 'empty bundle');
      if (bundle.lines.length > LIMITS.bundleLines) return fail('invalid', 'too many lines');
      if (this.story) {
        for (const line of bundle.lines) {
          if (line.save.story.schema > this.story.schema) return fail('story-too-new');
        }
      }
      const mains = bundle.lines.filter((l) => l.save.kind === 'main');
      if (mains.length > 1) return fail('invalid', 'more than one main story');
      // A lone replay (a code made from a replay) becomes the main story of its new slot.
      const mainLine = mains[0] ?? bundle.lines.reduce((best, l) => (l.save.updatedAt > best.save.updatedAt ? l : best));
      const ids = new Map<string, string>();
      for (const line of bundle.lines) ids.set(line.save.id, `${line === mainLine ? 'm' : 'r'}-${this.randomId()}`);
      const mainId = ids.get(mainLine.save.id)!;

      const written: string[] = [];
      const undo = <T>(r: Result<T>): Result<T> => {
        for (const id of written) this.removeLine(slot, id);
        return r;
      };
      let main: SaveGame | null = null;
      for (const line of bundle.lines) {
        const id = ids.get(line.save.id)!;
        const isMain = line === mainLine;
        const branch =
          isMain || !line.save.branch ? null : { ...line.save.branch, parentId: ids.get(line.save.branch.parentId) ?? mainId };
        const place = (s: SaveGame): SaveGame => ({ ...s, id, slot, kind: isMain ? 'main' : 'replay', branch });
        written.push(id);
        const stored = this.writeLine(place(line.save));
        if (!stored.ok) return undo(stored);
        if (isMain) main = stored.value;
        for (const cp of line.checkpoints) {
          const kept = this.writeCheckpoint(place(cp.save));
          if (!kept.ok) return undo(kept);
        }
      }
      for (const id of old) this.removeLine(slot, id);
      return main ? ok(main) : undo(fail('invalid', 'no main story'));
    });
  }
}

export function createSaveManager(options: SaveManagerOptions = {}): SaveManager {
  return new SaveManager(options);
}
