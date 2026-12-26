import { describe, expect, it } from 'vitest';
import { MemoryBackend, SafeStorage, createSaveManager, type SaveGame } from '../save';
import { ledgerYear, noteYear, resetStoryYear, storyYear, withStoryYear, yearOfSave, STORY_YEAR_MARK } from './year';

const TOWN = { lights: 1, fog: 0, water: 0, marks: { night: 1, shop: 0 } };
const init = { inkState: '{}', nightTitle: 'Exact Change', town: TOWN };

function setup(clock: { now: Date }) {
  const storage = SafeStorage.over(new MemoryBackend());
  const raw = createSaveManager({ storage });
  return { storage, raw, saves: withStoryYear(raw, () => clock.now) };
}

/** What the game does on every save: rebuilds `town` from the story, without the year. */
const rebuilt = (save: SaveGame): SaveGame => ({ ...save, town: { ...TOWN, marks: { ...TOWN.marks } } });

describe('the story year', () => {
  it('is fixed at New game and does not move at New Year', () => {
    resetStoryYear();
    const clock = { now: new Date(2026, 11, 31, 23, 50) };
    const { saves, raw } = setup(clock);
    const made = saves.newGame(0, init);
    if (!made.ok) throw new Error(made.error.detail ?? made.error.code);
    expect(yearOfSave(made.value)).toBe(2026);
    expect(storyYear()).toBe(2026);
    expect(noteYear()).toBe(2027);
    expect(ledgerYear(1)).toBe(2026);
    expect(ledgerYear(13)).toBe(2027);

    // After midnight: the device says 2027, the story still says 2026.
    clock.now = new Date(2027, 0, 1, 0, 10);
    saves.autosave(rebuilt(made.value));
    saves.flush();
    resetStoryYear();
    expect(storyYear()).toBe(2027); // nothing open: the device's year
    const again = saves.load(made.value.id);
    if (!again.ok) throw new Error('load');
    expect(yearOfSave(again.value.save)).toBe(2026);
    expect(storyYear()).toBe(2026);
    // It is really in what was stored, not only in memory.
    const stored = raw.load(made.value.id);
    expect(stored.ok && stored.value.save.town.marks[STORY_YEAR_MARK]).toBe(2026);
    for (const write of [saves.saveNow, saves.beginNight, saves.finishNight] as const) {
      const r = write(rebuilt(again.value.save));
      expect(r.ok && yearOfSave(r.value)).toBe(2026);
    }
  });

  it('travels to another device in an export code', async () => {
    resetStoryYear();
    const a = setup({ now: new Date(2026, 5, 1) });
    const made = a.saves.newGame(0, init);
    if (!made.ok) throw new Error('new');
    const code = await a.saves.exportCode(made.value.id);
    if (!code.ok) throw new Error('export');
    resetStoryYear();
    const b = setup({ now: new Date(2031, 2, 3) });
    const got = b.saves.importCode(code.value, 1);
    if (!got.ok) throw new Error(got.error.detail ?? 'import');
    const opened = b.saves.load(got.value.id);
    expect(opened.ok && yearOfSave(opened.value.save)).toBe(2026);
    expect(storyYear()).toBe(2026);
  });

  it('gives an old save a year once, from the day it was begun, and stores it', () => {
    resetStoryYear();
    const clock = { now: new Date(2028, 3, 3) };
    const { saves, raw } = setup(clock);
    // A save from before the year was kept: made with the bare manager.
    const old = raw.newGame(2, init);
    if (!old.ok) throw new Error('new');
    expect(yearOfSave(old.value)).toBeNull();
    const begun = new Date(old.value.createdAt).getFullYear();
    const opened = saves.load(old.value.id);
    expect(opened.ok && yearOfSave(opened.value.save)).toBe(begun);
    expect(storyYear()).toBe(begun);
    clock.now = new Date(2035, 0, 1);
    resetStoryYear();
    const stored = raw.load(old.value.id);
    expect(stored.ok && yearOfSave(stored.value.save)).toBe(begun);
    const later = saves.load(old.value.id);
    expect(later.ok && yearOfSave(later.value.save)).toBe(begun);
  });

  it('keeps separate years for separate slots', () => {
    resetStoryYear();
    const clock = { now: new Date(2026, 0, 5) };
    const { saves } = setup(clock);
    const one = saves.newGame(0, init);
    clock.now = new Date(2029, 0, 5);
    const two = saves.newGame(1, init);
    if (!one.ok || !two.ok) throw new Error('new');
    expect(storyYear()).toBe(2029);
    saves.load(one.value.id);
    expect(storyYear()).toBe(2026);
    saves.load(two.value.id);
    expect(storyYear()).toBe(2029);
  });
});
