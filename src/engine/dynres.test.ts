import { describe, expect, it } from 'vitest';
import { DynamicResolution } from './dynres';
import { QUALITY, pixelRatioFor } from './quality';

describe('automatic resolution', () => {
  it('holds full resolution while frames are fast', () => {
    const d = new DynamicResolution();
    for (let i = 0; i < 600; i++) d.sample(1 / 60);
    expect(d.scale).toBe(1);
  });

  it('drops within a couple of seconds of slow frames, and not below its floor', () => {
    const d = new DynamicResolution();
    let t = 0;
    while (d.scale === 1 && t < 5) {
      d.sample(1 / 30);
      t += 1 / 30;
    }
    expect(t).toBeLessThan(2);
    for (let i = 0; i < 2000; i++) d.sample(1 / 20);
    expect(d.scale).toBe(0.55);
  });

  it('recovers much more slowly than it drops', () => {
    const d = new DynamicResolution();
    for (let i = 0; i < 90; i++) d.sample(1 / 30);
    const dropped = d.scale;
    expect(dropped).toBeLessThan(1);
    let t = 0;
    while (d.scale === dropped && t < 30) {
      d.sample(1 / 60);
      t += 1 / 60;
    }
    expect(t).toBeGreaterThan(5);
    expect(d.scale).toBeGreaterThan(dropped);
  });

  it('ignores hitches such as a tab switch', () => {
    const d = new DynamicResolution();
    for (let i = 0; i < 50; i++) d.sample(2);
    expect(d.scale).toBe(1);
  });
});

describe('pixel budget', () => {
  it('never draws more pixels than the tier allows', () => {
    for (const q of Object.values(QUALITY)) {
      for (const [w, h, dpr] of [[390, 844, 3], [1440, 900, 2], [2560, 1440, 2], [3840, 2160, 1]] as const) {
        const r = pixelRatioFor(q, w, h, dpr);
        expect(r).toBeLessThanOrEqual(Math.min(dpr, q.maxPixelRatio));
        expect(w * h * r * r).toBeLessThanOrEqual(Math.max(q.pixelBudget, w * h * 0.25) * 1.0001);
      }
    }
  });
});

describe('quality tiers', () => {
  it('low is genuinely cheaper than medium: pixels first, then reflections, then fog layers, then geometry', () => {
    const { low, medium, high } = QUALITY;
    expect(low.pixelBudget).toBeLessThan(medium.pixelBudget * 0.5);
    expect(low.bloomDivisor).toBeGreaterThan(medium.bloomDivisor);
    expect(low.reflections).toBeLessThanOrEqual(medium.reflections / 2);
    expect(low.mistSheets).toBeLessThan(medium.mistSheets / 2);
    expect(low.fogDetail).toBe(false);
    expect(medium.fogDetail).toBe(true);
    const tris = (q: typeof low): number => q.waterRings * q.waterSpokes * 2 + q.rainStreaks * 2;
    expect(tris(low)).toBeLessThan(tris(medium) * 0.4);
    expect(tris(medium)).toBeLessThan(tris(high));
  });
});
