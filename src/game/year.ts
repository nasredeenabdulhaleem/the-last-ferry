/**
 * The story's own year.
 *
 * The ledger is headed with a year, the banknote of night 1 is printed "next
 * year", and none of that may move when the device's clock passes New Year or
 * the save is carried to another device. So the year is fixed once, at New
 * game (the device's year at that moment), and travels inside the save:
 *
 *     save.town.marks.year          (STORY_YEAR_MARK)
 *
 * `town.marks` is the save format's free-form area ("anything else the
 * renderer wants"), so no new save version is needed; export codes and files
 * carry it like every other mark. The game rebuilds `town` from the story on
 * every save, so `withStoryYear` wraps the save port and stamps the year of
 * the line being played onto every save that passes through.
 *
 * Saves made before this existed have no mark: on load the year is derived
 * once from `createdAt` (the moment New game was pressed) and written back.
 *
 * What is derived from it:
 *     ledger pages of nights 1-12    storyYear
 *     the banknote's small print     storyYear + 1   (noteYear)
 *     the ledger page one year later storyYear + 1   (ledgerYear(13); the UI goes back to
 *                                    storyYear once the epilogue has walked into night 1's past)
 * The ticket and the wristband carry a day and a month only (src/world/items.ts).
 */
import type { SaveGame } from '../save';
import type { SavePort } from './ports';

export const STORY_YEAR_MARK = 'year';

const sane = (y: unknown): y is number => typeof y === 'number' && Number.isInteger(y) && y >= 1900 && y <= 9999;

let current: number | null = null;
let deviceYear = (): number => new Date().getFullYear();

/** The year of the line being played. Before any line is open: the device's year. */
export function storyYear(): number {
  return current ?? deviceYear();
}

/** The year printed on the banknote: the year after the story's. */
export function noteYear(year: number = storyYear()): number {
  return year + 1;
}

/** The year at the head of a ledger page. The last page is written one year later. */
export function ledgerYear(night: number, year: number = storyYear()): number {
  return night > 12 ? year + 1 : year;
}

/** The year stored in a save, or null for a save from before the year was kept. */
export function yearOfSave(save: Pick<SaveGame, 'town'>): number | null {
  const y = save.town?.marks?.[STORY_YEAR_MARK];
  return sane(y) ? y : null;
}

function stamped<S extends Pick<SaveGame, 'town'>>(save: S, year: number): S {
  if (yearOfSave(save) === year) return save;
  return { ...save, town: { ...save.town, marks: { ...save.town.marks, [STORY_YEAR_MARK]: year } } };
}

/** For tests and tools. */
export function resetStoryYear(year: number | null = null): void {
  current = year;
}

/**
 * Wrap the save port so that every line carries its story year.
 * `now` is the device clock (tests pass their own).
 */
export function withStoryYear<T extends SavePort>(saves: T, now: () => Date = () => new Date()): T {
  deviceYear = () => now().getFullYear();
  const derive = (save: SaveGame): number => {
    const made = new Date(save.createdAt).getFullYear();
    return sane(made) && save.createdAt > 0 ? made : deviceYear();
  };
  /** Take the year of a save that was just opened; derive and store it if it has none. */
  const adopt = (save: SaveGame, fallback: number | null = null): SaveGame => {
    const have = yearOfSave(save);
    if (have !== null) {
      current = have;
      return save;
    }
    current = fallback ?? derive(save);
    const fixed = stamped(save, current);
    const r = saves.saveNow(fixed);
    return r.ok ? stamped(r.value, current) : fixed;
  };
  const stamp = (save: SaveGame): SaveGame => stamped(save, yearOfSave(save) ?? current ?? derive(save));

  const over: Partial<SavePort> = {
    newGame(slot, init, options) {
      const year = deviceYear();
      const town = init.town ?? { lights: 1, fog: 0, water: 0, marks: {} };
      const r = saves.newGame(slot, { ...init, town: stamped({ town }, year).town }, options);
      if (r.ok) current = yearOfSave(r.value) ?? year;
      return r;
    },
    load(id) {
      const r = saves.load(id);
      if (!r.ok) return r;
      return { ok: true, value: { ...r.value, save: adopt(r.value.save) } };
    },
    startReplay(slot, night, options) {
      // A replay is the same story: it keeps the year of the line it branches from.
      const before = current;
      const r = saves.startReplay(slot, night, options);
      if (!r.ok) return r;
      let parent: number | null = null;
      if (yearOfSave(r.value) === null && r.value.branch) {
        const p = saves.load(r.value.branch.parentId);
        parent = p.ok ? (yearOfSave(p.value.save) ?? derive(p.value.save)) : before;
      }
      return { ok: true, value: adopt(r.value, parent) };
    },
    autosave: (save) => saves.autosave(stamp(save)),
    saveNow: (save) => saves.saveNow(stamp(save)),
    beginNight: (save) => saves.beginNight(stamp(save)),
    finishNight: (save, summary) => saves.finishNight(stamp(save), summary),
  };

  return new Proxy(saves, {
    get(target, prop) {
      if (Object.prototype.hasOwnProperty.call(over, prop)) return (over as Record<PropertyKey, unknown>)[prop];
      const v = Reflect.get(target, prop, target) as unknown;
      return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(target) : v;
    },
  });
}
