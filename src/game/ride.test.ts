import { describe, expect, it } from 'vitest';
import { ROUGH, SMOOTH } from '../story';
import { RIDE_DEFAULTS, RideTracker } from './ride';

describe('RideTracker', () => {
  it('starts smooth and turns rough only below the lower threshold', () => {
    const r = new RideTracker();
    expect(r.sample(0.9, 0)).toBe(SMOOTH);
    expect(r.sample(RIDE_DEFAULTS.roughBelow + 0.02, 100)).toBe(SMOOTH);
    expect(r.sample(RIDE_DEFAULTS.roughBelow - 0.02, 200)).toBe(ROUGH);
  });

  it('does not flicker when the reading hovers around one threshold', () => {
    const r = new RideTracker();
    r.sample(0.3, 0);
    const seen = new Set<number>();
    for (let t = 100; t < 60_000; t += 100) seen.add(r.sample(RIDE_DEFAULTS.roughBelow + (t % 200 === 0 ? -0.02 : 0.04), t));
    expect([...seen]).toEqual([ROUGH]);
    const r2 = new RideTracker();
    const seen2 = new Set<number>();
    for (let t = 0; t < 20_000; t += 100) seen2.add(r2.sample(RIDE_DEFAULTS.smoothAbove + (t % 200 === 0 ? -0.04 : 0.04), t));
    expect([...seen2]).toEqual([SMOOTH]);
  });

  it('needs both a clear recovery and some time before it is smooth again', () => {
    const r = new RideTracker({ minRoughMs: 4000, smoothAbove: 0.62 });
    r.sample(0.2, 1000);
    expect(r.sample(0.9, 2000)).toBe(ROUGH); // recovered, but too soon
    expect(r.sample(0.55, 6000)).toBe(ROUGH); // long enough, but not recovered
    expect(r.sample(0.7, 6100)).toBe(SMOOTH);
  });

  it('a bump that is felt makes it rough at once; the fenders at the jetty do not', () => {
    const r = new RideTracker();
    r.sample(1, 0);
    expect(r.bump(0.05, 10)).toBe(SMOOTH);
    expect(r.bump(0.2, 20)).toBe(ROUGH);
  });

  it('stays rough long enough to cost a line or two, and a second bump starts the wait again', () => {
    const r = new RideTracker();
    r.sample(1, 0);
    r.bump(0.3, 1000);
    const min = RIDE_DEFAULTS.minRoughMs;
    expect(min).toBeGreaterThanOrEqual(15_000);
    expect(r.sample(1, 1000 + min - 100)).toBe(ROUGH);
    r.bump(0.3, 1000 + min - 50);
    expect(r.sample(1, 1000 + min + 100)).toBe(ROUGH);
    expect(r.sample(1, 1000 + 2 * min - 100)).toBe(ROUGH);
    expect(r.sample(1, 1000 + 2 * min)).toBe(SMOOTH);
  });

  it('reports the whole crossing as smooth only when most of it was', () => {
    const r = new RideTracker({ minRoughMs: 0, roughBelow: 0.4, overallSmoothShare: 0.5 });
    for (let t = 0; t <= 6000; t += 1000) r.sample(1, t);
    for (let t = 6000; t <= 10_000; t += 1000) r.sample(0.1, t);
    expect(r.overall()).toBe(SMOOTH); // 6 s smooth, 4 s rough
    for (let t = 11_000; t <= 14_000; t += 1000) r.sample(0.1, t);
    expect(r.overall()).toBe(ROUGH); // 6 s smooth, 8 s rough
    expect(r.smoothShare()).toBeCloseTo(6 / 14, 5);
    // As tuned: a crossing that was rough for a third of the way is a rough crossing.
    const tuned = new RideTracker({ minRoughMs: 0 });
    for (let t = 0; t <= 6000; t += 1000) tuned.sample(1, t);
    for (let t = 6000; t <= 9000; t += 1000) tuned.sample(0.1, t);
    expect(tuned.overall()).toBe(ROUGH);
  });

  it('does not count time that stood still, and reset starts again', () => {
    const r = new RideTracker();
    r.sample(1, 0);
    r.sample(1, 1000);
    r.skipTo(600_000); // paused for ten minutes
    r.sample(0.1, 601_000);
    r.sample(0.1, 601_500);
    expect(r.smoothShare()).toBeCloseTo(2000 / 2500, 5);
    r.reset();
    expect(r.ride).toBe(SMOOTH);
    expect(r.smoothShare()).toBe(1);
    expect(r.overall()).toBe(SMOOTH);
  });
});
