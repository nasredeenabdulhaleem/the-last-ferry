import { describe, expect, it } from 'vitest';
import { activeDuration, bandShare, fft, hasBadSamples, peak, rms, spectralCentroid, spectrumPeaks } from './analysis';
import * as make from './buffers';

// Half the usual rate keeps the tests quick; the shapes are the same.
const SR = 22050;

function sane(name: string, x: Float32Array, minRms = 0.01): void {
  expect(hasBadSamples(x), `${name} has NaN`).toBe(false);
  expect(peak(x), `${name} clips`).toBeLessThanOrEqual(1);
  expect(rms(x), `${name} is silent`).toBeGreaterThan(minRms);
}

describe('measuring', () => {
  it('finds a sine wave where it is', () => {
    const x = new Float32Array(SR);
    for (let i = 0; i < x.length; i++) x[i] = 0.5 * Math.sin((2 * Math.PI * 1000 * i) / SR);
    expect(peak(x)).toBeCloseTo(0.5, 2);
    expect(rms(x)).toBeCloseTo(0.3536, 2);
    expect(spectralCentroid(x, SR)).toBeGreaterThan(950);
    expect(spectralCentroid(x, SR)).toBeLessThan(1050);
    expect(spectrumPeaks(x, SR, { size: 8192 })[0]?.freq).toBeCloseTo(1000, -1);
    expect(bandShare(x, SR, 900, 1100)).toBeGreaterThan(0.98);
    expect(activeDuration(x, SR)).toBeCloseTo(1, 1);
    const re = new Float64Array([1, 0, 0, 0]);
    const im = new Float64Array(4);
    fft(re, im);
    expect([...re]).toEqual([1, 1, 1, 1]);
  });
});

describe('stored sounds', () => {
  it('the bell rings for seconds on uneven partials', () => {
    const x = make.bell(SR);
    sane('bell', x, 0.02);
    expect(x.length / SR).toBeGreaterThanOrEqual(6);
    // Decays, but is still there after four seconds.
    const early = rms(x, 0.1 * SR, 0.3 * SR);
    const two = rms(x, 2 * SR, 2.2 * SR);
    const four = rms(x, 4 * SR, 4.2 * SR);
    expect(two).toBeLessThan(early * 0.5);
    expect(four).toBeLessThan(two);
    expect(four).toBeGreaterThan(0.0005);
    // Partials: the strike note, and others that are not whole multiples of it.
    const peaks = spectrumPeaks(x, SR, { from: 0.05, count: 8, minHz: 150, floor: 0.04 });
    const ratios = peaks.map((p) => p.freq / make.BELL_HZ);
    expect(ratios.some((r) => Math.abs(r - 1) < 0.01)).toBe(true);
    expect(ratios.some((r) => Math.abs(r - 0.5) < 0.01)).toBe(true); // the hum
    const uneven = ratios.filter((r) => Math.abs(r * 2 - Math.round(r * 2)) > 0.08);
    expect(uneven.length).toBeGreaterThanOrEqual(2);
    expect(ratios.some((r) => Math.abs(r - 1.183) < 0.01)).toBe(true); // the minor third that makes it a bell
    // The table itself.
    expect(make.BELL_PARTIALS.length).toBeGreaterThanOrEqual(9);
    for (let i = 1; i < make.BELL_PARTIALS.length; i++) {
      expect(make.BELL_PARTIALS[i]!.decay).toBeLessThan(make.BELL_PARTIALS[i - 1]!.decay); // high partials die first
    }
  });

  it('the engine is low, loops, and putters unevenly', () => {
    const x = make.engineLoop(SR);
    sane('engine', x, 0.05);
    expect(x.length).toBe(SR * make.ENGINE_LOOP_SECONDS);
    expect(spectralCentroid(x, SR)).toBeLessThan(1200); // before the engine's own lowpass
    expect(bandShare(x, SR, 0, 300)).toBeGreaterThan(0.5);
    expect(bandShare(x, SR, 300, 4000)).toBeGreaterThan(0.02); // something a small speaker can carry
    // Twelve firings, strong and weak in turn.
    const per = x.length / (make.ENGINE_IDLE_HZ * make.ENGINE_LOOP_SECONDS);
    const strokes = Array.from({ length: 12 }, (_, k) => rms(x, k * per, (k + 1) * per));
    const even = strokes.filter((_, k) => k % 2 === 0).reduce((a, b) => a + b, 0);
    const odd = strokes.filter((_, k) => k % 2 === 1).reduce((a, b) => a + b, 0);
    expect(even).toBeGreaterThan(odd * 1.05);
    expect(Math.min(...strokes)).toBeGreaterThan(Math.max(...strokes) * 0.4);
  });

  it('thunder swells slowly: it cannot startle', () => {
    for (const seed of [31, 32, 33]) {
      const x = make.thunder(SR, seed);
      sane(`thunder ${seed}`, x, 0.03);
      let loudest = 0;
      for (let t = 0; t < 7.5; t += 0.25) loudest = Math.max(loudest, rms(x, t * SR, (t + 0.25) * SR));
      expect(rms(x, 0, 0.15 * SR)).toBeLessThan(loudest * 0.05);
      expect(rms(x, 0, 0.4 * SR)).toBeLessThan(loudest * 0.35);
      expect(spectralCentroid(x, SR)).toBeLessThan(400);
      // No crack: almost nothing above 2 kHz.
      expect(bandShare(x, SR, 2000, SR / 2)).toBeLessThan(0.01);
    }
    expect(make.thunder(SR, 31)).not.toEqual(make.thunder(SR, 32));
  });

  it('frogs and insects are high, wide and loop', () => {
    const [l, r] = make.nightlifeLoop(SR);
    sane('nightlife L', l);
    sane('nightlife R', r);
    expect(l.length).toBe(Math.floor(SR * make.NIGHTLIFE_SECONDS));
    expect(spectralCentroid(l, SR)).toBeGreaterThan(1500);
    let diff = 0;
    for (let i = 0; i < l.length; i++) diff += Math.abs((l[i] as number) - (r[i] as number));
    expect(diff / l.length).toBeGreaterThan(0.002);
    // It is not a steady tone: quiet moments and calls.
    const windows = Array.from({ length: 40 }, (_, k) => rms(l, (k * l.length) / 40, ((k + 1) * l.length) / 40));
    expect(Math.max(...windows)).toBeGreaterThan(Math.min(...windows) * 1.5);
  });

  it('the rest are present, bounded and in character', () => {
    const roof = make.roofLoop(SR);
    sane('roof', roof);
    expect(spectralCentroid(roof, SR)).toBeGreaterThan(500);
    const gen = make.generatorLoop(SR);
    sane('generator', gen, 0.05);
    expect(spectralCentroid(gen, SR)).toBeLessThan(400);
    sane('white', make.whiteNoise(SR, 1), 0.4);
    const brown = make.brownNoise(SR, 2);
    sane('brown', brown, 0.05);
    expect(spectralCentroid(brown, SR)).toBeLessThan(500);
    const [irL, irR] = make.reverbImpulse(SR);
    sane('reverb', irL, 0.001);
    expect(irL).not.toEqual(irR);
    expect(rms(irL, 1.8 * SR, 2.2 * SR)).toBeLessThan(rms(irL, 0.02 * SR, 0.3 * SR) * 0.05);
    const creaks = [41, 42, 43, 44, 45].map((seed) => make.creak(SR, seed));
    creaks.forEach((c, i) => {
      sane(`creak ${i}`, c, 0.005);
      expect(c.length / SR).toBeLessThan(1.2);
    });
    expect(new Set(creaks.map((c) => c.length)).size).toBeGreaterThan(2);
  });

  it('loops close without a jump', () => {
    const x = new Float32Array(1000).map((_, i) => Math.sin(i / 20));
    const looped = make.makeLoop(x, 200);
    expect(looped.length).toBe(800);
    // The first sample continues from the last.
    expect(Math.abs((looped[0] as number) - (x[800] as number))).toBeLessThan(0.01);
    const gen = make.generatorLoop(SR);
    const step = Math.abs((gen[0] as number) - (gen[gen.length - 1] as number));
    let typical = 0;
    for (let i = 1; i < 2000; i++) typical = Math.max(typical, Math.abs((gen[i] as number) - (gen[i - 1] as number)));
    expect(step).toBeLessThan(typical * 2);
  });

  it('is the same every time', () => {
    expect(make.engineLoop(SR)).toEqual(make.engineLoop(SR));
    expect(make.creak(SR, 41)).toEqual(make.creak(SR, 41));
  });
});
