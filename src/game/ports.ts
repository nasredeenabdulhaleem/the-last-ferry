/**
 * What the game layer needs from the rest of the program, as three small
 * interfaces. The game (src/game) and the screen (src/ui) talk to the 3D
 * world, the sound engine and the save system ONLY through these, so the
 * whole story can run and be tested with `MockWorld` and no WebGL at all.
 *
 * Wiring the real world means writing one object that implements `WorldPort`
 * over src/world (see the notes on each method for exactly what is expected),
 * one over src/audio for `AudioPort`, and passing the real SaveManager as the
 * `SavePort` (it already has this shape).
 *
 * Conventions
 *  - Person ids are the lower-case tag ids of story/state.ink section 3:
 *    `risi`, `dauda`, `girl`... `tari` is the player.
 *  - Every method must be safe to call at any time and must never throw. An id
 *    the world does not know (a new `act` the animators have not made yet) is
 *    ignored, perhaps with a console warning in dev.
 *  - Methods that return a Promise resolve when the thing has visibly
 *    finished. The game waits for them, but never longer than
 *    `ACTION_TIMEOUT_MS`, so a missing animation cannot stall the story.
 */
import type {
  LoadedGame,
  ReplayableNight,
  Result,
  SaveGame,
  SaveMeta,
  SlotSummary,
  SlotIndex,
  NewGameInit,
  Settings,
  Volumes,
  StorageStatus,
  FerryFile,
} from '../save';
import type { ActCue, LookCue, Phase, RadioSet } from '../story';

export const ACTION_TIMEOUT_MS = 12_000;

/** What the picture shows of the town. Mirrors the `town_*` variables of state.ink section 5, by name. */
export interface TownView {
  /** `town_shop`: 0 lit, 1 burned (a gap in the lights). */
  shop: number;
  /** `town_water`: jetty steps under water, 1 to 7. */
  water: number;
  /** `town_radio`: 0 Sunny, 1 the stranger, 2 the hidden transmitter. */
  radio: number;
  /** `town_wedding`: 0 not yet, 1 married (bunting), 2 postponed, 3 she left. */
  wedding: number;
  /** `town_nengi`: 0 fine, 1 in the clinic (window lit late), 2 recovered. */
  nengi: number;
  /** `town_resort`: 0 building, 1 party, 2 flooded. */
  resort: number;
  boats: boolean;
  school: boolean;
  clinic: boolean;
  /** `town_crowd`: 0 empty jetty, 1 the usual few, 2 dozens. */
  crowd: number;
}

/** Where the boat is tied up or going, as the story last said. */
export type BoatPlace = 'old_jetty' | 'crossing' | 'fog' | 'far_shore';

/**
 * Everything needed to put the picture back after a reload, in one object.
 * The game keeps it up to date from the story's tags and stores it in the save.
 */
export interface SceneState {
  night: number;
  phase: Phase;
  /** 0 Old Jetty .. about 70 the fog .. 100 the Far Shore. */
  route: number;
  /** "2340" style, or '' before the first clock tag. */
  clock: string;
  place: BoatPlace;
  /** The last `# cam:` shot, or ''. */
  cam: string;
  radio: RadioSet;
  /** Person ids in seats 1 to 3; null for an empty seat. */
  seats: (string | null)[];
  /** People standing on the jetty (not yet seated), in the order the story named them. */
  waiting: string[];
  /** One-off things shown by `# show:` and not yet hidden. */
  shown: string[];
  town: TownView;
}

/** A person or thing on the jetty that can be looked at or tapped. */
export interface Hotspot {
  /** `dauda`, `risi`, `bell`... */
  id: string;
  /** The story's label, e.g. "Mama Risi, on the bench". */
  label: string;
}

/** A point on the screen in CSS pixels, from the top left of the window. */
export interface ScreenPoint {
  x: number;
  y: number;
  /** False when the thing is behind the camera or off screen: the UI then lists it instead. */
  visible: boolean;
}

export interface RideReading {
  /** 0 (thrown about) .. 1 (a quiet glide), right now. `RideState.smoothness` of src/world/ride.ts. */
  smoothness: number;
  /** 0 clear air .. 1 the middle of the fog bank. `env.fogDepth`. */
  fogDepth: number;
}

/**
 * Draws one ledger object so it can be turned and looked at closely. The 3D
 * team supplies one per object id through `WorldPort.objectRenderer`; until
 * then the UI draws its own (the banknote) or a plain card.
 */
export interface ObjectRenderer {
  /** Put a canvas (or any element) inside `host` and start drawing. */
  mount(host: HTMLElement): void;
  /** Called on every change. Angles in radians, zoom 1 = fits the view, up to about 6. panX/panY are -1..1. */
  setView(view: { yaw: number; pitch: number; zoom: number; panX: number; panY: number }): void;
  /**
   * Optional. True when the detail that matters (the year on the note) can be
   * read in the current view. The UI uses it to decide the object has been
   * "looked at closely".
   */
  detailVisible?(): boolean;
  dispose(): void;
}

export interface WorldPort {
  // ------------------------------------------------------------ the night
  /**
   * A night begins or is resumed. Set the whole picture from `scene`: night
   * number (the world picks that night's weather and base water from it),
   * town, where the boat is, who sits and who waits, the camera. Called once
   * per night start and once after every load; must be idempotent.
   */
  restoreScene(scene: SceneState): Promise<void> | void;
  /** Override the weather the night would pick (`WEATHERS` of src/world/env.ts). Debug and special scenes only. */
  setWeather(weather: string): void;
  /** Jetty steps under water, 1 to 7 (`town_water`). The world maps it to env.waterLevel. */
  setWaterLevel(steps: number): void;
  /** A `town_*` variable changed (or the night began). */
  setTown(town: TownView): void;
  /**
   * `# phase:<name>`: a phase of the night begins. `recap` is the radio over a
   * dark picture. `jetty`, `dawn` and `lastbeat` are time cuts: the boat is
   * moored at the Old Jetty (dawn: every window dark; lastbeat: first grey light).
   */
  setPhase(phase: Phase): void;
  /** `# clock:hhmm` for the wheelhouse clock. */
  setClock(clock: string): void;

  // ------------------------------------------------------------ the jetty
  /** Who stands on the jetty waiting. Replaces the previous list. */
  setWaiting(people: readonly string[]): void;
  /**
   * The things that can be looked at or tapped right now (people, the bell).
   * [] removes them all. The world may highlight them; the UI draws the labels.
   */
  setHotspots(hotspots: readonly Hotspot[]): void;
  /** Where a hotspot is on screen now. Asked every frame while hotspots are shown. null if unknown. */
  hotspotScreenPosition(id: string): ScreenPoint | null;
  /** The player clicked or tapped a hotspot in the 3D picture itself. Returns a function that stops listening. */
  onHotspotPick(listener: (id: string) => void): () => void;

  // ------------------------------------------------------------ the seats
  /** Seat `index` (0, 1 or 2) is taken by `person`, or emptied with null. The person walks there from the jetty. */
  setSeat(index: number, person: string | null): void;

  // ------------------------------------------------------------ cues from the story
  /** `# act:<who>:<action>`, e.g. ('girl', 'palm_on_wood'). Unknown actions are ignored. */
  act(cue: ActCue): void;
  /** `# look:<who>:<target>`. With `tari` first it is the player's eye: the camera turns to the target. */
  look(cue: LookCue): void;
  /** `# cam:<shot>` or `# cam:close:<id>` (given whole: 'close:dauda'). */
  cam(shot: string): void;
  /** `# show:<thing>` (true) and `# hide:<thing>` (false): a one-off change to the picture. */
  show(thing: string, visible: boolean): void;

  // ------------------------------------------------------------ the boat
  /**
   * `# route:NN`. The story sets the pace: ease the boat along its path
   * toward this progress (0 Old Jetty, about 70 the fog, 100 the Far Shore).
   * The player steers for the quality of the ride, never for speed.
   * `cut` is true when time has jumped (the line also begins `jetty`, `dawn`
   * or `lastbeat`): place the boat there at once, do not sail it.
   */
  setRoute(progress: number, cut: boolean): void;
  /** `# do:cast_off`: leave whichever jetty the boat is at. Resolves when clear of it. */
  castOff(): Promise<void>;
  /** `# do:dock`: come alongside the jetty ahead. Resolves when at rest. */
  dock(): Promise<void>;
  /** `# do:enter_fog` (11:58). Resolves when the boat is inside the bank. */
  enterFog(): Promise<void>;
  /** `# do:leave_fog`. Resolves when it is out. */
  leaveFog(): Promise<void>;
  /** The bell on the boat (Space, or the Bell button). The sound is the AudioPort's; this is the swing of the bell. */
  ringBell(): void;
  /** The Slow button on a phone: hold the engine back while true. */
  setSlow(slow: boolean): void;

  // ------------------------------------------------------------ the ride
  /** How the boat rides now. Read before every line of the crossing. */
  ride(): RideReading;
  /** The hull touched something (severity 0..1). Never a failure. Returns a function that stops listening. */
  onBump(listener: (severity: number) => void): () => void;

  // ------------------------------------------------------------ comfort
  /** Story mode: the boat steers itself and the ride stays smooth. */
  setAutopilot(on: boolean): void;
  /** Calm the camera and the rocking. */
  setReducedMotion(on: boolean): void;
  /** The game is paused or a full-screen menu is open: hold the boat and time still. */
  setPaused(paused: boolean): void;
  /**
   * While true the player may steer (crossing and fog). While false the UI
   * owns the pointer (jetty, ledger, menus) and steering input is ignored.
   */
  setSteeringEnabled(enabled: boolean): void;

  // ------------------------------------------------------------ pictures
  /**
   * A small picture of how the town looks now, for the Continue card: a
   * data URL (png, jpeg or webp), at most about 20 KB (320x180 jpeg is right).
   * null if it cannot be made.
   */
  captureThumbnail(): string | null;
  /** A 3D model of a ledger object to turn in the hand, or null to let the UI draw its own. */
  objectRenderer(itemId: string): ObjectRenderer | null;
}

/** What the game tells the sound engine about one line. */
export interface SpokenLine {
  /** `risi`, `sunny`... */
  speakerId: string;
  text: string;
  /** The id of a recording that may replace the murmur (src/audio/lineId.ts: `voiceLineId(text, tags)`). */
  lineId: string;
  /** Heard through the radio. */
  radio: boolean;
  /** Drowned by a rough ride: play spray, not the voice. */
  lost: boolean;
  /** How long the line will stay on screen in timed mode, in ms. */
  durationMs: number;
}

export interface CaptionEvent {
  /** The text to show, e.g. "[bell]". */
  text: string;
  /** Seconds to keep it up. */
  duration: number;
  /** Background detail: shown only if the player asked for all captions. */
  quiet: boolean;
}

export interface AudioPort {
  /** Call from the first tap or key: browsers only start sound after one. */
  unlock(): void;
  /** `# sfx:<id>` as the story wrote it (lower_snake). The adapter maps story ids to the engine's cue names. */
  sfx(id: string): void;
  /** `# music:<id>`: that person's phrase, once. null (from `# music:none`) clears it. */
  music(id: string | null): void;
  /** `# radio:on|cut|static|off`: the set itself. */
  radio(state: RadioSet): void;
  /**
   * A spoken line begins. When a recording plays for it, the port may return
   * a promise of the recording's length in seconds: in timed mode the line
   * then stays up until the voice has finished.
   */
  speak(line: SpokenLine): void | Promise<number>;
  /** Optional. Every `# sfx:<id>` the night about to be played can ask for, so their sound files can be fetched ahead in idle moments. */
  prepare?(sfxIds: readonly string[]): void;
  /**
   * Optional. Every line the night about to be played can speak, in the order the story file has
   * them, so recorded voices can be fetched a few lines ahead of the one being spoken.
   */
  prepareVoices?(lines: readonly { speakerId: string; lineId: string }[]): void;
  /** The line was skipped or ended early. */
  stopSpeech(): void;
  /** The bell on the boat. */
  bell(): void;
  setNight(night: number): void;
  setPhase(phase: Phase): void;
  setVolumes(volumes: Volumes): void;
  setPaused(paused: boolean): void;
  /** Captions for sounds the engine makes by itself (thunder, the hull). Returns a function that stops listening. */
  onCaption(listener: (event: CaptionEvent) => void): () => void;
}

/**
 * The part of the save system the game uses. `SaveManager` from src/save
 * already has exactly these methods: pass it as it is.
 */
export interface SavePort {
  readonly storageStatus: StorageStatus;
  takeStorageWarning(): string | null;
  readonly settings: {
    get(): Settings;
    update(patch: Partial<Omit<Settings, 'version' | 'volume'>> & { volume?: Partial<Volumes> }): Settings;
    reset(): Settings;
  };
  getContinue(): SaveMeta | null;
  listSlots(): SlotSummary[];
  load(id: string): Result<LoadedGame>;
  newGame(slot: SlotIndex, init: NewGameInit, options?: { overwrite?: boolean }): Result<SaveGame>;
  deleteSlot(slot: SlotIndex): Result<void>;
  autosave(save: SaveGame): void;
  saveNow(save: SaveGame): Result<SaveGame>;
  beginNight(save: SaveGame): Result<SaveGame>;
  finishNight(save: SaveGame, summary?: string): Result<SaveGame>;
  flush(): Result<void>;
  listReplayableNights(lineId: string): ReplayableNight[];
  startReplay(slot: SlotIndex, night: number, options?: { fromLineId?: string }): Result<SaveGame>;
  deleteBranch(id: string): Result<void>;
  exportCode(lineId: string): Promise<Result<string>>;
  exportFile(slot: SlotIndex): Promise<Result<FerryFile>>;
  importCode(text: unknown, slot: SlotIndex, options?: { overwrite?: boolean }): Result<SaveGame>;
  importFile(file: unknown, slot: SlotIndex, options?: { overwrite?: boolean }): Promise<Result<SaveGame>>;
}

/** Time, so tests can run a whole night in a millisecond. */
export interface Scheduler {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export const realScheduler: Scheduler = {
  now: () => (typeof performance !== 'undefined' ? performance.now() : Date.now()),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};
