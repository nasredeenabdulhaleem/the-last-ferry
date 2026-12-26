/**
 * Named, repeatable set-ups of the world: where the boat is, where the camera
 * sits and what the night is like. `window.__ferry.setScene(name)` and the
 * `?shot=<name>` URL parameter jump to one; the screenshot tool uses them as
 * its fixed moments. Later phases add story moments here (jetty, fog bank,
 * last beat of each night) under the same names the shot list refers to.
 */
import type { Env } from './env';

export interface SceneDef {
  readonly title: string;
  readonly boat: { x: number; z: number; heading: number; speed: number; rudder?: number };
  /** Camera position relative to the boat: [to port, up, towards the bow] in metres. */
  readonly cameraOffset: readonly [number, number, number];
  /** Point the camera looks at, in the same boat-relative frame. */
  readonly cameraLook: readonly [number, number, number];
  /** Changes to the default night. */
  readonly env: Partial<Env>;
}

export const CHASE_OFFSET: readonly [number, number, number] = [0, 5.4, -16];
export const CHASE_LOOK: readonly [number, number, number] = [0, 1.8, 8];

export const SCENES = {
  crossing: {
    title: 'Open water, clear night, chase camera',
    boat: { x: 0, z: 0, heading: 0, speed: 2.4 },
    cameraOffset: CHASE_OFFSET,
    cameraLook: CHASE_LOOK,
    env: { weather: 'clear' },
  },
  broadside: {
    title: 'Side view, low over the water',
    boat: { x: 40, z: -25, heading: 0.5, speed: 2.4 },
    cameraOffset: [17, 2.2, 4],
    cameraLook: [0, 1.4, 0.5],
    env: { weather: 'clear' },
  },
  mist: {
    title: 'Mist: thick fog, lantern glow',
    boat: { x: -60, z: 80, heading: -0.3, speed: 1.6 },
    cameraOffset: [-7, 3.4, -13],
    cameraLook: [0, 1.6, 5],
    env: { weather: 'mist' },
  },
  storm: {
    title: 'Storm swell, three-quarter bow view',
    boat: { x: 120, z: 10, heading: 1.2, speed: 3.2, rudder: 0.4 },
    cameraOffset: [-11, 3.2, 14],
    cameraLook: [0, 1.5, 0],
    env: { weather: 'storm' },
  },
  'calm-high': {
    title: 'Dead calm with high water, seen from above',
    boat: { x: 0, z: 200, heading: 0.15, speed: 1.2 },
    cameraOffset: [6, 13, -19],
    cameraLook: [0, 0.5, 4],
    env: { weather: 'calm', waterLevel: 0.6 },
  },
} as const satisfies Record<string, SceneDef>;

export type SceneName = keyof typeof SCENES;
export const SCENE_NAMES = Object.keys(SCENES) as SceneName[];
export const DEFAULT_SCENE: SceneName = 'crossing';

export function isSceneName(name: string): name is SceneName {
  return Object.prototype.hasOwnProperty.call(SCENES, name);
}
