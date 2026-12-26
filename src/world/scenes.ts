/**
 * Named, repeatable set-ups of the world: where the ferry is, how the camera
 * frames it and what the night is like. `window.__ferry.setScene(name)` and
 * the `?shot=<name>` URL parameter jump to one; the screenshot tool uses them
 * as its fixed moments. Later phases add story moments here.
 */
import { BOAT } from './boat';
import type { CameraCue } from './camera';
import type { Env, Weather } from './env';
import { FAR_JETTY, OLD_JETTY, waterLevelForStep } from './layout';
import { CROSSING, FOG_PROGRESS } from './path';
import type { BuildingState } from './town';

/** Framings the story can ask for by name (`world.setCameraCue('talk')`). */
export const CAMERA_CUES = {
  /** The usual view: behind and above the stern, a little to port, lantern and horizon in frame. */
  chase: { offset: [2.2, 4.9, -13.4], look: [0, 1.7, 5.5], fov: 44 },
  /** Close three-quarter view from the port quarter: the ferry as a portrait. */
  hero: { offset: [5.6, 2.7, -8.6], look: [0, 1.35, 0.4], fov: 38 },
  /** The pilot's own eyes: from the wheel, under the roof, along the benches to the lantern. Passengers are never hidden. */
  talk: { offset: [0.55, 1.8, -3.0], look: [0, 0.95, 1.6], fov: 58, inside: true },
  /** Low and close behind: through the wheelhouse to the passengers and the lantern. */
  stern: { offset: [0.9, 2.5, -9.4], look: [0, 1.5, 2], fov: 44 },
  /** From ahead of the bow, looking back past the ferry at where it came from. */
  astern: { offset: [4.4, 3.1, 15], look: [-0.6, 1.9, -12], fov: 44 },
  /** Side on, low over the water. */
  broadside: { offset: [15, 2.1, 1], look: [0, 1.4, -0.4], fov: 40 },
  /** High behind, to see the wake. */
  wake: { offset: [-7, 12.5, -21], look: [0, 0, -5], fov: 44 },
  /** At a jetty: out on the water, looking back at the ferry and the shore behind it. */
  jetty: { offset: [11, 2.9, 19], look: [-3.4, 3.4, -12], fov: 46, turnWithBoat: 1 },
  /** At a jetty: the steps end on, to read the water level. */
  steps: { offset: [-1.6, 2.4, 13.6], look: [-3.3, 0.55, 0], fov: 34 },
  /** At a jetty: from astern, the ferry alongside and the shore ahead. */
  arrival: { offset: [5.2, 4.2, -15], look: [-2.6, 2.6, 12], fov: 46 },
} as const satisfies Record<string, CameraCue>;

export type CameraCueName = keyof typeof CAMERA_CUES;

export interface SceneDef {
  readonly title: string;
  readonly boat: { x: number; z: number; heading: number; speed: number; rudder?: number };
  readonly camera: CameraCue;
  /** Changes to the default night. */
  readonly env: Partial<Env>;
  /** Buildings to switch. */
  readonly town?: Readonly<Record<string, { lit?: boolean | number; state?: BuildingState }>>;
  /** Seat the test passenger (checks people against the boat's scale and light). */
  readonly passenger?: boolean;
  /** Canopy over the passengers. Default furled. */
  readonly canopy?: 'furled' | 'spread';
}

const cruise = BOAT.maxSpeed * 0.88;

/** The ferry on the safe line at a share of the crossing, moving at cruising speed. */
function onLine(progress: number, speed = cruise, rudder = 0): SceneDef['boat'] {
  const s = progress * CROSSING.length;
  const p = CROSSING.pointAt(s);
  return { x: p.x, z: p.z, heading: CROSSING.headingAt(s), speed, rudder };
}

const mooredOld: SceneDef['boat'] = { x: OLD_JETTY.x, z: OLD_JETTY.z, heading: OLD_JETTY.heading, speed: 0 };
const mooredFar: SceneDef['boat'] = { x: FAR_JETTY.x, z: FAR_JETTY.z, heading: FAR_JETTY.heading, speed: 0 };

export const SCENES = {
  start: {
    title: 'Moored at the Old Jetty, the usual view: where the game begins',
    boat: mooredOld,
    camera: CAMERA_CUES.chase,
    env: { weather: 'clear' },
  },
  jetty: {
    title: 'The Old Jetty before departure, the town behind',
    boat: mooredOld,
    camera: CAMERA_CUES.jetty,
    env: { weather: 'clear' },
  },
  crossing: {
    title: 'Open water on a clear night, the usual view',
    boat: onLine(0.17),
    camera: CAMERA_CUES.chase,
    env: { weather: 'clear' },
  },
  'bank-outside': {
    title: 'Mid-lagoon: the fog bank ahead, seen from outside',
    boat: onLine(FOG_PROGRESS.enter - 0.1),
    camera: CAMERA_CUES.chase,
    env: { weather: 'clear' },
  },
  'fog-enter': {
    title: 'Entering the fog: 11:58',
    boat: onLine(FOG_PROGRESS.enter + 0.012),
    camera: CAMERA_CUES.chase,
    env: { weather: 'clear' },
  },
  'fog-deep': {
    title: 'Deep inside the fog: only the boat exists',
    boat: onLine(0.5),
    camera: CAMERA_CUES.chase,
    env: { weather: 'clear' },
  },
  'fog-exit': {
    title: 'Leaving the fog, the resort lights ahead',
    boat: onLine(FOG_PROGRESS.exit + 0.025),
    camera: CAMERA_CUES.chase,
    env: { weather: 'clear' },
  },
  'look-back': {
    title: 'Looking back at the Old Jetty town and its lights on the water',
    boat: onLine(0.085),
    camera: CAMERA_CUES.astern,
    env: { weather: 'clear' },
  },
  arrival: {
    title: 'Coming alongside the far jetty, the resort above',
    boat: { x: FAR_JETTY.x, z: FAR_JETTY.z - 3, heading: 0, speed: 0.7 },
    camera: CAMERA_CUES.arrival,
    env: { weather: 'clear' },
  },
  'far-shore': {
    title: 'The Far Shore from a little way out',
    boat: onLine(0.9, cruise * 0.8),
    camera: CAMERA_CUES.chase,
    env: { weather: 'clear' },
  },
  hero: {
    title: 'The ferry, three-quarter rear, lantern lit',
    boat: onLine(0.14),
    camera: CAMERA_CUES.hero,
    env: { weather: 'clear' },
  },
  talk: {
    title: 'Looking into the boat at a seated passenger',
    boat: onLine(0.2, cruise * 0.7),
    camera: CAMERA_CUES.talk,
    env: { weather: 'clear' },
    passenger: true,
  },
  turn: {
    title: 'A hard turn: the wake bends behind the boat',
    boat: { ...onLine(0.22, BOAT.maxSpeed * 0.95), rudder: 0.5 },
    camera: CAMERA_CUES.wake,
    env: { weather: 'clear' },
  },
  broadside: {
    title: 'Side view, low over the water',
    boat: onLine(0.2),
    camera: CAMERA_CUES.broadside,
    env: { weather: 'clear' },
  },
  gate: {
    title: 'Gate Nine upstream, off the starboard side',
    boat: { ...onLine(0.28), heading: -1.15 },
    camera: CAMERA_CUES.chase,
    env: { weather: 'clear' },
  },
  hazards: {
    title: 'A sandbank with reeds, a canoe and a net, close by',
    boat: { x: -14, z: 398, heading: -1.0, speed: cruise * 0.6 },
    camera: CAMERA_CUES.chase,
    env: { weather: 'clear' },
  },
  mist: {
    title: 'Mist: low fog, lamps with halos',
    boat: onLine(0.1),
    camera: CAMERA_CUES.chase,
    env: { weather: 'mist' },
  },
  'heat-lightning': {
    title: 'Heat lightning: silent flashes inside the clouds',
    boat: onLine(0.2),
    camera: CAMERA_CUES.chase,
    env: { weather: 'heat-lightning', lightning: 0.85 },
  },
  drizzle: {
    title: 'Drizzle: rings on the water, rain in the lantern light',
    boat: onLine(0.14),
    camera: CAMERA_CUES.hero,
    env: { weather: 'drizzle' },
  },
  storm: {
    title: 'Storm: big swell, slanting rain',
    boat: { ...onLine(0.22, cruise * 0.8), rudder: 0.3 },
    camera: CAMERA_CUES.chase,
    env: { weather: 'storm' },
  },
  calm: {
    title: 'Dead calm: mirror water, stars reflected',
    boat: onLine(0.2, cruise * 0.5),
    camera: CAMERA_CUES.chase,
    env: { weather: 'calm' },
  },
  'steps-1': {
    title: 'The jetty steps on night 1: the water at the first step',
    boat: mooredOld,
    camera: CAMERA_CUES.steps,
    env: { weather: 'clear', waterLevel: waterLevelForStep(1) },
  },
  'steps-3': {
    title: 'The jetty steps when the water has reached the third step',
    boat: mooredOld,
    camera: CAMERA_CUES.steps,
    env: { weather: 'clear', waterLevel: waterLevelForStep(3) },
  },
  'shop-dark': {
    title: "Looking back with Mama Risi's shop burned: the gap in the lights",
    boat: onLine(0.085),
    camera: CAMERA_CUES.astern,
    env: { weather: 'clear' },
    town: { 'mama-risi': { state: 'burned' } },
  },
  'far-moored': {
    title: 'Moored at the far jetty',
    boat: mooredFar,
    camera: CAMERA_CUES.arrival,
    env: { weather: 'clear' },
  },
} as const satisfies Record<string, SceneDef>;

export type SceneName = keyof typeof SCENES;
export const SCENE_NAMES = Object.keys(SCENES) as SceneName[];
export const DEFAULT_SCENE: SceneName = 'start';

export function isSceneName(name: string): name is SceneName {
  return Object.prototype.hasOwnProperty.call(SCENES, name);
}

/**
 * The weather of each night (13 = the epilogue). THE one place it is decided;
 * the story may still override it for a scene (`WorldPort.setWeather`).
 *
 *  1 Exact Change      clear, a moon: the town is seen whole once
 *  2 Smoke             mist: the smoke of the shop hangs low
 *  3                   clear
 *  4                   heat lightning: silent flashes, nothing falls
 *  5                   drizzle
 *  6                   mist
 *  7 Dead Air          dead calm: no wind, no radio
 *  8                   heat lightning over the resort's party
 *  9                   the storm (the bible: "the hardest steering in the game")
 * 10 Full Boat         drizzle, the storm's tail
 * 11 The Third Seat    mist
 * 12                   dead calm: mirror water under the last crossing
 * 13 epilogue          clear
 */
export const NIGHT_WEATHER: Readonly<Record<number, Weather>> = {
  1: 'clear',
  2: 'mist',
  3: 'clear',
  4: 'heat-lightning',
  5: 'drizzle',
  6: 'mist',
  7: 'calm',
  8: 'heat-lightning',
  9: 'storm',
  10: 'drizzle',
  11: 'mist',
  12: 'calm',
  13: 'clear',
};

export function weatherForNight(night: number): Weather {
  return NIGHT_WEATHER[night] ?? 'clear';
}
