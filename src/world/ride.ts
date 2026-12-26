/**
 * How smooth the crossing feels to the passengers, as one number from 0
 * (thrown about) to 1 (a quiet glide). The story reads it: a smooth ride makes
 * people open up, a rough one makes them go quiet.
 *
 * Bumps take a bite out of it at once; hard steering and racing through swell
 * wear it down slowly; calm water gives it back, slowly.
 */
export interface RideState {
  /** 0..1 right now. */
  smoothness: number;
  /** Time-weighted mean since the crossing began. */
  average: number;
  /** Seconds the crossing has run. */
  elapsed: number;
  /** Number of bumps so far. */
  bumps: number;
  /** Hardest bump so far, 0..1. */
  worstBump: number;
}

export interface RideInput {
  /** Rudder position, -1..1. */
  rudder: number;
  /** How fast the rudder is being thrown about, per second. */
  rudderRate: number;
  /** Speed as a share of full ahead, 0..1. */
  speed: number;
  /** Swell multiplier (env.waveScale). */
  waveScale: number;
}

export const RIDE = {
  /** Smoothness regained per second in calm going. */
  recover: 1 / 75,
  /** Share lost to a bump of severity 1. */
  bumpCost: 0.42,
  /** A bump always costs at least this much. */
  bumpFloor: 0.05,
} as const;

export function newRide(): RideState {
  return { smoothness: 1, average: 1, elapsed: 0, bumps: 0, worstBump: 0 };
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** 0..1 how rough this instant is, before any bump. */
export function roughness(input: RideInput): number {
  const speed = clamp01(input.speed);
  const sawing = clamp01((Math.abs(input.rudderRate) - 0.6) / 2.2);
  const hardOver = clamp01((Math.abs(input.rudder) - 0.55) / 0.45) * speed;
  const pounding = clamp01((input.waveScale - 1.3) / 1.4) * clamp01((speed - 0.45) / 0.55);
  return clamp01(sawing * 0.6 + hardOver * 0.35 + pounding * 0.7);
}

export function stepRide(state: RideState, dt: number, input: RideInput): RideState {
  if (dt <= 0) return state;
  const rough = roughness(input);
  // Rough going wears the ride down several times faster than calm restores it.
  const rate = rough > 0.02 ? -rough * 0.07 : RIDE.recover;
  state.smoothness = clamp01(state.smoothness + rate * dt);
  const total = state.elapsed + dt;
  state.average = (state.average * state.elapsed + state.smoothness * dt) / total;
  state.elapsed = total;
  return state;
}

export function applyBump(state: RideState, severity: number): RideState {
  const s = clamp01(severity);
  state.smoothness = clamp01(state.smoothness - Math.max(RIDE.bumpFloor, s * RIDE.bumpCost));
  state.bumps += 1;
  state.worstBump = Math.max(state.worstBump, s);
  return state;
}

/** How hard a touch is, from the closing speed (m/s) and how hard the thing is (0..1). */
export function bumpSeverity(closingSpeed: number, hardness: number, maxSpeed: number): number {
  return clamp01((Math.max(0, closingSpeed) / maxSpeed) * (0.35 + 0.65 * clamp01(hardness)) * 1.15);
}
