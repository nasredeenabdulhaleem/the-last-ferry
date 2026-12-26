import { describe, expect, it } from 'vitest';
import { BOAT, type BoatState } from './boat';
import { Crossing } from './crossing';
import { fixedThreats, hazardsForNight, offLine } from './hazards';
import { LOGS } from './layout';
import { CROSSING, FOG_PROGRESS } from './path';
import { RIDE_TUNING, nightTuning } from './rideTuning';

const sig = (n: number): string =>
  hazardsForNight(n)
    .threats.map((t) => `${t.kind}@${Math.round(t.s)}${t.side}`)
    .join(' ');

describe("the night's hazards", () => {
  it('finds the fixed things beside the channel: canoes, nets and sandbanks, outside the fog', () => {
    const kinds = new Set(fixedThreats().map((t) => t.kind));
    expect([...kinds].sort()).toEqual(['canoe', 'net', 'sandbank']);
    for (const t of fixedThreats()) {
      expect(Math.abs(t.edge)).toBeGreaterThan(6);
      expect(Math.abs(t.edge)).toBeLessThanOrEqual(RIDE_TUNING.nearChannel);
      const p = t.s / CROSSING.length;
      expect(p < FOG_PROGRESS.enter || p > FOG_PROGRESS.exit).toBe(true);
    }
  });

  it('is the same every time for one night and different on every night', () => {
    expect(sig(4)).toBe(sig(4));
    const all = Array.from({ length: 12 }, (_, i) => sig(i + 1));
    expect(new Set(all).size).toBe(12);
  });

  it('always has as many logs as the picture has log meshes, and lays some beside the channel', () => {
    for (let n = 1; n <= 12; n++) {
      const h = hazardsForNight(n);
      expect(h.logs).toHaveLength(LOGS.length);
      expect(h.threats.filter((t) => t.kind === 'log').length).toBeGreaterThan(0);
      expect(h.threats.length).toBeLessThanOrEqual(nightTuning(n).threats);
      expect(h.threats.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('gets denser and sets harder later; the storm on night 9 is the hardest and night 12 is mostly debris', () => {
    expect(nightTuning(9).set).toBeGreaterThan(nightTuning(1).set);
    for (let n = 1; n <= 12; n++) if (n !== 9) expect(nightTuning(9).set).toBeGreaterThan(nightTuning(n).set);
    expect(hazardsForNight(9).threats.length).toBeGreaterThan(hazardsForNight(1).threats.length);
    const twelve = hazardsForNight(12).threats;
    expect(twelve.filter((t) => t.kind === 'log').length * 2).toBeGreaterThan(twelve.length);
  });

  it('leaves the middle of the channel clear at every hazard, and no current near the jetties or with nothing ahead', () => {
    for (let n = 1; n <= 12; n++) {
      const h = hazardsForNight(n);
      for (const t of h.threats) {
        expect(Math.abs(t.edge)).toBeGreaterThan(1.35 + 3);
        // The current carries the hull's middle to within reach of it.
        expect(Math.sign(h.setAt(t.s))).toBe(t.side);
        expect(Math.abs(h.setAt(t.s))).toBeGreaterThan(Math.abs(t.edge) - 1.35);
      }
      expect(h.setAt(0)).toBe(0);
      expect(h.setAt(CROSSING.length)).toBe(0);
      // Once touched, the current lets go.
      const first = h.threats[0]!;
      expect(h.setAt(first.s, new Set([0]))).not.toBe(h.setAt(first.s));
    }
  });
});

/** A bare hull with boat.ts's motion, enough to sail the crossing rules. */
function hull(at: number, lateral = 0): { state: BoatState; jolts: number; jolt(k: number, nx: number, nz: number): void; sail(dt: number, steer?: number): void } {
  const p = offLine(at, lateral);
  const heading = CROSSING.headingAt(at);
  const speed = BOAT.maxSpeed * 0.8;
  const state: BoatState = { x: p.x, z: p.z, heading, speed, vx: Math.sin(heading) * speed, vz: Math.cos(heading) * speed, rudder: 0, throttle: 0.8 };
  return {
    state,
    jolts: 0,
    jolt(k, nx, nz) {
      this.jolts++;
      state.speed *= 1 - 0.45 * k;
      state.vx += nx * (0.5 + 1.2 * k);
      state.vz += nz * (0.5 + 1.2 * k);
    },
    sail(dt, steer = 0) {
      state.rudder += (steer - state.rudder) * (1 - Math.exp(-dt / BOAT.rudderLag));
      state.speed += (speed - state.speed) * (1 - Math.exp(-dt / BOAT.speedLag));
      state.heading += -state.rudder * BOAT.turnRate * Math.sqrt(state.speed / BOAT.maxSpeed) * dt;
      const g = 1 - Math.exp(-BOAT.grip * dt);
      state.vx += (Math.sin(state.heading) * state.speed - state.vx) * g;
      state.vz += (Math.cos(state.heading) * state.speed - state.vz) * g;
      state.x += state.vx * dt;
      state.z += state.vz * dt;
    },
  };
}

describe('the current', () => {
  const run = (night: number, storyMode: boolean, seconds = 150): { bumps: string[]; c: Crossing; lateralMax: number } => {
    const c = new Crossing();
    c.setNight(night);
    const h = hull(140);
    c.sync(h.state);
    c.mooredAt = null;
    c.destination = 'far';
    c.storyMode = storyMode;
    const bumps: string[] = [];
    c.events.on('bump', (b) => bumps.push(b.kind));
    let lateralMax = 0;
    for (let t = 0; t < seconds; t += 1 / 30) {
      h.sail(1 / 30);
      c.update(1 / 30, h, 10 + t);
      lateralMax = Math.max(lateralMax, Math.abs(CROSSING.project(h.state.x, h.state.z).lateral));
    }
    return { bumps, c, lateralMax };
  };

  it('carries a hands-off ferry along the channel and onto the first hazard of every night: a soft bump, and she sails on', () => {
    for (let n = 1; n <= 12; n++) {
      const first = hazardsForNight(n).threats[0]!;
      const { bumps, c, lateralMax } = run(n, false);
      expect(bumps.length, `night ${n}`).toBeGreaterThan(0);
      expect(bumps[0], `night ${n}`).toBe(first.kind);
      expect(c.ride.bumps).toBe(bumps.length);
      // Still on the crossing, not wandering the lagoon, and well past where she was bumped.
      expect(lateralMax).toBeLessThan(45);
      expect(c.progress * CROSSING.length).toBeGreaterThan(first.s + 60);
    }
  });

  it('is not there in story mode', () => {
    const c = new Crossing();
    c.setNight(9);
    const h = hull(300, 2);
    c.sync(h.state);
    c.mooredAt = null;
    c.storyMode = true;
    const before = { ...h.state };
    c.update(1 / 30, h, 20);
    expect(h.state.x).toBe(before.x);
    expect(h.state.heading).toBe(before.heading);
  });

  it('works by distance: a ferry lying still is not pushed about', () => {
    const c = new Crossing();
    c.setNight(9);
    const h = hull(hazardsForNight(9).threats[0]!.s - 40);
    h.state.speed = 0;
    h.state.vx = 0;
    h.state.vz = 0;
    c.sync(h.state);
    c.mooredAt = null;
    const x = h.state.x;
    for (let t = 0; t < 30; t += 1 / 30) c.update(1 / 30, h, 20 + t);
    expect(h.state.x).toBe(x);
  });

  it('gives her a moment after the story places her: nothing bumps at once', () => {
    const c = new Crossing();
    c.setNight(1);
    const first = hazardsForNight(1).threats[0]!;
    const h = hull(first.s - 3, first.target);
    let bumped = 0;
    c.events.on('bump', () => bumped++);
    c.update(1 / 30, hull(900), 100);
    c.sync(h.state);
    c.mooredAt = null;
    for (let t = 0; t < 1; t += 1 / 30) {
      h.sail(1 / 30);
      c.update(1 / 30, h, 100 + t);
    }
    expect(bumped).toBe(0);
    // ...but she is not let through for ever.
    for (let t = 1; t < 12; t += 1 / 30) {
      h.sail(1 / 30);
      c.update(1 / 30, h, 100 + t);
    }
    expect(bumped).toBeLessThanOrEqual(1);
  });
});
