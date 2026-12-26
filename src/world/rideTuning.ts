/**
 * EVERY number that decides how the crossing FEELS to steer, in one place.
 *
 * What the numbers do, in the order a player meets them:
 *
 *  1. THE CURRENT. Hands off the wheel, the ferry follows the channel by
 *     itself (`channelHold`), but on every night the current sets her
 *     sideways toward a few chosen hazards (`nights[n].threats` of them,
 *     `nights[n].logs` of those are drifting logs placed for that night
 *     alone, at least `nights[n].spacing` metres apart). How fast she is set is `nights[n].set`: metres sideways per
 *     metre sailed. The set works by distance, not by time, so a boat that
 *     waits for the story is not pushed about while it waits.
 *  2. THE TOUCH. Clipping a canoe, a net, a log or the edge of a sandbank is
 *     a soft bump: a jolt, some speed lost, never a stop. A bump of at least
 *     `feltBump` turns the ride ROUGH at once.
 *  3. THE WHEEL. Throwing the wheel from side to side (`saw*`) or holding it
 *     hard over at speed (`hardOver*`) wears smoothness down; below
 *     `roughBelow` the ride is ROUGH.
 *  4. SETTLING. A rough ride lasts at least `minRoughSeconds` after the last
 *     bump, and until smoothness is back above `smoothAbove`. Smoothness
 *     comes back at `recoverPerSecond` while the wheel is quiet.
 *
 * TO MAKE IT GENTLER: lower `nights[n].threats` and `nights[n].set`, raise
 * `nights[n].spacing`, lower `reachPastEdge` (the current then carries
 * her less far into a hazard), lower `minRoughSeconds`, raise `sawFrom`.
 * TO MAKE IT HARDER: the opposite. `minRoughSeconds` is the strongest single
 * knob: it is how long the passengers stay quiet after one mistake.
 *
 * After changing anything here run the pilots over all twelve nights:
 *   npx vitest run --config tools/ridesim/vitest.config.ts
 */

export interface NightTuning {
  /** How many hazards the current sets the ferry toward on this night. */
  threats: number;
  /** How many of those are drifting logs (the rest are canoes, nets and sandbanks, which stay where they are). */
  logs: number;
  /** Sideways metres the current can carry her per metre sailed. */
  set: number;
  /** Metres of clear water between two hazards the current chooses. */
  spacing: number;
}

const night = (threats: number, logs: number, set: number, spacing: number): NightTuning => ({ threats, logs, set, spacing });

export const RIDE_TUNING = {
  // ------------------------------------------------------------ the current
  /** Night 1 first. Night 9 (the storm) is the hardest; night 12 is mostly debris. */
  nights: [
    night(3, 2, 0.13, 200),
    night(3, 2, 0.14, 200),
    night(4, 2, 0.15, 190),
    night(4, 2, 0.16, 180),
    night(4, 3, 0.16, 180),
    night(5, 3, 0.17, 170),
    night(5, 3, 0.18, 170),
    night(5, 3, 0.19, 160),
    night(7, 4, 0.26, 105),
    night(5, 3, 0.2, 160),
    night(5, 3, 0.2, 160),
    night(6, 6, 0.22, 140),
  ] as readonly NightTuning[],
  /** Metres of sailing over which the current builds toward a hazard (longer when the hazard is far off the line), and lets go after it. */
  setRise: 150,
  setFall: 70,
  /** How firmly the hull is carried to the set line: share of the sideways error closed per metre sailed. */
  setGain: 0.09,
  /** Extra set per unit of wind above a breeze (env.wind 0..1). */
  windSet: 0.35,
  /** The channel swings her bow along itself: radians of heading error closed per metre, and the most it turns her per metre. */
  channelHold: 0.04,
  channelHoldMax: 0.012,
  /** Share of the set that turns her bow (the rest slides her bodily sideways). */
  setLean: 0.5,
  /** No current this close to either jetty, metres along the line. */
  quietNearJetty: 130,
  /** How deep in the fog (0..1) the current gives up: nobody can see a hazard in there. */
  quietInFog: 0.1,

  // ------------------------------------------------------------ where hazards sit
  /** Metres from the channel's middle to the near side of a fixed hazard, for it to count as "on the channel". */
  nearChannel: 30,
  /** Metres off the channel's middle a night's own logs lie. */
  logOffset: [6.5, 9] as readonly [number, number],
  /** How far past its near edge the current carries the hull: canoe/log, net, sandbank (metres). */
  reachPastEdge: { canoe: 2.3, log: 2.8, net: 4.5, sandbank: 5 },

  // ------------------------------------------------------------ the touch
  /** Seconds before the same thing can bump her again. */
  rebumpSeconds: 6,
  /** Seconds after the picture cuts (the boat is placed by the story) in which nothing can bump her. */
  graceAfterCut: 2.5,
  /** A bump always feels at least this hard (0..1). */
  bumpMin: 0.16,
  /** Smoothness lost to a bump: `bumpCost + bumpCostPerSeverity * severity`. */
  bumpCost: 0.34,
  bumpCostPerSeverity: 0.3,
  /** A bump this hard or harder turns the ride rough at once. */
  feltBump: 0.1,

  // ------------------------------------------------------------ the wheel
  /** Seconds over which wheel-work is averaged. */
  sawWindow: 2.5,
  /** Average rudder travel per second where sawing starts to cost, and where it costs in full. (One firm correction is about 0.3; non-stop full sawing about 1.) */
  sawFrom: 0.5,
  sawFull: 1.0,
  /** Smoothness lost per second of full sawing. */
  sawLoss: 0.09,
  /** Rudder position beyond which holding it at speed costs, and the loss per second at full lock, full speed. */
  hardOverFrom: 0.82,
  hardOverLoss: 0.03,
  /** Swell (env.waveScale) and speed (share of full) above which pounding slows recovery; and by how much at worst. */
  poundFromSwell: 1.3,
  poundFromSpeed: 0.45,
  poundSlowsRecovery: 0.6,
  /** Smoothness regained per second with a quiet wheel. */
  recoverPerSecond: 1 / 30,

  // ------------------------------------------------------------ what the story is told
  /** ROUGH when smoothness falls below this... */
  roughBelow: 0.45,
  /** ...SMOOTH again only above this... */
  smoothAbove: 0.7,
  /** ...and not before this many seconds after the ride turned rough or the last bump. */
  minRoughSeconds: 18,
  /** `ride_overall` is SMOOTH when at least this share of the crossing was smooth. */
  overallSmoothShare: 0.75,
} as const;

/** The tuning for a night (1..12; anything else plays as the nearest). */
export function nightTuning(n: number): NightTuning {
  const list = RIDE_TUNING.nights;
  const i = Math.max(0, Math.min(list.length - 1, Math.round(Number.isFinite(n) ? n : 1) - 1));
  return list[i] as NightTuning;
}
