// The shapes that are written to the device and carried in export codes.
// Changing any of them means a new SAVE_VERSION and a migration in migrate.ts.

/** Version of the SaveGame shape below. Older saves are upgraded on load. */
export const SAVE_VERSION = 3 as const;

export const SLOT_COUNT = 3;
export type SlotIndex = 0 | 1 | 2;
export const SLOTS: readonly SlotIndex[] = [0, 1, 2];

/** Nights the game ships with. Saves accept up to MAX_NIGHT so more can be added. */
export const TOTAL_NIGHTS = 12;
export const MAX_NIGHT = 99;

/** The scenes of a night, in order. A save stores the scene as a plain string. */
export const SCENES = ['recap', 'jetty', 'crossing', 'fog', 'dawn', 'lastbeat'] as const;
export type KnownScene = (typeof SCENES)[number];

/** An ink global variable value. */
export type StoryValue = number | string | boolean;
export type StoryGlobals = Record<string, StoryValue>;

export interface FareEntry {
  night: number;
  /** Passenger id from the story, e.g. "banker". */
  passenger: string;
  amount: number;
  note: string;
}

export interface ClueEntry {
  id: string;
  night: number;
  /** The player marked this clue in the ledger. */
  marked: boolean;
}

export interface ObjectEntry {
  id: string;
  night: number;
  /** false when the player gave it away or handed it in. */
  kept: boolean;
}

export interface NightRecord {
  night: number;
  title: string;
  finished: boolean;
  /** Ids of the choices made this night, in order. */
  choices: string[];
  /** One line for the replay list. */
  summary: string;
  finishedAt: number | null;
}

export interface Ledger {
  fares: FareEntry[];
  clues: ClueEntry[];
  objects: ObjectEntry[];
  /** One record per night started, ordered by night. */
  nights: NightRecord[];
}

/** A small summary the start screen uses to draw how the town looks now. */
export interface TownState {
  /** Share of the town's lights that are on, 0 to 1. */
  lights: number;
  /** Fog thickness, 0 to 1. */
  fog: number;
  /** Water level, -1 (low) to 1 (flood). */
  water: number;
  /** Anything else the renderer wants, e.g. { shop: "saved" }. At most 64 entries. */
  marks: Record<string, StoryValue>;
}

export interface ResumePoint {
  /** `story.state.toJson()` from inkjs. Stored and returned untouched, never parsed. */
  inkState: string;
  /** Free label from the caller for where in the scene this is, e.g. a knot name. */
  marker: string;
}

export interface BranchInfo {
  /** Id of the line this replay was started from. */
  parentId: string;
  /** The night the replay starts at. */
  fromNight: number;
  /** Shown in lists, e.g. "Replay of night 4: Yellow Boots". */
  label: string;
  createdAt: number;
}

/** One line of play: the main line of a slot, or a replay branch. */
export interface SaveGame {
  version: typeof SAVE_VERSION;
  /** Id of this line. Stable for the life of the line on this device. */
  id: string;
  slot: SlotIndex;
  kind: 'main' | 'replay';
  /** null for the main line. */
  branch: BranchInfo | null;
  createdAt: number;
  updatedAt: number;
  playtimeMs: number;
  night: number;
  /** May be empty in upgraded old saves; show "Night N" then. */
  nightTitle: string;
  scene: string;
  resume: ResumePoint;
  story: {
    /** `story_schema` of the ink story that wrote this save. */
    schema: number;
    /** Every ink global variable. */
    globals: StoryGlobals;
  };
  ledger: Ledger;
  town: TownState;
  /** Optional tiny picture (data URL, at most about 20 KB). */
  thumbnail: string | null;
}

/** The state at the start of a night, kept so the night can be replayed. */
export interface NightCheckpoint {
  night: number;
  save: SaveGame;
}

/** What an export code or a .ferry file carries. */
export interface SaveBundle {
  lines: { save: SaveGame; checkpoints: NightCheckpoint[] }[];
}

/** What lists and the start screen need, without the heavy parts. */
export interface SaveMeta {
  id: string;
  slot: SlotIndex;
  kind: 'main' | 'replay';
  /** Branch label, or '' for a main line. */
  label: string;
  parentId: string | null;
  night: number;
  nightTitle: string;
  scene: string;
  playtimeMs: number;
  createdAt: number;
  updatedAt: number;
  town: TownState;
  thumbnail: string | null;
  finishedNights: number[];
}

// ---- limits (also enforced on imported data) ----
export const LIMITS = {
  inkStateChars: 600_000,
  globals: 2_000,
  globalStringChars: 2_000,
  ledgerEntries: 1_000,
  choicesPerNight: 500,
  marks: 64,
  /** Length of the data URL text; about 20 KB of image. */
  thumbnailChars: 28_000,
  /** One stored record. */
  recordChars: 1_500_000,
  branchesPerSlot: 8,
  bundleLines: 1 + 8,
  /** Decompressed size of an import. */
  importBytes: 8_000_000,
  /** Characters of a pasted code. */
  codeChars: 4_000_000,
  fileBytes: 8_000_000,
} as const;

// ---- errors ----
export type SaveErrorCode =
  | 'not-found'
  | 'corrupt'
  | 'invalid'
  | 'too-new'
  | 'story-too-new'
  | 'too-large'
  | 'write-failed'
  | 'slot-occupied'
  | 'bad-slot'
  | 'night-not-replayable'
  | 'too-many-branches'
  | 'not-a-branch'
  | 'code-empty'
  | 'code-malformed'
  | 'code-truncated'
  | 'code-checksum'
  | 'code-version'
  | 'code-story'
  | 'file-unreadable';

export interface SaveError {
  code: SaveErrorCode;
  /** Plain English, safe to show to the player. */
  message: string;
  /** For logs and bug reports; not for the player. */
  detail: string | null;
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: SaveError };
