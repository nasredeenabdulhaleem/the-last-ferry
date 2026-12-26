import { describe, expect, it } from 'vitest';
import { RIDE, applyBump, bumpSeverity, newRide, roughness, stepRide } from './ride';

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

  it('sawing at the wheel and pounding through a storm wear it down', () => {
    expect(roughness(calm)).toBe(0);
    expect(roughness({ ...calm, rudderRate: 3 })).toBeGreaterThan(0.3);
    expect(roughness({ ...calm, rudder: 1 })).toBeGreaterThan(0.2);
    expect(roughness({ ...calm, waveScale: 2.4, speed: 1 })).toBeGreaterThan(0.4);
    // Easing off in a storm is the smooth way through.
    expect(roughness({ ...calm, waveScale: 2.4, speed: 0.4 })).toBe(0);
    const r = newRide();
    for (let i = 0; i < 300; i++) stepRide(r, 1 / 30, { ...calm, waveScale: 2.4, speed: 1 });
    expect(r.smoothness).toBeLessThan(0.8);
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
