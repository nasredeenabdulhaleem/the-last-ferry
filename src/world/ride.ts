/**
 * How smooth the crossing feels to the passengers, as one number from 0
 * (thrown about) to 1 (a quiet glide). The story reads it: a smooth ride makes
 * people open up, a rough one makes them go quiet.
 *
 * Bumps take a bite out of it at once; sawing at the wheel or holding it hard
 * over wears it down; a quiet wheel gives it back. Every number is in
 * rideTuning.ts.
 */
import { RIDE_TUNING as T } from './rideTuning';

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
  /** Rudder travel per second, averaged over the last few seconds: how hard the wheel is being worked. */
  work: number;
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

/** The numbers live in rideTuning.ts; these names are kept for the code that reads them. */
export const RIDE = {
  /** Smoothness regained per second in calm going. */
  recover: T.recoverPerSecond,
  /** Share lost to a bump of severity 1. */
  bumpCost: T.bumpCost + T.bumpCostPerSeverity,
  /** A bump always costs at least this much. */
  bumpFloor: T.bumpCost,
} as const;

export function newRide(): RideState {
  return { smoothness: 1, average: 1, elapsed: 0, bumps: 0, worstBump: 0, work: 0 };
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** 0..1 how hard the wheel is being sawn, from the averaged rudder travel per second. */
export function sawing(work: number): number {
  return clamp01((work - T.sawFrom) / (T.sawFull - T.sawFrom));
}

/** 0..1 how much the sea is pounding her: a big swell taken fast. Slows recovery; easing off is the smooth way through. */
export function pounding(input: RideInput): number {
  const speed = clamp01(input.speed);
  return clamp01((input.waveScale - T.poundFromSwell) / 1.4) * clamp01((speed - T.poundFromSpeed) / (1 - T.poundFromSpeed));
}

/** Smoothness lost per second to the wheel right now, given the averaged wheel-work. */
export function wheelLoss(work: number, input: RideInput): number {
  const hardOver = clamp01((Math.abs(input.rudder) - T.hardOverFrom) / (1 - T.hardOverFrom)) * clamp01(input.speed);
  return sawing(work) * T.sawLoss + hardOver * T.hardOverLoss;
}

export function stepRide(state: RideState, dt: number, input: RideInput): RideState {
  if (dt <= 0) return state;
  // Wheel-work: rudder travel per second, averaged over a few seconds, so one firm correction is not sawing.
  state.work += (Math.abs(input.rudderRate) - state.work) * (1 - Math.exp(-dt / T.sawWindow));
  const loss = wheelLoss(state.work, input);
  const rate = loss > 0.002 ? -loss : T.recoverPerSecond * (1 - T.poundSlowsRecovery * pounding(input));
  state.smoothness = clamp01(state.smoothness + rate * dt);
  const total = state.elapsed + dt;
  state.average = (state.average * state.elapsed + state.smoothness * dt) / total;
  state.elapsed = total;
  return state;
}

export function applyBump(state: RideState, severity: number): RideState {
  const s = clamp01(severity);
  state.smoothness = clamp01(state.smoothness - (T.bumpCost + T.bumpCostPerSeverity * s));
  state.bumps += 1;
  state.worstBump = Math.max(state.worstBump, s);
  return state;
}

/** How hard a touch is, from the closing speed (m/s) and how hard the thing is (0..1). */
export function bumpSeverity(closingSpeed: number, hardness: number, maxSpeed: number): number {
  return clamp01((Math.max(0, closingSpeed) / maxSpeed) * (0.35 + 0.65 * clamp01(hardness)) * 1.15);
}
