/** Helpers for the game tests: a clock that never waits, a memory save system, a bot that plays. */
import { MemoryBackend, SafeStorage, SaveManager, type StorageBackend } from '../save';
import type { StoryChoice } from '../story';
import { diskNightLoader } from '../story/testkit';
import { Game, orderForScreen, type ChoiceSetView, type GameDeps } from './game';
import { MockAudio } from './mockAudio';
import { MockWorld } from './mockWorld';
import type { Scheduler } from './ports';

/**
 * Virtual time. A timer fires on the next microtask turn (in order of due
 * time), and the clock jumps to its due time first. Nothing really waits.
 */
export class InstantClock implements Scheduler {
  t = 0;
  private seq = 0;
  private readonly timers = new Map<number, { due: number; fn: () => void }>();
  private pumping = false;
  /** When true, timers do not fire until `runAll` or `advance` is called. */
  manual = false;

  now(): number {
    return this.t;
  }
  setTimeout(fn: () => void, ms: number): unknown {
    const id = ++this.seq;
    this.timers.set(id, { due: this.t + Math.max(0, ms), fn });
    if (!this.manual) this.pump();
    return id;
  }
  clearTimeout(handle: unknown): void {
    this.timers.delete(handle as number);
  }
  get waiting(): number {
    return this.timers.size;
  }
  private pump(): void {
    if (this.pumping) return;
    this.pumping = true;
    setImmediate(() => {
      this.pumping = false;
      this.fireNext();
      if (this.timers.size > 0 && !this.manual) this.pump();
    });
  }
  private fireNext(limit = Number.POSITIVE_INFINITY): boolean {
    let best: number | null = null;
    for (const [id, t] of this.timers) if (best === null || t.due < this.timers.get(best)!.due) best = id;
    if (best === null) return false;
    const t = this.timers.get(best)!;
    if (t.due > limit) return false;
    this.timers.delete(best);
    this.t = Math.max(this.t, t.due);
    t.fn();
    return true;
  }
  /** Manual mode: move time on by `ms`, firing what falls due, letting promises settle in between. */
  async advance(ms: number): Promise<void> {
    const end = this.t + ms;
    await settle();
    while (this.fireNext(end)) await settle();
    this.t = end;
    await settle();
  }
}

export async function settle(turns = 12): Promise<void> {
  for (let i = 0; i < turns; i++) await Promise.resolve();
  await new Promise<void>((r) => setImmediate(r));
  for (let i = 0; i < turns; i++) await Promise.resolve();
}

export interface Rig {
  game: Game;
  world: MockWorld;
  audio: MockAudio;
  saves: SaveManager;
  clock: InstantClock;
  backend: StorageBackend;
  /** One string per thing shown: lines, choices offered, choices taken. */
  transcript: string[];
}

let ids = 0;

export function makeRig(options: { backend?: StorageBackend; nights?: number[]; deps?: Partial<GameDeps>; manual?: boolean } = {}): Rig {
  const backend = options.backend ?? new MemoryBackend();
  const clock = new InstantClock();
  clock.manual = options.manual ?? false;
  const saves = new SaveManager({
    storage: SafeStorage.over(backend),
    lifecycle: null,
    now: () => 1_800_000_000_000 + clock.t,
    randomId: () => `g${(ids++).toString(36).padStart(7, '0')}`,
    autosaveDelayMs: 0,
    autosaveMaxWaitMs: 0,
    // Autosaves are written when the test flushes.
    timers: { set: () => 0, clear: () => undefined },
  });
  const world = new MockWorld();
  const audio = new MockAudio();
  const game = new Game({ world, audio, saves, loader: diskNightLoader(options.nights ?? [1]), scheduler: clock, ...options.deps });
  const transcript: string[] = [];
  game.events.on('line', (p) => transcript.push(p.line.lost ? `${p.line.prefix}: —` : `${p.line.prefix}: ${p.line.text}`));
  game.events.on('card', (c) => transcript.push(`CARD: ${c.title}`));
  game.events.on('caption', (c) => transcript.push(`CAPTION: ${c.text}`));
  game.events.on('choicesDone', (c) => transcript.push(`> ${c.picked.label}${c.byTimeout ? ' (timeout)' : ''}`));
  game.events.on('nightEnd', (n) => transcript.push(`END: night ${n.night} -> ${n.nextTitle}`));
  return { game, world, audio, saves, clock, backend, transcript };
}

export type Policy = (set: ChoiceSetView, game: Game) => StoryChoice;

/** Says something whenever it can; looks at everybody before the bell. */
export const talkative: Policy = (set) => {
  const shown = orderForScreen(set);
  if (set.kind === 'hotspots') return shown.find((c) => c.id !== 'bell') ?? shown[0]!;
  if (set.kind === 'marks') return shown.find((c) => c.id === 'girl') ?? shown[0]!;
  return shown.find((c) => c.kind !== 'silence') ?? shown[0]!;
};

/** Never speaks; rings the bell at once; leaves the page as it is. */
export const silent: Policy = (set) => {
  const shown = orderForScreen(set);
  if (set.kind === 'hotspots') return shown.find((c) => c.id === 'bell') ?? shown[0]!;
  if (set.kind === 'marks') return shown.find((c) => c.id === 'none') ?? shown[0]!;
  return shown.find((c) => c.kind === 'silence') ?? shown[shown.length - 1]!;
};

/**
 * A policy that depends only on what is offered and a seed, so the same
 * choices are made again after a load.
 */
export function seeded(seed: number): Policy {
  return (set) => {
    const key = set.choices.map((c) => `${c.kind}:${c.id}:${c.label}`).join('|');
    let h = seed >>> 0;
    for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193) >>> 0;
    // Do not ring the bell while there is still somebody to look at, some of the time.
    const pool = set.kind === 'hotspots' && set.choices.length > 1 && h % 3 !== 0 ? set.choices.filter((c) => c.id !== 'bell') : set.choices;
    return pool[h % pool.length]!;
  };
}

/** Lets a bot play: it taps through every line and takes choices by `policy`. Returns a function that stops it. */
export function autoplay(rig: Rig, policy: Policy, options: { tap?: boolean } = {}): () => void {
  const { game } = rig;
  let on = true;
  const offs = [
    game.events.on('choices', (set) => {
      if (set.timeoutMs !== null && options.tap === false) return; // let the timer take it
      const c = policy(set, game);
      queueMicrotask(() => on && game.choose(c.index));
    }),
  ];
  if (options.tap !== false) {
    offs.push(
      game.events.on('line', (p) => {
        if (p.mode !== 'tap') return;
        const tryTap = (): void => {
          if (!on || game.currentLine !== p) return;
          if (!game.advance()) rig.clock.setTimeout(tryTap, 50);
        };
        queueMicrotask(tryTap);
      }),
    );
  }
  return () => {
    on = false;
    for (const off of offs) off();
  };
}

/** Resolves when the night's end card comes up. */
export function untilNightEnd(rig: Rig, timeoutMs = 15_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`night did not end. Last lines:\n${rig.transcript.slice(-8).join('\n')}`)), timeoutMs);
    rig.game.events.on('nightEnd', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}
