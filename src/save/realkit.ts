// Helpers for the save tests: the REAL story (story/*.ink, compiled from disk)
// played by a bot through the real game with a mock world, keeping every save
// the game writes. Not used by the game.
import { orderForScreen, type Game } from '../game/game';
import { STORY_YEAR_MARK } from '../game/year';
import { autoplay, makeRig, seeded, untilNightEnd, type Policy, type Rig } from '../game/testkit';
import { NightRunner } from '../story/runner';
import { compileNightFromDisk } from '../story/testkit';
import type { SaveGame, StoryGlobals } from './types';

export interface RealSave {
  save: SaveGame;
  night: number;
  /** 'point': the save written as a `# save:` line is shown. 'line': any other autosave. 'finish': a night is over. */
  at: 'point' | 'line' | 'finish';
  /** The save point path for 'point'. */
  path: string;
}

export interface RealRun {
  rig: Rig;
  defaults: StoryGlobals;
  schema: number;
  saves: RealSave[];
}

export const REAL_YEAR = 2026;
export const ALL_NIGHTS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];

export function realDefaults(): StoryGlobals {
  return new NightRunner(compileNightFromDisk(1)).defaults();
}

/** The second time a bot is offered exactly the same things it moves on (later jetties can loop for ever). */
function bounded(policy: Policy): Policy {
  const seen = new Map<string, number>();
  return (set, game: Game) => {
    const key = `${game.night}|${set.kind}|${set.choices.map((c) => `${c.kind}:${c.id}:${c.label}`).join('|')}`;
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    if (n === 0) return policy(set, game);
    const shown = orderForScreen(set);
    const bell = set.kind === 'hotspots' ? shown.find((c) => c.id === 'bell') : undefined;
    return bell ?? shown[n % shown.length]!;
  };
}

/**
 * Plays nights 1 to `lastNight` of the real story with a seeded bot.
 * `epilogue`: force the three values the true last scene needs, so night 13 is played too.
 */
export async function playReal(seed: number, options: { lastNight?: number; epilogue?: boolean; policy?: Policy } = {}): Promise<RealRun> {
  const lastNight = options.lastNight ?? 12;
  const rig = makeRig({ nights: ALL_NIGHTS });
  const saves: RealSave[] = [];
  // The shipped game stamps the story's year on every save (withStoryYear, src/game/year.ts); so do these.
  const copy = (s: SaveGame): SaveGame => {
    const c = JSON.parse(JSON.stringify(s)) as SaveGame;
    c.town.marks[STORY_YEAR_MARK] = REAL_YEAR;
    return c;
  };
  let pointPath: string | null = null;
  const autosave = rig.saves.autosave.bind(rig.saves);
  rig.saves.autosave = (save: SaveGame) => {
    saves.push({ save: copy(save), night: save.night, at: 'line', path: '' });
    return autosave(save);
  };
  rig.game.events.on('savePoint', ({ path }) => {
    pointPath = path;
    const last = saves[saves.length - 1];
    if (last) {
      last.at = 'point';
      last.path = path;
    }
  });
  const finishNight = rig.saves.finishNight.bind(rig.saves);
  rig.saves.finishNight = (save: SaveGame, summary?: string) => {
    const r = finishNight(save, summary);
    if (r.ok) saves.push({ save: copy(r.value), night: save.night, at: 'finish', path: pointPath ?? '' });
    return r;
  };
  if (options.epilogue) {
    rig.game.events.on('phase', ({ phase }) => {
      if (phase !== 'lastbeat' || rig.game.night !== 12) return;
      rig.game.debugSetVar('looked_again_note', true);
      rig.game.debugSetVar('made_promise', true);
      rig.game.debugSetVar('left_alone', false);
    });
  }
  autoplay(rig, bounded(options.policy ?? seeded(seed)));
  let done = untilNightEnd(rig, 30_000);
  await rig.game.newGame(0);
  for (;;) {
    await done;
    const next = rig.game.nextCard;
    if (!next || !next.available || next.nextNight === null || next.nextNight > lastNight) break;
    done = untilNightEnd(rig, 30_000);
    await rig.game.beginNextNight();
  }
  const defaults = realDefaults();
  return { rig, defaults, schema: Number(defaults['story_schema'] ?? 1), saves };
}
