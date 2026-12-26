/**
 * The story sets the pace of the boat (story/README.md: `# route:NN`).
 *
 * While the story drive is on, the engine is no longer the player's: the
 * ferry eases along the crossing toward the progress the story last asked
 * for, and waits there at a crawl. The wheel stays with the player, so the
 * quality of the ride is still theirs: sawing at the wheel, cutting across a
 * sandbank or clipping a net all still happen. W/S (and the phone's Slow
 * button) only trim the speed a little. In Story mode (`autopilot`) the pilot
 * has the wheel and the engine both: the player's wheel and W/S are not read.
 *
 * No three.js in here: plain numbers, so it can be tested.
 */
import { BOAT, type BoatInput, type BoatState } from './boat';
import { FAR_JETTY, OLD_JETTY } from './layout';
import { CROSSING, FOG_PROGRESS, autopilot, type CrossingPath } from './path';

/**
 * Story route (0..100) to a share of the real crossing (0..1). The story's
 * 70 is the edge of the fog bank and 86 its far edge, wherever the bank
 * really lies on the lagoon.
 */
export const ROUTE_MARKS: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [70, FOG_PROGRESS.enter],
  [86, FOG_PROGRESS.exit],
  [100, 1],
];

export function routeToProgress(route: number): number {
  const r = Math.max(0, Math.min(100, route));
  for (let i = 1; i < ROUTE_MARKS.length; i++) {
    const [r0, p0] = ROUTE_MARKS[i - 1] as readonly [number, number];
    const [r1, p1] = ROUTE_MARKS[i] as readonly [number, number];
    if (r <= r1) return p0 + ((p1 - p0) * (r - r0)) / Math.max(1e-6, r1 - r0);
  }
  return 1;
}

export function progressToRoute(progress: number): number {
  const p = Math.max(0, Math.min(1, progress));
  for (let i = 1; i < ROUTE_MARKS.length; i++) {
    const [r0, p0] = ROUTE_MARKS[i - 1] as readonly [number, number];
    const [r1, p1] = ROUTE_MARKS[i] as readonly [number, number];
    if (p <= p1) return r0 + ((r1 - r0) * (p - p0)) / Math.max(1e-6, p1 - p0);
  }
  return 100;
}

/** off: the engine is the player's (free roaming, tools). hold: lying still at a jetty. cruise: toward the story's mark. dock: the pilot brings her alongside. back-off: slow astern, away from a landing. */
export type DriveMode = 'off' | 'hold' | 'cruise' | 'dock' | 'back-off';

export interface DriveContext {
  /** The path toward the jetty the ferry is bound for. */
  path: CrossingPath;
  /** True when bound for the Far Shore. */
  outbound: boolean;
  /** The player may steer. */
  steering: boolean;
  /** Story mode: the ferry steers itself. */
  autopilot: boolean;
  /** 0..1 how deep in the fog bank. */
  fogDepth: number;
}

export const DRIVE = {
  /** Metres per second while waiting for the story. */
  creep: 0.75,
  /** Seconds the boat aims to take to close the gap to where the story is. */
  horizon: 11,
  /** How far past the story's mark the boat may crawl, metres (more inside the fog, where nobody can tell). */
  lead: 45,
  leadInFog: 230,
  /** Share of speed W/S can add or take. */
  trim: 0.15,
  /** How much faster than her usual best the boat may go when far behind the story (0.6 = 60% more at 140 m behind). */
  catchUp: 0.6,
  /** Metres per second she may be carried along when far behind the story; less while the player has the wheel. */
  surge: 14,
  surgeSteering: 8,
  /** Deep in the bank nobody can tell how fast the water goes by. */
  surgeFog: 30,
  /** The run in from open water to the last stretch before the steps. */
  surgeDock: 26,
  /** The Slow button. */
  slow: 0.55,
  /** Metres off the safe line at which the boat starts to ease itself back. */
  assistFrom: 55,
  assistFull: 95,
} as const;

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export class StoryDrive {
  mode: DriveMode = 'off';
  /** Where the story wants the boat: 0 Old Jetty .. 1 Far Shore, on the real crossing. */
  target = 0;
  slow = false;
  /** Metres between the boat and the story's mark along the path (+ = the boat is behind). */
  gap = 0;
  /**
   * Metres per second the boat is carried along on top of her own speed, when she is a long way behind the story
   * (a quick reader): the crossing is sailed, not cut. The world adds it to her position (world.ts).
   */
  surge = 0;

  /** What the wheel and the engine should do this frame. */
  input(state: Readonly<BoatState>, player: Readonly<BoatInput>, c: DriveContext): BoatInput {
    const pilot = autopilot(c.path, state, BOAT.maxSpeed);
    this.surge = 0;
    if (this.mode === 'dock') {
      // Coming in from a way off: brisk until the last stretch, then at her own pace.
      const here = c.path.project(state.x, state.z);
      this.surge = this.slow ? 0 : clamp((c.path.length - here.s - 45) / 4, 0, DRIVE.surgeDock);
    }
    if (this.mode === 'dock') return { steer: pilot.steer, power: 0, throttleTarget: this.slow ? pilot.throttleTarget * 0.8 : pilot.throttleTarget };
    if (this.mode === 'hold') return { steer: 0, power: 0, throttleTarget: 0 };
    if (this.mode === 'back-off') return { steer: 0, power: 0, throttleTarget: -0.35 };

    const { s, lateral } = c.path.project(state.x, state.z);
    const want = (c.outbound ? this.target : 1 - this.target) * c.path.length;
    const gap = want - s;
    this.gap = gap;
    const lead = c.fogDepth > 0.15 ? DRIVE.leadInFog : DRIVE.lead;
    let speed: number;
    if (gap > 0) speed = clamp(gap / DRIVE.horizon, DRIVE.creep, BOAT.maxSpeed);
    else speed = DRIVE.creep * clamp((gap + lead) / lead, 0, 1);
    // Never run onto the far jetty by crawling: the story docks the boat.
    const left = c.path.length - s;
    if (left < 60) speed = Math.min(speed, DRIVE.creep * clamp((left - 30) / 30, 0, 1));
    let k = 1;
    // Story mode: the engine is the pilot's too (the Slow button still holds her back).
    if (c.steering && !c.autopilot) k += DRIVE.trim * clamp(player.power, -1, 1);
    if (this.slow) k *= DRIVE.slow;
    const throttleTarget = clamp((speed * k) / BOAT.maxSpeed, 0, 1);

    const hands = c.steering ? clamp(player.steer, -1, 1) : 0;
    let steer: number;
    if (c.autopilot || !c.steering) {
      // The pilot has it. Story mode promises a smooth ride: the wheel is not read at all.
      steer = pilot.steer;
    } else {
      // The player's wheel, eased back toward the safe line only when far off it or pointing the wrong way.
      const off = clamp((Math.abs(lateral) - DRIVE.assistFrom) / (DRIVE.assistFull - DRIVE.assistFrom), 0, 1);
      const pathHeading = c.path.headingAt(s);
      const err = Math.abs(Math.atan2(Math.sin(pathHeading - state.heading), Math.cos(pathHeading - state.heading)));
      const astray = clamp((err - 1.2) / 0.6, 0, 1);
      const assist = Math.max(off, astray);
      steer = hands * (1 - assist) + pilot.steer * assist;
    }
    // Well behind the story (a quick reader): she is opened right up, so the fog is reached by sailing, not by a cut.
    const speedScale = this.slow ? 1 : 1 + DRIVE.catchUp * clamp((gap - 40) / 100, 0, 1);
    {
      // Further behind than that, the water carries her as well, as long as she points along the line and is clear of the jetty ahead.
      const pathHeading = c.path.headingAt(s);
      const err = Math.abs(Math.atan2(Math.sin(pathHeading - state.heading), Math.cos(pathHeading - state.heading)));
      const cap = c.fogDepth > 0.5 ? DRIVE.surgeFog : c.steering && !c.autopilot ? DRIVE.surgeSteering : DRIVE.surge;
      const clear = clamp((left - 70) / 60, 0, 1);
      this.surge = this.slow ? 0 : clamp((gap - 60) / 9, 0, cap) * clamp(1 - err / 0.5, 0, 1) * clear;
    }
    return { steer, power: 0, throttleTarget, speedScale };
  }
}

/** The mooring a boat at this progress would dock at. */
export function jettyAhead(outbound: boolean): { x: number; z: number } {
  return outbound ? FAR_JETTY : OLD_JETTY;
}

export { CROSSING };
