/**
 * The crossing as a line: distance along it, progress 0..1 and the ship's
 * clock. Pure maths, shared by story mode (which steers along the line), the
 * clock on screen and the tests.
 */
import { fogDepthAt } from './env';
import { CROSSING_WAYPOINTS } from './layout';

export interface CrossingPath {
  /** Total length in metres. */
  readonly length: number;
  /** Point at distance s along the line. */
  pointAt(s: number): { x: number; z: number };
  /** Heading (radians, 0 = +Z, positive towards +X) at distance s. */
  headingAt(s: number): number;
  /** Nearest place on the line to a point: distance along and signed sideways offset (+ = to port). */
  project(x: number, z: number): { s: number; lateral: number };
  /** 0 at the Old Jetty, 1 at the Far Shore. */
  progress(x: number, z: number): number;
}

function catmull(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

export function buildPath(waypoints: ReadonlyArray<readonly [number, number]>, spacing = 6): CrossingPath {
  if (waypoints.length < 2) throw new Error('A path needs at least two way-points');
  const xs: number[] = [];
  const zs: number[] = [];
  const at = (i: number): readonly [number, number] =>
    waypoints[Math.max(0, Math.min(waypoints.length - 1, i))] as readonly [number, number];
  for (let i = 0; i < waypoints.length - 1; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const steps = Math.max(1, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / spacing));
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      xs.push(catmull(a[0], b[0], c[0], d[0], t));
      zs.push(catmull(a[1], b[1], c[1], d[1], t));
    }
  }
  const last = at(waypoints.length - 1);
  xs.push(last[0]);
  zs.push(last[1]);

  const n = xs.length;
  const cum = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    cum[i] = (cum[i - 1] as number) + Math.hypot((xs[i] as number) - (xs[i - 1] as number), (zs[i] as number) - (zs[i - 1] as number));
  }
  const length = cum[n - 1] as number;
  const X = (i: number): number => xs[i] as number;
  const Z = (i: number): number => zs[i] as number;

  /** Index of the segment containing distance s. */
  const segment = (s: number): number => {
    let lo = 0;
    let hi = n - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if ((cum[mid] as number) <= s) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };

  const pointAt = (s: number): { x: number; z: number } => {
    const c = Math.max(0, Math.min(length, s));
    const i = segment(c);
    const span = (cum[i + 1] as number) - (cum[i] as number);
    const t = span > 0 ? (c - (cum[i] as number)) / span : 0;
    return { x: X(i) + (X(i + 1) - X(i)) * t, z: Z(i) + (Z(i + 1) - Z(i)) * t };
  };

  const project = (x: number, z: number): { s: number; lateral: number } => {
    let best = Infinity;
    let bestS = 0;
    let bestLat = 0;
    for (let i = 0; i < n - 1; i++) {
      const ax = X(i);
      const az = Z(i);
      const dx = X(i + 1) - ax;
      const dz = Z(i + 1) - az;
      const len2 = dx * dx + dz * dz;
      const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2)) : 0;
      const px = ax + dx * t;
      const pz = az + dz * t;
      const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
      if (d2 < best) {
        best = d2;
        bestS = (cum[i] as number) + Math.sqrt(len2) * t;
        // Port is +X when heading +Z: the left-hand normal of (dx, dz) is (dz, -dx).
        const len = Math.sqrt(len2) || 1;
        bestLat = ((x - px) * dz - (z - pz) * dx) / len;
      }
    }
    return { s: bestS, lateral: bestLat };
  };

  return {
    length,
    pointAt,
    headingAt(s) {
      const c = Math.max(0, Math.min(length, s));
      const i = segment(c);
      return Math.atan2(X(i + 1) - X(i), Z(i + 1) - Z(i));
    },
    project,
    progress: (x, z) => project(x, z).s / length,
  };
}

/** The crossing every night uses. */
export const CROSSING = buildPath(CROSSING_WAYPOINTS);

/** Fog depth at which the ferry counts as "in the fog" (events fire, the radio dies). */
export const FOG_ENTER_DEPTH = 0.18;
export const FOG_EXIT_DEPTH = 0.12;

function findFogCrossings(path: CrossingPath): { enter: number; exit: number } {
  let enter = -1;
  let exit = -1;
  for (let s = 0; s <= path.length; s += 2) {
    const p = path.pointAt(s);
    const inside = fogDepthAt(p.x, p.z) >= FOG_ENTER_DEPTH;
    if (inside && enter < 0) enter = s;
    if (inside) exit = s;
  }
  if (enter < 0) return { enter: 0.4, exit: 0.6 };
  return { enter: enter / path.length, exit: exit / path.length };
}

/** Progress (0..1) at which the safe line enters and leaves the fog bank. */
export const FOG_PROGRESS = findFogCrossings(CROSSING);

/**
 * The ship's clock, in minutes after 11:40 pm. The ferry leaves at 11:40,
 * meets the fog at 11:58 exactly, and lands about an hour after leaving,
 * however long the player really took.
 */
export const CLOCK = { start: 0, fogEnter: 18, fogExit: 42, end: 60 } as const;

export function clockMinutes(progress: number, fog: { enter: number; exit: number } = FOG_PROGRESS): number {
  const p = Math.max(0, Math.min(1, progress));
  const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
  if (p <= fog.enter) return lerp(CLOCK.start, CLOCK.fogEnter, fog.enter > 0 ? p / fog.enter : 1);
  if (p <= fog.exit) return lerp(CLOCK.fogEnter, CLOCK.fogExit, (p - fog.enter) / Math.max(1e-6, fog.exit - fog.enter));
  return lerp(CLOCK.fogExit, CLOCK.end, (p - fog.exit) / Math.max(1e-6, 1 - fog.exit));
}

/** "11:58 pm", "12:07 am". */
export function formatClock(minutesAfter1140: number): string {
  const total = 23 * 60 + 40 + Math.floor(minutesAfter1140);
  const h24 = Math.floor(total / 60) % 24;
  const m = total % 60;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${h24 < 12 ? 'am' : 'pm'}`;
}

const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Story mode: what a calm pilot would do with the wheel and the engine.
 * Aims at a point further along the safe line and eases off near the jetty.
 */
export function autopilot(
  path: CrossingPath,
  boat: { x: number; z: number; heading: number; speed: number; throttle: number },
  maxSpeed: number,
): { steer: number; throttleTarget: number } {
  const { s } = path.project(boat.x, boat.z);
  const ahead = path.pointAt(s + 16 + Math.abs(boat.speed) * 5);
  const want = Math.atan2(ahead.x - boat.x, ahead.z - boat.z);
  const err = wrapAngle(want - boat.heading);
  // Positive heading error means "turn to port", which is a negative (left) wheel.
  const steer = Math.max(-1, Math.min(1, -err * 2.4));
  const left = path.length - s;
  // Come in gently: full ahead until 90 m out, then ease down and stop alongside.
  const approach = Math.max(0, Math.min(1, (left - 1.2) / 90));
  let throttleTarget = left < 1.2 ? 0 : 0.16 + 0.84 * Math.sqrt(approach);
  if (left < 14 && boat.speed > 1.1) throttleTarget = -0.2;
  if (left < 1.2) throttleTarget = boat.speed > 0.25 ? -0.25 : 0;
  // Slow a little in tight turns, as a careful pilot does.
  throttleTarget *= 1 - 0.3 * Math.min(1, Math.abs(err) * 1.5);
  void maxSpeed;
  return { steer, throttleTarget };
}
