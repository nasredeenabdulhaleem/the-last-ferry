import { describe, expect, it } from 'vitest';
import { BOAT, type BoatState } from './boat';
import { StoryDrive } from './drive';
import { CROSSING } from './path';

/** A boat on the line, a third of the way over, pointing along it. */
function onTheLine(): BoatState {
  const s = CROSSING.length * 0.2;
  const p = CROSSING.pointAt(s);
  return { x: p.x, z: p.z, heading: CROSSING.headingAt(s), speed: 3, throttle: 0.7, rudder: 0, vx: 0, vz: 0 } as unknown as BoatState;
}

describe('the story drive and the wheel', () => {
  const ctx = { path: CROSSING, outbound: true, steering: true, fogDepth: 0 };

  it('Story mode does not read the wheel or W/S at all', () => {
    const d = new StoryDrive();
    d.mode = 'cruise';
    d.target = 0.5;
    const state = onTheLine();
    const hands = d.input(state, { steer: 0, power: 0, throttleTarget: 0 }, { ...ctx, autopilot: true });
    for (const steer of [-1, -0.5, 0.06, 1]) {
      for (const power of [-1, 1]) {
        const out = d.input(state, { steer, power, throttleTarget: 0 }, { ...ctx, autopilot: true });
        expect(out.steer).toBe(hands.steer);
        expect(out.throttleTarget).toBe(hands.throttleTarget);
      }
    }
    expect(Math.abs(hands.steer)).toBeLessThan(0.3);
  });

  it('out of Story mode the wheel is the player\'s', () => {
    const d = new StoryDrive();
    d.mode = 'cruise';
    d.target = 0.5;
    const out = d.input(onTheLine(), { steer: -1, power: 0, throttleTarget: 0 }, { ...ctx, autopilot: false });
    expect(out.steer).toBe(-1);
    expect(BOAT.maxSpeed).toBeGreaterThan(0);
  });
});
