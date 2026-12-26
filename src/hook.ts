/**
 * `window.__ferry`: the deterministic hook for tools (screenshots, tests, the
 * automatic reader later on) and the quickest way to poke the world from the
 * console. The game itself talks to `World` directly (src/world/world.ts);
 * this is the same surface, flattened and JSON-friendly.
 *
 * Typical use from a tool:
 *
 *   await __ferry.ready;
 *   __ferry.setScene('look-back');
 *   __ferry.setEnv({ waterLevel: 0.56 });
 *   __ferry.town.set('mama-risi', { state: 'burned' });
 *   __ferry.freezeTime(12);
 *   const stats = __ferry.renderOnce();
 */
import type { AnchorName, BoatState } from './world/boat';
import type { CameraCue } from './world/camera';
import type { JettyName } from './world/crossing';
import type { Env } from './world/env';
import type { WorldEvents } from './world/events';
import type { BuildingState, GroupStatus } from './world/town';

export interface FerryStats {
  /** Draw calls in the last frame, every pass included (scene, bloom, finishing). */
  drawCalls: number;
  /** Triangles in the last frame, every pass included. */
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
  /** Drawing buffer size in real pixels. */
  width: number;
  height: number;
  pixelRatio: number;
}

export interface CrossingStatus {
  /** 0 at the Old Jetty, 1 at the Far Shore. */
  progress: number;
  /** Minutes after 11:40 pm on the ship's clock. */
  clock: number;
  /** "11:58 pm". */
  clockText: string;
  /** 0..1 how deep in the fog bank. */
  fogDepth: number;
  inFog: boolean;
  mooredAt: JettyName | null;
  destination: JettyName;
  /** Ride smoothness right now, 0 (rough) .. 1 (a quiet glide). */
  smoothness: number;
  /** Time-weighted mean smoothness since leaving the jetty. */
  averageSmoothness: number;
  bumps: number;
  worstBump: number;
  storyMode: boolean;
  reducedMotion: boolean;
}

export interface TownHook {
  /** Every switch: landmark ids and the shared groups (homes-west, canoes, traffic...). */
  readonly ids: readonly string[];
  get(id: string): GroupStatus;
  /** `lit`: true/false or 0..1. `state`: 'lit' | 'dark' | 'burned' | 'flooded'. */
  set(id: string, patch: { lit?: boolean | number; state?: BuildingState }): GroupStatus;
  reset(): void;
  snapshot(): Record<string, GroupStatus>;
  /** id, name and how to recognise the light, for every landmark. */
  landmarks(): Array<{ id: string; title: string; signature: string }>;
}

/** One screenshot moment (tools/shots/moments.json), beyond its scene. */
export interface MomentPatch {
  env?: Partial<Env>;
  town?: Record<string, { lit?: boolean | number; state?: BuildingState }>;
  camera?: string | CameraCue;
  canopy?: 'furled' | 'spread';
  storyMode?: boolean;
  reducedMotion?: boolean;
  /** Look-around offset, radians. */
  look?: { yaw?: number; pitch?: number };
}

/** What a tool can see of the story at one moment. */
export interface GameSnapshot {
  screen: string;
  night: number;
  title: string;
  phase: string;
  held: boolean;
  clock: string;
  route: number;
  place: string;
  cam: string;
  seats: (string | null)[];
  waiting: string[];
  line: { kind: string; speaker: string; text: string; lost: boolean } | null;
  choices: { kind: string; list: { index: number; kind: string; id: string; label: string }[] } | null;
  nextCard: { night: number; nextNight: number | null; nextTitle: string; available: boolean } | null;
  logLength: number;
  lastLog: string;
}

/** Where `runTo` stops: every field given must match. */
export interface GameRunTarget {
  screen?: string;
  night?: number;
  phase?: string;
  /** A line containing this text is on screen. */
  text?: string;
  /** A set of choices of this kind is on screen: 'replies', 'hotspots', 'marks', 'dawn'... */
  choices?: string;
  /** A choice whose label contains this is on offer. */
  choiceLabel?: string;
}

export interface GameRunOptions {
  /** What to take at choices on the way: the first on offer, the silence, or a seeded random one. Default 'first'. */
  pick?: 'first' | 'silence' | 'random';
  /** Choices to take when they are on offer, as `kind:id` ("mark:girl", "dawn:keep") or part of a label. */
  prefer?: string[];
  seed?: number;
  timeoutMs?: number;
  stepMs?: number;
}

/**
 * `__ferry.game`: the story, for tools. null in `?shot=` and `?world=1`
 * pages and until the game has booted (`await __ferry.ready` first, then
 * poll for it). Players do not get it: it exists only with `?debug=1` or
 * `?hook=1`, and in a browser driven by a tool (`navigator.webdriver`).
 *
 *   const g = __ferry.game;
 *   await g.newGame();
 *   await g.runTo({ text: "You said you'd wait for me." }, { prefer: ['mark:girl'] });
 */
export interface GameHook {
  /** The objects themselves (src/game, src/ui, src/save, the real WorldPort), for the console. */
  readonly game: unknown;
  readonly ui: unknown;
  readonly saves: unknown;
  readonly world: unknown;
  state(): GameSnapshot;
  newGame(slot?: number): Promise<boolean>;
  continue(): Promise<boolean>;
  /** One tap. False if there was nothing to move on from yet. */
  advance(): boolean;
  /** Take a choice by ink index, by `kind:id`, by kind, or by part of its label. */
  choose(what: number | string): boolean;
  /** Open any night (keeping the story values), optionally at a knot or knot.stitch. */
  jump(night: number, path?: string): Promise<boolean>;
  /** Run the story and the boat this many times faster (1 = as played). */
  setSpeed(n: number): void;
  /** Tap through lines and take choices until the target shows. */
  runTo(target: GameRunTarget, opts?: GameRunOptions): Promise<{ ok: boolean; state: GameSnapshot; picks: number; why?: string }>;
  /** The last few hundred lines shown, "PREFIX: text". */
  lines(): string[];
  /** Every save point reached, "night:path". */
  savePoints(): string[];
  /** Cue ids the story used that the picture or the sound has no answer to yet. */
  unknown(): { cams: string[]; acts: string[]; looks: string[]; shows: string[]; hotspots: string[]; sfx: string[]; sfxGuessed: string[] };
  audio(): Record<string, unknown>;
  /** Ids of the people in the picture now. */
  people(): string[];
  thumbnail(): string | null;
}

export interface FerryHook {
  /** Phase of the build, for tools that want to know what to expect. */
  readonly phase: number;
  /** The story, once the game has booted (not in `?shot=` / `?world=1`). */
  readonly game: GameHook | null;
  /** Resolves after the ferry model has loaded and a frame has been drawn. */
  readonly ready: Promise<void>;
  readonly isReady: boolean;
  /** Names accepted by `setScene`. */
  readonly scenes: readonly string[];
  readonly scene: string;
  readonly quality: string;
  /** Names accepted by `setCameraCue`. */
  readonly cameraCues: readonly string[];
  /** Jump to a named set-up: resets the env and the town, places the boat and the camera. */
  setScene(name: string): void;
  /** Change part of the shared env. Returns the full env afterwards. */
  setEnv(patch: Partial<Env>): Env;
  getEnv(): Env;
  /** Apply a screenshot moment's extras in one go. */
  apply(patch: MomentPatch): void;
  /** Pin world time at `t` seconds; null lets time run again. */
  freezeTime(t: number | null): void;
  /** Draw one frame now (without advancing time) and return its statistics. */
  renderOnce(): FerryStats;
  /** Run the world forward `seconds` in fixed steps without drawing (tests of the rules). */
  simulate(seconds: number, input?: { steer?: number; power?: number }): void;
  /** Statistics of the most recent frame, from renderer.info. */
  stats(): FerryStats;
  /** World time in seconds. */
  time(): number;
  /** A copy of the boat's position, heading, speed and controls. */
  boat(): BoatState;
  crossing(): CrossingStatus;
  readonly town: TownHook;
  /** Listen to the crossing. Returns a function that stops listening. */
  on<K extends keyof WorldEvents>(type: K, fn: (payload: WorldEvents[K]) => void): () => void;
  /** Every event since the page loaded, oldest first (handy for tools). */
  eventLog(): Array<{ type: keyof WorldEvents; time: number; payload: unknown }>;
  setStoryMode(on: boolean): void;
  setReducedMotion(on: boolean): void;
  setCameraCue(cue: string | CameraCue, seconds?: number): void;
  /** Put the ferry on the safe line at a share of the crossing, under way. */
  teleport(progress: number): void;
  moor(at: JettyName): void;
  ringBell(): void;
  /** Names of the attachment points on the ferry, and where one is in the world. */
  readonly anchors: readonly AnchorName[];
  anchorWorld(name: AnchorName): [number, number, number];
  /** Resolution factor 0.4..1 on top of the tier; null hands it back to the automatic control. */
  setResolutionScale(scale: number | null): void;
  readonly resolutionScale: number;
  /** 0 = full detail, 1 = fewer reflections, 2 = also no mist sheets. */
  setDegrade(level: number): void;
  /** Resolves when nothing is still loading. */
  whenIdle(): Promise<void>;
  /** Testing only: drop the WebGL context, or bring it back. */
  loseContext(): void;
  restoreContext(): void;
  /** Tear the world down and free its GPU memory (testing clean-up). */
  dispose(): void;
}

declare global {
  interface Window {
    __ferry?: FerryHook;
  }
}
