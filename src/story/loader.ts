/**
 * Loads compiled nights. One JSON file per night, made at build time by
 * build/compile-ink.mjs into public/story/. Nights are loaded only when
 * needed; the game asks for the next one while the current one plays.
 *
 * In the dev server the night is compiled in the browser from the raw .ink
 * files instead, so editing a line and reloading shows it at once.
 */
import type { StoryGlobals } from './types';

export interface NightData {
  night: number;
  /** Compiled ink, as text. */
  json: string;
  /** A short fingerprint of the compiled story: a save made with another build of the night resumes at its save point. */
  hash: string;
}

export interface StoryManifest {
  /** `story_schema` from state.ink. */
  schema: number;
  /** Nights that exist, in order. */
  nights: { night: number; title: string; file: string; hash: string }[];
  /** Every ink global with its starting value: the save contract. */
  defaults: StoryGlobals;
}

export interface NightLoader {
  /** The compiled night, or null if that night is not written yet. */
  load(night: number): Promise<NightData | null>;
  /** Start loading without waiting. Safe to call many times. */
  preload(night: number): void;
  /** Forget a loaded night so its memory can be freed. */
  release(night: number): void;
  manifest(): Promise<StoryManifest | null>;
}

export function hashText(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** night01 … night12; 13 is the epilogue. */
export const nightFile = (night: number): string => (night === 13 ? 'epilogue' : `night${String(night).padStart(2, '0')}`);

export type NightSource = (night: number) => Promise<string | null>;

/** A loader over any source of compiled JSON. Caches promises; a failed load may be tried again. */
export function createNightLoader(source: NightSource, manifestSource: () => Promise<StoryManifest | null>): NightLoader {
  const cache = new Map<number, Promise<NightData | null>>();
  let manifest: Promise<StoryManifest | null> | null = null;
  const load = (night: number): Promise<NightData | null> => {
    let p = cache.get(night);
    if (!p) {
      p = source(night).then(
        (json) => (json === null ? null : { night, json, hash: hashText(json) }),
        () => {
          cache.delete(night);
          return null;
        },
      );
      cache.set(night, p);
    }
    return p;
  };
  return {
    load,
    preload: (night) => void load(night),
    release: (night) => void cache.delete(night),
    manifest: () => (manifest ??= manifestSource().catch(() => null)),
  };
}

/** Fetches `story/nightNN.json` beside the page (works under any base path). */
export function fetchNightSource(base: string): { source: NightSource; manifest: () => Promise<StoryManifest | null> } {
  const url = (name: string): string => `${base.replace(/\/?$/, '/')}story/${name}`;
  return {
    source: async (night) => {
      const res = await fetch(url(`${nightFile(night)}.json`));
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`night ${night}: HTTP ${res.status}`);
      const text = await res.text();
      // A dev server or a single-page host may answer a missing file with index.html.
      return text.trimStart().startsWith('{') ? text : null;
    },
    manifest: async () => {
      const res = await fetch(url('manifest.json'));
      if (!res.ok) return null;
      return (await res.json()) as StoryManifest;
    },
  };
}

/**
 * The loader the game uses in the browser. In the dev server it compiles the
 * .ink files on the fly; in a build it fetches the compiled JSON.
 */
export function createBrowserNightLoader(): NightLoader {
  if (import.meta.env.DEV) {
    const dev = import('./devCompile');
    return createNightLoader(
      async (night) => (await dev).compileNightInBrowser(night),
      async () => (await dev).manifestInBrowser(),
    );
  }
  const f = fetchNightSource(import.meta.env.BASE_URL);
  return createNightLoader(f.source, f.manifest);
}
