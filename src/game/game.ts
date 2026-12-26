/**
 * The night flow. One `Game` follows the ink story line by line and turns its
 * tags into calls on the world, the sound and the screen (story/README.md is
 * the contract). The story is one continuous flow, so the "state machine" is
 * mostly the story's own `# phase:` tags; this class adds the waiting: a line
 * stays until a tap or a timer, a set of choices stays until one is taken.
 *
 * It owns no DOM. The screen listens to `game.events` and calls the command
 * methods (`advance`, `choose`, `setHold`...). Tests do the same.
 */
import type { SaveGame, Settings, SlotIndex, TownState } from '../save';
import {
  NightRunner,
  SMOOTH,
  parseLine,
  nightTitle as bibleTitle,
  personIdOf,
  personName,
  PEOPLE,
  TOTAL_NIGHTS,
  EPILOGUE,
  type ChoiceSetKind,
  type DoAction,
  type LedgerEntry,
  type NightLoader,
  type Phase,
  type Ride,
  type StoryChoice,
  type StoryGlobals,
  type StoryLine,
  type StoryValue,
} from '../story';
import { Emitter } from './emitter';
import {
  ACTION_TIMEOUT_MS,
  realScheduler,
  type AudioPort,
  type SavePort,
  type SceneState,
  type Scheduler,
  type TownView,
  type WorldPort,
} from './ports';
import { RideTracker } from './ride';
import { TIMING, hasCues, speechMs, wordCount } from './timing';

// ------------------------------------------------------------------ types

export type Screen = 'menu' | 'loading' | 'playing' | 'nextcard';

export interface ChoiceSetView {
  kind: ChoiceSetKind;
  choices: StoryChoice[];
  /** In timed mode a set of replies runs out to the silence choice after this long. null: it waits. */
  timeoutMs: number | null;
}

export interface LogEntry {
  night: number;
  kind: 'speech' | 'lost' | 'dir' | 'ledger' | 'sound' | 'title' | 'choice';
  speaker: string;
  text: string;
}

export interface LinePresentation {
  line: StoryLine;
  /** 'tap': waits for the player. 'timed': moves on after `durationMs`. */
  mode: 'tap' | 'timed';
  durationMs: number;
}

export interface NextCard {
  /** The night just finished. */
  night: number;
  title: string;
  /** null after the last night. */
  nextNight: number | null;
  nextTitle: string;
  /** False when the next night is not written yet. */
  available: boolean;
}

export interface ExamineResult {
  /** What is seen (DIR lines), in order. */
  seen: string[];
  /** What Tari wrote beside it (LEDGER lines), whether or not it was already in the ledger. */
  written: LedgerEntry[];
  /** How many of those lines are new in the ledger. */
  added: number;
  /** `# cam:` shots asked for, e.g. `note_year`: the viewer may move to them. */
  cams: string[];
}

export interface GameEvents {
  screen: { screen: Screen };
  night: { night: number; title: string; resumed: boolean };
  phase: { phase: Phase };
  clock: { clock: string };
  line: LinePresentation;
  lineDone: { line: StoryLine };
  choices: ChoiceSetView;
  choicesDone: { picked: StoryChoice; byTimeout: boolean };
  ledgerWrite: { entry: LedgerEntry };
  ledgerRequest: { open: boolean };
  caption: { text: string; durationMs: number };
  card: { night: number; title: string; durationMs: number };
  cardDone: Record<string, never>;
  nightEnd: NextCard;
  holds: { held: boolean; paused: boolean };
  settings: { settings: Settings };
  saved: Record<string, never>;
  /** A `# save:<path>` line has been reached and stored. */
  savePoint: { path: string };
  notice: { text: string; kind: 'info' | 'warn' };
  log: { entry: LogEntry };
  seats: { seats: (string | null)[] };
  ride: { ride: Ride };
}

interface Marks {
  ledgerLen: number;
  logLen: number;
  choicesLen: number;
}
interface SavePoint extends Marks {
  path: string;
  globals: StoryGlobals;
  scene: SceneState;
}
interface ExactPoint extends Marks {
  ink: string;
  scene: SceneState;
}
interface NightFacts {
  choices: string[];
  mark: string;
  dawn: string;
}

/** What goes into `save.resume.inkState` (the save system stores it untouched). */
export interface ResumeBlob {
  v: 1;
  night: number;
  /** Fingerprint of the compiled night the exact point belongs to. */
  hash: string;
  point: SavePoint | null;
  exact: ExactPoint | null;
  /** Variables changed by examining a ledger object since `exact` was taken. */
  patch: StoryGlobals;
  ledger: LedgerEntry[];
  log: LogEntry[];
  facts: NightFacts;
  finished: { nextNight: number | null; nextTitle: string } | null;
}

export interface GameDeps {
  world: WorldPort;
  audio: AudioPort;
  saves: SavePort;
  loader: NightLoader;
  scheduler?: Scheduler;
  /**
   * 'exact' (default): a load returns to the very line, if the night's file
   * has not changed since. 'savepoint': always resume at the last `# save:`,
   * exactly as story/README.md describes (this is also the fallback).
   */
  resumeMode?: 'exact' | 'savepoint';
  /** Multiplies every timer. 1 normal; 0.05 for a quick run in dev. */
  timeScale?: number;
  /** Show stage directions in words from the start (the described mode). */
  describe?: boolean;
}

type WaitResult = { how: 'time' } | { how: 'skip' } | { how: 'pick'; index: number; timeout?: boolean } | { how: 'cancel' };

interface Pending {
  resolve(result: WaitResult): void;
  choice: boolean;
  skippable: boolean;
  /** Unheld ms that must pass before a skip is accepted. */
  acceptAt: number;
  /** ms left on the timer; null = no timer. */
  remaining: number | null;
  timer: unknown;
  startedAt: number;
  elapsed: number;
  onTime: WaitResult;
}

const LOG_MAX = 240;
const LOG_SAVED = 80;
const PERSON_IDS = new Set(PEOPLE.map((p) => p.id));

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export function emptyTown(): TownView {
  return { shop: 0, water: 1, radio: 0, wedding: 0, nengi: 0, resort: 0, boats: false, school: false, clinic: false, crowd: 1 };
}

export function townFromGlobals(g: Readonly<StoryGlobals>): TownView {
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

/** The save system's small summary of the town, for the start screen's picture. */
export function townStateOf(town: TownView, night: number): TownState {
  const lights = Math.max(0.2, 1 - (town.shop === 1 ? 0.12 : 0) - (town.resort === 2 ? 0.18 : 0) - Math.max(0, night - 8) * 0.06);
  return {
    lights,
    fog: 0.35,
    water: Math.min(1, Math.max(-1, ((town.water - 1) / 6) * 2 - 1)),
    marks: {
      night,
      shop: town.shop,
      water: town.water,
      radio: town.radio,
      wedding: town.wedding,
      nengi: town.nengi,
      resort: town.resort,
      boats: town.boats,
      school: town.school,
      clinic: town.clinic,
      crowd: town.crowd,
    },
  };
}

function freshScene(night: number, town: TownView): SceneState {
  return { night, phase: 'recap', route: 0, clock: '', place: 'old_jetty', cam: '', radio: 'off', seats: [null, null, null], waiting: [], shown: [], town };
}

export function parseResumeBlob(text: string): ResumeBlob | null {
  try {
    const o = JSON.parse(text) as Partial<ResumeBlob> | null;
    if (!o || typeof o !== 'object' || o.v !== 1 || typeof o.night !== 'number') return null;
    return {
      v: 1,
      night: o.night,
      hash: typeof o.hash === 'string' ? o.hash : '',
      point: o.point ?? null,
      exact: o.exact ?? null,
      patch: o.patch ?? {},
      ledger: Array.isArray(o.ledger) ? o.ledger : [],
      log: Array.isArray(o.log) ? o.log : [],
      facts: o.facts ?? { choices: [], mark: '', dawn: '' },
      finished: o.finished ?? null,
    };
  } catch {
    return null;
  }
}

export function freshBlob(night: number, ledger: LedgerEntry[] = []): ResumeBlob {
  return { v: 1, night, hash: '', point: null, exact: null, patch: {}, ledger, log: [], facts: { choices: [], mark: '', dawn: '' }, finished: null };
}

// ------------------------------------------------------------------ the game

/** After `enterFog`: how deep in the bank (0..1) the boat must be before the fog's lines begin, how long to wait for that at most, and how often to ask. */
const FOG_HOLD_DEPTH = 0.5;
const FOG_HOLD_MS = 14_000;
const FOG_POLL_MS = 200;

export class Game {
  readonly events = new Emitter<GameEvents>();
  private readonly world: WorldPort;
  private readonly audio: AudioPort;
  private readonly saves: SavePort;
  private readonly loader: NightLoader;
  private readonly clock: Scheduler;
  private readonly resumeMode: 'exact' | 'savepoint';
  timeScale: number;
  /** Described mode: stage directions are shown in words. */
  describe: boolean;

  private _screen: Screen = 'menu';
  private runner: NightRunner | null = null;
  private nightHash = '';
  private save: SaveGame | null = null;
  private run = 0;
  private pending: Pending | null = null;
  private readonly holds = new Set<string>();
  private jumpTo: string | null = null;
  /** The jump waiting in `jumpTo` came from the debug panel: no title card; `hold` keeps the first thing it lands on up until a tap. */
  private jumpDebug: { hold: boolean } | null = null;

  private _scene: SceneState = freshScene(1, emptyTown());
  private _title = '';
  private ledger: LedgerEntry[] = [];
  private _log: LogEntry[] = [];
  private facts: NightFacts = { choices: [], mark: '', dawn: '' };
  private point: SavePoint | null = null;
  private exact: ExactPoint | null = null;
  private patch: StoryGlobals = {};
  private nextTitle = '';
  private _next: NextCard | null = null;
  private _line: LinePresentation | null = null;
  private _choices: ChoiceSetView | null = null;
  private choicesShownAt = 0;
  private thumb: string | null = null;
  private readonly rideTracker = new RideTracker();
  private lastPlayTick: number | null = null;
  private readonly detach: (() => void)[] = [];

  constructor(deps: GameDeps) {
    this.world = deps.world;
    this.audio = deps.audio;
    this.saves = deps.saves;
    this.loader = deps.loader;
    this.clock = deps.scheduler ?? realScheduler;
    this.resumeMode = deps.resumeMode ?? 'exact';
    this.timeScale = deps.timeScale ?? 1;
    this.describe = deps.describe ?? false;
    this.detach.push(
      this.world.onHotspotPick((id) => void this.pickHotspot(id)),
      this.world.onBump((severity) => {
        // Story mode keeps the ride smooth whatever the hull meets (ports.ts: setAutopilot).
        if (!this.inCrossing() || this.settings.storyMode) return;
        const before = this.rideTracker.ride;
        const ride = this.rideTracker.bump(severity, this.clock.now());
        // Tell the passengers and the screen at once, not at the next line.
        if (ride !== before) this.events.emit('ride', { ride });
      }),
      this.audio.onCaption((c) => {
        if (!c.quiet) this.events.emit('caption', { text: c.text, durationMs: c.duration * 1000 });
      }),
    );
    this.pushSettings(this.settings);
  }

  // ---------------------------------------------------------------- reading

  get screen(): Screen {
    return this._screen;
  }
  get settings(): Settings {
    return this.saves.settings.get();
  }
  get scene(): Readonly<SceneState> {
    return this._scene;
  }
  get night(): number {
    return this._scene.night;
  }
  get nightTitle(): string {
    return this._title;
  }
  get phase(): Phase {
    return this._scene.phase;
  }
  get paused(): boolean {
    return this.holds.has('pause');
  }
  get held(): boolean {
    return this.holds.size > 0;
  }
  get currentLine(): LinePresentation | null {
    return this._line;
  }
  get currentChoices(): ChoiceSetView | null {
    return this._choices;
  }
  get nextCard(): NextCard | null {
    return this._next;
  }
  get log(): readonly LogEntry[] {
    return this._log;
  }
  /** Everything ever written in the ledger, oldest first. */
  get ledgerLog(): readonly LedgerEntry[] {
    return this.ledger;
  }
  get currentSave(): SaveGame | null {
    return this.save;
  }
  get ride(): Ride {
    return this.inCrossing() ? this.rideTracker.ride : SMOOTH;
  }
  get rideShare(): number {
    return this.rideTracker.smoothShare();
  }
  get storyProblems(): readonly string[] {
    return this.runner?.problems ?? [];
  }

  globals(): StoryGlobals {
    return this.runner && !this.runner.disposed ? this.runner.globals() : { ...(this.save?.story.globals ?? {}) };
  }

  /** Ids of the ledger objects held now (`item_<id>` is true). */
  heldItems(): string[] {
    const g = this.globals();
    return Object.keys(g)
      .filter((k) => k.startsWith('item_') && g[k] === true)
      .map((k) => k.slice(5));
  }

  /** Who was marked in the fog on a night: a person id, 'none' for a page left as it is, or null before the fog. */
  markOf(night: number): string | null {
    const g = this.globals();
    const nn = String(night).padStart(2, '0');
    const v = g[`n${nn}_mark`];
    if (typeof v === 'number' && v > 0) return personIdOf(v);
    const past = night < this.night || (night === this.night && ['shore', 'dawn', 'lastbeat'].includes(this.phase));
    return past ? 'none' : null;
  }

  /** The one-line summary kept for a finished night ("Marked the child. Kept the note."). */
  nightSummary(night: number): string {
    return this.save?.ledger.nights.find((n) => n.night === night)?.summary ?? '';
  }

  // ---------------------------------------------------------------- settings

  applySettings(patch: Parameters<SavePort['settings']['update']>[0]): Settings {
    const before = this.settings;
    const s = this.saves.settings.update(patch);
    this.pushSettings(s);
    // Switching to timed while a line waits for a tap: let it run out.
    if (before.lineAdvance !== s.lineAdvance && this.pending && !this.pending.choice && this._line) {
      if (s.lineAdvance === 'timed' && this.pending.remaining === null) this.retime(this.scaled(speechMs(this._line.line.text)));
    }
    this.events.emit('settings', { settings: s });
    return s;
  }

  private pushSettings(s: Settings): void {
    this.world.setAutopilot(s.storyMode);
    this.world.setReducedMotion(s.reducedMotion);
    this.audio.setVolumes(s.volume);
  }

  setDescribe(on: boolean): void {
    this.describe = on;
    this.events.emit('settings', { settings: this.settings });
  }

  // ---------------------------------------------------------------- holds

  /**
   * Stop the clock while something covers the play: 'pause' for the pause
   * menu, 'ledger', 'log', 'settings'. Timers wait and the boat holds still.
   */
  setHold(name: string, on: boolean): void {
    const was = this.holds.size > 0;
    if (on) this.holds.add(name);
    else this.holds.delete(name);
    const is = this.holds.size > 0;
    if (was !== is) {
      const now = this.clock.now();
      const p = this.pending;
      if (is) {
        if (p) {
          p.elapsed += now - p.startedAt;
          if (p.timer !== null) {
            this.clock.clearTimeout(p.timer);
            p.timer = null;
            if (p.remaining !== null) p.remaining = Math.max(0, p.remaining - (now - p.startedAt));
          }
        }
        this.tickPlaytime();
        this.lastPlayTick = null;
      } else {
        if (p) {
          p.startedAt = now;
          if (p.remaining !== null) this.arm(p);
        }
        this.rideTracker.skipTo(now);
        if (this._screen === 'playing') this.lastPlayTick = now;
      }
      this.world.setPaused(is);
      this.updateSteering();
    }
    this.audio.setPaused(this.holds.has('pause'));
    this.events.emit('holds', { held: is, paused: this.holds.has('pause') });
  }

  setPaused(paused: boolean): void {
    this.setHold('pause', paused);
  }

  // ---------------------------------------------------------------- waiting

  private scaled(ms: number): number {
    return Math.max(0, ms * this.timeScale);
  }

  private arm(p: Pending): void {
    if (p.remaining === null) return;
    p.timer = this.clock.setTimeout(() => {
      p.timer = null;
      if (this.pending === p) this.finish(p.onTime);
    }, p.remaining);
  }

  private wait(ms: number | null, opts: { skippable?: boolean; acceptAt?: number; choice?: boolean; onTime?: WaitResult } = {}): Promise<WaitResult> {
    if (this.pending) this.finish({ how: 'cancel' });
    return new Promise<WaitResult>((resolve) => {
      const p: Pending = {
        resolve,
        choice: opts.choice ?? false,
        skippable: opts.skippable ?? false,
        acceptAt: opts.acceptAt ?? 0,
        remaining: ms,
        timer: null,
        startedAt: this.clock.now(),
        elapsed: 0,
        onTime: opts.onTime ?? { how: 'time' },
      };
      this.pending = p;
      if (this.holds.size === 0) this.arm(p);
    });
  }

  private retime(ms: number): void {
    const p = this.pending;
    if (!p) return;
    if (p.timer !== null) this.clock.clearTimeout(p.timer);
    p.timer = null;
    p.remaining = ms;
    p.startedAt = this.clock.now();
    if (this.holds.size === 0) this.arm(p);
  }

  private finish(result: WaitResult): void {
    const p = this.pending;
    if (!p) return;
    this.pending = null;
    if (p.timer !== null) this.clock.clearTimeout(p.timer);
    p.resolve(result);
  }

  private cancelRun(): void {
    this.run++;
    this.jumpTo = null;
    this.jumpDebug = null;
    this.finish({ how: 'cancel' });
  }

  /** Waits for a world action, but never longer than ACTION_TIMEOUT_MS. */
  private async action(p: Promise<void> | void): Promise<void> {
    if (!p) return;
    const w = this.wait(this.scaled(ACTION_TIMEOUT_MS));
    const mine = this.pending;
    void Promise.resolve(p)
      .catch(() => undefined)
      .then(() => {
        if (this.pending === mine) this.finish({ how: 'time' });
      });
    await w;
  }

  // ---------------------------------------------------------------- commands (play)

  /** Tap, click or Enter: move on from the line on screen. Returns false if there was nothing to skip yet. */
  advance(): boolean {
    const p = this.pending;
    if (!p || p.choice || !p.skippable || this.holds.size > 0) return false;
    const elapsed = p.elapsed + (this.clock.now() - p.startedAt);
    if (elapsed < p.acceptAt) return false;
    this.finish({ how: 'skip' });
    return true;
  }

  /** Take a choice by its ink index. */
  choose(index: number): boolean {
    const p = this.pending;
    const set = this._choices;
    if (!p || !p.choice || !set || this.holds.has('pause')) return false;
    if (!set.choices.some((c) => c.index === index)) return false;
    this.finish({ how: 'pick', index });
    return true;
  }

  /** Keys 1 to 4: the nth choice on screen (replies first, silence last, as shown). */
  chooseNth(n: number): boolean {
    const set = this._choices;
    if (!set) return false;
    const c = orderForScreen(set)[n];
    return c ? this.choose(c.index) : false;
  }

  pickHotspot(id: string): boolean {
    const c = this._choices?.choices.find((x) => x.kind === 'hotspot' && x.id === id);
    return c ? this.choose(c.index) : false;
  }

  /** Space or the Bell button. On the jetty, when the story offers the bell, it also casts off. */
  ringBell(): void {
    this.world.ringBell();
    const bell = this._choices?.choices.find((c) => c.kind === 'hotspot' && c.id === 'bell');
    if (bell && this.clock.now() - this.choicesShownAt >= this.scaled(TIMING.bellGuard) && this.holds.size === 0) {
      this.choose(bell.index);
      return; // the story's own line rings it
    }
    this.audio.bell();
  }

  setSlow(slow: boolean): void {
    this.world.setSlow(slow);
  }

  /** Skip the recap (README: `ChoosePathString("jetty")`). */
  skipRecap(): boolean {
    if (this._screen !== 'playing' || this.phase !== 'recap' || !this.runner) return false;
    this.jumpTo = 'jetty';
    this.finish({ how: 'skip' });
    return true;
  }

  /**
   * The player examines a ledger object: runs `examine_<id>` in its own ink
   * flow. Clues it sets are kept; lines it writes go into the ledger.
   */
  examine(itemId: string): ExamineResult {
    const out: ExamineResult = { seen: [], written: [], added: 0, cams: [] };
    const r = this.runner;
    if (!r || r.disposed || !this.heldItems().includes(itemId)) return out;
    const before = r.globals();
    for (const line of r.examine(itemId)) {
      for (const s of line.tags.sfx) this.audio.sfx(s);
      if (line.tags.cam) out.cams.push(line.tags.cam);
      if (line.kind === 'ledger') {
        const entries = this.entriesOf(line);
        if (entries[0]) out.written.push(entries[0]);
        for (const e of entries) if (this.addLedger(e)) out.added++;
      } else if (line.kind === 'dir') out.seen.push(line.text);
    }
    const after = r.globals();
    for (const k of Object.keys(after)) if (after[k] !== before[k]) this.patch[k] = after[k] as StoryValue;
    this.syncFromVars();
    this.autosave();
    return out;
  }

  // ---------------------------------------------------------------- commands (menu)

  private setScreen(screen: Screen): void {
    if (this._screen === screen) return;
    this.tickPlaytime();
    this._screen = screen;
    this.lastPlayTick = screen === 'playing' && this.holds.size === 0 ? this.clock.now() : null;
    this.updateSteering();
    this.events.emit('screen', { screen });
  }

  /** Start a new story in a slot. */
  async newGame(slot: SlotIndex, options: { overwrite?: boolean } = {}): Promise<boolean> {
    this.cancelRun();
    const data = await this.loader.load(1);
    if (!data) {
      this.events.emit('notice', { text: 'The story could not be loaded. Check your connection and try again.', kind: 'warn' });
      return false;
    }
    const defaults = new NightRunner(data.json).defaults();
    const town = townFromGlobals(defaults);
    const r = this.saves.newGame(
      slot,
      { inkState: JSON.stringify(freshBlob(1)), nightTitle: bibleTitle(1), night: 1, scene: 'recap', marker: '', globals: defaults, town: townStateOf(town, 1) },
      options,
    );
    if (!r.ok) {
      this.events.emit('notice', { text: r.error.message, kind: 'warn' });
      return false;
    }
    return this.open(r.value);
  }

  /** Continue a line of play by its save id. */
  async continueGame(lineId: string): Promise<boolean> {
    this.cancelRun();
    const r = this.saves.load(lineId);
    if (!r.ok) {
      this.events.emit('notice', { text: r.error.message, kind: 'warn' });
      return false;
    }
    if (r.value.recovered) this.events.emit('notice', { text: 'The last save was damaged, so the game went back to the one just before it. You have lost a few seconds at most.', kind: 'info' });
    return this.open(r.value.save);
  }

  /** Replay a finished night as a separate branch; the original is kept. */
  async startReplay(slot: SlotIndex, night: number, fromLineId?: string): Promise<boolean> {
    this.cancelRun();
    const r = this.saves.startReplay(slot, night, fromLineId ? { fromLineId } : {});
    if (!r.ok) {
      this.events.emit('notice', { text: r.error.message, kind: 'warn' });
      return false;
    }
    return this.open(r.value);
  }

  /** From the next-night card: straight into the next night. */
  async beginNextNight(): Promise<boolean> {
    const next = this._next;
    if (!next || !next.available || !this.save) return false;
    return this.open(this.save);
  }

  /** Save and go back to the start screen. */
  quitToMenu(): void {
    if (this._screen === 'playing') this.autosave();
    this.saves.flush();
    this.cancelRun();
    this.closeNight();
    for (const h of [...this.holds]) this.setHold(h, false);
    this._next = null;
    this.setScreen('menu');
  }

  private closeNight(): void {
    this.world.setHotspots([]);
    this.audio.stopSpeech();
    this._line = null;
    this._choices = null;
    if (this.runner) {
      this.runner.dispose();
      this.runner = null;
    }
  }

  // ---------------------------------------------------------------- opening a save

  private async open(save: SaveGame): Promise<boolean> {
    const run = ++this.run;
    this.finish({ how: 'cancel' });
    const previousNight = this.runner ? this.night : null;
    this.closeNight();
    for (const h of [...this.holds]) this.setHold(h, false);
    this.setScreen('loading');
    this.save = save;
    const blob = parseResumeBlob(save.resume.inkState) ?? freshBlob(save.night);
    const night = save.night;
    if (previousNight !== null && previousNight !== night) this.loader.release(previousNight);
    const data = await this.loader.load(night);
    if (run !== this.run) return false;
    this.ledger = blob.ledger.slice();
    this._title = save.nightTitle || bibleTitle(night);

    if (!data || blob.finished) {
      // The night is over (or its file is missing): show the card for what comes next.
      const nextNight = blob.finished ? blob.finished.nextNight : night;
      const nextData = nextNight !== null && nextNight <= EPILOGUE ? await this.loader.load(nextNight) : null;
      if (run !== this.run) return false;
      if (blob.finished && nextData && nextNight !== null) {
        // The next night has been written since: roll on to it.
        const rolled = this.rollToNight(save, nextNight, nextNight === EPILOGUE ? bibleTitle(EPILOGUE) : blob.finished.nextTitle, blob.ledger);
        return this.open(rolled);
      }
      this._scene = freshScene(night, townFromGlobals(save.story.globals));
      this._next = {
        night: blob.finished ? night : night - 1,
        title: blob.finished ? this._title : bibleTitle(night - 1),
        nextNight: nextNight !== null && nextNight <= EPILOGUE ? nextNight : null,
        nextTitle: blob.finished ? blob.finished.nextTitle : this._title,
        available: false,
      };
      this.setScreen('nextcard');
      this.events.emit('nightEnd', this._next);
      return true;
    }

    const runner = new NightRunner(data.json);
    this.runner = runner;
    this.nightHash = data.hash;
    this._next = null;
    this.nextTitle = '';
    this.jumpTo = null;
    this.patch = {};
    this.exact = null;
    this.point = null;
    this.facts = { choices: blob.facts.choices.slice(), mark: blob.facts.mark, dawn: blob.facts.dawn };
    this._log = blob.log.slice();
    let resumed = false;

    const exactOk = this.resumeMode === 'exact' && blob.exact !== null && blob.hash === data.hash;
    if (exactOk && blob.exact && runner.loadStateJson(blob.exact.ink)) {
      // The very line. Ledger entries of the line being re-shown are deduplicated as they come.
      runner.applyGlobals(blob.patch);
      this.patch = { ...blob.patch };
      this._scene = clone(blob.exact.scene);
      this._log.length = Math.min(this._log.length, blob.exact.logLen);
      this.facts.choices.length = Math.min(this.facts.choices.length, blob.exact.choicesLen);
      this.point = blob.point ? clone(blob.point) : null;
      resumed = true;
    } else if (blob.point) {
      // README: restore the save point's variables and ledger log, then ChoosePathString.
      const fresh = exactOk ? new NightRunner(data.json) : runner;
      if (fresh !== runner) {
        runner.dispose();
        this.runner = fresh;
      }
      fresh.applyGlobals(blob.point.globals);
      this.ledger.length = Math.min(this.ledger.length, blob.point.ledgerLen);
      this._log.length = Math.min(this._log.length, blob.point.logLen);
      this.facts.choices.length = Math.min(this.facts.choices.length, blob.point.choicesLen);
      this._scene = clone(blob.point.scene);
      if (!fresh.jump(blob.point.path)) {
        // The knot is gone from this build of the night: begin the night again.
        const again = new NightRunner(data.json);
        again.applyGlobals(save.story.globals);
        fresh.dispose();
        this.runner = again;
        this._scene = freshScene(night, townFromGlobals(save.story.globals));
      }
      resumed = true;
    } else {
      // A fresh night: saved globals in by name, then from the top (begin_night runs first).
      runner.applyGlobals(save.story.globals);
      this._scene = freshScene(night, townFromGlobals(runner.globals()));
      this._log = [];
      this.facts = { choices: [], mark: '', dawn: '' };
    }
    this._scene.night = night;
    this.rideTracker.reset();

    this.audio.setNight(night);
    // Every sound the night's story can ask for, so the sound can have them ready.
    if (data) this.audio.prepare?.([...new Set([...data.json.matchAll(/sfx:([a-z0-9_]+)/g)].map((m) => m[1] as string))]);
    // And every line it can speak, in the file's order, so a recorded voice can be fetched a little ahead.
    if (data && this.audio.prepareVoices) this.audio.prepareVoices(spokenLinesOf(data.json));
    this.audio.setPhase(this._scene.phase);
    this.audio.radio(this._scene.radio);
    this.pushSettings(this.settings);
    await this.world.restoreScene(clone(this._scene));
    if (run !== this.run) return false;
    // The night after, fetched ahead. Nothing follows the last scene: asking for it would be a 404 in the console.
    if (night < EPILOGUE) this.loader.preload(night + 1);

    this.setScreen('playing');
    this.events.emit('night', { night, title: this._title, resumed });
    this.events.emit('phase', { phase: this._scene.phase });
    if (this._scene.clock) this.events.emit('clock', { clock: this._scene.clock });
    this.events.emit('seats', { seats: this._scene.seats.slice() });
    if (!resumed) {
      this.thumb = this.world.captureThumbnail() ?? save.thumbnail;
      const begun = this.saves.beginNight(this.buildSave());
      if (begun.ok) this.save = begun.value;
    } else this.thumb = save.thumbnail;
    void this.play(run);
    return true;
  }

  // ---------------------------------------------------------------- the loop

  private inCrossing(): boolean {
    return this._scene.phase === 'crossing' || this._scene.phase === 'fog';
  }

  private updateSteering(): void {
    this.world.setSteeringEnabled(this._screen === 'playing' && this.inCrossing() && this.holds.size === 0);
  }

  private currentRide(): Ride {
    if (!this.inCrossing()) return SMOOTH;
    if (this.settings.storyMode) return SMOOTH;
    const before = this.rideTracker.ride;
    const ride = this.rideTracker.sample(this.world.ride().smoothness, this.clock.now());
    if (ride !== before) this.events.emit('ride', { ride });
    return ride;
  }

  private async play(run: number): Promise<void> {
    /** After a debug jump that asked for it: the first line is kept until a tap, so a scene of one line does not run on into the next. */
    let holdFirst = false;
    for (;;) {
      if (run !== this.run) return;
      const r = this.runner;
      if (!r || r.disposed) return;
      if (this.jumpTo) {
        const path = this.jumpTo;
        const debug = this.jumpDebug;
        this.jumpTo = null;
        this.jumpDebug = null;
        // A debug jump lands on its scene at once: the card would leave the old phase standing for seconds.
        const skippingRecap = !debug && this.phase === 'recap' && path === 'jetty';
        if (!r.jump(path)) continue;
        this.audio.stopSpeech();
        this.setLine(null);
        holdFirst = debug?.hold === true;
        if (skippingRecap) {
          // The recap prints the night's title card last; keep that when it is skipped.
          await this.showCard(this._title, run);
          if (run !== this.run) return;
        }
      }
      this.exact = { ink: r.stateJson(), scene: clone(this._scene), ledgerLen: this.ledger.length, logLen: this._log.length, choicesLen: this.facts.choices.length };
      this.patch = {};
      const step = r.next(this.currentRide());
      this.syncFromVars();
      if (step.type === 'line') {
        await this.onLine(step.line, run);
        if (holdFirst && run === this.run && !this.jumpTo) {
          holdFirst = false;
          this.events.emit('notice', { text: `Debug: jumped to ${this._scene.phase}. Tap or press Enter to go on.`, kind: 'info' });
          await this.wait(null, { skippable: true });
        }
      } else if (step.type === 'choices') {
        holdFirst = false;
        const picked = await this.onChoices({ kind: step.setKind, choices: step.choices }, run);
        if (run !== this.run) return;
        if (picked === null) continue; // a jump was asked for
        r.choose(picked.index);
        this.syncFromVars();
        this.autosave();
      } else {
        await this.endNight(run);
        return;
      }
    }
  }

  private setLine(p: LinePresentation | null): void {
    const before = this._line;
    this._line = p;
    if (before && !p) this.events.emit('lineDone', { line: before.line });
  }

  private addLog(entry: LogEntry): void {
    this._log.push(entry);
    if (this._log.length > LOG_MAX) this._log.splice(0, this._log.length - LOG_MAX);
    this.events.emit('log', { entry });
  }

  private entriesOf(line: StoryLine): LedgerEntry[] {
    const t = line.tags;
    const text = line.kind === 'ledger' ? line.text : '';
    const base = { night: this.night, text, hand: t.hand };
    const out: LedgerEntry[] = [];
    if (t.fare) out.push({ ...base, kind: 'fare', id: t.fare });
    if (t.clue) out.push({ ...base, kind: 'clue', id: t.clue });
    if (t.item) out.push({ ...base, kind: 'item', id: t.item });
    if (t.drop) out.push({ ...base, kind: 'drop', id: t.drop });
    if (out.length === 0 && line.kind === 'ledger') out.push({ ...base, kind: 'note', id: '' });
    return out;
  }

  private addLedger(e: LedgerEntry): boolean {
    if (this.ledger.some((x) => x.night === e.night && x.kind === e.kind && x.id === e.id && x.text === e.text)) return false;
    this.ledger.push(e);
    this.events.emit('ledgerWrite', { entry: e });
    return true;
  }

  private enterPhase(phase: Phase): void {
    const s = this._scene;
    const before = s.phase;
    s.phase = phase;
    if (phase === 'crossing' && before !== 'crossing') this.rideTracker.reset();
    if (phase === 'fog') {
      this.currentRide();
      this.runner?.setEngineInput('ride_overall', this.settings.storyMode ? SMOOTH : this.rideTracker.overall());
    }
    if (phase === 'jetty' || phase === 'dawn' || phase === 'lastbeat') {
      // Time cuts: the boat is back at the Old Jetty.
      s.place = 'old_jetty';
      if (phase !== 'jetty') s.waiting = [];
    }
    this.world.setPhase(phase);
    this.audio.setPhase(phase);
    this.updateSteering();
    if (phase === 'jetty' || phase === 'dawn' || phase === 'lastbeat') this.thumb = this.world.captureThumbnail() ?? this.thumb;
    this.events.emit('phase', { phase });
  }

  private async doAction(action: DoAction): Promise<void> {
    const s = this._scene;
    switch (action) {
      case 'cast_off':
        await this.action(this.world.castOff());
        s.place = 'crossing';
        break;
      case 'enter_fog':
        await this.action(this.world.enterFog());
        await this.untilInFog();
        s.place = 'fog';
        break;
      case 'leave_fog':
        await this.action(this.world.leaveFog());
        s.place = 'crossing';
        break;
      case 'dock':
        await this.action(this.world.dock());
        s.place = s.route >= 50 ? 'far_shore' : 'old_jetty';
        break;
      case 'open_ledger':
        this.events.emit('ledgerRequest', { open: true });
        break;
      case 'close_ledger':
        this.events.emit('ledgerRequest', { open: false });
        break;
    }
  }

  /**
   * The lines of the fog are not shown over a clear sky. `enterFog` should
   * resolve inside the bank, but a quick reader's boat can still be short of
   * it when the wait for the action runs out: hold a little longer, until the
   * world says the fog has closed in. Never more than FOG_HOLD_MS of story time.
   */
  private async untilInFog(): Promise<void> {
    for (let left = FOG_HOLD_MS; left > 0 && !(this.world.ride().fogDepth > FOG_HOLD_DEPTH); left -= FOG_POLL_MS) {
      // Timed in story time and asked again each step, so a change of speed or a pause cannot stretch or cut it.
      const r = await this.wait(this.scaled(FOG_POLL_MS));
      if (r.how !== 'time') return;
    }
  }

  private async onLine(line: StoryLine, run: number): Promise<void> {
    const t = line.tags;
    const s = this._scene;
    const marksBefore: Marks = { ledgerLen: this.ledger.length, logLen: this._log.length, choicesLen: this.facts.choices.length };

    // --- the state the line sets
    if (t.phase) this.enterPhase(t.phase);
    if (t.clock) {
      s.clock = t.clock;
      this.world.setClock(t.clock);
      this.events.emit('clock', { clock: t.clock });
    } else if (t.phase === 'dawn' && s.clock) {
      // A dawn the story gives no time for (the last scene): the 11:58 of the fog must not stand through it.
      s.clock = '';
      this.world.setClock('');
      this.events.emit('clock', { clock: '' });
    }
    if (t.route !== null) {
      s.route = t.route;
      const cut = t.phase === 'jetty' || t.phase === 'dawn' || t.phase === 'lastbeat';
      this.world.setRoute(t.route, cut);
    }
    if (t.cam) {
      s.cam = t.cam;
      this.world.cam(t.cam);
    }
    if (t.radioSet) {
      s.radio = t.radioSet;
      this.audio.radio(t.radioSet);
    }
    for (const thing of t.show) {
      if (!s.shown.includes(thing)) s.shown.push(thing);
      this.world.show(thing, true);
    }
    for (const thing of t.hide) {
      s.shown = s.shown.filter((x) => x !== thing);
      this.world.show(thing, false);
    }
    if (t.save && this.runner) {
      this.point = { path: t.save, globals: this.runner.globals(), scene: clone(s), ...marksBefore };
    }

    // --- cues
    if (t.music) this.audio.music(t.music === 'none' ? null : t.music);
    for (const id of t.sfx) this.audio.sfx(id);
    for (const cue of t.act) this.world.act(cue);
    for (const cue of t.look) this.world.look(cue);
    for (const e of this.entriesOf(line)) this.addLedger(e);

    for (const action of t.do) {
      await this.doAction(action);
      if (run !== this.run) return;
    }

    // --- showing it
    this.autosave();
    if (t.save) this.events.emit('savePoint', { path: t.save });
    const beat = this.scaled(t.beat * 1000);
    const timed = this.settings.lineAdvance === 'timed';
    const present = async (p: LinePresentation, acceptAt: number): Promise<void> => {
      this.setLine(p);
      this.events.emit('line', p);
      await this.wait(p.mode === 'timed' ? p.durationMs : null, { skippable: true, acceptAt });
      if (run === this.run) this.setLine(null);
    };

    if (line.kind === 'title') {
      if (t.card === 'next') {
        this.nextTitle = line.text;
        return;
      }
      this._title = line.text || this._title;
      this.addLog({ night: this.night, kind: 'title', speaker: '', text: line.text });
      await this.showCard(line.text, run);
      return;
    }
    if (line.kind === 'speech') {
      if (line.lost) {
        this.addLog({ night: this.night, kind: 'lost', speaker: line.speaker, text: '' });
        this.speak(line, this.scaled(TIMING.lost));
        await present({ line, mode: 'timed', durationMs: this.scaled(TIMING.lost) }, 0);
        return;
      }
      this.addLog({ night: this.night, kind: 'speech', speaker: line.speaker, text: line.text });
      const ms = this.scaled(speechMs(line.text));
      const shownAt = this.clock.now();
      const voice = this.speak(line, ms);
      // A recorded voice that runs longer than the line's own time: in timed mode the line waits for it.
      if (timed && voice) void voice.then((seconds) => {
        const p = this.pending;
        if (run !== this.run || this._line?.line !== line || !p || p.choice || p.remaining === null || !(seconds > 0)) return;
        const now = this.clock.now();
        const left = this.scaled(seconds * 1000 + 300) + beat - (now - shownAt);
        const current = p.remaining - (p.timer !== null ? now - p.startedAt : 0);
        if (left > current + 100) this.retime(left);
      }, () => undefined);
      if (timed) await present({ line, mode: 'timed', durationMs: ms + beat }, this.scaled(TIMING.tapGuard));
      else await present({ line, mode: 'tap', durationMs: ms }, Math.max(this.scaled(TIMING.tapGuard), beat));
      this.audio.stopSpeech();
      return;
    }
    if (line.kind === 'dir') {
      this.addLog({ night: this.night, kind: 'dir', speaker: '', text: line.text });
      if (this.describe) {
        const ms = this.scaled(TIMING.dirShownBase + wordCount(line.text) * TIMING.dirShownPerWord);
        if (timed) await present({ line, mode: 'timed', durationMs: ms + beat }, this.scaled(TIMING.tapGuard));
        else await present({ line, mode: 'tap', durationMs: ms }, Math.max(this.scaled(TIMING.tapGuard), beat));
      } else {
        await this.wait(this.scaled(hasCues(line) ? TIMING.dirHidden : TIMING.dirBare) + beat, { skippable: true, acceptAt: beat });
      }
      return;
    }
    if (line.kind === 'ledger') {
      this.addLog({ night: this.night, kind: 'ledger', speaker: '', text: line.text });
      await present({ line, mode: 'timed', durationMs: this.scaled(TIMING.ledger) + beat }, this.scaled(400) + beat);
      return;
    }
    // sound
    this.addLog({ night: this.night, kind: 'sound', speaker: '', text: line.text });
    this.events.emit('caption', { text: line.text, durationMs: Math.max(1200, this.scaled(TIMING.sound) + beat) });
    await this.wait(this.scaled(TIMING.sound) + beat, { skippable: true, acceptAt: beat });
  }

  private speak(line: StoryLine, durationMs: number): void | Promise<number> {
    return this.audio.speak({
      speakerId: line.speakerId,
      text: line.text,
      lineId: line.tags.id ? slug(line.tags.id) : hashLineId(line.text),
      radio: line.tags.radio,
      lost: line.lost,
      durationMs,
    });
  }

  private async showCard(title: string, run: number): Promise<void> {
    const durationMs = this.scaled(TIMING.titleCard);
    this.events.emit('card', { night: this.night, title, durationMs });
    await this.wait(durationMs, { skippable: true, acceptAt: this.scaled(600) });
    if (run === this.run) this.events.emit('cardDone', {});
  }

  private async onChoices(set: Omit<ChoiceSetView, 'timeoutMs'>, run: number): Promise<StoryChoice | null> {
    const s = this._scene;
    const hotspots = set.choices.filter((c) => c.kind === 'hotspot');
    if (hotspots.length > 0) {
      let changed = false;
      for (const h of hotspots) {
        if (PERSON_IDS.has(h.id) && !s.waiting.includes(h.id) && !s.seats.includes(h.id)) {
          s.waiting.push(h.id);
          changed = true;
        }
      }
      if (changed) this.world.setWaiting(s.waiting.slice());
      this.world.setHotspots(hotspots.map((h) => ({ id: h.id, label: h.label })));
    }
    const silence = set.choices.find((c) => c.kind === 'silence');
    const timeoutMs = set.kind === 'replies' && silence && this.settings.lineAdvance === 'timed' ? this.scaled(TIMING.replyTimeout) : null;
    const view: ChoiceSetView = { ...set, timeoutMs };
    this._choices = view;
    this.choicesShownAt = this.clock.now();
    this.events.emit('choices', view);
    this.autosave();
    const result = await this.wait(timeoutMs, { choice: true, onTime: silence ? { how: 'pick', index: silence.index, timeout: true } : { how: 'time' } });
    this._choices = null;
    if (hotspots.length > 0) this.world.setHotspots([]);
    if (run !== this.run) return null;
    if (result.how !== 'pick') return null;
    const picked = set.choices.find((c) => c.index === result.index) ?? null;
    if (!picked) return null;
    const byTimeout = result.timeout === true;
    this.facts.choices.push(`${picked.kind}:${picked.id || slug(picked.label)}`.slice(0, 120));
    if (picked.kind === 'mark') this.facts.mark = picked.id;
    if (picked.kind === 'dawn') this.facts.dawn = picked.label;
    if (picked.kind !== 'reply' && picked.kind !== 'hotspot' && picked.kind !== 'go') {
      this.addLog({ night: this.night, kind: 'choice', speaker: 'Tari', text: picked.kind === 'silence' ? '…' : picked.label });
    }
    this.events.emit('choicesDone', { picked, byTimeout });
    return picked;
  }

  private syncFromVars(): void {
    const r = this.runner;
    if (!r || r.disposed) return;
    const s = this._scene;
    const nn = String(s.night).padStart(2, '0');
    let seatsChanged = false;
    for (let i = 0; i < 3; i++) {
      const id = personIdOf(r.num(`n${nn}_seat${i + 1}`));
      if (s.seats[i] !== id) {
        s.seats[i] = id;
        this.world.setSeat(i, id);
        seatsChanged = true;
      }
    }
    if (seatsChanged) {
      const waiting = s.waiting.filter((p) => !s.seats.includes(p));
      if (waiting.length !== s.waiting.length) {
        s.waiting = waiting;
        this.world.setWaiting(waiting.slice());
      }
      this.events.emit('seats', { seats: s.seats.slice() });
    }
    const town = townFromGlobals(r.globals());
    if (JSON.stringify(town) !== JSON.stringify(s.town)) {
      const waterChanged = town.water !== s.town.water;
      s.town = town;
      this.world.setTown({ ...town });
      if (waterChanged) this.world.setWaterLevel(town.water);
    }
  }

  // ---------------------------------------------------------------- saving

  private tickPlaytime(): void {
    const now = this.clock.now();
    if (this.lastPlayTick !== null && this.save) {
      const dt = Math.min(Math.max(0, now - this.lastPlayTick), 60_000);
      this.save = { ...this.save, playtimeMs: this.save.playtimeMs + Math.round(dt / Math.max(this.timeScale, 0.001)) };
      this.lastPlayTick = now;
    }
  }

  private blob(finished: ResumeBlob['finished'] = null): ResumeBlob {
    // Only the last lines of the log are kept; the marks into it move with the cut.
    const cut = Math.max(0, this._log.length - LOG_SAVED);
    const moved = <T extends Marks>(m: T | null): T | null => (m ? { ...m, logLen: Math.max(0, m.logLen - cut) } : null);
    return {
      v: 1,
      night: this.night,
      hash: this.nightHash,
      point: moved(this.point),
      exact: finished ? null : moved(this.exact),
      patch: this.patch,
      ledger: this.ledger,
      log: this._log.slice(cut),
      facts: this.facts,
      finished,
    };
  }

  private buildSave(finished: ResumeBlob['finished'] = null): SaveGame {
    this.tickPlaytime();
    const base = this.save as SaveGame;
    const globals = this.globals();
    const night = this.night;
    const nights = base.ledger.nights.some((n) => n.night === night)
      ? base.ledger.nights.map((n) => (n.night === night ? { ...n, title: this._title || n.title, choices: this.facts.choices.slice(0, 500) } : n))
      : [...base.ledger.nights, { night, title: this._title, finished: false, choices: this.facts.choices.slice(0, 500), summary: '', finishedAt: null }].sort((a, b) => a.night - b.night);
    const held = new Set(this.heldItems());
    const firstItem = new Map<string, number>();
    for (const e of this.ledger) if (e.kind === 'item' && !firstItem.has(e.id)) firstItem.set(e.id, e.night);
    const mark = this.markOf(night);
    return {
      ...base,
      night,
      nightTitle: this._title,
      scene: this._scene.phase,
      resume: { inkState: JSON.stringify(this.blob(finished)), marker: finished ? 'night-end' : (this.point?.path ?? '') },
      story: { schema: typeof globals['story_schema'] === 'number' ? globals['story_schema'] : base.story.schema, globals },
      ledger: {
        fares: this.ledger.filter((e) => e.kind === 'fare').map((e) => ({ night: e.night, passenger: e.id, amount: 0, note: e.text.slice(0, 400) })),
        clues: this.ledger.filter((e) => e.kind === 'clue').map((e) => ({ id: e.id, night: e.night, marked: e.night === night && mark === e.id })),
        objects: [...firstItem].map(([id, n]) => ({ id, night: n, kept: held.has(id) })),
        nights,
      },
      town: townStateOf(this._scene.town, night),
      thumbnail: this.thumb,
    };
  }

  private autosave(): void {
    if (!this.save || !this.runner || this.runner.disposed || this._screen !== 'playing') return;
    this.save = this.buildSave();
    this.saves.autosave(this.save);
    this.events.emit('saved', {});
  }

  /** Write now (the pause menu's "Save and stop"). */
  saveNow(): boolean {
    if (!this.save || !this.runner || this.runner.disposed) return false;
    this.save = this.buildSave();
    const r = this.saves.saveNow(this.save);
    if (r.ok) this.save = r.value;
    return r.ok;
  }

  private rollToNight(save: SaveGame, night: number, title: string, ledger: LedgerEntry[]): SaveGame {
    const next: SaveGame = {
      ...save,
      night,
      nightTitle: title || bibleTitle(night),
      scene: 'recap',
      resume: { inkState: JSON.stringify(freshBlob(night, ledger)), marker: '' },
    };
    const begun = this.saves.beginNight(next);
    return begun.ok ? begun.value : next;
  }

  private summary(): string {
    const parts: string[] = [];
    const mark = this.markOf(this.night);
    if (mark === 'none' || mark === null) parts.push('Left the page unmarked.');
    else parts.push(`Marked ${personName(mark).replace(/^The /, 'the ')}.`);
    if (this.facts.dawn) parts.push(`Before dawn: ${this.facts.dawn.charAt(0).toLowerCase()}${this.facts.dawn.slice(1)}.`);
    return parts.join(' ');
  }

  private async endNight(run: number): Promise<void> {
    const night = this.night;
    const title = this._title;
    // After night 12: the true last scene if the story says it is open, else the ending's own card.
    const g = this.globals();
    const epilogueOpen = g['looked_again_note'] === true && g['made_promise'] === true && g['left_alone'] !== true;
    const nextNight = night < TOTAL_NIGHTS ? night + 1 : night === TOTAL_NIGHTS && epilogueOpen ? EPILOGUE : null;
    const nextTitle = this.nextTitle || (nextNight ? bibleTitle(nextNight) : '');
    this.thumb = this.world.captureThumbnail() ?? this.thumb;
    const finished = this.saves.finishNight(this.buildSave({ nextNight, nextTitle }), this.summary());
    if (finished.ok) this.save = finished.value;
    else this.events.emit('notice', { text: finished.error.message, kind: 'warn' });
    const ledger = this.ledger.slice();
    const nextData = nextNight !== null ? await this.loader.load(nextNight) : null;
    if (run !== this.run) return;
    if (nextData && nextNight !== null && this.save) {
      // Roll the save on, so Continue opens the next night and so does one tap on the card.
      this.save = this.rollToNight({ ...this.save, story: { ...this.save.story, globals: this.globals() } }, nextNight, nextNight === EPILOGUE ? bibleTitle(EPILOGUE) : nextTitle, ledger);
    }
    this.saves.flush();
    this._next = { night, title, nextNight, nextTitle, available: nextData !== null };
    this.setLine(null);
    this.setScreen('nextcard');
    this.events.emit('nightEnd', this._next);
    // Free the night that has ended; the next one is already loaded.
    this.runner?.dispose();
    this.runner = null;
    this.loader.release(night);
  }

  // ---------------------------------------------------------------- debug

  /** Debug: jump to a knot or knot.stitch of the current night. */
  debugJump(path: string, options: { hold?: boolean } = {}): boolean {
    if (!this.runner || this._screen !== 'playing') return false;
    this.jumpTo = path;
    this.jumpDebug = { hold: options.hold === true };
    if (this.pending) this.finish({ how: 'skip' });
    return true;
  }

  /** Debug: open any night, keeping the current story values, optionally at a knot. */
  async debugNight(night: number, path?: string, options: { hold?: boolean } = {}): Promise<boolean> {
    const base = this.save;
    if (!base) return false;
    this.cancelRun();
    const blob = freshBlob(night, this.ledger.slice());
    const save: SaveGame = { ...base, night, nightTitle: bibleTitle(night), scene: 'recap', story: { ...base.story, globals: this.globals() }, resume: { inkState: JSON.stringify(blob), marker: '' } };
    const ok = await this.open(save);
    if (ok && path) this.debugJump(path, options);
    return ok;
  }

  debugSetVar(name: string, value: StoryValue): boolean {
    const ok = this.runner?.debugSet(name, value) ?? false;
    if (ok) this.syncFromVars();
    return ok;
  }

  dispose(): void {
    this.cancelRun();
    this.closeNight();
    for (const d of this.detach) d();
    this.events.clear();
  }
}

/** Replies first in story order, then the silence choice last: the order they are drawn and numbered in. */
export function orderForScreen(set: Pick<ChoiceSetView, 'choices'>): StoryChoice[] {
  return [...set.choices.filter((c) => c.kind !== 'silence'), ...set.choices.filter((c) => c.kind === 'silence')];
}

function slug(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Every line a compiled night can speak, in the order the file has them: who
 * says it and the id of its recording. Read straight from the compiled JSON
 * (a line of the story is one `"^NAME: words"` string, its tags the strings
 * after it), so lines behind choices and conditions are all there. Choice
 * labels and stage directions are not speech and are left out.
 */
export function spokenLinesOf(json: string): { speakerId: string; lineId: string }[] {
  const out: { speakerId: string; lineId: string }[] = [];
  const re = /"\^([A-Z][A-Z ]*[A-Z]: (?:[^"\\]|\\.)*)"((?:,"#","\^(?:[^"\\]|\\.)*","\/#")*)/g;
  const unquote = (quoted: string): string => {
    try {
      return JSON.parse(`"${quoted}"`) as string;
    } catch {
      return quoted;
    }
  };
  for (const m of json.matchAll(re)) {
    const tags = [...(m[2] as string).matchAll(/"\^((?:[^"\\]|\\.)*)"/g)].map((t) => unquote(t[1] as string));
    const line = parseLine(unquote(m[1] as string), tags);
    if (!line || line.kind !== 'speech') continue;
    out.push({ speakerId: line.speakerId, lineId: line.tags.id ? slug(line.tags.id) : hashLineId(line.text) });
  }
  return out;
}

/** The same rule as src/audio/lineId.ts (`h-` + FNV-1a of the normalised text); game.test.ts checks they agree. */
export function hashLineId(text: string): string {
  const norm = text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['\u2018\u2019\u02bc]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  let h = 0x811c9dc5;
  for (let i = 0; i < norm.length; i++) {
    h ^= norm.charCodeAt(i) & 0xff;
    h = Math.imul(h, 0x01000193);
  }
  return 'h-' + (h >>> 0).toString(16).padStart(8, '0');
}
