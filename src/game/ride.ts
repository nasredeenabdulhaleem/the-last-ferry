/**
 * Turns the world's ride quality (0..1, changing every frame) into the story's
 * `ride`: SMOOTH or ROUGH, with hysteresis so it does not flicker, and keeps
 * the share of the crossing that was smooth for `ride_overall`.
 */
import { ROUGH, SMOOTH, type Ride } from '../story';
import { RIDE_TUNING as T } from '../world/rideTuning';

export interface RideOptions {
  /** Turns rough when smoothness falls below this. */
  roughBelow: number;
  /** Turns smooth again only when it climbs above this... */
  smoothAbove: number;
  /** ...and has been rough for at least this long. */
  minRoughMs: number;
  /** A bump this hard (0..1) makes the ride rough at once, or keeps a rough ride rough for `minRoughMs` more. */
  hardBump: number;
  /** `overall()` is SMOOTH when at least this share of the crossing was smooth. */
  overallSmoothShare: number;
}

/** The numbers are the owner's to tune, in src/world/rideTuning.ts. */
export const RIDE_DEFAULTS: Readonly<RideOptions> = {
  roughBelow: T.roughBelow,
  smoothAbove: T.smoothAbove,
  minRoughMs: T.minRoughSeconds * 1000,
  hardBump: T.feltBump,
  overallSmoothShare: T.overallSmoothShare,
};

export class RideTracker {
  private readonly o: RideOptions;
  private current: Ride = SMOOTH;
  private changedAt = Number.NEGATIVE_INFINITY;
  private lastT: number | null = null;
  private smoothMs = 0;
  private totalMs = 0;

  constructor(options: Partial<RideOptions> = {}) {
    this.o = { ...RIDE_DEFAULTS, ...options };
  }

  get ride(): Ride {
    return this.current;
  }

  /** Start a new crossing. */
  reset(): void {
    this.current = SMOOTH;
    this.changedAt = Number.NEGATIVE_INFINITY;
    this.lastT = null;
    this.smoothMs = 0;
    this.totalMs = 0;
  }

  private tick(t: number): void {
    if (this.lastT !== null && t > this.lastT) {
      // Long gaps (a pause, the ledger) are not part of the ride.
      const dt = Math.min(t - this.lastT, 5000);
      this.totalMs += dt;
      if (this.current === SMOOTH) this.smoothMs += dt;
    }
    this.lastT = t;
  }

  /** A reading of smoothness (0..1) at time `t` in ms. Returns the ride to give the story. */
  sample(smoothness: number, t: number): Ride {
    this.tick(t);
    const q = Number.isFinite(smoothness) ? smoothness : 1;
    if (this.current === SMOOTH) {
      if (q < this.o.roughBelow) this.turn(ROUGH, t);
    } else if (q > this.o.smoothAbove && t - this.changedAt >= this.o.minRoughMs) {
      this.turn(SMOOTH, t);
    }
    return this.current;
  }

  /** The hull touched something. */
  bump(severity: number, t: number): Ride {
    this.tick(t);
    // People brace again at every knock: a second bump restarts the wait.
    if (severity >= this.o.hardBump) this.turn(ROUGH, t);
    return this.current;
  }

  /** Time stood still (pause, ledger): do not count it. */
  skipTo(t: number): void {
    this.lastT = t;
  }

  private turn(to: Ride, t: number): void {
    this.current = to;
    this.changedAt = t;
  }

  /** SMOOTH if enough of the crossing was smooth (state.ink: ride_overall). */
  overall(): Ride {
    if (this.totalMs <= 0) return this.current;
    return this.smoothMs >= this.totalMs * this.o.overallSmoothShare ? SMOOTH : ROUGH;
  }

  /** 0..1, for the debug panel. */
  smoothShare(): number {
    return this.totalMs <= 0 ? 1 : this.smoothMs / this.totalMs;
  }
}
