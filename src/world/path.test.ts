import { hazardsForNight } from './hazards';
import { describe, expect, it } from 'vitest';
import { FOG_BANK, fogDepthAt } from './env';
import { CANOES, FAR_JETTY, NETS, OLD_JETTY, SANDBANKS, STEPS, netPoles, sandbankDepth, staticObstacles, stepAtWaterLevel, stepTopY, waterLevelForStep, logPosition } from './layout';
import { CLOCK, CROSSING, FOG_ENTER_DEPTH, FOG_PROGRESS, autopilot, buildPath, clockMinutes, formatClock } from './path';

describe('the crossing line', () => {
  it('runs from the Old Jetty to the Far Shore and takes 8 to 10 minutes at cruising speed', () => {
    const a = CROSSING.pointAt(0);
    const b = CROSSING.pointAt(CROSSING.length);
    expect(a).toEqual({ x: OLD_JETTY.x, z: OLD_JETTY.z });
    expect(b.x).toBeCloseTo(FAR_JETTY.x, 6);
    expect(b.z).toBeCloseTo(FAR_JETTY.z, 6);
    const minutes = CROSSING.length / 4.2 / 60;
    expect(minutes).toBeGreaterThan(8);
    expect(minutes).toBeLessThan(10);
  });

  it('projects points back onto itself', () => {
    for (const s of [0, 137, 800, 1500, CROSSING.length]) {
      const p = CROSSING.pointAt(s);
      const back = CROSSING.project(p.x, p.z);
      expect(back.s).toBeCloseTo(s, 3);
      expect(Math.abs(back.lateral)).toBeLessThan(1e-6);
    }
    expect(CROSSING.progress(0, -50)).toBe(0);
    expect(CROSSING.progress(0, 5000)).toBe(1);
  });

  it('reports which side of the line a point is on (+ = to port, which is +X heading +Z)', () => {
    const straight = buildPath([[0, 0], [0, 100]]);
    expect(straight.project(5, 50).lateral).toBeCloseTo(5, 6);
    expect(straight.project(-3, 50).lateral).toBeCloseTo(-3, 6);
    expect(straight.headingAt(10)).toBeCloseTo(0, 6);
  });

  it('keeps clear of every fixed hazard and sandbank, with room for the hull and to spare', () => {
    const fixed = staticObstacles().filter((o) => o.kind !== 'jetty');
    for (let s = 0; s <= CROSSING.length; s += 3) {
      const p = CROSSING.pointAt(s);
      expect(sandbankDepth(p.x, p.z)).toBe(0);
      // Half the hull is 1.35 m: at least 5 m of open water either side of her on the line.
      for (const o of fixed) expect(Math.hypot(o.x - p.x, o.z - p.z)).toBeGreaterThan(o.radius + 1.35 + 5);
    }
  });

  it('is never crossed by a drifting log, on any night', () => {
    for (let night = 1; night <= 12; night++) {
      for (const log of hazardsForNight(night).logs) {
        for (let t = 0; t < log.period; t += log.period / 40) {
          const p = logPosition(log, t);
          const { lateral } = CROSSING.project(p.x, p.z);
          // Log radius 1.5 + half the hull 1.35: she passes down the middle untouched.
          expect(Math.abs(lateral)).toBeGreaterThan(1.5 + 1.35 + 1.2);
        }
      }
    }
  });

  it('goes through the middle of the fog bank', () => {
    expect(FOG_PROGRESS.enter).toBeGreaterThan(0.25);
    expect(FOG_PROGRESS.enter).toBeLessThan(0.45);
    expect(FOG_PROGRESS.exit).toBeGreaterThan(0.55);
    expect(FOG_PROGRESS.exit).toBeLessThan(0.75);
    const mid = CROSSING.pointAt(CROSSING.length * 0.5);
    expect(fogDepthAt(mid.x, mid.z)).toBe(1);
    const at = CROSSING.pointAt(CROSSING.length * FOG_PROGRESS.enter);
    expect(fogDepthAt(at.x, at.z)).toBeGreaterThanOrEqual(FOG_ENTER_DEPTH);
    expect(fogDepthAt(FOG_BANK.x, FOG_BANK.z + FOG_BANK.radiusZ + 1)).toBe(0);
  });
});

describe("the ship's clock", () => {
  it('leaves at 11:40, meets the fog at 11:58 and lands about an hour later', () => {
    expect(formatClock(clockMinutes(0))).toBe('11:40 pm');
    expect(formatClock(clockMinutes(FOG_PROGRESS.enter))).toBe('11:58 pm');
    expect(clockMinutes(1)).toBe(CLOCK.end);
    expect(formatClock(clockMinutes(1))).toBe('12:40 am');
    expect(formatClock(20)).toBe('12:00 am');
  });

  it('never runs backwards', () => {
    let last = -1;
    for (let p = 0; p <= 1.0001; p += 0.01) {
      const m = clockMinutes(p);
      expect(m).toBeGreaterThanOrEqual(last);
      last = m;
    }
    expect(clockMinutes(-1)).toBe(0);
    expect(clockMinutes(2)).toBe(CLOCK.end);
  });
});

describe('story mode', () => {
  it('steers back towards the line from either side', () => {
    const p = CROSSING.pointAt(300);
    const h = CROSSING.headingAt(300);
    const port = autopilot(CROSSING, { x: p.x + 25, z: p.z, heading: h, speed: 3.5, throttle: 0.8 }, 4.2);
    const star = autopilot(CROSSING, { x: p.x - 25, z: p.z, heading: h, speed: 3.5, throttle: 0.8 }, 4.2);
    // Off to port of the line: wheel to starboard (positive), and the other way round.
    expect(port.steer).toBeGreaterThan(0);
    expect(star.steer).toBeLessThan(0);
    expect(port.throttleTarget).toBeGreaterThan(0.5);
  });

  it('eases off and stops at the far jetty', () => {
    const near = autopilot(CROSSING, { x: 0, z: FAR_JETTY.z - 30, heading: 0, speed: 3, throttle: 0.8 }, 4.2);
    expect(near.throttleTarget).toBeLessThan(0.8);
    const there = autopilot(CROSSING, { x: 0, z: FAR_JETTY.z - 0.5, heading: 0, speed: 0.1, throttle: 0.1 }, 4.2);
    expect(there.throttleTarget).toBe(0);
  });
});

describe('the layout', () => {
  it('counts jetty steps from the water up', () => {
    expect(stepTopY(2) - stepTopY(1)).toBeCloseTo(STEPS.rise, 9);
    expect(waterLevelForStep(1)).toBe(0);
    expect(stepAtWaterLevel(0)).toBe(1);
    expect(stepAtWaterLevel(waterLevelForStep(3))).toBe(3);
    // On night 1 the first step is just dry; when the water reaches step 3, two are under.
    expect(stepTopY(1)).toBeGreaterThan(waterLevelForStep(1));
    expect(stepTopY(2)).toBeLessThan(waterLevelForStep(3) + STEPS.rise);
  });

  it('keeps hazards inside the lagoon and off the jetties', () => {
    for (const s of SANDBANKS) expect(Math.abs(s.x) + s.rx).toBeLessThan(430);
    for (const c of CANOES) expect(c.z).toBeGreaterThan(100);
    for (const n of NETS) expect(netPoles(n)).toHaveLength(n.poles);
  });
});
