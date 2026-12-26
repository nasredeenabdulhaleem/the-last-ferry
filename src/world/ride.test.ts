import { describe, expect, it } from 'vitest';
import { RIDE, applyBump, bumpSeverity, newRide, pounding, stepRide } from './ride';
import { RIDE_TUNING as T } from './rideTuning';

const calm = { rudder: 0, rudderRate: 0, speed: 0.85, waveScale: 1 };

describe('ride smoothness', () => {
  it('starts perfect and stays perfect on a calm, straight run', () => {
    const r = newRide();
    for (let i = 0; i < 600; i++) stepRide(r, 1 / 30, calm);
    expect(r.smoothness).toBe(1);
    expect(r.average).toBe(1);
    expect(r.elapsed).toBeCloseTo(20, 6);
  });

  it('a bump costs at once, harder bumps cost more, and it never leaves 0..1', () => {
    const soft = applyBump(newRide(), 0.1).smoothness;
    const hard = applyBump(newRide(), 0.9).smoothness;
    expect(soft).toBeLessThan(1);
    expect(hard).toBeLessThan(soft);
    expect(1 - applyBump(newRide(), 0).smoothness).toBeCloseTo(RIDE.bumpFloor, 9);
    const r = newRide();
    for (let i = 0; i < 20; i++) applyBump(r, 1);
    expect(r.smoothness).toBe(0);
    expect(r.bumps).toBe(20);
    expect(r.worstBump).toBe(1);
  });

  it('recovers slowly in calm going', () => {
    const r = applyBump(newRide(), 0.5);
    const after = r.smoothness;
    for (let i = 0; i < 300; i++) stepRide(r, 1 / 30, calm);
    expect(r.smoothness).toBeGreaterThan(after);
    expect(r.smoothness - after).toBeCloseTo(10 * RIDE.recover, 6);
    expect(r.average).toBeLessThan(1);
  });

  it('non-stop sawing at the wheel turns it rough within about ten seconds; one firm correction does not', () => {
    // The rudder as boat.ts moves it: it follows the wheel with a lag of 0.9 s.
    const sail = (wheel: (t: number) => number, seconds: number): number => {
      const r = newRide();
      let rudder = 0;
      const dt = 1 / 30;
      for (let t = 0; t < seconds; t += dt) {
        const next = rudder + (wheel(t) - rudder) * (1 - Math.exp(-dt / 0.9));
        stepRide(r, dt, { ...calm, rudder: next, rudderRate: (next - rudder) / dt });
        rudder = next;
      }
      return r.smoothness;
    };
    expect(sail((t) => (Math.floor(t / 0.8) % 2 === 0 ? 1 : -1), 12)).toBeLessThan(T.roughBelow);
    // Lean on the wheel for a second and a half to go round something, then let go.
    expect(sail((t) => (t < 1.5 ? 0.7 : 0), 12)).toBe(1);
    // A patient dodge: over, hold, back.
    expect(sail((t) => (t < 2 ? -0.6 : t < 5 ? 0 : t < 7 ? 0.6 : 0), 14)).toBeGreaterThan(0.95);
  });

  it('holding the wheel hard over at speed wears it down slowly; a big swell taken fast only slows recovery', () => {
    const r = newRide();
    for (let i = 0; i < 300; i++) stepRide(r, 1 / 30, { ...calm, rudder: 1, speed: 1 });
    expect(r.smoothness).toBeLessThan(0.75);
    expect(r.smoothness).toBeGreaterThan(0.6);
    expect(pounding(calm)).toBe(0);
    expect(pounding({ ...calm, waveScale: 2.4, speed: 1 })).toBeGreaterThan(0.5);
    // Easing off in a storm is the smooth way through.
    expect(pounding({ ...calm, waveScale: 2.4, speed: 0.4 })).toBe(0);
    const fast = applyBump(newRide(), 0.5);
    const slow = applyBump(newRide(), 0.5);
    for (let i = 0; i < 150; i++) {
      stepRide(fast, 1 / 30, { ...calm, waveScale: 2.4, speed: 1 });
      stepRide(slow, 1 / 30, { ...calm, waveScale: 2.4, speed: 0.4 });
    }
    expect(fast.smoothness).toBeLessThan(slow.smoothness);
    expect(fast.smoothness).toBeGreaterThan(applyBump(newRide(), 0.5).smoothness);
  });

  it('ignores a frozen frame', () => {
    const r = newRide();
    stepRide(r, 0, { ...calm, rudderRate: 99 });
    expect(r).toEqual(newRide());
  });

  it('rates a touch by closing speed and hardness', () => {
    expect(bumpSeverity(0, 1, 4.2)).toBe(0);
    expect(bumpSeverity(4.2, 1, 4.2)).toBe(1);
    expect(bumpSeverity(2, 0.2, 4.2)).toBeLessThan(bumpSeverity(2, 0.9, 4.2));
    expect(bumpSeverity(-3, 1, 4.2)).toBe(0);
  });
});
