/**
 * Recorded (or generated) sound files, used in place of the synthesized
 * sound whenever one exists. With no files at all the game sounds exactly as
 * it did: every lookup simply comes back empty.
 *
 * THE NAMING RULE
 *
 *   assets/audio/sfx/<cue-id>.<ext>            a one-shot for that cue
 *   assets/audio/sfx/<cue-id>.<n>.<ext>        another take of it (n = 2, 3, ...); one is picked at random
 *   assets/audio/sfx/loops/<loop-name>.<ext>   a continuous layer, played round and round
 *
 *   <cue-id>     exactly a key of CAPTIONS in captions.ts (kebab-case): bell, bump, creak, thunder...
 *   <loop-name>  one of LOOP_NAMES below: engine-putter, water-hull, night-insects,
 *                generators-far, rain-canopy, storm-canopy
 *   <ext>        ogg, m4a, mp3 or wav. If one take exists in several formats the first of these is used.
 *
 * A file that breaks the rule is ignored and listed in `problems`.
 *
 * Nothing is fetched until sound has been unlocked by the player's first
 * touch. Then the loops the scene needs come first, the cues the boat makes by
 * itself next, and the rest one at a time in idle moments. A cue whose file
 * has not arrived yet plays its synthesized sound that once.
 *
 * This file has two halves: the index (pure, tested) and the bank (fetches and
 * decodes on an audio context, live or offline).
 */
import { isCueName, type CueName } from './captions';

export const SAMPLE_EXTENSIONS = ['ogg', 'm4a', 'mp3', 'wav'] as const;
export type SampleExtension = (typeof SAMPLE_EXTENSIONS)[number];

/** The continuous layers a file can replace, and which layer of ambience.ts each one is. */
export const LOOP_NAMES = ['engine-putter', 'water-hull', 'night-insects', 'generators-far', 'rain-canopy', 'storm-canopy'] as const;
export type LoopName = (typeof LOOP_NAMES)[number];

export interface SampleFile {
  readonly kind: 'cue' | 'loop';
  /** The cue id or the loop name. */
  readonly name: string;
  /** 1 for `<cue>.<ext>`, n for `<cue>.<n>.<ext>`. Always 1 for a loop. */
  readonly variant: number;
  readonly ext: SampleExtension;
  readonly url: string;
}

const CUE_RE = /(?:^|\/)sfx\/([a-z0-9]+(?:-[a-z0-9]+)*)(?:\.([1-9][0-9]?))?\.([a-z0-9]+)$/;
const LOOP_RE = /(?:^|\/)sfx\/loops\/([a-z0-9]+(?:-[a-z0-9]+)*)\.([a-z0-9]+)$/;

/** Read a path under sfx/. Returns `{ error }` if it breaks the naming rule. */
export function parseSamplePath(path: string): Omit<SampleFile, 'url'> | { error: string } {
  const isExt = (e: string): e is SampleExtension => (SAMPLE_EXTENSIONS as readonly string[]).includes(e);
  const loop = LOOP_RE.exec(path);
  if (loop) {
    const [, name, ext] = loop as unknown as [string, string, string];
    if (!isExt(ext)) return { error: `extension ".${ext}" must be one of ${SAMPLE_EXTENSIONS.join(', ')}` };
    if (!(LOOP_NAMES as readonly string[]).includes(name)) return { error: `"${name}" is not a loop the game has (${LOOP_NAMES.join(', ')})` };
    return { kind: 'loop', name, variant: 1, ext };
  }
  const cue = CUE_RE.exec(path);
  if (!cue) return { error: 'must be sfx/<cue-id>.<ext>, sfx/<cue-id>.<n>.<ext> or sfx/loops/<loop-name>.<ext>' };
  const [, name, n, ext] = cue as unknown as [string, string, string | undefined, string];
  if (!isExt(ext)) return { error: `extension ".${ext}" must be one of ${SAMPLE_EXTENSIONS.join(', ')}` };
  if (!isCueName(name)) return { error: `"${name}" is not a cue id (see CAPTIONS in src/audio/captions.ts)` };
  const variant = n === undefined ? 1 : Number(n);
  if (variant === 1 && n !== undefined) return { error: 'the first take has no number: use <cue-id>.<ext>, then .2, .3' };
  return { kind: 'cue', name, variant, ext };
}

/** What files there are, by cue and by loop. Pure: the list comes in from outside (sampleGlob.ts, or a test). */
export class SampleIndex {
  private readonly cues = new Map<string, SampleFile[]>();
  private readonly loops = new Map<string, SampleFile>();
  /** Files in the folder that do not follow the naming rule. */
  readonly problems: string[] = [];

  /** `files` maps a path (any prefix, ending in sfx/...) to its URL. */
  constructor(files: Readonly<Record<string, string>> = {}) {
    const better = (a: SampleFile, b: SampleFile | undefined): boolean =>
      !b || SAMPLE_EXTENSIONS.indexOf(a.ext) < SAMPLE_EXTENSIONS.indexOf(b.ext);
    for (const path of Object.keys(files).sort()) {
      const parsed = parseSamplePath(path);
      if ('error' in parsed) {
        this.problems.push(`${path}: ${parsed.error}`);
        continue;
      }
      const file: SampleFile = { ...parsed, url: files[path] as string };
      if (file.kind === 'loop') {
        if (better(file, this.loops.get(file.name))) this.loops.set(file.name, file);
        continue;
      }
      const list = this.cues.get(file.name) ?? [];
      const at = list.findIndex((f) => f.variant === file.variant);
      if (at < 0) list.push(file);
      else if (better(file, list[at])) list[at] = file;
      list.sort((a, b) => a.variant - b.variant);
      this.cues.set(file.name, list);
    }
  }

  /** Number of files that will be used (one per take, one per loop). */
  get size(): number {
    let n = this.loops.size;
    for (const list of this.cues.values()) n += list.length;
    return n;
  }

  has(cue: string): boolean {
    return this.cues.has(cue);
  }

  /** Every take of a cue, in order of its number. Empty if there is none. */
  takes(cue: string): readonly SampleFile[] {
    return this.cues.get(cue) ?? [];
  }

  loop(name: LoopName): SampleFile | null {
    return this.loops.get(name) ?? null;
  }

  get cueNames(): string[] {
    return [...this.cues.keys()];
  }

  get loopNames(): LoopName[] {
    return [...this.loops.keys()] as LoopName[];
  }
}

/**
 * Pick one of `count` takes with `random` (0..1). With three or more takes the
 * one played last is not played again straight away.
 */
export function pickTake(count: number, random: number, last = -1): number {
  if (count <= 1) return 0;
  const r = Math.min(0.999999, Math.max(0, random));
  if (count === 2 || last < 0 || last >= count) return Math.floor(r * count);
  const i = Math.floor(r * (count - 1));
  return i >= last ? i + 1 : i;
}

/**
 * Make a sound loop without a click: the last `overlap` seconds are faded out
 * over the first `overlap` seconds fading in (equal power), and the result is
 * that much shorter. Works on any file, seamless or not.
 */
/**
 * The silence an MP3 encoder pads a file with at both ends (a few hundredths
 * of a second) would be a hole in a loop: how many samples to drop at the
 * start and at the end. Never more than 0.12 s a side.
 */
export function paddingOf(channels: readonly Float32Array[], sampleRate: number, floor = 0.0008): { start: number; end: number } {
  const length = channels[0]?.length ?? 0;
  const most = Math.min(Math.floor(0.12 * sampleRate), Math.floor(length / 8));
  const quiet = (i: number): boolean => channels.every((c) => Math.abs(c[i] as number) < floor);
  let start = 0;
  while (start < most && quiet(start)) start++;
  let end = 0;
  while (end < most && quiet(length - 1 - end)) end++;
  return { start, end };
}

export function seamlessLoop(channels: readonly Float32Array[], sampleRate: number, overlap = 0.4): Float32Array[] {
  const length = channels[0]?.length ?? 0;
  const x = Math.min(Math.floor(overlap * sampleRate), Math.floor(length / 4));
  if (x < 8) return channels.map((c) => Float32Array.from(c));
  const out = length - x;
  return channels.map((c) => {
    const o = new Float32Array(out);
    o.set(c.subarray(0, out));
    for (let i = 0; i < x; i++) {
      const t = (i + 0.5) / x;
      const up = Math.sin((t * Math.PI) / 2);
      const down = Math.cos((t * Math.PI) / 2);
      o[i] = (c[i] as number) * up + (c[out + i] as number) * down;
    }
    return o;
  });
}

/** Whether a cue is heard out on the water (far bus: dulled and dropped by the fog) or on the boat (near). */
export function samplePlace(cue: string): 'near' | 'far' {
  return /(-far$|-far-|^thunder|^party|^applause|^fire|^gate-|^engine-(far|third)$|^newborn|^pa-voice|^phone-shout|^pump|^bus-start|^small-engine|^generator-start|^river-press|^wind-gust|^dog-far|^risi-singing|^whistling)/.test(cue)
    ? 'far'
    : 'near';
}

/**
 * Cues that always stay synthesized even if a file turns up: they are played
 * as notes by an instrument (the whistles and hummed tunes are characters'
 * phrases and must stay in key), or they are part of the radio's own speaker.
 */
export function synthOnly(cue: string): boolean {
  return /^(whistle|whistling|tin-whistle|preye-tune|ifeoma-hum|kunle-hum|risi-singing|radio-tune|radio-hiss|radio-jingle|ui-)/.test(cue);
}

/** Loudness of a file against the synthesized sound it replaces. Measured with the render check (src/audio/__render__). */
export const SAMPLE_GAIN = {
  // The files come levelled by how far off the thing is (close louder, far quieter): leave them be.
  near: 1,
  far: 1,
  // The layers are set so that each sits within about 3 dB of the synthesized layer it replaces
  // (the mix between engine, water, rain and shore was balanced around those).
  loops: {
    'engine-putter': 1.95,
    'water-hull': 1.45,
    'night-insects': 4.4,
    'generators-far': 6.5,
    'rain-canopy': 6.5,
    'storm-canopy': 4.6,
  } as Readonly<Record<LoopName, number>>,
} as const;

/**
 * The few files that came out more than 12 dB louder than the small sound
 * they replace (a clock's tick as loud as the bell): turned down to about
 * 6 dB over it. Measured by the render check; nobody set these by ear. Empty
 * this table to hear every file exactly as it was made.
 */
export const SAMPLE_TRIM: Readonly<Record<string, number>> = {
  'clock-tick': 0.15,
  'stove-click': 0.25,
  'zip-strain': 0.2,
  'crabs-scratch': 0.22,
  'key-scrape': 0.28,
  'tin-shut': 0.42,
  'mud-scrape': 0.45,
  'gate-scrape': 0.4,
  'dog-far': 0.36,
  'pa-voice': 0.5,
  'book-close': 0.5,
};

/** The cues the boat and the weather make by themselves: fetched first, so they are there when needed. */
export const CORE_CUES: readonly CueName[] = ['creak', 'hull-slap', 'bump', 'bell', 'spray', 'seat', 'engine-start', 'engine-stop', 'thunder', 'thunder-roll', 'wind-gust'];

export type SampleFetch = (url: string) => Promise<ArrayBuffer>;

const defaultFetch: SampleFetch = async (url) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.arrayBuffer();
};

/** How many decoded one-shots are kept. A take that falls out is fetched again (from the browser's cache) when next needed. */
export const SAMPLE_CACHE = 48;

/**
 * Fetches and decodes files for one audio context. Everything is by request:
 * `take()` and `loop()` answer at once with what is decoded already (or null)
 * and start fetching what is not.
 */
export class SampleBank {
  private readonly decoded = new Map<string, AudioBuffer>();
  private readonly loopBuffers = new Map<string, AudioBuffer>();
  private readonly pending = new Map<string, Promise<AudioBuffer | null>>();
  private readonly failed = new Set<string>();
  private readonly lastTake = new Map<string, number>();
  private readonly queue: string[] = [];
  private readonly loopWaiters = new Set<() => void>();
  private draining = false;
  private closed = false;
  /** Bytes fetched so far (for the debug hook). */
  fetchedBytes = 0;
  /** How many decoded one-shots are kept at once. */
  cacheSize = SAMPLE_CACHE;

  constructor(
    private readonly ctx: BaseAudioContext,
    readonly index: SampleIndex,
    private readonly fetchFile: SampleFetch = defaultFetch,
    private readonly warn: (message: string) => void = () => undefined,
  ) {}

  has(cue: string): boolean {
    return this.index.has(cue) && !synthOnly(cue);
  }

  /**
   * A decoded take of a cue, picked at random among those that have arrived,
   * or null if none has (they are then fetched for next time).
   */
  take(cue: string, random: number): AudioBuffer | null {
    if (!this.has(cue)) return null;
    const takes = this.index.takes(cue);
    const ready: number[] = [];
    takes.forEach((file, i) => {
      if (this.decoded.has(file.url)) ready.push(i);
      else void this.load(file.url);
    });
    if (ready.length === 0) return null;
    const last = ready.indexOf(this.lastTake.get(cue) ?? -1);
    const chosen = ready[pickTake(ready.length, random, last)] as number;
    this.lastTake.set(cue, chosen);
    const url = (takes[chosen] as SampleFile).url;
    const buffer = this.decoded.get(url) as AudioBuffer;
    // Most recently used goes to the back of the line.
    this.decoded.delete(url);
    this.decoded.set(url, buffer);
    return buffer;
  }

  /** A loop, made seamless, or null if it has not arrived (it is then fetched). */
  loop(name: LoopName): AudioBuffer | null {
    const ready = this.loopBuffers.get(name);
    if (ready) return ready;
    const file = this.index.loop(name);
    if (file) void this.loadLoop(name, file.url);
    return null;
  }

  /** The same, without starting a download. */
  peekLoop(name: LoopName): AudioBuffer | null {
    return this.loopBuffers.get(name) ?? null;
  }

  hasLoop(name: LoopName): boolean {
    return this.index.loop(name) !== null && !this.failed.has(this.index.loop(name)?.url ?? '');
  }

  /** Called whenever a loop has arrived, so the layer that wants it can be rebuilt. */
  onLoop(fn: () => void): () => void {
    this.loopWaiters.add(fn);
    return () => void this.loopWaiters.delete(fn);
  }

  /** Fetch these cues' takes one after another, quietly, a little apart. Cues with no file are skipped. */
  prefetch(cues: readonly string[], gapMs = 250): void {
    for (const cue of cues) {
      if (!this.has(cue)) continue;
      for (const file of this.index.takes(cue)) {
        if (!this.decoded.has(file.url) && !this.pending.has(file.url) && !this.queue.includes(file.url)) this.queue.push(file.url);
      }
    }
    if (this.draining) return;
    this.draining = true;
    const next = (): void => {
      const url = this.queue.shift();
      if (url === undefined || this.closed) {
        this.draining = false;
        return;
      }
      void this.load(url).then(() => setTimeout(next, gapMs));
    };
    next();
  }

  /** Take over what another bank has already decoded (the render check decodes once and renders many times). */
  adopt(other: SampleBank): this {
    for (const [url, buffer] of other.decoded) this.decoded.set(url, buffer);
    for (const [name, buffer] of other.loopBuffers) this.loopBuffers.set(name, buffer);
    return this;
  }

  /** Fetch and decode everything now (the offline render check). */
  async loadAll(): Promise<void> {
    this.cacheSize = Number.POSITIVE_INFINITY;
    const jobs: Promise<unknown>[] = [];
    for (const cue of this.index.cueNames) for (const file of this.index.takes(cue)) jobs.push(this.load(file.url));
    for (const name of this.index.loopNames) jobs.push(this.loadLoop(name, (this.index.loop(name) as SampleFile).url));
    await Promise.all(jobs);
  }

  get stats(): { files: number; decoded: number; loops: string[]; waiting: number; bytes: number; failed: number } {
    return { files: this.index.size, decoded: this.decoded.size, loops: [...this.loopBuffers.keys()], waiting: this.queue.length + this.pending.size, bytes: this.fetchedBytes, failed: this.failed.size };
  }

  dispose(): void {
    this.closed = true;
    this.queue.length = 0;
    this.decoded.clear();
    this.loopBuffers.clear();
    this.loopWaiters.clear();
  }

  private async decode(url: string): Promise<AudioBuffer | null> {
    if (this.failed.has(url) || this.closed) return null;
    try {
      const data = await this.fetchFile(url);
      this.fetchedBytes += data.byteLength;
      const ctx = this.ctx;
      // The callback form also works on old Safari, where decodeAudioData returns no promise.
      return await new Promise<AudioBuffer>((resolve, reject) => {
        const maybe = ctx.decodeAudioData(data, resolve, reject) as Promise<AudioBuffer> | undefined;
        if (maybe && typeof maybe.then === 'function') maybe.then(resolve, reject);
      });
    } catch (err) {
      this.failed.add(url);
      this.warn(`could not load sound file ${url}: ${err instanceof Error ? err.message : String(err)}`);
      return null;
    }
  }

  private load(url: string): Promise<AudioBuffer | null> {
    const have = this.decoded.get(url);
    if (have) return Promise.resolve(have);
    let job = this.pending.get(url);
    if (!job) {
      job = this.decode(url).then((buffer) => {
        this.pending.delete(url);
        if (buffer && !this.closed) {
          this.decoded.set(url, buffer);
          while (this.decoded.size > this.cacheSize) {
            const oldest = this.decoded.keys().next().value;
            if (oldest === undefined) break;
            this.decoded.delete(oldest);
          }
        }
        return buffer;
      });
      this.pending.set(url, job);
    }
    return job;
  }

  private loadLoop(name: string, url: string): Promise<AudioBuffer | null> {
    const key = `loop:${url}`;
    let job = this.pending.get(key);
    if (!job) {
      job = this.decode(url).then((raw) => {
        if (!raw || this.closed) return null;
        const channels: Float32Array[] = [];
        const all: Float32Array[] = [];
        for (let c = 0; c < raw.numberOfChannels; c++) all.push(raw.getChannelData(c));
        const pad = paddingOf(all, raw.sampleRate);
        for (const c of all) channels.push(c.subarray(pad.start, c.length - pad.end));
        const made = seamlessLoop(channels, raw.sampleRate);
        const buffer = this.ctx.createBuffer(made.length, (made[0] as Float32Array).length, raw.sampleRate);
        made.forEach((data, c) => buffer.getChannelData(c).set(data));
        this.loopBuffers.set(name, buffer);
        for (const fn of [...this.loopWaiters]) fn();
        return buffer;
      });
      this.pending.set(key, job);
    }
    return job;
  }
}
