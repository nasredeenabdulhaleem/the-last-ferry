import { describe, expect, it } from 'vitest';
import { MemoryBackend, NAMESPACE, SafeStorage, probeStorage, type StorageBackend } from './backend';
import { decodeSaveCode, encodeSaveCode } from './code';
import { SAVE_V1 } from './fixtures/v1';
import { SAVE_V2 } from './fixtures/v2';
import { SaveManager, type SaveManagerOptions } from './manager';
import { SETTINGS_KEY, DEFAULT_SETTINGS } from './settings';
import { atSavePoint, sameShortContent } from './short';
import { SAVE_TEXT } from './strings';
import { NIGHT_TITLES, STORY_DEFAULTS, fakeInkState, freshSave, playthrough, rng, type Step } from './testkit';
import { LIMITS, SCENES, type SaveGame, type SlotIndex } from './types';
import { crc32Text } from './crc';

class Clock {
  t = 1_800_000_000_000;
  private queue: { at: number; fn: () => void; id: number }[] = [];
  private next = 1;
  readonly timers = {
    set: (fn: () => void, ms: number): unknown => {
      const id = this.next++;
      this.queue.push({ at: this.t + ms, fn, id });
      return id;
    },
    clear: (handle: unknown): void => {
      this.queue = this.queue.filter((q) => q.id !== handle);
    },
  };
  advance(ms: number): void {
    const end = this.t + ms;
    for (;;) {
      const due = this.queue.filter((q) => q.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      this.queue = this.queue.filter((q) => q !== due);
      this.t = due.at;
      due.fn();
    }
    this.t = end;
  }
}

class CountingBackend extends MemoryBackend {
  writes = 0;
  override setItem(key: string, value: string): void {
    if (!key.endsWith(':probe')) this.writes++;
    super.setItem(key, value);
  }
}

function domError(name: string): Error {
  const e = new Error(name);
  e.name = name;
  return e;
}

/** A store with a limited size, like a full localStorage. */
class SmallBackend extends MemoryBackend {
  constructor(private readonly capacity: number) {
    super();
  }
  override setItem(key: string, value: string): void {
    let used = 0;
    for (const [k, v] of this.map) if (k !== key) used += k.length + v.length;
    if (used + key.length + value.length > this.capacity) throw domError('QuotaExceededError');
    super.setItem(key, value);
  }
}

let idCounter = 0;
const STORY = { schema: 1, defaults: STORY_DEFAULTS };

function open(backend: StorageBackend | null = new MemoryBackend(), clock = new Clock(), extra: Partial<SaveManagerOptions> = {}): { m: SaveManager; clock: Clock } {
  const m = new SaveManager({
    storage: SafeStorage.over(backend),
    story: STORY,
    now: () => clock.t,
    randomId: () => `t${(idCounter++).toString(36).padStart(7, '0')}`,
    timers: clock.timers,
    lifecycle: null,
    ...extra,
  });
  return { m, clock };
}

function must<T>(r: { ok: true; value: T } | { ok: false; error: { code: string; detail: string | null } }): T {
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.detail}`);
  return r.value;
}

function start(m: SaveManager, slot: SlotIndex = 0, seed = 1): SaveGame {
  return must(m.newGame(slot, { inkState: fakeInkState(rng(seed), 0), nightTitle: NIGHT_TITLES[0]! }));
}

/** Plays a fake story on a line through the manager the way the game would. */
function play(m: SaveManager, from: SaveGame, seed: number, untilNight: number, onStep?: (s: Step) => void): SaveGame {
  let last = from;
  for (const step of playthrough(seed, from, untilNight)) {
    if (step.boundary === 'begin') last = must(m.beginNight(step.save));
    else if (step.boundary === 'finish') last = must(m.finishNight(step.save));
    else {
      m.autosave(step.save);
      must(m.flush());
      last = must(m.load(step.save.id)).save;
    }
    onStep?.(step);
  }
  return last;
}

function snapshot(backend: MemoryBackend, contains: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of backend.map) if (k.includes(contains)) out[k] = v;
  return out;
}

function lineKeys(id: string, slot = 0): { a: string; b: string; ptr: string } {
  const base = `${NAMESPACE}slot${slot}:line:${id}:`;
  return { a: `${base}a`, b: `${base}b`, ptr: `${base}ptr` };
}

function record(seq: number, save: unknown): string {
  const data = JSON.stringify(save);
  return `LF1 ${seq} ${crc32Text(data).toString(16).padStart(8, '0')} ${data.length}\n${data}`;
}

describe('round trip', () => {
  it('save then load is equal at every scene boundary of a 12-night playthrough (several seeds)', () => {
    for (const seed of [1, 2, 3]) {
      const backend = new MemoryBackend();
      const clock = new Clock();
      const { m } = open(backend, clock);
      let count = 0;
      for (const step of playthrough(seed)) {
        clock.advance(1234);
        const stored = must(m.saveNow(step.save));
        const want = { ...step.save, updatedAt: clock.t };
        expect(stored).toEqual(want);
        // a "new tab": nothing shared but the device storage
        const loaded = must(open(backend, clock).m.load(step.save.id));
        expect(loaded.save).toEqual(want);
        expect(loaded).toMatchObject({ recovered: false, migratedFrom: null, storyChanged: false });
        count++;
      }
      expect(count).toBe(12 * (SCENES.length + 1));
    }
  });

  it('random snapshots survive storage, a code, and storage again', async () => {
    const r = rng(77);
    for (let i = 0; i < 40; i++) {
      const steps = [...playthrough(1000 + i, undefined, 1 + Math.floor(r() * 12))];
      const base = steps[Math.floor(r() * steps.length)]!.save;
      const odd = ['', ' ', '"', '\\', '\n\t', '</script>', '\u2028\u2029', 'é漢🌫️', '\u0000', '-0', 'null', '{"a":1}'];
      const save: SaveGame = {
        ...base,
        story: { schema: 1, globals: { ...base.story.globals, odd: odd[i % odd.length]!, big: 1e21, tiny: -1e-7, neg: -3, flag: i % 2 === 0, 'dotted.name': 1 } },
        resume: { inkState: i % 5 === 0 ? '' : base.resume.inkState + odd[i % odd.length], marker: odd[(i + 3) % odd.length]! },
        playtimeMs: Math.floor(r() * 1e9),
      };
      const backend = new MemoryBackend();
      const { m, clock } = open(backend);
      must(m.saveNow(save));
      const first = must(open(backend, clock).m.load(save.id)).save;
      expect(first).toEqual({ ...save, updatedAt: clock.t });
      const other = open(new MemoryBackend(), clock);
      const imported = must(other.m.importCode(must(await m.exportCode(save.id, { format: 'full' })), 2));
      expect(imported).toEqual({ ...first, id: imported.id, slot: 2, thumbnail: null });
      expect(must(other.m.load(imported.id)).save).toEqual(imported);
      // The short code says the same save as it stood at its save point, odd values and all.
      const short = must(await m.exportCode(save.id));
      expect(short.startsWith('FERRY2-')).toBe(true);
      const viaShort = must(other.m.importCode(short, 1));
      expect(sameShortContent(viaShort, atSavePoint(first))).toBe(true);
      expect(viaShort.story.globals).toEqual(first.story.globals);
      expect(must(other.m.load(viaShort.id)).save).toEqual(viaShort);
    }
  });

  it('refuses to store a save that could not be loaded again', () => {
    const { m } = open();
    const save = start(m);
    const bad: SaveGame[] = [
      { ...save, night: 0 },
      { ...save, scene: 'Not A Scene' },
      { ...save, story: { schema: 1, globals: { x: Number.NaN } } },
      { ...save, id: 'r-wrongkind1' },
      { ...save, resume: { inkState: 'x'.repeat(LIMITS.inkStateChars + 1), marker: '' } },
    ];
    for (const b of bad) {
      const r = m.saveNow(b);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.code).toBe('invalid');
    }
    expect(must(m.load(save.id)).save).toEqual(save);
  });

  it('drops a thumbnail that is too big or not an image, and keeps a small one', () => {
    const { m } = open();
    const save = start(m);
    const small = `data:image/jpeg;base64,${'QUJD'.repeat(5000)}`;
    expect(must(m.saveNow({ ...save, thumbnail: small })).thumbnail).toBe(small);
    expect(must(m.saveNow({ ...save, thumbnail: `data:image/jpeg;base64,${'QUJD'.repeat(8000)}` })).thumbnail).toBeNull();
    expect(must(m.saveNow({ ...save, thumbnail: 'javascript:alert(1)' })).thumbnail).toBeNull();
  });
});

describe('autosave', () => {
  it('is cheap: many calls, one write, a moment later', () => {
    const backend = new CountingBackend();
    const { m, clock } = open(backend);
    const save = start(m);
    const before = backend.writes;
    for (let i = 0; i < 20; i++) {
      m.autosave({ ...save, playtimeMs: i });
      clock.advance(10);
    }
    expect(backend.writes).toBe(before);
    expect(m.hasPendingSave).toBe(true);
    clock.advance(600);
    expect(m.hasPendingSave).toBe(false);
    expect(backend.writes).toBe(before + 2); // one copy, one pointer
    expect(must(m.load(save.id)).save.playtimeMs).toBe(19);
  });

  it('is never put off for more than two seconds', () => {
    const backend = new CountingBackend();
    const { m, clock } = open(backend);
    const save = start(m);
    const before = backend.writes;
    let latestOnDevice = 0;
    for (let i = 1; i <= 100; i++) {
      m.autosave({ ...save, playtimeMs: i });
      clock.advance(100); // a change every 100 ms, for 10 s
      const stored = must(open(backend, clock).m.load(save.id)).save.playtimeMs;
      expect(i - stored).toBeLessThanOrEqual(21);
      latestOnDevice = stored;
    }
    expect(latestOnDevice).toBeGreaterThan(75);
    expect(backend.writes - before).toBeLessThanOrEqual(2 * 6);
  });

  it('writes at once when the tab is hidden or the page is closed', () => {
    const backend = new MemoryBackend();
    const clock = new Clock();
    const listeners: Record<string, (() => void)[]> = {};
    const target = (prefix: string) => ({
      visibilityState: 'visible',
      addEventListener: (type: string, fn: () => void) => void (listeners[prefix + type] ??= []).push(fn),
      removeEventListener: (type: string, fn: () => void) => void (listeners[prefix + type] = (listeners[prefix + type] ?? []).filter((f) => f !== fn)),
    });
    const doc = target('doc:');
    const win = target('win:');
    const { m } = open(backend, clock, { lifecycle: { document: doc, window: win } });
    const save = start(m);
    const onDevice = (): number => must(open(backend, clock).m.load(save.id)).save.playtimeMs;

    m.autosave({ ...save, playtimeMs: 1 });
    for (const fn of listeners['doc:visibilitychange']!) fn(); // still visible: nothing yet
    expect(onDevice()).toBe(0);
    doc.visibilityState = 'hidden';
    for (const fn of listeners['doc:visibilitychange']!) fn();
    expect(onDevice()).toBe(1);

    m.autosave({ ...save, playtimeMs: 2 });
    for (const fn of listeners['win:pagehide']!) fn();
    expect(onDevice()).toBe(2);

    m.autosave({ ...save, playtimeMs: 3 });
    m.dispose();
    expect(onDevice()).toBe(3);
    expect(listeners['doc:visibilitychange']).toEqual([]);
    expect(listeners['win:pagehide']).toEqual([]);
  });

  it('reports a failed background save without throwing', () => {
    const errors: string[] = [];
    const { m, clock } = open(new MemoryBackend(), new Clock(), { onAutosaveError: (e) => errors.push(e.code) });
    const save = start(m);
    m.autosave({ ...save, night: -1 });
    clock.advance(5000);
    expect(errors).toEqual(['invalid']);
    expect(m.lastAutosaveError?.code).toBe('invalid');
    m.autosave(save);
    clock.advance(5000);
    expect(m.lastAutosaveError).toBeNull();
  });
});

describe('torn writes', () => {
  function twoSaves(): { backend: MemoryBackend; clock: Clock; first: SaveGame; second: SaveGame; keys: ReturnType<typeof lineKeys> } {
    const backend = new MemoryBackend();
    const { m, clock } = open(backend);
    const save = start(m);
    const first = must(m.saveNow({ ...save, playtimeMs: 111 }));
    const second = must(m.saveNow({ ...save, playtimeMs: 222 }));
    return { backend, clock, first, second, keys: lineKeys(save.id) };
  }

  it('keeps two copies and a pointer', () => {
    const { backend, keys } = twoSaves();
    expect(backend.getItem(keys.a)).toContain('"playtimeMs":222');
    expect(backend.getItem(keys.b)).toContain('"playtimeMs":111');
    expect(backend.getItem(keys.ptr)).toBe('a');
  });

  it('a write cut off inside the new copy loses nothing but that write', () => {
    for (const cutAt of [0, 1, 10, 30, 200, 0.5, 0.99]) {
      const { backend, clock, first, second, keys } = twoSaves();
      // the next save would go to copy b; the battery dies part way through it
      const next = record(4, { ...second, playtimeMs: 333 });
      backend.setItem(keys.b, next.slice(0, cutAt < 1 && cutAt > 0 ? Math.floor(next.length * cutAt) : cutAt));
      const { m } = open(backend, clock);
      const loaded = must(m.load(second.id));
      expect(loaded.save).toEqual(second);
      // and the game carries on saving over the broken copy
      const third = must(m.saveNow({ ...second, playtimeMs: 444 }));
      expect(must(open(backend, clock).m.load(second.id)).save).toEqual(third);
      expect(backend.getItem(keys.a)).toContain('"playtimeMs":222');
      void first;
    }
  });

  it('a write that finished but whose pointer did not move loses only that write', () => {
    const { backend, clock, second, keys } = twoSaves();
    backend.setItem(keys.b, record(4, { ...second, playtimeMs: 333 }));
    expect(must(open(backend, clock).m.load(second.id)).save).toEqual(second);
  });

  it('a damaged current copy falls back to the one before it, and says so', () => {
    const damage: ((text: string) => string)[] = [
      (t) => t.slice(0, t.length - 1),
      (t) => t.slice(0, Math.floor(t.length / 2)),
      (t) => t.replace('"playtimeMs":222', '"playtimeMs":999'),
      (t) => t.replace('LF1', 'LF9'),
      () => '',
      () => 'null',
      () => '{"version":3}',
      (t) => `${t}x`,
    ];
    for (const hurt of damage) {
      const { backend, clock, first, second, keys } = twoSaves();
      backend.setItem(keys.a, hurt(backend.getItem(keys.a)!));
      const { m } = open(backend, clock);
      const loaded = must(m.load(second.id));
      expect(loaded.recovered).toBe(true);
      expect(loaded.save).toEqual(first);
      expect(m.listSlots()[0]!.state).toBe('ready');
      // the next save replaces the damaged copy, not the good one
      must(m.saveNow({ ...first, playtimeMs: 555 }));
      expect(backend.getItem(keys.b)).toContain('"playtimeMs":111');
      expect(backend.getItem(keys.a)).toContain('"playtimeMs":555');
      expect(must(open(backend, clock).m.load(second.id))).toMatchObject({ recovered: false, save: { playtimeMs: 555 } });
    }
  });

  it('a lost or damaged pointer still finds the newest good copy', () => {
    for (const ptr of [null, '', 'c', 'ab']) {
      const { backend, clock, second, keys } = twoSaves();
      if (ptr === null) backend.removeItem(keys.ptr);
      else backend.setItem(keys.ptr, ptr);
      expect(must(open(backend, clock).m.load(second.id)).save).toEqual(second);
    }
  });

  it('a first-ever write cut off before the pointer is still found', () => {
    const backend = new MemoryBackend();
    const { m, clock } = open(backend);
    const save = start(m);
    const keys = lineKeys(save.id);
    backend.removeItem(keys.ptr);
    backend.removeItem(keys.b);
    expect(must(open(backend, clock).m.load(save.id)).save).toEqual(save);
  });

  it('when both copies are gone the error is typed and nothing throws', () => {
    const { backend, clock, second, keys } = twoSaves();
    backend.setItem(keys.a, 'x');
    backend.setItem(keys.b, 'y');
    const { m } = open(backend, clock);
    const r = m.load(second.id);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('corrupt');
    const slot = m.listSlots()[0]!;
    expect(slot.state).toBe('unreadable');
    expect(slot.error?.code).toBe('corrupt');
    expect(m.getContinue()).toBeNull();
    must(m.deleteSlot(0));
    expect(m.listSlots()[0]!.state).toBe('empty');
    expect(backend.keys()).toEqual([]);
  });

  it('a store that fails in the middle of a write keeps the earlier save on the device', () => {
    class Flaky extends MemoryBackend {
      failNext = false;
      override setItem(key: string, value: string): void {
        if (this.failNext && key.includes(':line:')) {
          this.failNext = false;
          super.setItem(key, value.slice(0, Math.floor(value.length / 3)));
          throw new Error('device went away');
        }
        super.setItem(key, value);
      }
    }
    const backend = new Flaky();
    const { m, clock } = open(backend);
    const save = start(m);
    const good = must(m.saveNow({ ...save, playtimeMs: 10 }));
    backend.failNext = true;
    const r = m.saveNow({ ...save, playtimeMs: 20 });
    expect(r.ok).toBe(true); // kept in memory for this session
    expect(m.storageStatus.mode).toBe('memory');
    expect(must(m.load(save.id)).save.playtimeMs).toBe(20);
    // after a restart the device still has the last complete save
    expect(must(open(backend, clock).m.load(save.id)).save).toEqual(good);
  });
});

describe('three slots', () => {
  it('are independent', () => {
    const backend = new MemoryBackend();
    const { m, clock } = open(backend);
    expect(m.listSlots().map((s) => s.state)).toEqual(['empty', 'empty', 'empty']);
    expect(m.getContinue()).toBeNull();
    const ends: SaveGame[] = [];
    for (const slot of [0, 1, 2] as const) {
      clock.advance(60_000);
      ends.push(play(m, start(m, slot, slot + 5), 40 + slot, 2 + slot));
    }
    const fresh = open(backend, clock).m;
    const slots = fresh.listSlots();
    expect(slots.map((s) => s.state)).toEqual(['ready', 'ready', 'ready']);
    expect(slots.map((s) => s.main!.night)).toEqual([2, 3, 4]);
    expect(slots.map((s) => s.main!.nightTitle)).toEqual(['Smoke', 'The Wrong Suit', 'Yellow Boots']);
    for (const slot of [0, 1, 2] as const) expect(must(fresh.load(slots[slot]!.main!.id)).save).toEqual(ends[slot]);

    const before1 = snapshot(backend, 'slot1:');
    const before2 = snapshot(backend, 'slot2:');
    must(fresh.saveNow({ ...ends[0]!, playtimeMs: 1 }));
    must(fresh.deleteSlot(0));
    expect(snapshot(backend, 'slot0:')).toEqual({});
    expect(snapshot(backend, 'slot1:')).toEqual(before1);
    expect(snapshot(backend, 'slot2:')).toEqual(before2);
    expect(fresh.listSlots().map((s) => s.state)).toEqual(['empty', 'ready', 'ready']);
  });

  it('refuse to start over a slot in use unless asked to', () => {
    const { m } = open();
    const first = start(m, 1);
    const r = m.newGame(1, { inkState: '{}', nightTitle: 'Exact Change' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('slot-occupied');
    expect(must(m.load(first.id)).save).toEqual(first);
    const second = must(m.newGame(1, { inkState: '{}', nightTitle: 'Exact Change' }, { overwrite: true }));
    expect(second.id).not.toBe(first.id);
    expect(m.load(first.id).ok).toBe(false);
    expect(m.listSlots()[1]!.main!.id).toBe(second.id);
    for (const bad of [3, -1, 1.5, Number.NaN, '0'] as unknown as SlotIndex[]) {
      const b = m.newGame(bad, { inkState: '{}', nightTitle: '' });
      expect(!b.ok && b.error.code).toBe('bad-slot');
    }
  });

  it('give the start screen what it needs for Continue', () => {
    const backend = new MemoryBackend();
    const { m, clock } = open(backend);
    play(m, start(m, 0), 9, 3);
    clock.advance(5000);
    const later = play(m, start(m, 2), 10, 5);
    const c = open(backend, clock).m.getContinue()!;
    expect(c).toMatchObject({ slot: 2, kind: 'main', night: 5, nightTitle: 'Gate Nine', scene: 'lastbeat', label: '', parentId: null });
    expect(c.id).toBe(later.id);
    expect(c.town).toEqual(later.town);
    expect(c.playtimeMs).toBe(later.playtimeMs);
    expect(c.updatedAt).toBe(later.updatedAt);
    expect(c.finishedNights).toEqual([1, 2, 3, 4, 5]);
    expect(SAVE_TEXT.continueLabel(c.night, c.nightTitle)).toBe('Continue: Night 5: Gate Nine');
    expect(SAVE_TEXT.continueLabel(3, '')).toBe('Continue: Night 3');
  });

  it('new stories start with the story defaults', () => {
    const { m } = open();
    const s = start(m);
    expect(s.story).toEqual({ schema: 1, globals: STORY_DEFAULTS });
    expect(s).toMatchObject({ night: 1, scene: 'recap', kind: 'main', branch: null, playtimeMs: 0 });
    expect(s.ledger.nights).toEqual([{ night: 1, title: 'Exact Change', finished: false, choices: [], summary: '', finishedAt: null }]);
  });
});

describe('replaying a finished night', () => {
  function played(nights = 4): { backend: MemoryBackend; m: SaveManager; clock: Clock; main: SaveGame; begins: Map<number, SaveGame> } {
    const backend = new MemoryBackend();
    const { m, clock } = open(backend);
    const begins = new Map<number, SaveGame>();
    const first = start(m);
    const main = play(m, first, 31, nights, (s) => {
      if (s.boundary === 'begin') begins.set(s.night, must(m.load(first.id)).save);
      clock.advance(1000);
    });
    return { backend, m, clock, main, begins };
  }

  it('lists the finished nights', () => {
    const { m, main } = played(4);
    expect(m.listReplayableNights(main.id)).toEqual(
      [1, 2, 3, 4].map((night) => ({ night, title: NIGHT_TITLES[night - 1], summary: expect.any(String) as string, finishedAt: expect.any(Number) as number })),
    );
    expect(m.listReplayableNights('m-nothere')).toEqual([]);
  });

  it('does not list a night that is still being played', () => {
    const backend = new MemoryBackend();
    const { m } = open(backend);
    const s = start(m);
    expect(m.listReplayableNights(s.id)).toEqual([]);
    const r = m.startReplay(0, 1);
    expect(!r.ok && r.error.code).toBe('night-not-replayable');
    expect(backend.keys().filter((k) => k.includes(':r-'))).toEqual([]);
  });

  it('creates a separate, labelled branch from the start of that night and never alters the original', () => {
    const { backend, m, clock, main, begins } = played(4);
    const originalBytes = snapshot(backend, main.id);
    expect(Object.keys(originalBytes).length).toBe(3 + 4);

    clock.advance(10_000);
    const replay = must(m.startReplay(0, 2));
    expect(replay.id).not.toBe(main.id);
    expect(replay.id).toMatch(/^r-/);
    expect(replay.kind).toBe('replay');
    expect(replay.branch).toEqual({ parentId: main.id, fromNight: 2, label: 'Replay of night 2: Smoke', createdAt: clock.t });
    // it is the state at the START of night 2
    const startOfNight2 = begins.get(2)!;
    expect(replay).toEqual({ ...startOfNight2, id: replay.id, kind: 'replay', branch: replay.branch, createdAt: clock.t, updatedAt: clock.t });
    expect(replay).toMatchObject({ night: 2, scene: 'recap' });
    expect(replay.ledger.nights.map((n) => [n.night, n.finished])).toEqual([[1, true], [2, false]]);
    expect(snapshot(backend, main.id)).toEqual(originalBytes);

    // play the replay on, differently, past where the original is
    const end = play(m, replay, 999, 6, () => clock.advance(500));
    expect(end).toMatchObject({ id: replay.id, night: 6, kind: 'replay' });
    expect(end.story.globals).not.toEqual(main.story.globals);

    // the original line: same bytes on the device, same save when loaded
    expect(snapshot(backend, main.id)).toEqual(originalBytes);
    const again = open(backend, clock).m;
    expect(must(again.load(main.id)).save).toEqual(main);
    expect(again.listReplayableNights(main.id).map((n) => n.night)).toEqual([1, 2, 3, 4]);

    // lists
    const slot = again.listSlots()[0]!;
    expect(slot.main!.id).toBe(main.id);
    expect(slot.branches.map((b) => b.id)).toEqual([replay.id]);
    expect(slot.branches[0]).toMatchObject({ kind: 'replay', label: 'Replay of night 2: Smoke', parentId: main.id, night: 6 });
    expect(slot.latest!.id).toBe(replay.id);
    expect(again.getContinue()!.id).toBe(replay.id);
    expect(again.listBranches(0).map((b) => b.id)).toEqual([replay.id]);
    expect(again.listBranches(1)).toEqual([]);
    // a replay can itself be replayed from its own nights
    expect(again.listReplayableNights(replay.id).map((n) => n.night)).toEqual([2, 3, 4, 5, 6]);
    const nested = must(again.startReplay(0, 5, { fromLineId: replay.id }));
    expect(nested.branch).toMatchObject({ parentId: replay.id, fromNight: 5 });
    expect(snapshot(backend, main.id)).toEqual(originalBytes);
  });

  it('two replays of the same night are separate', () => {
    const { m, main } = played(3);
    const a = must(m.startReplay(0, 1));
    const b = must(m.startReplay(0, 1));
    expect(a.id).not.toBe(b.id);
    must(m.saveNow({ ...a, playtimeMs: 5 }));
    expect(must(m.load(b.id)).save.playtimeMs).toBe(b.playtimeMs);
    expect(must(m.load(main.id)).save).toEqual(main);
  });

  it('deleting a replay leaves the original and other replays alone', () => {
    const { backend, m, main } = played(3);
    const originalBytes = snapshot(backend, main.id);
    const a = must(m.startReplay(0, 1));
    const b = must(m.startReplay(0, 3));
    must(m.deleteBranch(a.id));
    expect(m.listBranches(0).map((x) => x.id)).toEqual([b.id]);
    expect(backend.keys().filter((k) => k.includes(a.id))).toEqual([]);
    expect(snapshot(backend, main.id)).toEqual(originalBytes);
    const notBranch = m.deleteBranch(main.id);
    expect(!notBranch.ok && notBranch.error.code).toBe('not-a-branch');
    const missing = m.deleteBranch(a.id);
    expect(!missing.ok && missing.error.code).toBe('not-found');
    expect(snapshot(backend, main.id)).toEqual(originalBytes);
  });

  it('limits the number of replays with a friendly error', () => {
    const { m } = played(1);
    for (let i = 0; i < LIMITS.branchesPerSlot; i++) must(m.startReplay(0, 1));
    const r = m.startReplay(0, 1);
    expect(!r.ok && r.error.code).toBe('too-many-branches');
    expect(!r.ok && r.error.message).toMatch(/Delete an old replay/);
  });

  it('has its explanation in plain words in one place', () => {
    expect(SAVE_TEXT.replayExplanation).toMatch(/separate copy/);
    expect(SAVE_TEXT.replayExplanation).toMatch(/original story is kept/);
    expect(SAVE_TEXT.replayConfirm(4, 'Yellow Boots')).toBe('Start a replay of Night 4: Yellow Boots? Your original story will not change.');
  });
});

describe('another device', () => {
  it('a code moves the story; the original device is unchanged', async () => {
    const deviceA = new MemoryBackend();
    const a = open(deviceA);
    const main = play(a.m, start(a.m, 1), 3, 4);
    const before = snapshot(deviceA, '');
    const code = must(await a.m.exportCode(main.id, { format: 'full' }));
    expect(code.startsWith('FERRY1-')).toBe(true);
    expect(snapshot(deviceA, '')).toEqual(before);

    const b = open(new MemoryBackend());
    const got = must(b.m.importCode(code.toLowerCase().replace(/-/g, ' '), 0));
    expect(got).toEqual({ ...main, id: got.id, slot: 0, thumbnail: null });
    expect(got.id).not.toBe(main.id);
    expect(b.m.getContinue()).toMatchObject({ night: 4, nightTitle: 'Yellow Boots', slot: 0 });
    // a code carries no checkpoints, so earlier nights cannot be replayed there
    expect(b.m.listReplayableNights(got.id)).toEqual([]);
    const r = b.m.startReplay(0, 2);
    expect(!r.ok && r.error.code).toBe('night-not-replayable');
    // but nights played from here on can
    const on = play(b.m, got, 8, 5);
    expect(b.m.listReplayableNights(on.id).map((n) => n.night)).toEqual([5]);
  });

  it('a file moves the whole slot: story, checkpoints and replays', async () => {
    const a = open(new MemoryBackend());
    const main = play(a.m, start(a.m, 0), 3, 3);
    const replay = play(a.m, must(a.m.startReplay(0, 2)), 50, 2);
    const file = must(await a.m.exportFile(0));
    expect(file.filename).toBe('last-ferry-save1-night3.ferry');

    const b = open(new MemoryBackend());
    const got = must(await b.m.importFile(file.blob, 2));
    expect(got).toEqual({ ...main, id: got.id, slot: 2 });
    const slot = b.m.listSlots()[2]!;
    expect(slot.branches).toHaveLength(1);
    expect(slot.branches[0]).toMatchObject({ parentId: got.id, label: 'Replay of night 2: Smoke', night: 2 });
    expect(must(b.m.load(slot.branches[0]!.id)).save).toEqual({ ...replay, id: slot.branches[0]!.id, slot: 2, branch: { ...replay.branch!, parentId: got.id } });
    expect(b.m.listReplayableNights(got.id).map((n) => n.night)).toEqual([1, 2, 3]);
    const again = must(b.m.startReplay(2, 1));
    expect(again).toMatchObject({ night: 1, scene: 'recap', slot: 2 });
  });

  it('importing never overwrites without being asked, and a failed import changes nothing', async () => {
    const backend = new MemoryBackend();
    const { m } = open(backend);
    const mine = play(m, start(m, 0), 3, 2);
    const code = await encodeSaveCode(freshSave(rng(9), 'm-fromelsewhere'));
    const before = snapshot(backend, '');

    const occupied = m.importCode(code, 0);
    expect(!occupied.ok && occupied.error.code).toBe('slot-occupied');
    const broken = m.importCode(`${code.slice(0, 200)}Z${code.slice(201)}`, 0, { overwrite: true });
    expect(broken.ok).toBe(false);
    const badSlot = m.importCode(code, 5 as SlotIndex);
    expect(!badSlot.ok && badSlot.error.code).toBe('bad-slot');
    expect(snapshot(backend, '')).toEqual(before);

    const replaced = must(m.importCode(code, 0, { overwrite: true }));
    expect(m.listSlots()[0]!.main!.id).toBe(replaced.id);
    expect(m.load(mine.id).ok).toBe(false);
    expect(backend.keys().filter((k) => k.includes(mine.id))).toEqual([]);
  });

  it('importing your own code into another slot makes an independent copy', async () => {
    const { m } = open();
    const main = play(m, start(m, 0), 3, 2);
    const copy = must(m.importCode(must(await m.exportCode(main.id)), 1));
    expect(copy.id).not.toBe(main.id);
    must(m.saveNow({ ...copy, playtimeMs: 7 }));
    expect(must(m.load(main.id)).save).toEqual(main);
  });

  it('a code made from a replay becomes the main story of its new slot', async () => {
    const a = open();
    play(a.m, start(a.m, 0), 3, 2);
    const replay = must(a.m.startReplay(0, 1));
    const b = open();
    const got = must(b.m.importCode(must(await a.m.exportCode(replay.id)), 1));
    expect(got).toMatchObject({ kind: 'main', branch: null, slot: 1, night: 1 });
    expect(b.m.listSlots()[1]!.state).toBe('ready');
  });

  it('the pure code functions work with no storage at all', async () => {
    const save = freshSave(rng(4));
    const r = decodeSaveCode(await encodeSaveCode(save));
    expect(r.ok && r.value.lines[0]!.save).toEqual(save);
  });
});

describe('versions', () => {
  it('old saves found in storage are upgraded on load', () => {
    for (const [fixture, from, night] of [[SAVE_V1, 1, 3], [SAVE_V2, 2, 5]] as const) {
      const backend = new MemoryBackend();
      const keys = lineKeys('m-oldsave01', 1);
      backend.setItem(keys.a, record(1, fixture));
      backend.setItem(keys.ptr, 'a');
      const { m, clock } = open(backend);
      const slot = m.listSlots()[1]!;
      expect(slot.state).toBe('ready');
      const loaded = must(m.load('m-oldsave01'));
      expect(loaded.migratedFrom).toBe(from);
      expect(loaded.save).toMatchObject({ version: 3, id: 'm-oldsave01', slot: 1, night, kind: 'main' });
      // story defaults were filled in around the old variables
      expect(loaded.save.story.globals).toMatchObject({ believed: from === 1 ? 1 : 0, trust_dauda: from === 1 ? 2 : 4 });
      expect(Object.keys(loaded.save.story.globals)).toEqual(expect.arrayContaining(Object.keys(STORY_DEFAULTS)));
      // loading did not rewrite the old record; the next save writes version 3 beside it
      expect(backend.getItem(keys.a)).toBe(record(1, fixture));
      must(m.saveNow(loaded.save));
      expect(backend.getItem(keys.a)).toBe(record(1, fixture));
      expect(backend.getItem(keys.b)).toContain('"version":3');
      expect(must(open(backend, clock).m.load('m-oldsave01'))).toMatchObject({ migratedFrom: null, save: { night } });
    }
  });

  it('old raw saves can be imported into a slot', () => {
    const { m } = open();
    const one = must(m.importRaw(SAVE_V1, 0));
    const two = must(m.importRaw(SAVE_V2, 1));
    expect(one).toMatchObject({ version: 3, slot: 0, night: 3, kind: 'main' });
    expect(two).toMatchObject({ version: 3, slot: 1, night: 5, nightTitle: 'Gate Nine' });
    expect(must(m.load(one.id)).save.ledger.fares).toHaveLength(3);
    expect(m.listSlots().map((s) => s.state)).toEqual(['ready', 'ready', 'empty']);
  });

  it('a save from a newer game is refused politely and left exactly as it was', async () => {
    const backend = new MemoryBackend();
    const keys = lineKeys('m-future001', 0);
    const future = { ...freshSave(rng(1), 'm-future001'), version: 4, weather: { new: 'shape' } };
    backend.setItem(keys.a, record(7, future));
    backend.setItem(keys.b, record(6, freshSave(rng(1), 'm-future001'))); // an older copy must not be used instead
    backend.setItem(keys.ptr, 'a');
    const before = snapshot(backend, '');
    const { m, clock } = open(backend);

    const r = m.load('m-future001');
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.code).toBe('too-new');
      expect(r.error.message).toMatch(/newer version of the game/);
      expect(r.error.message).toMatch(/has not been changed/);
    }
    const slot = m.listSlots()[0]!;
    expect(slot.state).toBe('unreadable');
    expect(slot.error?.code).toBe('too-new');
    expect(m.getContinue()).toBeNull();
    // nothing this game can do by accident writes over it
    const write = m.saveNow(freshSave(rng(2), 'm-future001'));
    expect(!write.ok && write.error.code).toBe('too-new');
    m.autosave(freshSave(rng(2), 'm-future001'));
    clock.advance(10_000);
    expect(m.lastAutosaveError?.code).toBe('too-new');
    const fresh = m.newGame(0, { inkState: '{}', nightTitle: 'x' });
    expect(!fresh.ok && fresh.error.code).toBe('slot-occupied');
    expect(!(await m.exportCode('m-future001')).ok).toBe(true);
    expect(m.startReplay(0, 1).ok).toBe(false);
    expect(snapshot(backend, '')).toEqual(before);
  });

  it('a save from a newer story is refused the same way', async () => {
    const a = open(new MemoryBackend(), new Clock(), { story: { schema: 3, defaults: STORY_DEFAULTS } });
    const s = start(a.m);
    expect(s.story.schema).toBe(3);
    const code = must(await a.m.exportCode(s.id));
    const b = open();
    const r = b.m.importCode(code, 0);
    expect(!r.ok && r.error.code).toBe('story-too-new');
    expect(b.m.listSlots()[0]!.state).toBe('empty');
  });

  it('adding story variables later is safe, and an older story schema is flagged', () => {
    const backend = new MemoryBackend();
    const old = open(backend);
    const s = must(old.m.saveNow({ ...start(old.m), story: { schema: 1, globals: { proof: 2, dropped_var: 'kept' } } }));
    const next = open(backend, old.clock, { story: { schema: 2, defaults: { ...STORY_DEFAULTS, new_var: 5 } } });
    const loaded = must(next.m.load(s.id));
    expect(loaded.storyChanged).toBe(true);
    expect(loaded.save.story.globals).toEqual({ ...STORY_DEFAULTS, new_var: 5, proof: 2, dropped_var: 'kept' });
  });
});

describe('storage that is blocked', () => {
  const blocked: [string, () => StorageBackend | null, string][] = [
    ['no localStorage at all', () => null, 'unavailable'],
    [
      'every write throws (private window)',
      () => {
        const b = new MemoryBackend();
        b.setItem = () => {
          throw domError('QuotaExceededError');
        };
        return b;
      },
      'blocked',
    ],
    [
      'every access throws SecurityError',
      () => {
        const b = new MemoryBackend();
        b.setItem = b.getItem = b.removeItem = b.keys = () => {
          throw domError('SecurityError');
        };
        return b;
      },
      'blocked',
    ],
    [
      'writes are silently dropped',
      () => {
        const b = new MemoryBackend();
        b.setItem = () => undefined;
        return b;
      },
      'blocked',
    ],
  ];

  for (const [name, make, problem] of blocked) {
    it(`${name}: warns once and the game plays on in memory`, async () => {
      const { m } = open(make());
      expect(m.storageStatus).toEqual({ mode: 'memory', problem, message: SAVE_TEXT.storageBlocked });
      expect(m.takeStorageWarning()).toBe(SAVE_TEXT.storageBlocked);
      expect(m.takeStorageWarning()).toBeNull();
      expect(m.takeStorageWarning()).toBeNull();

      const end = play(m, start(m, 0), 12, 3);
      expect(must(m.load(end.id)).save).toEqual(end);
      expect(m.getContinue()).toMatchObject({ night: 3 });
      const replay = must(m.startReplay(0, 2));
      expect(m.listBranches(0).map((b) => b.id)).toEqual([replay.id]);
      expect(m.settings.update({ textSize: 'large' }).textSize).toBe('large');
      expect(m.settings.get().textSize).toBe('large');
      // the way out still works
      const code = must(await m.exportCode(end.id));
      const elsewhere = open();
      expect(must(elsewhere.m.importCode(code, 0))).toMatchObject({ night: 3, scene: 'lastbeat' });
      expect(m.takeStorageWarning()).toBeNull();
    });
  }

  it('reading localStorage itself can throw (SecurityError on access)', () => {
    const probed = probeStorage(() => {
      throw domError('SecurityError');
    });
    expect(probed).toEqual({ backend: null, problem: 'blocked' });
    const storage = new SafeStorage(probed.backend, probed.problem);
    expect(storage.status.mode).toBe('memory');
    const m = new SaveManager({ storage, lifecycle: null });
    expect(m.takeStorageWarning()).toBe(SAVE_TEXT.storageBlocked);
    expect(must(m.newGame(0, { inkState: '{}', nightTitle: 'Exact Change' })).night).toBe(1);
  });

  it('with no options at all it works where there is no localStorage (as in these tests)', () => {
    const m = new SaveManager();
    expect(m.storageStatus.mode).toBe('memory');
    expect(must(m.newGame(0, { inkState: '{}', nightTitle: 'Exact Change' })).night).toBe(1);
    m.dispose();
  });

  it('storage that fills up mid-game: one warning, play goes on, the device keeps its last good save', () => {
    const backend = new SmallBackend(26_000);
    const { m, clock } = open(backend);
    const changes: string[] = [];
    m.onStorageStatusChange((s) => changes.push(`${s.mode}:${s.problem}`));
    expect(m.storageStatus).toEqual({ mode: 'device', problem: null, message: null });
    expect(m.takeStorageWarning()).toBeNull();

    let save = start(m);
    let lastOnDevice: SaveGame | null = null;
    let steps = 0;
    for (const step of playthrough(5, save)) {
      const r = m.saveNow(step.save);
      expect(r.ok).toBe(true);
      save = must(r);
      if (m.storageStatus.mode === 'device') lastOnDevice = save;
      steps++;
    }
    expect(steps).toBe(84);
    expect(m.storageStatus).toEqual({ mode: 'memory', problem: 'quota', message: SAVE_TEXT.storageFull });
    expect(changes).toEqual(['memory:quota']);
    expect(m.takeStorageWarning()).toBe(SAVE_TEXT.storageFull);
    expect(m.takeStorageWarning()).toBeNull();
    // this session still has everything
    expect(must(m.load(save.id)).save).toEqual(save);
    expect(save.night).toBe(12);
    // after a restart, the device has the last save that fitted, intact
    expect(lastOnDevice).not.toBeNull();
    const after = must(open(backend, clock).m.load(save.id));
    expect(after.save).toEqual(lastOnDevice);
    expect(after.recovered).toBe(false);
  });

  it('a save that is far too big is refused with a typed error', () => {
    const { m } = open();
    const s = start(m);
    const globals: Record<string, string> = {};
    for (let i = 0; i < 1000; i++) globals[`v${i}`] = 'x'.repeat(1900);
    const r = m.saveNow({ ...s, story: { schema: 1, globals } });
    expect(!r.ok && r.error.code).toBe('too-large');
    expect(must(m.load(s.id)).save).toEqual(s);
  });
});

describe('storage keys', () => {
  it('are all inside the last-ferry: namespace, and other keys are left alone', () => {
    const backend = new MemoryBackend();
    backend.setItem('someone-else', 'theirs');
    backend.setItem('last-ferry-lookalike', 'theirs too');
    const { m } = open(backend);
    const s = play(m, start(m, 0), 2, 2);
    must(m.startReplay(0, 1));
    m.settings.update({ subtitles: false });
    for (const k of backend.keys()) {
      if (k !== 'someone-else' && k !== 'last-ferry-lookalike') expect(k.startsWith('last-ferry:')).toBe(true);
    }
    must(m.deleteSlot(0));
    expect(backend.keys().sort()).toEqual(['last-ferry-lookalike', SETTINGS_KEY, 'someone-else'].sort());
    expect(m.load(s.id).ok).toBe(false);
  });

  it('ignores keys in the namespace that it did not write', () => {
    const backend = new MemoryBackend();
    backend.setItem('last-ferry:slot0:line:../../x:a', 'junk');
    backend.setItem('last-ferry:slot9:line:m-abc:a', 'junk');
    backend.setItem('last-ferry:other', 'junk');
    const { m } = open(backend);
    expect(m.listSlots().map((s) => s.state)).toEqual(['empty', 'empty', 'empty']);
    expect(m.load('../../x').ok).toBe(false);
    expect(m.load('__proto__').ok).toBe(false);
  });
});

describe('settings', () => {
  it('are stored apart from the slots, under their own versioned key', () => {
    const backend = new MemoryBackend();
    const { m, clock } = open(backend);
    expect(m.settings.load()).toEqual({ settings: DEFAULT_SETTINGS, source: 'default' });
    start(m, 0);
    m.settings.update({ textSize: 'large', lineAdvance: 'timed', subtitles: false, reducedMotion: true, storyMode: true, volume: { music: 0.25 } });
    expect(JSON.parse(backend.getItem(SETTINGS_KEY)!)).toEqual({
      version: 1, textSize: 'large', lineAdvance: 'timed', subtitles: false, reducedMotion: true, storyMode: true,
      volume: { master: 1, music: 0.25, ambience: 0.8, effects: 0.8, voices: 1 },
    });
    must(m.deleteSlot(0));
    const again = open(backend, clock).m;
    expect(again.settings.load().source).toBe('stored');
    expect(again.settings.get()).toMatchObject({ textSize: 'large', lineAdvance: 'timed', storyMode: true });
    expect(again.settings.reset()).toEqual(DEFAULT_SETTINGS);
  });

  it('repairs damaged settings field by field and never fails', () => {
    const cases: string[] = ['not json', 'null', '[]', '{"version":1,"textSize":"huge","volume":{"music":7,"master":"loud"},"subtitles":"yes","storyMode":true}'];
    for (const text of cases) {
      const backend = new MemoryBackend();
      backend.setItem(SETTINGS_KEY, text);
      const loaded = open(backend).m.settings.load();
      expect(loaded.source).toBe('repaired');
      expect(loaded.settings).toMatchObject({ version: 1, textSize: 'medium', subtitles: true });
      expect(loaded.settings.volume.music).toBeLessThanOrEqual(1);
      expect(loaded.settings.volume.master).toBe(1);
    }
    const backend = new MemoryBackend();
    backend.setItem(SETTINGS_KEY, cases[3]!);
    expect(open(backend).m.settings.load().settings.storyMode).toBe(true);
  });

  it('leaves settings from a newer game untouched', () => {
    const backend = new MemoryBackend();
    const text = '{"version":2,"textSize":"enormous","captions":{"style":"new"}}';
    backend.setItem(SETTINGS_KEY, text);
    const { m } = open(backend);
    expect(m.settings.load().source).toBe('too-new');
    expect(m.settings.update({ textSize: 'small' }).textSize).toBe('small');
    expect(m.settings.get().textSize).toBe('small');
    expect(backend.getItem(SETTINGS_KEY)).toBe(text);
  });
});

describe('errors', () => {
  it('every public call returns a result for nonsense input instead of throwing', async () => {
    const { m } = open();
    const junk = [undefined, null, 5, {}, [], 'x', () => 1] as unknown[];
    for (const j of junk) {
      expect(m.load(j as string).ok).toBe(false);
      expect(m.saveNow(j as SaveGame).ok).toBe(false);
      expect(m.beginNight(j as SaveGame).ok).toBe(false);
      expect(m.finishNight(j as SaveGame).ok).toBe(false);
      expect(m.deleteBranch(j as string).ok).toBe(false);
      expect(m.startReplay(j as SlotIndex, j as number).ok).toBe(false);
      expect(m.importCode(j, 0).ok).toBe(false);
      expect((await m.importFile(j, 0)).ok).toBe(false);
      expect(m.importRaw(j, 0).ok).toBe(false);
      expect(m.importBundle(j as never, 0).ok).toBe(false);
      expect((await m.exportCode(j as string)).ok).toBe(false);
      expect(m.listReplayableNights(j as string)).toEqual([]);
    }
    expect((await m.exportFile(0)).ok).toBe(false);
    expect(m.listSlots().map((s) => s.state)).toEqual(['empty', 'empty', 'empty']);
  });
});

describe('night helpers', () => {
  it('finishNight marks the night, keeps the summary, and can be called twice', () => {
    const { m, clock } = open();
    const s = start(m);
    const done = must(m.finishNight(s, 'Kept the note.'));
    expect(done.ledger.nights).toEqual([{ night: 1, title: 'Exact Change', finished: true, choices: [], summary: 'Kept the note.', finishedAt: clock.t }]);
    const t = clock.t;
    clock.advance(999);
    expect(must(m.finishNight(done)).ledger.nights[0]).toMatchObject({ finishedAt: t, summary: 'Kept the note.' });
    expect(s.ledger.nights[0]!.finished).toBe(false);
  });

  it('beginNight keeps the first checkpoint of a night', () => {
    const { m } = open();
    const s = start(m);
    must(m.beginNight({ ...s, scene: 'fog', playtimeMs: 99 })); // called again by mistake, mid-night
    const replay = must(m.startReplay(0, 1, { fromLineId: must(m.finishNight(s)).id }));
    expect(replay).toMatchObject({ scene: 'recap', playtimeMs: 0 });
  });
});
