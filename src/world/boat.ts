/**
 * Phase 1 stand-in for the ferry Patience: a boat-shaped box with a
 * wheelhouse and one warm lantern. It floats on the same wave function the
 * water shader draws, and steers like something heavy.
 *
 * Phase 2 swaps the meshes for the real model; the motion model, the lantern
 * uniform and the `BoatState` shape are meant to survive.
 *
 * Local axes: +Z is the bow, +Y is up, +X is the port (left) side.
 */
import {
  BoxGeometry,
  BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PointLight,
  SphereGeometry,
  Vector3,
} from 'three';
import { disposeObject } from '../engine/dispose';
import { env, envUniforms, onEnvChange } from './env';
import { waveHeight } from './waves';

export const BOAT = {
  length: 9,
  beam: 3,
  /** Metres per second at full ahead: slow enough to listen while you steer. */
  maxSpeed: 4.2,
  /** Seconds-ish for the hull to answer the throttle. */
  speedLag: 3.2,
  /** Seconds-ish for the rudder to follow the wheel. */
  rudderLag: 0.9,
  /** Radians per second of turn at full rudder and full speed. */
  turnRate: 0.34,
  /** How quickly sideways slide dies away (per second). Lower = more drift. */
  grip: 0.7,
} as const;

export interface BoatState {
  x: number;
  z: number;
  /** Radians. 0 points along +Z; positive turns to port. */
  heading: number;
  /** Metres per second through the water along the heading. */
  speed: number;
  /** World velocity, which lags behind the heading (drift). */
  vx: number;
  vz: number;
  /** -1 (full port) .. 1 (full starboard), smoothed. */
  rudder: number;
  /** -0.35 (slow astern) .. 1 (full ahead): the engine telegraph. */
  throttle: number;
}

export interface BoatInput {
  /** -1 = steer left, 1 = steer right. */
  steer: number;
  /** -1 = ease off / astern, 1 = more power. */
  power: number;
}

export interface Boat {
  readonly group: Group;
  readonly state: BoatState;
  /** World position of the lantern, updated by `settle`. */
  readonly lanternWorld: Vector3;
  /** Advance the motion model by dt seconds. */
  step(dt: number, input: BoatInput): void;
  /** Sit the hull on the water at time t. `smooth` 0..1 eases towards the pose (1 = snap). */
  settle(time: number, smooth: number): void;
  /** Put the boat somewhere, at rest relative to its heading. */
  place(p: Partial<BoatState>): void;
  dispose(): void;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
/** Frame-rate independent easing factor. */
const ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);

function buildMeshes(group: Group): { lantern: Mesh; light: PointLight } {
  const { length, beam } = BOAT;

  // Hull: a box pinched towards the bow and lifted a little at both ends.
  const hullGeo = new BoxGeometry(beam, 1.25, length, 2, 1, 8);
  const pos = hullGeo.getAttribute('position') as BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i) / (length / 2); // -1 stern .. 1 bow
    const y = pos.getY(i);
    const bow = Math.max(0, z);
    const stern = Math.max(0, -z);
    let x = pos.getX(i) * (1 - Math.pow(bow, 2.2) * 0.92) * (1 - Math.pow(stern, 3) * 0.25);
    if (y < 0) x *= 0.72; // narrower at the keel
    pos.setX(i, x);
    pos.setY(i, y + Math.pow(bow, 2) * 0.45 + Math.pow(stern, 2) * 0.12);
  }
  hullGeo.computeVertexNormals();
  const hull = new Mesh(
    hullGeo,
    new MeshStandardMaterial({ color: 0x2f6660, roughness: 0.85, metalness: 0, flatShading: true }),
  );
  hull.position.y = 0.3;
  hull.name = 'hull';

  const deck = new Mesh(
    new BoxGeometry(beam * 0.86, 0.08, length * 0.7),
    new MeshStandardMaterial({ color: 0x6b5238, roughness: 0.9 }),
  );
  deck.position.set(0, 0.95, -0.4);
  deck.name = 'deck';

  const house = new Mesh(
    new BoxGeometry(2.0, 1.9, 2.3),
    new MeshStandardMaterial({ color: 0xc9b891, roughness: 0.8 }),
  );
  house.position.set(0, 1.9, -2.3);
  house.name = 'wheelhouse';

  const roof = new Mesh(
    new BoxGeometry(2.4, 0.14, 2.8),
    new MeshStandardMaterial({ color: 0x7d3327, roughness: 0.8 }),
  );
  roof.position.set(0, 2.92, -2.2);
  roof.name = 'roof';

  const post = new Mesh(
    new BoxGeometry(0.1, 1.9, 0.1),
    new MeshStandardMaterial({ color: 0x3a2c20, roughness: 0.9 }),
  );
  post.position.set(0, 1.9, 2.6);
  post.name = 'lantern-post';

  const lantern = new Mesh(
    new SphereGeometry(0.17, 12, 8),
    new MeshBasicMaterial({ color: 0xffffff, fog: false }),
  );
  lantern.position.set(0, 2.75, 2.6);
  lantern.name = 'lantern';

  const light = new PointLight(0xffffff, 1, 40, 1.6);
  light.position.copy(lantern.position);
  light.name = 'lantern-light';

  group.add(hull, deck, house, roof, post, lantern, light);
  return { lantern, light };
}

export function createBoat(): Boat {
  const group = new Group();
  group.name = 'boat';
  group.rotation.order = 'YXZ';
  const { lantern, light } = buildMeshes(group);

  const applyEnv = (): void => {
    const c = envUniforms.uLanternColor.value;
    (lantern.material as MeshBasicMaterial).color.copy(c).multiplyScalar(2.2);
    light.color.copy(c);
    light.intensity = 26;
  };
  applyEnv();
  const off = onEnvChange(applyEnv);

  const state: BoatState = { x: 0, z: 0, heading: 0, speed: 0, vx: 0, vz: 0, rudder: 0, throttle: 0.5 };
  const lanternWorld = new Vector3();
  let pitch = 0;
  let roll = 0;
  let heave = 0;
  let turn = 0;

  return {
    group,
    state,
    lanternWorld,

    step(dt, input) {
      const s = state;
      s.throttle = clamp(s.throttle + input.power * dt * 0.45, -0.35, 1);
      s.rudder += (clamp(input.steer, -1, 1) - s.rudder) * ease(1 / BOAT.rudderLag, dt);
      s.speed += (s.throttle * BOAT.maxSpeed - s.speed) * ease(1 / BOAT.speedLag, dt);

      // A rudder needs water moving past it: no turning when stopped, reversed astern.
      const flow = clamp(s.speed / BOAT.maxSpeed, -0.5, 1);
      const bite = Math.sign(flow) * Math.sqrt(Math.abs(flow));
      turn = -s.rudder * BOAT.turnRate * bite;
      s.heading += turn * dt;

      // The hull keeps sliding the old way for a moment: that is the drift.
      const tx = Math.sin(s.heading) * s.speed;
      const tz = Math.cos(s.heading) * s.speed;
      const g = ease(BOAT.grip, dt);
      s.vx += (tx - s.vx) * g;
      s.vz += (tz - s.vz) * g;
      s.x += s.vx * dt;
      s.z += s.vz * dt;
    },

    settle(time, smooth) {
      const s = state;
      const fx = Math.sin(s.heading);
      const fz = Math.cos(s.heading);
      const halfL = BOAT.length * 0.42;
      const halfB = BOAT.beam * 0.5;
      const k = env.waveScale;
      const hBow = waveHeight(s.x + fx * halfL, s.z + fz * halfL, time, k);
      const hStern = waveHeight(s.x - fx * halfL, s.z - fz * halfL, time, k);
      // Local +X (port) in world space is (cos h, -sin h).
      const hPort = waveHeight(s.x + fz * halfB, s.z - fx * halfB, time, k);
      const hStar = waveHeight(s.x - fz * halfB, s.z + fx * halfB, time, k);

      const targetHeave = (hBow + hStern + hPort + hStar) * 0.25 * 0.9;
      const targetPitch = -Math.atan2(hBow - hStern, halfL * 2) * 0.8;
      // Waves roll the hull; a turn makes it lean outwards, like a heavy boat does.
      const targetRoll = Math.atan2(hPort - hStar, halfB * 2) * 0.7 + turn * s.speed * 0.055;

      heave += (targetHeave - heave) * smooth;
      pitch += (targetPitch - pitch) * smooth;
      roll += (targetRoll - roll) * smooth;

      group.position.set(s.x, env.waterLevel + heave, s.z);
      group.rotation.set(pitch, s.heading, roll);
      group.updateMatrixWorld(true);
      lantern.getWorldPosition(lanternWorld);
      envUniforms.uLanternPos.value.copy(lanternWorld);
    },

    place(p) {
      Object.assign(state, p);
      state.vx = Math.sin(state.heading) * state.speed;
      state.vz = Math.cos(state.heading) * state.speed;
      if (p.rudder === undefined) state.rudder = 0;
      turn = -state.rudder * BOAT.turnRate * Math.sqrt(Math.max(0, state.speed / BOAT.maxSpeed));
    },

    dispose() {
      off();
      disposeObject(group);
    },
  };
}
