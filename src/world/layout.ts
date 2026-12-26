/**
 * Where things are in the lagoon. Plain numbers, no three.js, so game rules
 * and tests can use it.
 *
 * Map: +Z runs from the Old Jetty (z = 0) to the Far Shore (z = 2150). +X is
 * to port when you face the Far Shore. Gate Nine stands upstream, far off the
 * starboard side. The fog bank lies across the middle (see FOG_BANK in env.ts).
 */
import type { ObstacleKind } from './events';

/** The jetty steps. Step 1 is the lowest one that is dry on the first night. */
export const STEPS = {
  rise: 0.28,
  run: 0.38,
  /** Top of step 1 above a water level of 0. */
  firstTop: 0.1,
  /** Steps above the first: the jetty deck is the top of step `top`. */
  top: 8,
  /** Steps below the first, hidden under water on night 1. */
  below: 4,
} as const;

/** World Y of the top of step n (1 = lowest dry step on night 1). */
export const stepTopY = (n: number): number => STEPS.firstTop + (n - 1) * STEPS.rise;

/** The water level at which the water has "reached step n": lapping just under its top. */
export const waterLevelForStep = (n: number): number => (n - 1) * STEPS.rise;

/** Which step the water has reached for a water level: 1 on the first night, 3 when Kunle complains. */
export const stepAtWaterLevel = (level: number): number =>
  Math.max(1, Math.min(STEPS.top, Math.round(level / STEPS.rise) + 1));

export const JETTY_DECK_Y = stepTopY(STEPS.top);

export interface Mooring {
  readonly x: number;
  readonly z: number;
  readonly heading: number;
}
/** Where the ferry lies at each jetty: steps on the starboard side. */
export const OLD_JETTY: Mooring = { x: 0, z: 0, heading: 0 };
export const FAR_JETTY: Mooring = { x: 0, z: 2150, heading: 0 };

/** The lagoon is wider than this, but beyond it the bottom shelves and the ferry is eased back. */
export const LAGOON_HALF_WIDTH = 430;

/** The safe line across, as way-points [x, z]. Story mode steers along it. */
export const CROSSING_WAYPOINTS: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [0, 70],
  [34, 240],
  [74, 430],
  [38, 640],
  [-34, 860],
  [-22, 1080],
  [36, 1300],
  [62, 1500],
  [22, 1730],
  [0, 1940],
  [0, 2090],
  [0, 2150],
];

export interface Sandbank {
  readonly x: number;
  readonly z: number;
  readonly rx: number;
  readonly rz: number;
}
/**
 * Shallows: paler water with reeds. They drag at the hull; they never stop it.
 * The sandbanks, nets and canoes outside the fog bank lie close beside the safe line (about 10 to 13 m off it),
 * so that the night's current (src/world/hazards.ts) can set a careless ferry onto them.
 */
export const SANDBANKS: readonly Sandbank[] = [
  { x: -2, z: 430, rx: 66, rz: 34 },
  { x: 152, z: 790, rx: 52, rz: 30 },
  { x: -50, z: 1690, rx: 70, rz: 34 },
  { x: 64, z: 1850, rx: 46, rz: 26 },
];

export interface NetLine {
  readonly from: readonly [number, number];
  readonly to: readonly [number, number];
  readonly poles: number;
}
/** Fishing nets hung on poles, with floats between and one small lamp on the last pole. */
export const NETS: readonly NetLine[] = [
  { from: [61, 300], to: [119, 342], poles: 5 },
  { from: [27, 640], to: [-37, 676], poles: 5 },
  { from: [96, 1010], to: [150, 1046], poles: 4 },
  { from: [67, 1560], to: [125, 1596], poles: 5 },
  { from: [-8, 1900], to: [-60, 1930], poles: 4 },
];

export interface Canoe {
  readonly x: number;
  readonly z: number;
  readonly heading: number;
}
/** Canoes at anchor, each with a lamp. */
export const CANOES: readonly Canoe[] = [
  { x: 23, z: 236, heading: 1.1 },
  { x: 66, z: 566, heading: -0.5 },
  { x: -86, z: 1150, heading: 2.2 },
  { x: 52, z: 1480, heading: 0.4 },
  { x: 9, z: 1960, heading: -1.3 },
];

export interface LogDrift {
  readonly x: number;
  readonly z: number;
  /** Metres it wanders either side of (x, z), along X. */
  readonly swing: number;
  /** Seconds for one full wander. */
  readonly period: number;
  readonly phase: number;
  readonly spin: number;
}
/** Drifting logs. They wander slowly but never cross the safe line. */
export const LOGS: readonly LogDrift[] = [
  { x: -52, z: 340, swing: 20, period: 260, phase: 0.3, spin: 0.4 },
  { x: 112, z: 520, swing: 18, period: 310, phase: 2.1, spin: 1.9 },
  { x: -96, z: 900, swing: 24, period: 280, phase: 4.0, spin: 2.6 },
  { x: 96, z: 1240, swing: 22, period: 330, phase: 1.2, spin: 0.9 },
  { x: -18, z: 1640, swing: 14, period: 240, phase: 5.1, spin: 1.4 },
  { x: 74, z: 1800, swing: 12, period: 290, phase: 3.3, spin: 2.2 },
];

/** Where a log is at world time t. */
export function logPosition(log: LogDrift, t: number): { x: number; z: number; heading: number } {
  const a = (t / log.period) * Math.PI * 2 + log.phase;
  return {
    x: log.x + Math.sin(a) * log.swing,
    z: log.z + Math.sin(a * 0.5 + 1.3) * 5,
    heading: log.spin + Math.sin(a * 0.7) * 0.35,
  };
}

/** A round thing the hull can touch. */
export interface Obstacle {
  readonly kind: ObstacleKind;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  /** How hard it is, 0..1: scales the jolt. */
  readonly hardness: number;
}

/** Pole positions of a net line, in order. */
export function netPoles(net: NetLine): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 0; i < net.poles; i++) {
    const t = net.poles === 1 ? 0 : i / (net.poles - 1);
    out.push([net.from[0] + (net.to[0] - net.from[0]) * t, net.from[1] + (net.to[1] - net.from[1]) * t]);
  }
  return out;
}

/** Everything fixed that the hull can touch (logs move; see `logPosition`). */
export function staticObstacles(): Obstacle[] {
  const out: Obstacle[] = [];
  for (const net of NETS) {
    const poles = netPoles(net);
    const dx = net.to[0] - net.from[0];
    const dz = net.to[1] - net.from[1];
    const length = Math.hypot(dx, dz);
    const n = Math.ceil(length / 2.4);
    // The net itself: a soft chain of small circles between the poles.
    for (let i = 0; i <= n; i++) {
      out.push({ kind: 'net', x: net.from[0] + (dx * i) / n, z: net.from[1] + (dz * i) / n, radius: 1.1, hardness: 0.35 });
    }
    for (const [x, z] of poles) out.push({ kind: 'net', x, z, radius: 0.5, hardness: 0.6 });
  }
  for (const c of CANOES) out.push({ kind: 'canoe', x: c.x, z: c.z, radius: 2.1, hardness: 0.7 });
  // The pier edges beside both moorings.
  for (const m of [OLD_JETTY, FAR_JETTY]) {
    for (let i = -3; i <= 3; i++) out.push({ kind: 'jetty', x: m.x - 3.4, z: m.z + i * 1.5, radius: 1.5, hardness: 0.5 });
  }
  return out;
}

/** 0 outside a sandbank, rising to 1 over its middle. */
export function sandbankDepth(x: number, z: number): number {
  let best = 0;
  for (const s of SANDBANKS) {
    const dx = (x - s.x) / s.rx;
    const dz = (z - s.z) / s.rz;
    best = Math.max(best, 1 - dx * dx - dz * dz);
  }
  return Math.max(0, best);
}
