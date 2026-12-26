// Helpers for the save tests: a seeded random source and a fake 12-night
// playthrough that yields a save at every scene boundary. Not used by the game.
import { SAVE_VERSION, SCENES, TOTAL_NIGHTS, type SaveGame, type SlotIndex, type StoryGlobals } from './types';

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const NIGHT_TITLES = [
  'Exact Change', 'Smoke', 'The Wrong Suit', 'Yellow Boots', 'Gate Nine', 'The Same Woman',
  'Dead Air', 'The Man Who Owned the Far Shore', 'What You Told Me Not to Say', 'Full Boat', 'The Third Seat', 'Nobody from Tomorrow',
];

export const STORY_DEFAULTS: StoryGlobals = { story_schema: 1, proof: 0, kept_note: false, shop: 'unknown', trust_dauda: 0, believed: 0 };

const WORDS = ['ferry', 'lagoon', 'Tari', 'Dauda', 'fare', 'tomorrow', 'fog', 'jetty', 'lantern', 'ledger', 'shore', 'Nengi', '“quoted”', 'naïve', '渡し船', '🌫️'];

export function pick<T>(r: () => number, items: readonly T[]): T {
  return items[Math.floor(r() * items.length)]!;
}

export function words(r: () => number, count: number): string {
  let out = '';
  for (let i = 0; i < count; i++) out += (i ? ' ' : '') + pick(r, WORDS);
  return out;
}

/** Text shaped like `story.state.toJson()`: nested JSON that grows as the story goes on. */
export function fakeInkState(r: () => number, turn: number): string {
  const visits: Record<string, number> = {};
  for (let i = 0; i < 20 + turn * 3; i++) visits[`night${1 + (i % 12)}.${pick(r, SCENES)}.beat_${i}`] = 1 + Math.floor(r() * 3);
  const vars: Record<string, unknown> = {};
  for (let i = 0; i < 40; i++) vars[`var_${i}`] = r() < 0.3 ? r() < 0.5 : r() < 0.5 ? Math.floor(r() * 9) : `^${words(r, 2)}`;
  return JSON.stringify({
    flows: {
      DEFAULT_FLOW: {
        callstack: { threads: [{ callstack: [{ exp: false, type: 0, cPath: `night.${turn}`, idx: turn }], threadIndex: 0 }], threadCounter: turn },
        outputStream: [`^${words(r, 12)}`, '\n'],
        choiceThreads: {},
        currentChoices: [],
      },
    },
    currentFlowName: 'DEFAULT_FLOW',
    variablesState: vars,
    evalStack: [],
    visitCounts: visits,
    turnIndices: {},
    turnIdx: turn,
    storySeed: Math.floor(r() * 100),
    previousRandom: Math.floor(r() * 1e9),
    inkSaveVersion: 10,
    inkFormatVersion: 21,
  });
}

export function freshSave(r: () => number, id = 'm-testline01', slot: SlotIndex = 0): SaveGame {
  return {
    version: SAVE_VERSION,
    id,
    slot,
    kind: 'main',
    branch: null,
    createdAt: 1_790_000_000_000,
    updatedAt: 1_790_000_000_000,
    playtimeMs: 0,
    night: 1,
    nightTitle: NIGHT_TITLES[0]!,
    scene: 'recap',
    resume: { inkState: fakeInkState(r, 0), marker: 'night1.recap' },
    story: { schema: 1, globals: { ...STORY_DEFAULTS } },
    ledger: { fares: [], clues: [], objects: [], nights: [] },
    town: { lights: 1, fog: 0, water: 0, marks: {} },
    thumbnail: null,
  };
}

export interface Step {
  save: SaveGame;
  night: number;
  scene: string;
  /** 'begin' at the first scene of a night, 'finish' after its last, else 'scene'. */
  boundary: 'begin' | 'scene' | 'finish';
}

/**
 * A whole fake playthrough: one save at every scene boundary of every night,
 * plus one when each night is finished. Every save is a new object.
 */
export function* playthrough(seed: number, start?: SaveGame, nights = TOTAL_NIGHTS): Generator<Step> {
  const r = rng(seed);
  let save = start ?? freshSave(r);
  let turn = 0;
  const done = save.ledger.nights.some((n) => n.night === save.night && n.finished);
  for (let night = save.night + (done ? 1 : 0); night <= nights; night++) {
    const title = NIGHT_TITLES[night - 1] ?? `Night ${night}`;
    for (const scene of SCENES) {
      turn++;
      const first = scene === SCENES[0];
      const nightsList = first
        ? [...save.ledger.nights.filter((n) => n.night !== night), { night, title, finished: false, choices: [], summary: '', finishedAt: null }]
        : save.ledger.nights.map((n) => (n.night === night ? { ...n, choices: [...n.choices, `c${turn}_${Math.floor(r() * 3)}`] } : n));
      save = {
        ...save,
        night,
        nightTitle: title,
        scene,
        playtimeMs: save.playtimeMs + Math.floor(r() * 240_000),
        resume: { inkState: fakeInkState(r, turn), marker: `night${night}.${scene}` },
        story: {
          schema: 1,
          globals: { ...save.story.globals, proof: Math.floor(r() * 5), [`seen_${night}_${scene}`]: true, trust_dauda: Math.round(r() * 100) / 10, shop: pick(r, ['saved', 'gap', words(r, 2)]) },
        },
        ledger: {
          fares: scene === 'jetty' ? [...save.ledger.fares, { night, passenger: `passenger-${night}`, amount: Math.floor(r() * 500), note: words(r, 4) }] : save.ledger.fares,
          clues: scene === 'fog' ? [...save.ledger.clues, { id: `clue-${night}`, night, marked: r() < 0.5 }] : save.ledger.clues,
          objects: scene === 'dawn' ? [...save.ledger.objects, { id: `object-${night}`, night, kept: r() < 0.5 }] : save.ledger.objects,
          nights: nightsList,
        },
        town: { lights: Math.round(r() * 100) / 100, fog: Math.round(r() * 100) / 100, water: Math.round((r() * 2 - 1) * 100) / 100, marks: { ...save.town.marks, [`n${night}`]: pick(r, ['saved', 'dark', true, 3]) } },
        thumbnail: r() < 0.3 ? `data:image/png;base64,${'iVBORw0KGgo'.repeat(1 + Math.floor(r() * 20))}=` : null,
      };
      yield { save, night, scene, boundary: first ? 'begin' : 'scene' };
    }
    save = {
      ...save,
      ledger: {
        ...save.ledger,
        nights: save.ledger.nights.map((n) => (n.night === night ? { ...n, finished: true, finishedAt: 1_790_000_000_000 + turn * 1000, summary: words(r, 6) } : n)),
      },
    };
    yield { save, night, scene: 'lastbeat', boundary: 'finish' };
  }
}
