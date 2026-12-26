/**
 * The ferry Patience: the model, how she moves, and the things on her that
 * move by themselves (lantern, wheel, bell, radio dial).
 *
 * The model is `public/models/ferry.glb` (built by tools/blender). Until it
 * has loaded, or if it cannot be loaded, a plain stand-in hull is shown.
 *
 * Boat-local axes: +Z is the bow, +Y is up, +X is the port (left) side. The
 * glTF has its bow towards -Z, so the model sits under a root turned half a
 * circle about Y.
 */
import {
  BufferAttribute,
  BufferGeometry,
  Group,
  Matrix3,
  Matrix4,
  Mesh,
  Object3D,
  Vector3,
  type Material,
  type ShaderMaterial,
  type SkinnedMesh,
} from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshBuilder } from './build';
import { env, envUniforms } from './env';
import { createLitMaterial, groupUniforms } from './lit';
import { FERRY_GROUPS } from './town';
import { waveHeight } from './waves';

export const BOAT = {
  /** Hull length and beam of the model, metres. */
  length: 10.5,
  beam: 2.8,
  /** Metres per second at full ahead: slow enough to listen while you steer. */
  maxSpeed: 4.2,
  /** Seconds-ish for the hull to answer the throttle. */
  speedLag: 3.2,
  /** Seconds-ish for the rudder to follow the wheel. */
  rudderLag: 0.9,
  /** Radians per second of turn at full rudder and full speed. */
  turnRate: 0.3,
  /** How quickly sideways slide dies away (per second). Lower = more drift. */
  grip: 0.7,
  /** The hull's middle on the waterline, measured from the model's origin towards the bow. */
  hullCentre: -1.05,
  hullHalfLength: 4.75,
  hullHalfBeam: 1.5,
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
  /** -1 = ease off / astern, 1 = more power. Ignored when `throttleTarget` is given. */
  power: number;
  /** If set, the engine eases to this setting by itself (touch controls, story mode). */
  throttleTarget?: number | null;
  /** 1..1.6: the engine opened right up (the story drive, when the boat has fallen behind the story). Default 1. */
  speedScale?: number;
}

/** Names of the places on the ferry other code may attach things to or aim at. */
export const ANCHOR_NAMES = [
  'seat_1',
  'seat_2',
  'seat_3',
  'pilot',
  'lantern_light',
  'bell_anchor',
  'radio_anchor',
  'engine_anchor',
  'wake_origin',
  'bow',
  'bow_top',
  'board_point',
] as const;
export type AnchorName = (typeof ANCHOR_NAMES)[number];

export interface Boat {
  readonly group: Group;
  readonly state: BoatState;
  /** World position of the lantern, updated by `settle`. */
  readonly lanternWorld: Vector3;
  /** Resolves when the model is in place (or the stand-in has been accepted). */
  readonly loaded: Promise<void>;
  /** True if ferry.glb could not be loaded and the stand-in hull is showing. */
  readonly usingStandIn: boolean;
  /** Radians per second the heading is changing. */
  readonly turnRate: number;
  /** Advance the motion model by dt seconds. */
  step(dt: number, input: BoatInput): void;
  /** Sit the hull on the water at time t. dt = 0 snaps to the resting pose (screenshots). */
  settle(time: number, dt: number): void;
  /** Put the boat somewhere, at rest relative to its heading. */
  place(p: Partial<BoatState>): void;
  /** A soft touch: lose some speed and rock. `nx, nz` point away from what was hit. */
  jolt(severity: number, nx: number, nz: number): void;
  /** Ring the bell. */
  ring(time: number): void;
  /** A place on the ferry. Children added to it ride along (seats: `anchor('seat_1').add(person)`). */
  anchor(name: AnchorName): Object3D;
  /** World position of an anchor. */
  anchorWorld(name: AnchorName, out: Vector3): Vector3;
  /** 'furled' shows the passengers from above; 'spread' is the tarp over the ribs. */
  setCanopy(mode: 'furled' | 'spread'): void;
  setRoofVisible(visible: boolean): void;
  /** 0..1 glow of the radio dial. */
  setRadio(level: number): void;
  /** Calmer rocking for people who ask for less motion. */
  setReducedMotion(on: boolean): void;
  /** Give a loaded character or prop the same lighting as the ferry (replaces its materials). */
  adopt(root: Object3D): void;
  dispose(): void;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
/** Frame-rate independent easing factor. */
const ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);

const SURF: Readonly<Record<string, readonly [number, number, number]>> = {
  // glow, gloss, group
  paint: [0, 0.12, -1],
  metal: [0, 0.8, -1],
  lantern_glass: [7, 0.4, FERRY_GROUPS.lantern],
  radio_dial: [2.6, 0.4, FERRY_GROUPS.radio],
};

/**
 * Copy a mesh's geometry into the lit material's vertex layout. If `into` is
 * given, positions and normals are moved into that object's space.
 */
function litGeometry(mesh: Mesh, into: Object3D | null): BufferGeometry {
  const src = mesh.geometry;
  const pos = src.getAttribute('position');
  const nor = src.getAttribute('normal');
  const col = src.getAttribute('color');
  const n = pos.count;
  const position = new Float32Array(n * 3);
  const normal = new Float32Array(n * 3);
  const color = new Float32Array(n * 3);
  const surf = new Float32Array(n * 4);
  const material = mesh.material as Material;
  const s = SURF[material.name] ?? SURF.paint ?? [0, 0.12, -1];

  // The mesh's transform relative to `into`: its own matrix and those of the nodes between.
  const m = new Matrix4();
  if (into) {
    let o: Object3D | null = mesh;
    while (o && o !== into) {
      o.updateMatrix();
      m.premultiply(o.matrix);
      o = o.parent;
    }
  }
  const nm = new Matrix3().getNormalMatrix(m);
  const v = new Vector3();
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(m);
    position.set([v.x, v.y, v.z], i * 3);
    if (nor) v.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
    else v.set(0, 1, 0);
    normal.set([v.x, v.y, v.z], i * 3);
    if (col) color.set([col.getX(i), col.getY(i), col.getZ(i)], i * 3);
    else color.set([0.5, 0.5, 0.5], i * 3);
    surf.set([s[0], s[1], s[2], 0], i * 4);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setAttribute('normal', new BufferAttribute(normal, 3));
  g.setAttribute('aColor', new BufferAttribute(color, 3));
  g.setAttribute('aSurf', new BufferAttribute(surf, 4));
  const idx = src.getIndex();
  if (idx) g.setIndex(new BufferAttribute(Uint32Array.from(idx.array as ArrayLike<number>), 1));
  else g.setIndex(new BufferAttribute(Uint32Array.from({ length: n }, (_, i) => i), 1));
  return g;
}

/** Every mesh under `node` merged into one mesh in `node`'s own space: one draw call. */
function mergeUnder(node: Object3D, material: ShaderMaterial): Mesh | null {
  const parts: Mesh[] = [];
  node.traverse((o) => {
    if ((o as Mesh).isMesh) parts.push(o as Mesh);
  });
  if (parts.length === 0) return null;
  const geos = parts.map((p) => litGeometry(p, node));
  const merged = geos.length === 1 ? (geos[0] as BufferGeometry) : mergeGeometries(geos, false);
  if (geos.length > 1) for (const g of geos) g.dispose();
  for (const p of parts) {
    p.geometry.dispose();
    (p.material as Material).dispose();
    p.removeFromParent();
  }
  const mesh = new Mesh(merged, material);
  mesh.name = `${node.name}:lit`;
  mesh.frustumCulled = false;
  node.add(mesh);
  return mesh;
}

/** A plain hull for the moments before the model arrives, or if it never does. */
function buildStandIn(material: ShaderMaterial): Mesh {
  const b = new MeshBuilder();
  b.paint(0x2f8a84, { gloss: 0.15 });
  const n = 10;
  const half = (t: number): number => 1.4 * Math.pow(Math.max(0, 1 - Math.pow(Math.max(0, t), 2.4)), 0.6) * (1 - 0.15 * Math.max(0, -t));
  for (let i = 0; i < n; i++) {
    const t0 = -1 + (2 * i) / n;
    const t1 = -1 + (2 * (i + 1)) / n;
    const z0 = t0 * 5 - 0.3;
    const z1 = t1 * 5 - 0.3;
    const w0 = half(t0);
    const w1 = half(t1);
    const r0 = 0.9 + Math.max(0, t0) * 0.6;
    const r1 = 0.9 + Math.max(0, t1) * 0.6;
    b.quad([w0, r0, z0], [w0 * 0.6, -0.5, z0], [w1 * 0.6, -0.5, z1], [w1, r1, z1]);
    b.quad([-w0 * 0.6, -0.5, z0], [-w0, r0, z0], [-w1, r1, z1], [-w1 * 0.6, -0.5, z1]);
    b.paint(0x8b775f);
    b.quad([-w0, 0.3, z0], [w0, 0.3, z0], [w1, 0.3, z1], [-w1, 0.3, z1]);
    b.paint(0x2f8a84, { gloss: 0.15 });
  }
  b.paint(0xeadfbd);
  b.quad([-1.2, -0.5, -5.3], [1.2, -0.5, -5.3], [1.2, 0.9, -5.3], [-1.2, 0.9, -5.3]);
  b.paint(0x4a3a2e);
  for (const [x, z] of [[-1.1, -2.2], [1.1, -2.2], [-1.1, -4.4], [1.1, -4.4]] as const) b.box(x, 0.3, z, 0.1, 1.7, 0.1);
  b.paint(0xa9b1b0, { gloss: 0.4 });
  b.box(0, 2, -3.3, 2.6, 0.08, 2.6);
  b.paint(0x4a3a2e);
  b.box(0, 0.3, 2.4, 0.08, 1.9, 0.08);
  const mesh = new Mesh(b.build(), material);
  mesh.name = 'ferry-stand-in';
  mesh.frustumCulled = false;
  return mesh;
}

export function createBoat(baseUrl: string): Boat {
  const group = new Group();
  group.name = 'boat';
  group.rotation.order = 'YXZ';
  const material = createLitMaterial({ doubleSided: true, name: 'ferry' });

  // Anchors exist from the start (at stand-in positions), so nobody has to wait for the model.
  const anchors = {} as Record<AnchorName, Object3D>;
  const standInAt: Record<AnchorName, [number, number, number]> = {
    seat_1: [0.86, 0.56, 0.45],
    seat_2: [-0.95, 0.56, -0.75],
    seat_3: [0, 0.52, 1.88],
    pilot: [-0.2, 0.1, -3.47],
    lantern_light: [0, 1.87, 2.43],
    bell_anchor: [-0.97, 1.8, -3.93],
    radio_anchor: [0.42, 1.13, -2.88],
    engine_anchor: [0, 1.25, -5.2],
    wake_origin: [0, 0, -5.57],
    bow: [0, 0, 3.12],
    bow_top: [0, 1.55, 4.93],
    board_point: [-1.22, 0.85, -2.05],
  };
  for (const name of ANCHOR_NAMES) {
    const a = new Object3D();
    a.name = name;
    a.position.set(...standInAt[name]);
    anchors[name] = a;
    group.add(a);
  }

  let standIn: Mesh | null = buildStandIn(material);
  group.add(standIn);
  let usingStandIn = true;

  let lantern: Object3D | null = null;
  let wheel: Object3D | null = null;
  let bell: Object3D | null = null;
  let prop: Object3D | null = null;
  let canopy: Object3D | null = null;
  let canopyFurled: Object3D | null = null;
  let roof: Object3D | null = null;
  let canopyMode: 'furled' | 'spread' = 'furled';
  let roofVisible = true;
  let disposed = false;
  const owned: BufferGeometry[] = [];

  const applyVisibility = (): void => {
    if (canopy) canopy.visible = canopyMode === 'spread';
    if (canopyFurled) canopyFurled.visible = canopyMode === 'furled';
    if (roof) roof.visible = roofVisible;
  };

  const draco = new DRACOLoader();
  draco.setDecoderPath(`${baseUrl}draco/`);
  const loader = new GLTFLoader().setDRACOLoader(draco);

  const loaded = loader
    .loadAsync(`${baseUrl}models/ferry.glb`)
    .then((gltf) => {
      if (disposed) return;
      const model = new Group();
      model.name = 'patience-model';
      model.rotation.y = Math.PI;
      const scene = gltf.scene;
      model.add(scene);
      // The model marks its moving parts with `extras.pivot: true`. three's loader reads any
      // `pivot` extra as a pivot point written by its own exporter and scrambles those nodes'
      // positions (and their first child's). Put back what the file says.
      type NodeJson = { name?: string; translation?: [number, number, number]; children?: number[]; extras?: { pivot?: unknown } };
      const nodesJson = ((gltf.parser.json as { nodes?: NodeJson[] }).nodes ?? []) as NodeJson[];
      const restore = (def: NodeJson | undefined): void => {
        if (!def?.name) return;
        const o = scene.getObjectByName(def.name);
        if (!o) return;
        const t = def.translation ?? [0, 0, 0];
        o.position.set(t[0], t[1], t[2]);
        (o as Object3D & { pivot: Vector3 | null }).pivot = null;
      };
      for (const def of nodesJson) {
        if (def.extras?.pivot === undefined) continue;
        restore(def);
        const first = def.children?.[0];
        if (first !== undefined) restore(nodesJson[first]);
      }
      scene.updateMatrixWorld(true);

      const find = (name: string): Object3D | null => scene.getObjectByName(name) ?? null;
      // Moving parts keep their pivot; each becomes one mesh.
      const pivots = ['lantern', 'wheel', 'bell', 'radio', 'engine_prop', 'canopy', 'canopy_furled', 'wheelhouse_roof'];
      for (const name of pivots) {
        const node = find(name);
        if (!node) continue;
        const kept = node.children.filter((c) => !(c as Mesh).isMesh && !c.name.endsWith('_mesh'));
        const mesh = mergeUnder(node, material);
        if (mesh) owned.push(mesh.geometry);
        void kept;
      }
      // Everything else that is a mesh is the fixed hull: merge it into one.
      const hull = new Group();
      hull.name = 'hull';
      const fixed: Mesh[] = [];
      scene.traverse((o) => {
        if ((o as Mesh).isMesh && !o.name.endsWith(':lit')) fixed.push(o as Mesh);
      });
      if (fixed.length > 0) {
        const geos = fixed.map((p) => litGeometry(p, scene));
        const merged = geos.length === 1 ? (geos[0] as BufferGeometry) : mergeGeometries(geos, false);
        if (geos.length > 1) for (const g of geos) g.dispose();
        for (const p of fixed) {
          p.geometry.dispose();
          (p.material as Material).dispose();
          p.removeFromParent();
        }
        const mesh = new Mesh(merged, material);
        mesh.name = 'patience:lit';
        mesh.frustumCulled = false;
        owned.push(merged);
        scene.add(mesh);
      }

      lantern = find('lantern');
      wheel = find('wheel');
      bell = find('bell');
      prop = find('engine_prop');
      canopy = find('canopy');
      canopyFurled = find('canopy_furled');
      roof = find('wheelhouse_roof');
      // The propeller is under opaque water: not worth a draw call.
      if (prop) prop.visible = false;
      applyVisibility();

      // Re-home the anchors on the model's own nodes, keeping anything already attached.
      for (const name of ANCHOR_NAMES) {
        const node = find(name);
        if (!node) continue;
        const old = anchors[name];
        for (const child of [...old.children]) node.add(child);
        old.removeFromParent();
        anchors[name] = node;
      }

      if (standIn) {
        standIn.geometry.dispose();
        standIn.removeFromParent();
        standIn = null;
      }
      group.add(model);
      usingStandIn = false;
      group.updateMatrixWorld(true);
    })
    .catch((err: unknown) => {
      console.warn('ferry.glb could not be loaded; showing the stand-in hull.', err);
    })
    .finally(() => draco.dispose());

  const state: BoatState = { x: 0, z: 0, heading: 0, speed: 0, vx: 0, vz: 0, rudder: 0, throttle: 0 };
  const lanternWorld = new Vector3();
  // Hull attitude: value and velocity for each spring.
  let pitch = 0;
  let pitchV = 0;
  let roll = 0;
  let rollV = 0;
  let heave = 0;
  let heaveV = 0;
  let turn = 0;
  let accel = 0;
  // Lantern pendulum, in the boat's frame.
  let swingX = 0;
  let swingXV = 0;
  let swingZ = 0;
  let swingZV = 0;
  let bellAt = -100;
  let radio = 0.85;
  let calm = 1;

  const lit = groupUniforms.uGroupLit.value;

  return {
    group,
    state,
    lanternWorld,
    loaded,
    get usingStandIn() {
      return usingStandIn;
    },
    get turnRate() {
      return turn;
    },

    step(dt, input) {
      const s = state;
      if (input.throttleTarget !== undefined && input.throttleTarget !== null) {
        const want = clamp(input.throttleTarget, -0.35, 1);
        s.throttle += clamp(want - s.throttle, -dt * 0.5, dt * 0.5);
      } else {
        s.throttle = clamp(s.throttle + input.power * dt * 0.45, -0.35, 1);
      }
      s.rudder += (clamp(input.steer, -1, 1) - s.rudder) * ease(1 / BOAT.rudderLag, dt);
      const before = s.speed;
      s.speed += (s.throttle * BOAT.maxSpeed * clamp(input.speedScale ?? 1, 1, 1.6) - s.speed) * ease(1 / BOAT.speedLag, dt);
      accel = dt > 0 ? (s.speed - before) / dt : 0;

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

    settle(time, dt) {
      const s = state;
      const fx = Math.sin(s.heading);
      const fz = Math.cos(s.heading);
      const k = env.waveScale;
      // Sample the swell under the bow, the stern and both sides of the hull.
      const cz = BOAT.hullCentre;
      const fore = cz + BOAT.hullHalfLength * 0.82;
      const aft = cz - BOAT.hullHalfLength * 0.82;
      const side = BOAT.hullHalfBeam * 0.85;
      const at = (lx: number, lz: number): number => waveHeight(s.x + fz * lx + fx * lz, s.z - fx * lx + fz * lz, time, k);
      const hBow = at(0, fore);
      const hStern = at(0, aft);
      const hPort = (at(side, cz + 1.6) + at(side, cz - 1.6)) * 0.5;
      const hStar = (at(-side, cz + 1.6) + at(-side, cz - 1.6)) * 0.5;

      const speed01 = clamp(s.speed / BOAT.maxSpeed, -0.4, 1);
      const targetHeave = (hBow + hStern + hPort + hStar) * 0.25 * 0.92;
      // The bow lifts a little under power.
      const targetPitch = (-Math.atan2(hBow - hStern, fore - aft) * 0.85 - speed01 * 0.022) * calm;
      // Waves roll the hull; a turn makes it lean outwards, like a heavy boat does.
      const targetRoll = (Math.atan2(hPort - hStar, side * 2) * 0.75 + turn * s.speed * 0.075) * calm;

      if (dt <= 0) {
        heave = targetHeave;
        pitch = targetPitch;
        roll = targetRoll;
        heaveV = pitchV = rollV = 0;
      } else {
        // Springs a little short of critical damping: the hull follows the water with a slight lag and overshoot.
        const spring = (x: number, v: number, target: number, w: number, zeta: number): [number, number] => {
          const a = w * w * (target - x) - 2 * zeta * w * v;
          const nv = v + a * dt;
          return [x + nv * dt, nv];
        };
        [heave, heaveV] = spring(heave, heaveV, targetHeave, 3.4, 0.75);
        [pitch, pitchV] = spring(pitch, pitchV, targetPitch, 3.0, 0.6);
        [roll, rollV] = spring(roll, rollV, targetRoll, 2.6, 0.5);
      }

      group.position.set(s.x, env.waterLevel + heave, s.z);
      group.rotation.set(pitch, s.heading, roll);

      // The lantern hangs plumb while the boat tips under it, and swings on when the boat speeds up or turns.
      const restX = -pitch * 0.9;
      const restZ = -roll * 0.9;
      if (dt <= 0) {
        // A frozen frame still shows a lantern caught mid-swing.
        swingX = restX + Math.sin(time * 2.1) * 0.035 * calm;
        swingZ = restZ + Math.sin(time * 1.7 + 1) * 0.045 * calm + turn * s.speed * 0.12;
        swingXV = swingZV = 0;
      } else {
        const w = 4.2;
        const damp = 0.5;
        swingXV += (w * w * (restX - swingX) - damp * swingXV - accel * 0.9 - pitchV * 2.0) * dt;
        swingZV += (w * w * (restZ - swingZ) - damp * swingZV + turn * s.speed * 1.6 - rollV * 2.0) * dt;
        swingX = clamp(swingX + swingXV * dt, -0.7, 0.7);
        swingZ = clamp(swingZ + swingZV * dt, -0.7, 0.7);
      }
      if (lantern) {
        // The model is turned half a circle, which flips both swing axes.
        lantern.rotation.x = -swingX;
        lantern.rotation.z = -swingZ;
      }
      if (wheel) wheel.rotation.z = s.rudder * 2.4;
      if (bell) {
        const age = time - bellAt;
        const ringing = age >= 0 && age < 6 ? Math.exp(-age * 1.1) * Math.sin(age * 9.5) * 0.5 : 0;
        bell.rotation.z = ringing + roll * 0.6;
        bell.rotation.x = -pitch * 0.6;
      }

      // The glows the ferry owns.
      lit[FERRY_GROUPS.lantern] = Math.min(1.6, env.lanternIntensity) * (0.94 + 0.06 * Math.sin(time * 11) * Math.sin(time * 3.7));
      lit[FERRY_GROUPS.radio] = radio * (0.9 + 0.1 * Math.sin(time * 23));

      group.updateMatrixWorld(true);
      anchors.lantern_light.getWorldPosition(lanternWorld);
      envUniforms.uLanternPos.value.copy(lanternWorld);
    },

    place(p) {
      Object.assign(state, p);
      state.vx = Math.sin(state.heading) * state.speed;
      state.vz = Math.cos(state.heading) * state.speed;
      if (p.rudder === undefined) state.rudder = 0;
      if (p.throttle === undefined) state.throttle = clamp(state.speed / BOAT.maxSpeed, -0.35, 1);
      turn = -state.rudder * BOAT.turnRate * Math.sqrt(Math.max(0, state.speed / BOAT.maxSpeed));
      accel = 0;
      pitchV = rollV = heaveV = swingXV = swingZV = 0;
    },

    jolt(severity, nx, nz) {
      const s = state;
      const k = clamp(severity, 0, 1);
      s.speed *= 1 - 0.45 * k;
      s.throttle = Math.min(s.throttle, 0.55);
      // Rock away from the touch, and shove the hull off a little.
      const fx = Math.sin(s.heading);
      const fz = Math.cos(s.heading);
      const sideways = nx * fz - nz * fx; // + = pushed to port
      const along = nx * fx + nz * fz;
      rollV += sideways * (0.35 + 0.9 * k) * calm;
      pitchV += -along * (0.12 + 0.3 * k) * calm;
      heaveV += 0.25 * k;
      s.vx += nx * (0.5 + 1.2 * k);
      s.vz += nz * (0.5 + 1.2 * k);
      swingZV += sideways * 2.5 * k;
      swingXV += along * 2.5 * k;
    },

    ring(time) {
      bellAt = time;
    },

    anchor: (name) => anchors[name],
    anchorWorld: (name, out) => anchors[name].getWorldPosition(out),

    setCanopy(mode) {
      canopyMode = mode;
      applyVisibility();
    },
    setRoofVisible(visible) {
      roofVisible = visible;
      applyVisibility();
    },
    setRadio(level) {
      radio = clamp(level, 0, 1.5);
    },
    setReducedMotion(on) {
      calm = on ? 0.35 : 1;
    },

    adopt(root) {
      const targets: Mesh[] = [];
      root.traverse((o) => {
        if ((o as Mesh).isMesh) targets.push(o as Mesh);
      });
      for (const mesh of targets) {
        const g = litGeometry(mesh, null);
        const src = mesh.geometry;
        if ((mesh as SkinnedMesh).isSkinnedMesh) {
          g.setAttribute('skinIndex', src.getAttribute('skinIndex'));
          g.setAttribute('skinWeight', src.getAttribute('skinWeight'));
        }
        (mesh.material as Material).dispose();
        mesh.geometry = g;
        mesh.material = material;
        mesh.frustumCulled = false;
      }
    },

    dispose() {
      disposed = true;
      for (const g of owned) g.dispose();
      standIn?.geometry.dispose();
      material.dispose();
      group.removeFromParent();
    },
  };
}
