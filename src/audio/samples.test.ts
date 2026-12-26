import { describe, expect, it } from 'vitest';
import { CUE_NAMES } from './captions';
import { CORE_CUES, LOOP_NAMES, SAMPLE_CACHE, SampleBank, SampleIndex, paddingOf, parseSamplePath, pickTake, samplePlace, seamlessLoop, synthOnly } from './samples';

const at = (name: string): string => `../../assets/audio/sfx/${name}`;
const list = (...names: string[]): Record<string, string> => Object.fromEntries(names.map((n) => [at(n), `/u/${n}`]));

describe('the naming rule for sound files', () => {
  it('reads a cue, a numbered take and a loop', () => {
    expect(parseSamplePath(at('bell.mp3'))).toEqual({ kind: 'cue', name: 'bell', variant: 1, ext: 'mp3' });
    expect(parseSamplePath(at('boots-squeak.3.ogg'))).toEqual({ kind: 'cue', name: 'boots-squeak', variant: 3, ext: 'ogg' });
    expect(parseSamplePath(at('loops/water-hull.mp3'))).toEqual({ kind: 'loop', name: 'water-hull', variant: 1, ext: 'mp3' });
    expect(parseSamplePath('/any/where/sfx/thunder.wav')).toMatchObject({ name: 'thunder', ext: 'wav' });
  });

  it('says what is wrong with a file that breaks it', () => {
    const bad = (name: string): string => (parseSamplePath(at(name)) as { error: string }).error;
    expect(bad('not-a-cue.mp3')).toMatch(/not a cue id/);
    expect(bad('Bell.mp3')).toMatch(/must be sfx/);
    expect(bad('bell.flac')).toMatch(/extension/);
    expect(bad('bell.1.mp3')).toMatch(/first take has no number/);
    expect(bad('loops/whales.mp3')).toMatch(/not a loop/);
    expect(bad('deeper/folder/bell.mp3')).toMatch(/must be sfx/);
    expect(parseSamplePath('assets/audio/voices/dauda/n01/x.mp3')).toHaveProperty('error');
  });

  it('every loop name is a layer, and every core cue is a cue', () => {
    expect(new Set(LOOP_NAMES).size).toBe(LOOP_NAMES.length);
    for (const c of CORE_CUES) expect(CUE_NAMES).toContain(c);
  });
});

describe('the index of sound files', () => {
  it('is empty with an empty folder, and nothing is found', () => {
    const none = new SampleIndex();
    expect(none.size).toBe(0);
    expect(none.has('bell')).toBe(false);
    expect(none.takes('bell')).toEqual([]);
    expect(none.loop('engine-putter')).toBeNull();
    expect(none.problems).toEqual([]);
  });

  it('groups takes by cue in order, keeps loops apart, and lists what it ignored', () => {
    const index = new SampleIndex(list('creak.3.mp3', 'creak.mp3', 'creak.2.mp3', 'bell.mp3', 'loops/rain-canopy.mp3', 'README.md', 'nonsense.mp3'));
    expect(index.takes('creak').map((f) => f.variant)).toEqual([1, 2, 3]);
    expect(index.takes('creak').map((f) => f.url)).toEqual(['/u/creak.mp3', '/u/creak.2.mp3', '/u/creak.3.mp3']);
    expect(index.has('bell')).toBe(true);
    expect(index.has('rain-canopy')).toBe(false);
    expect(index.loop('rain-canopy')?.url).toBe('/u/loops/rain-canopy.mp3');
    expect(index.loop('storm-canopy')).toBeNull();
    expect(index.size).toBe(5);
    expect(index.problems).toHaveLength(2);
    expect(index.cueNames.sort()).toEqual(['bell', 'creak']);
  });

  it('uses one file per take when it exists in several formats: ogg, then m4a, mp3, wav', () => {
    const index = new SampleIndex(list('bell.wav', 'bell.mp3', 'bell.ogg', 'bell.2.mp3', 'bell.2.m4a', 'loops/water-hull.wav', 'loops/water-hull.mp3'));
    expect(index.takes('bell').map((f) => f.url)).toEqual(['/u/bell.ogg', '/u/bell.2.m4a']);
    expect(index.loop('water-hull')?.ext).toBe('mp3');
    expect(index.size).toBe(3);
  });
});

describe('picking a take', () => {
  it('covers every take, evenly, and never goes out of range', () => {
    for (const count of [1, 2, 3, 5]) {
      const seen = new Map<number, number>();
      for (let i = 0; i < 3000; i++) {
        const k = pickTake(count, i / 3000);
        expect(k).toBeGreaterThanOrEqual(0);
        expect(k).toBeLessThan(count);
        seen.set(k, (seen.get(k) ?? 0) + 1);
      }
      expect(seen.size).toBe(count);
      for (const n of seen.values()) expect(n).toBeGreaterThan((3000 / count) * 0.9);
    }
    expect(pickTake(0, 0.5)).toBe(0);
    expect(pickTake(3, 1)).toBe(2);
    expect(pickTake(3, -1)).toBe(0);
  });

  it('with three or more takes does not play the same one twice running', () => {
    for (const last of [0, 1, 2, 3]) {
      for (let i = 0; i < 200; i++) expect(pickTake(4, i / 200, last)).not.toBe(last);
    }
    // With two it may: otherwise they would simply alternate.
    const two = new Set(Array.from({ length: 50 }, (_, i) => pickTake(2, i / 50, 0)));
    expect(two.size).toBe(2);
  });
});

describe('a loop made seamless', () => {
  it('is shorter by the overlap and meets itself without a step', () => {
    const sr = 1000;
    // A ramp: as rough a loop point as there can be (0 at the start, 1 at the end).
    const ramp = Float32Array.from({ length: 4000 }, (_, i) => i / 4000);
    const [out] = seamlessLoop([ramp], sr, 0.4) as [Float32Array];
    expect(out.length).toBe(4000 - 400);
    // The step from the last sample back to the first is now no bigger than the steps inside it.
    const wrap = Math.abs((out[0] as number) - (out[out.length - 1] as number));
    expect(wrap).toBeLessThan(0.01);
    expect(Math.abs(1 - 0)).toBeGreaterThan(wrap * 50);
    // Outside the overlap nothing is touched.
    expect(out[2000]).toBe(ramp[2000]);
  });

  it('keeps the level of steady noise through the join, and leaves a tiny sound alone', () => {
    let seed = 7;
    const noise = Float32Array.from({ length: 8000 }, () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1);
    const [out] = seamlessLoop([noise], 1000, 0.4) as [Float32Array];
    const rms = (a: Float32Array, from: number, to: number): number => Math.sqrt(a.subarray(from, to).reduce((s, v) => s + v * v, 0) / (to - from));
    expect(rms(out, 0, 400) / rms(out, 2000, 2400)).toBeGreaterThan(0.85);
    expect(rms(out, 0, 400) / rms(out, 2000, 2400)).toBeLessThan(1.15);
    // The encoder's silent padding is found, and only that.
    const padded = new Float32Array(48000);
    for (let i = 1200; i < 48000 - 900; i++) padded[i] = 0.3;
    expect(paddingOf([padded], 48000)).toEqual({ start: 1200, end: 900 });
    expect(paddingOf([new Float32Array(48000)], 48000)).toEqual({ start: 5760, end: 5760 });
    const tiny = Float32Array.from([0.1, 0.2, 0.3]);
    expect(seamlessLoop([tiny], 1000)[0]).toEqual(tiny);
    expect(seamlessLoop([], 1000)).toEqual([]);
  });
});

describe('where a file is heard, and what stays synthesized', () => {
  it('puts distant things on the far side (the fog dulls them) and the boat near', () => {
    for (const far of ['bell-far', 'thunder', 'thunder-roll', 'dog-far', 'engine-far', 'engine-third', 'party-near', 'gate-groan', 'fire-far']) expect(samplePlace(far), far).toBe('far');
    for (const near of ['bell', 'bump', 'coin', 'banknote', 'creak', 'spray', 'seat', 'engine-start', 'boots-knock']) expect(samplePlace(near), near).toBe('near');
  });

  it('keeps the tunes and the radio dial as instruments', () => {
    for (const cue of ['whistle', 'whistle-far', 'whistle-preye', 'tin-whistle-five', 'preye-tune-five', 'preye-tune-sixth', 'whistling-far', 'ifeoma-hum', 'kunle-hum-breaks', 'risi-singing-far', 'radio-jingle', 'radio-tune', 'ui-tick']) expect(synthOnly(cue), cue).toBe(true);
    for (const cue of ['bell', 'bump', 'radio-dies', 'thunder']) expect(synthOnly(cue), cue).toBe(false);
  });
});

/** Just enough of an audio context to decode "files" that are a few bytes long. */
function fakeContext(): { ctx: BaseAudioContext; decodes: string[] } {
  const decodes: string[] = [];
  const buffer = (length: number): AudioBuffer => {
    const data = new Float32Array(length);
    return { duration: length / 1000, length, numberOfChannels: 1, sampleRate: 1000, getChannelData: () => data } as unknown as AudioBuffer;
  };
  const ctx = {
    sampleRate: 1000,
    decodeAudioData: (data: ArrayBuffer) => {
      decodes.push(new TextDecoder().decode(data));
      return Promise.resolve(buffer(2000));
    },
    createBuffer: (_c: number, length: number) => buffer(length),
  } as unknown as BaseAudioContext;
  return { ctx, decodes };
}
const fetched: string[] = [];
const fakeFetch = async (url: string): Promise<ArrayBuffer> => {
  fetched.push(url);
  if (url.includes('broken')) throw new Error('HTTP 404');
  return new TextEncoder().encode(url).buffer as ArrayBuffer;
};
const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

describe('the bank', () => {
  it('fetches nothing until asked; the first ask starts the fetch and the next one has it', async () => {
    fetched.length = 0;
    const { ctx } = fakeContext();
    const bank = new SampleBank(ctx, new SampleIndex(list('bell.mp3', 'creak.mp3', 'creak.2.mp3', 'creak.3.mp3', 'whistle.mp3')), fakeFetch);
    expect(fetched).toEqual([]);
    expect(bank.has('bell')).toBe(true);
    expect(bank.has('coin')).toBe(false);
    // A file for a cue that stays an instrument is never used.
    expect(bank.has('whistle')).toBe(false);
    expect(bank.take('whistle', 0.5)).toBeNull();
    expect(bank.take('coin', 0.5)).toBeNull();
    expect(fetched).toEqual([]);

    expect(bank.take('bell', 0.5)).toBeNull();
    expect(fetched).toEqual(['/u/bell.mp3']);
    await tick();
    expect(bank.take('bell', 0.5)).not.toBeNull();
    expect(fetched).toEqual(['/u/bell.mp3']);

    // All takes are fetched; any of them can come back, and not the same one twice running.
    bank.take('creak', 0);
    await tick();
    expect(fetched.filter((u) => u.includes('creak'))).toHaveLength(3);
    const got = new Set<AudioBuffer>();
    let before: AudioBuffer | null = null;
    for (let i = 0; i < 60; i++) {
      const b = bank.take('creak', (i * 0.37) % 1);
      expect(b).not.toBeNull();
      expect(b).not.toBe(before);
      before = b;
      got.add(b as AudioBuffer);
    }
    expect(got.size).toBe(3);
    expect(bank.stats.decoded).toBe(4);
  });

  it('a file that cannot be loaded is given up on quietly, with one warning, and the cue stays synthesized', async () => {
    fetched.length = 0;
    const warnings: string[] = [];
    const { ctx } = fakeContext();
    const bank = new SampleBank(ctx, new SampleIndex({ [at('bump.mp3')]: '/u/broken-bump.mp3' }), fakeFetch, (m) => warnings.push(m));
    expect(bank.take('bump', 0.1)).toBeNull();
    await tick();
    expect(bank.take('bump', 0.1)).toBeNull();
    await tick();
    expect(fetched).toEqual(['/u/broken-bump.mp3']);
    expect(warnings).toHaveLength(1);
    expect(bank.stats.failed).toBe(1);
  });

  it('keeps only so many decoded one-shots: the least recently used goes first', async () => {
    fetched.length = 0;
    const { ctx } = fakeContext();
    const cues = CUE_NAMES.filter((c) => !synthOnly(c)).slice(0, SAMPLE_CACHE + 3);
    const bank = new SampleBank(ctx, new SampleIndex(list(...cues.map((c) => `${c}.mp3`))), fakeFetch);
    for (const c of cues.slice(0, SAMPLE_CACHE)) bank.take(c, 0);
    await tick();
    expect(bank.stats.decoded).toBe(SAMPLE_CACHE);
    // Use the oldest again, then bring in three more: the oldest survives, the next three go.
    expect(bank.take(cues[0] as string, 0)).not.toBeNull();
    for (const c of cues.slice(SAMPLE_CACHE)) bank.take(c, 0);
    await tick();
    expect(bank.stats.decoded).toBe(SAMPLE_CACHE);
    expect(bank.take(cues[0] as string, 0)).not.toBeNull();
    const again = fetched.length;
    expect(bank.take(cues[1] as string, 0)).toBeNull();
    expect(fetched.length).toBe(again + 1);
  });

  it('a loop arrives once, seamless, and says so', async () => {
    fetched.length = 0;
    const { ctx } = fakeContext();
    const bank = new SampleBank(ctx, new SampleIndex(list('loops/engine-putter.mp3')), fakeFetch);
    let arrived = 0;
    bank.onLoop(() => arrived++);
    expect(bank.peekLoop('engine-putter')).toBeNull();
    expect(fetched).toEqual([]);
    expect(bank.loop('engine-putter')).toBeNull();
    expect(bank.loop('engine-putter')).toBeNull();
    expect(bank.loop('water-hull')).toBeNull();
    await tick();
    expect(fetched).toEqual(['/u/loops/engine-putter.mp3']);
    expect(arrived).toBe(1);
    const loop = bank.loop('engine-putter');
    expect(loop).not.toBeNull();
    // 2 s at 1 kHz, less the 0.4 s overlap.
    expect(loop?.length).toBeLessThanOrEqual(1600);
  });

  it('prefetches in order, one at a time, and skips cues with no file', async () => {
    fetched.length = 0;
    const { ctx } = fakeContext();
    const bank = new SampleBank(ctx, new SampleIndex(list('bell.mp3', 'bump.mp3', 'bump.2.mp3', 'coin.mp3')), fakeFetch);
    bank.prefetch(['bump', 'thunder', 'bell'], 0);
    await tick();
    await new Promise((r) => setTimeout(r, 30));
    expect(fetched).toEqual(['/u/bump.mp3', '/u/bump.2.mp3', '/u/bell.mp3']);
    bank.dispose();
    bank.prefetch(['coin'], 0);
    await new Promise((r) => setTimeout(r, 10));
    expect(bank.stats.decoded).toBe(0);
  });
});
