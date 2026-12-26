/**
 * The people: loading their models and the small acting that makes them
 * alive. Passengers mostly sit, so everything here is procedural, on the
 * bones of the simple rig tools/blender builds:
 *
 *   hips > legs > shins            (both thighs; the left shin)
 *               > leg_r > shin_r   (the right leg, so the legs can step in turn)
 *        > prop                    (the thing on the lap)
 *        > torso > head
 *                > arm_l > fore_l > hand_l
 *                > arm_r > fore_r > hand_r
 *
 * Every joint is identity at rest: `rotation.y` turns, `.x` nods or lifts,
 * `.z` tilts. What plays on them:
 *
 *   breathing, slow shifts of weight, eyes that wander to the water and back,
 *   a longer look at the shore now and then, a hand that tightens on the bag,
 *   the head turning to whoever speaks or to a `# look:` target, a small
 *   gesture while their own line shows, bracing at a bump (hands to the seat,
 *   a glance at the pilot), going still and closed after a rough ride;
 *
 *   the story's `# act:<id>:<action>` cues, from the vocabulary in acts.ts:
 *   bone offsets, hands placed by a two-bone solver (shoulder and elbow) so
 *   an arm can really offer, hold a wheel or lie flat on the wood, and short
 *   walks with a procedural step for the verbs that go somewhere;
 *
 *   a walk whenever the stage moves somebody (boarding, going ashore).
 *
 * Where people are (seats, the jetty, walking aboard) is src/world/stage.ts.
 */
import { Box3, BufferAttribute, BufferGeometry, Group, Matrix4, Mesh, Quaternion, Vector3, type Material, type Object3D, type SkinnedMesh } from 'three';
import { ACTS, BONES, LAP_RULES, resolveAct, type ActDef, type Bone, type Deg3, type Gait, type Grip, type Reach, type Wobble } from './acts';
import type { Boat } from './boat';
import { extrasOf, loadGlb } from './gltf';
import { FAR_JETTY, JETTY_DECK_Y, OLD_JETTY } from './layout';
import { createLitMaterial } from './lit';
import { JETTY_OFFSET } from './town';

export { ACTS, BONES, resolveAct };
export type { ActDef, Bone };

type PoseDef = Partial<Record<Bone, { rot?: Deg3; loc?: Deg3 }>>;

/** The floor is this far under a person's origin in every pose (tools/blender/README.md). */
export const SEAT_H = 0.42;

interface Setup {
  model: string;
  /** Variant nodes to force on or off; the rest take their `default_visible`. */
  variants?: Readonly<Record<string, boolean>>;
  /** A named pose from the file to sit in instead of the rest pose. */
  pose?: string;
}

/**
 * Story ids that are not simply a model of the same name: the doubles from
 * tomorrow are the same model with other variant parts shown.
 */
export const PERSON_SETUP: Readonly<Record<string, Setup>> = {
  halima: { model: 'halima', variants: { var_coat: true } },
  halima2: { model: 'halima', variants: { var_coat: false, var_tired: true } },
  kunle2: { model: 'kunle', variants: { var_mud: true } },
  tari2: { model: 'tari', variants: { cap: true, var_soaked: true }, pose: 'sit_tired' },
  blessing2: { model: 'blessing', variants: { var_belly: false, var_newborn: true } },
  // In the story's tags "wariso" is the man from tomorrow; "wariso_tonight" is the one on the balcony.
  wariso: { model: 'wariso', variants: { var_soaked: true, shoe_l: false } },
  wariso_tonight: { model: 'wariso' },
};

export const PERSON_MODELS: readonly string[] = [
  'blessing', 'boma', 'captain_preye', 'dauda', 'ebi', 'ese', 'felix', 'girl', 'halima', 'ifeoma',
  'kunle', 'nengi', 'risi', 'sunny', 'tari', 'tonye', 'wariso', 'zainab',
];

export function hasModel(id: string): boolean {
  return PERSON_MODELS.includes(PERSON_SETUP[id]?.model ?? id);
}

/**
 * Each one's own way of being still, by model. `still`: how much less they
 * fidget (the child from tomorrow hardly moves). `carries`: both hands are on
 * a thing, so they tighten on it now and then and the arms do not swing in a
 * walk. `swing`: legs that do not reach the floor. `shore`: how often they
 * look back at the land (1 = the usual).
 */
interface Trait {
  still?: number;
  carries?: boolean;
  swing?: number;
  shore?: number;
  tap?: boolean;
}
const TRAITS: Readonly<Record<string, Trait>> = {
  risi: { carries: true, shore: 1.2 },
  dauda: { carries: true, shore: 0.6 },
  girl: { still: 0.45, swing: 0.25, shore: 0.5 },
  nengi: { swing: 1, shore: 1.3 },
  kunle: { carries: true, still: 0.7, shore: 0.4 },
  ifeoma: { carries: true, shore: 2.4 },
  ese: { carries: true, still: 0.7 },
  boma: { shore: 0.8 },
  halima: { carries: true, still: 0.6, shore: 0.5 },
  sunny: { tap: true, shore: 1.2 },
  wariso: { still: 0.8, shore: 1.6 },
  blessing: { still: 0.8 },
  ebi: { carries: true, still: 0.7 },
  zainab: { carries: true, tap: true },
  felix: { carries: true, still: 0.8 },
  tonye: { tap: true, shore: 1.4 },
  tari: { still: 0.8, shore: 0 },
};

// ------------------------------------------------------------------ a person

const D2R = Math.PI / 180;
const ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const smooth = (t: number): number => t * t * (3 - 2 * t);
const JX = OLD_JETTY.x - JETTY_OFFSET;
const MID_Z = (OLD_JETTY.z + FAR_JETTY.z) / 2;

const GAIT: Readonly<Record<Gait, { speed: number; swing: number; knee: number; bob: number; lean: number; arms: number }>> = {
  walk: { speed: 1.25, swing: 0.42, knee: 0.75, bob: 0.022, lean: 0.05, arms: 0.36 },
  slow: { speed: 0.78, swing: 0.3, knee: 0.5, bob: 0.014, lean: 0.03, arms: 0.2 },
  run: { speed: 3.3, swing: 0.72, knee: 1.25, bob: 0.05, lean: 0.24, arms: 0.8 },
  wade: { speed: 0.7, swing: 0.5, knee: 1.1, bob: 0.03, lean: 0.12, arms: 0.1 },
  hop: { speed: 1.05, swing: 0.2, knee: 0.4, bob: 0.085, lean: 0.08, arms: 0.3 },
};

interface Running {
  def: ActDef;
  name: string;
  t: number;
  /** Seconds, when a walk decides it rather than the gesture. */
  dur: number;
}

interface Walking {
  kind: NonNullable<ActDef['move']>['kind'];
  gait: Gait;
  /** World points, relative to where the person's root is. */
  path: Vector3[];
  /** Length up to each point. */
  at: number[];
  length: number;
  /** Metres walked. */
  s: number;
  /** Seconds before the first step (getting up). */
  wait: number;
  vanish: boolean;
}

interface Arm {
  side: 1 | -1;
  upper: Object3D;
  fore: Object3D;
  hand: Object3D;
  /** Rest: shoulder in the torso's frame, elbow from the shoulder, wrist from the elbow. */
  shoulder: Vector3;
  e: Vector3;
  w: Vector3;
  lu: number;
  lf: number;
  /** Rest directions of the fingers and the palm, in the hand's frame. */
  fingers: Vector3;
  palm: Vector3;
  /** Smoothed weight of the solver and of the grip. */
  k: number;
  g: number;
  target: Vector3;
  gf: Vector3;
  gp: Vector3;
}

export type PointFn = (out: Vector3) => boolean;

const v1 = new Vector3();
const v2 = new Vector3();
const v3 = new Vector3();
const v4 = new Vector3();
const v5 = new Vector3();
const q1 = new Quaternion();
const q2 = new Quaternion();
const q3 = new Quaternion();
const m1 = new Matrix4();
const m2 = new Matrix4();
const ONE = new Vector3(1, 1, 1);

/** The lit material with the people's own light (lit.ts PERSON). One for everybody. */
let personMaterial: Material | null = null;
function materialForPeople(): Material {
  personMaterial ??= createLitMaterial({ name: 'lit-person', person: true, doubleSided: true });
  return personMaterial;
}

export class Person {
  readonly root = new Group();
  /** 0 sitting .. 1 standing; eased toward `stanceTarget`. */
  stance = 0;
  stanceTarget = 0;
  /** 1 while this person's line is on screen. */
  speaking = false;
  /** 0..1, set by a bump, dies away. */
  brace = 0;
  /** 0..1: closed and still after a rough ride. */
  closed = 0;
  closedTarget = 0;
  /** Extra forward lean of both arms, degrees (kept for the stage; the wheel itself is found by the solver). */
  reach = 0;
  /** -1..1: the wheel, for the pilot's arms. */
  wheel = 0;
  /** Out of the picture (walked off up the road). */
  gone = false;
  held: Object3D | null = null;
  heldName = '';
  /** The ferry's wheel, if this person may stand at it. */
  wheelNode: Object3D | null = null;
  /** Set by the stage: resolves a look target name to a place in the world. */
  resolve: (name: string, out: Vector3) => boolean = () => false;
  /** Set by the stage: put a thing in the hand, or take it away (null). */
  onProp: (person: Person, name: string | null) => void = () => {};

  private readonly bones: Partial<Record<Bone, Object3D>> = {};
  private readonly eye: Object3D | null;
  private readonly floor: Object3D | null;
  private readonly stand: PoseDef;
  private readonly sit: PoseDef;
  private readonly hipsRest = new Vector3();
  private readonly seed: number;
  private readonly trait: Trait;
  private readonly arms: Arm[] = [];
  private readonly mid = new Vector3();
  private armLen = 0.5;
  /** Body size against a grown person's. */
  private size = 1;
  private act: Running | null = null;
  private walk: Walking | null = null;
  private readonly offset = new Vector3();
  private faceYaw = 0;
  private walkedOff = false;
  private lookName: string | null = null;
  private lookUntil = 0;
  private glance: string | null = null;
  private glanceUntil = 0;
  private lastOther: string | null = null;
  private nextWander = 0;
  private wanderYaw = 0;
  private wanderPitch = 0;
  private nextShore = 0;
  private nextGrip = 0;
  private gripUntil = 0;
  private headYaw = 0;
  private headPitch = 0;
  private speak = 0;
  private shift = 0;
  private shiftTarget = 0;
  private nextShift = 0;
  private clock = 0;
  private jolt = 0;
  private joltT = 0;
  private actStance = -1;
  private gait = 0;
  private gaitKind: Gait = 'walk';
  private phase = 0;
  private readonly lastRoot = new Vector3();
  private lastParent: Object3D | null = null;
  private hadRoot = false;
  private lap = 1;
  private lapTarget = 1;
  private wheelJerk = 0;
  private readonly bodyQ = new Quaternion();
  private carried: Mesh | null = null;
  /**
   * Metres beside the way the stage walks them: two people sent up the same path at the
   * same moment go side by side, not one inside the other. People sets it and takes it back.
   */
  abreast = 0;
  private readonly aside = new Vector3();

  constructor(
    readonly id: string,
    readonly model: Object3D,
    setup: Setup | undefined,
  ) {
    this.root.name = `person:${id}`;
    this.root.add(model);
    for (const b of BONES) {
      const o = model.getObjectByName(b);
      if (o) this.bones[b] = o;
    }
    this.eye = model.getObjectByName('eye_point') ?? null;
    this.floor = model.getObjectByName('floor_point') ?? null;
    this.hipsRest.copy(this.bones.hips?.position ?? new Vector3());
    let poses: Record<string, PoseDef> = {};
    let variants: Record<string, boolean> = {};
    let hands: Record<string, { fingers?: number[]; palm?: number[] }> = {};
    model.traverse((o) => {
      const x = extrasOf(o);
      const read = <T>(key: string, into: (v: T) => void): void => {
        if (typeof x[key] !== 'string') return;
        try {
          into(JSON.parse(x[key] as string) as T);
        } catch {
          /* a file without it still sits */
        }
      };
      read<Record<string, PoseDef>>('poses', (v) => (poses = v));
      read<Record<string, boolean>>('variants', (v) => (variants = v));
      read<typeof hands>('hands', (v) => (hands = v));
      if (typeof x['scale'] === 'number') this.size = x['scale'];
    });
    this.stand = poses['stand'] ?? {};
    this.sit = (setup?.pose ? poses[setup.pose] : undefined) ?? {};
    // Variant parts all export visible: put each the way this person wears it.
    model.traverse((o) => {
      const x = extrasOf(o);
      const listed = Object.prototype.hasOwnProperty.call(variants, o.name);
      if (x['variant'] === true || listed) {
        const forced = setup?.variants?.[o.name];
        o.visible = forced ?? (typeof x['default_visible'] === 'boolean' ? x['default_visible'] : (variants[o.name] ?? true));
      }
    });
    // The arms, for the solver (files from before the elbows have none: those people gesture from the shoulder).
    for (const side of [1, -1] as const) {
      const s = side > 0 ? 'l' : 'r';
      const upper = this.bones[`arm_${s}`];
      const fore = this.bones[`fore_${s}`];
      const hand = this.bones[`hand_${s}`];
      if (!upper || !fore || !hand || fore.parent !== upper || hand.parent !== fore) continue;
      const h = hands[s];
      const e = fore.position.clone();
      const w = hand.position.clone();
      const fingers = h?.fingers ? new Vector3().fromArray(h.fingers).normalize() : w.clone().normalize();
      const palm = h?.palm ? new Vector3().fromArray(h.palm).normalize() : new Vector3(0, -1, 0);
      this.arms.push({
        side, upper, fore, hand, shoulder: upper.position.clone(), e, w, lu: e.length(), lf: w.length(), fingers, palm,
        k: 0, g: 0, target: new Vector3(), gf: new Vector3(0, 0, 1), gp: new Vector3(0, -1, 0),
      });
    }
    if (this.arms.length === 2) {
      const [a, b] = this.arms as [Arm, Arm];
      this.mid.copy(a.shoulder).add(b.shoulder).multiplyScalar(0.5);
      this.armLen = (a.lu + a.lf + b.lu + b.lf) / 2;
    }
    this.trait = TRAITS[setup?.model ?? id] ?? {};
    let h = 7;
    for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 9973;
    this.seed = h / 9973;
    this.clock = this.seed * 40;
    this.nextWander = this.clock + 2 + this.seed * 5;
    this.nextShift = this.clock + 4 + this.seed * 7;
    this.nextShore = this.clock + 7 + this.seed * 16;
    this.nextGrip = this.clock + 5 + this.seed * 9;
  }

  /** Where the eyes are, in the world. */
  eyeWorld(out: Vector3): Vector3 {
    if (this.eye) return this.eye.getWorldPosition(out);
    return this.root.getWorldPosition(out).setY(out.y + 0.6);
  }
  bootsWorld(out: Vector3): Vector3 {
    if (this.floor) return this.floor.getWorldPosition(out);
    return this.root.getWorldPosition(out).setY(out.y - SEAT_H);
  }
  handsWorld(out: Vector3): Vector3 {
    const hand = this.bones.hand_r;
    return hand ? hand.getWorldPosition(out) : this.eyeWorld(out);
  }
  bone(name: Bone): Object3D | null {
    return this.bones[name] ?? null;
  }
  /** The gesture in progress, if any (for tools). */
  get acting(): string | null {
    return this.act?.name ?? null;
  }
  /** True while a gesture is walking the person somewhere. */
  get walking(): boolean {
    return this.walk !== null;
  }

  /** `# look:<me>:<target>`: keep looking there for a while. */
  lookAt(name: string | null, seconds = 6): void {
    this.lookName = name;
    this.lookUntil = this.clock + seconds;
    if (name && hasModel(name.split('.')[0] ?? '')) this.lastOther = name.split('.')[0] ?? null;
  }
  /** A quick look that does not replace what the story asked for (at whoever speaks, at the pilot after a bump). */
  glanceAt(name: string, seconds = 1.6): void {
    this.glance = name;
    this.glanceUntil = this.clock + seconds;
    if (hasModel(name)) this.lastOther = name;
  }

  /** Show or put away the thing on this person's lap (a part of their own model). */
  setLap(shown: boolean, now = false): void {
    this.lapTarget = shown ? 1 : 0;
    if (now) this.lap = this.lapTarget;
  }

  /**
   * A copy of the thing on this person's lap as a mesh of its own, in the frame of the `prop` bone:
   * the part of the body's mesh that hangs on that bone. null when there is nothing there.
   */
  lapThing(): Mesh | null {
    const bone = this.bones.prop;
    if (!bone) return null;
    let out: Mesh | null = null;
    this.model.traverse((o) => {
      const body = o as SkinnedMesh;
      if (out || !body.isSkinnedMesh || !body.visible) return;
      const bi = body.skeleton.bones.indexOf(bone as SkinnedMesh['skeleton']['bones'][number]);
      const src = body.geometry;
      const si = src.getAttribute('skinIndex');
      const sw = src.getAttribute('skinWeight');
      const inverse = body.skeleton.boneInverses[bi];
      if (bi < 0 || !si || !sw || !inverse) return;
      const on = (v: number): boolean => {
        for (let c = 0; c < 4; c++) if (si.getComponent(v, c) === bi && sw.getComponent(v, c) > 0.5) return true;
        return false;
      };
      const index = src.getIndex();
      const count = index ? index.count : si.count;
      const at = new Map<number, number>();
      const tris: number[] = [];
      for (let i = 0; i + 2 < count; i += 3) {
        const a = index ? index.getX(i) : i;
        const b = index ? index.getX(i + 1) : i + 1;
        const c = index ? index.getX(i + 2) : i + 2;
        if (!on(a) || !on(b) || !on(c)) continue;
        for (const v of [a, b, c]) {
          if (!at.has(v)) at.set(v, at.size);
          tris.push(at.get(v) as number);
        }
      }
      if (tris.length === 0) return;
      const g = new BufferGeometry();
      for (const [name, attr] of Object.entries(src.attributes)) {
        if (name === 'skinIndex' || name === 'skinWeight') continue;
        const size = attr.itemSize;
        const arr = new Float32Array(at.size * size);
        for (const [from, to] of at) for (let c = 0; c < size; c++) arr[to * size + c] = attr.getComponent(from, c);
        g.setAttribute(name, new BufferAttribute(arr, size));
      }
      g.setIndex(tris);
      const toBone = new Matrix4().multiplyMatrices(inverse, body.bindMatrix);
      g.applyMatrix4(toBone);
      out = new Mesh(g, materialForPeople());
      out.name = `${this.id}:lap`;
      out.frustumCulled = false;
    });
    return out;
  }

  /**
   * Carry a thing in front of the body, where the lap is (null: put it away). The stage and People
   * decide what happens to the person's own thing meanwhile.
   */
  carry(thing: Mesh | null): void {
    if (this.carried) {
      this.carried.removeFromParent();
      this.carried.geometry.dispose();
      this.carried = null;
    }
    const lap = this.bones.prop;
    const body = lap?.parent;
    if (!thing || !lap || !body) return;
    // Clear of the belly, its middle a little under the hands.
    const box = new Box3().setFromBufferAttribute(thing.geometry.getAttribute('position') as BufferAttribute);
    thing.position.copy(lap.position);
    thing.position.x -= (box.min.x + box.max.x) / 2;
    thing.position.y -= (box.min.y + box.max.y) / 2 + 0.03 * this.size;
    thing.position.z += -box.min.z - 0.13 * this.size;
    body.add(thing);
    this.carried = thing;
  }
  get carrying(): boolean {
    return this.carried !== null;
  }

  private nameOf(look: string): string {
    if (look === 'listener') return this.lastOther && this.lastOther !== this.id ? this.lastOther : this.id === 'tari' ? 'seats' : 'tari';
    return look;
  }

  /** Start a gesture. Returns false when the action has no gesture of its own (the generic one plays). */
  play(action: string): boolean {
    const found = resolveAct(action);
    const def = found.def;
    const before = this.act;
    if (before?.def.prop && before.def.prop !== 'none' && before.def.hold && def.prop === undefined) this.onProp(this, null);
    if (this.walkedOff) this.comeBack();
    this.act = { def, name: action, t: 0, dur: def.dur };
    if (def.prop && def.prop !== 'none') this.onProp(this, def.prop);
    if (def.look) this.lookAt(this.nameOf(def.look), Math.min(def.dur, 8));
    if (def.lap !== undefined) this.setLap(def.lap);
    if (def.stance !== undefined && def.stay) this.stanceTarget = def.stance;
    if (def.move) this.startWalk(def);
    return found.via !== 'generic';
  }
  stopAct(): void {
    if (this.act?.def.prop) this.onProp(this, null);
    this.act = null;
    this.walk = null;
    this.comeBack();
  }

  /** Back where the stage put them, in the picture. */
  private comeBack(): void {
    if (this.abreast === 0) this.aside.set(0, 0, 0);
    if (!this.walkedOff && this.offset.lengthSq() === 0 && this.faceYaw === 0) return;
    this.walkedOff = false;
    this.walk = null;
    this.offset.set(0, 0, 0);
    this.faceYaw = 0;
    this.model.visible = true;
    this.model.position.set(0, 0, 0);
    this.model.rotation.set(0, 0, 0);
  }

  bump(severity: number): void {
    this.brace = Math.max(this.brace, clamp(0.35 + severity * 1.2, 0, 1));
    this.jolt = clamp(0.4 + severity * 1.4, 0, 1);
    this.joltT = 0;
    this.glanceAt('tari', 1.4 + severity * 2);
  }

  // ------------------------------------------------------------ walking

  private aboard(): boolean {
    const p = this.root.parent;
    return p !== null && p.parent !== null;
  }
  private atWheel(): boolean {
    return this.root.parent?.name === 'pilot' && this.stance > 0.6 && this.wheelNode !== null;
  }

  private startWalk(def: ActDef): void {
    const mv = def.move;
    if (!mv || !this.root.parent) return;
    this.root.updateWorldMatrix(true, false);
    // Everything below is measured from the root, in world directions; `o` is where the body is now.
    const root = this.root.getWorldPosition(v1).clone();
    const o = this.offset.clone();
    const hx = root.x + o.x;
    const hz = root.z + o.z;
    const land = hz > MID_Z ? 1 : -1; // the way to dry land along the pier
    const deckY = JETTY_DECK_Y + SEAT_H - root.y;
    const aboard = this.aboard() && o.lengthSq() < 0.04;
    const onPier = Math.abs(hx - (JX + 0.3)) < 2.6;
    const gunwale = new Vector3(JX + 1.5 - root.x, deckY + 0.02, o.z);
    const upPier = (dist: number): Vector3 => (onPier || aboard ? new Vector3(JX + 0.3 - root.x, deckY, hz + land * dist - root.z) : new Vector3(o.x - 0.3 * dist, o.y, o.z + land * dist));
    // Which way the person faces now, on the ground.
    this.root.getWorldQuaternion(q1);
    const fwd = new Vector3(Math.sin(this.faceYaw), 0, Math.cos(this.faceYaw)).applyQuaternion(q1).setY(0).normalize();
    const left = new Vector3(fwd.z, 0, -fwd.x);
    const path: Vector3[] = [o];
    let vanish = false;
    switch (mv.kind) {
      case 'away':
        if (aboard) path.push(gunwale);
        path.push(upPier(mv.dist));
        vanish = true;
        break;
      case 'in':
        // Arrive where they are from up the pier (or the bank).
        path.unshift(upPier(mv.dist));
        if (aboard) path.splice(1, 0, gunwale);
        break;
      case 'forth':
        path.push(o.clone().addScaledVector(fwd, mv.dist));
        break;
      case 'pace':
        for (let i = 0; i < 2; i++) path.push(o.clone().addScaledVector(fwd, mv.dist), o.clone());
        break;
      case 'side':
        path.push(o.clone().addScaledVector(left, mv.dist * (this.seed > 0.5 ? 1 : -1)));
        break;
      case 'hop': {
        const out = aboard ? new Vector3(gunwale.x, 0, 0).normalize() : left;
        path.push(o.clone().addScaledVector(out, mv.dist).setY(o.y + (aboard ? 0.22 : 0)), o.clone());
        break;
      }
    }
    const at = [0];
    for (let i = 1; i < path.length; i++) at.push((at[i - 1] as number) + (path[i] as Vector3).distanceTo(path[i - 1] as Vector3));
    const length = at[at.length - 1] as number;
    const wait = this.stance < 0.5 && mv.kind !== 'side' ? 0.55 : 0.1;
    this.walk = { kind: mv.kind, gait: mv.gait, path, at, length, s: 0, wait, vanish };
    this.offset.copy(path[0] as Vector3);
    this.model.visible = true;
    if (this.act) this.act.dur = Math.max(1, wait + length / GAIT[mv.gait].speed + 0.4);
  }

  /** Move the body along its own short path; returns metres walked this frame. */
  private stepWalk(dt: number): number {
    const w = this.walk;
    if (!w) return 0;
    if (w.wait > 0) {
      w.wait -= dt;
      this.place(w, 0);
      return 0;
    }
    const g = GAIT[w.gait];
    // Ease off the mark and into the stop.
    const edge = Math.min(1, (w.s + 0.12) / 0.5, (w.length - w.s + 0.1) / 0.45);
    const step = g.speed * Math.max(0.25, edge) * dt;
    w.s = Math.min(w.length, w.s + step);
    this.place(w, dt);
    if (w.s >= w.length) {
      this.walk = null;
      if (w.vanish) {
        this.model.visible = false;
        this.walkedOff = true;
      } else if (w.kind !== 'forth' && w.kind !== 'side') this.faceYaw = 0;
    }
    return step;
  }

  private place(w: Walking, dt: number): void {
    let i = 1;
    while (i < w.path.length - 1 && w.s > (w.at[i] as number)) i++;
    const a = w.path[i - 1] as Vector3;
    const b = w.path[i] as Vector3;
    const span = Math.max(1e-4, (w.at[i] as number) - (w.at[i - 1] as number));
    const k = clamp((w.s - (w.at[i - 1] as number)) / span, 0, 1);
    this.offset.lerpVectors(a, b, k);
    // A step up over the gunwale reads as a step, not a ramp.
    if (Math.abs(b.y - a.y) > 0.05) this.offset.y = a.y + (b.y - a.y) * smooth(clamp(k * 1.6, 0, 1)) + Math.sin(k * Math.PI) * 0.12;
    if (dt > 0 && w.kind !== 'side') {
      // Face the way of travel, in the root's own frame.
      this.root.getWorldQuaternion(q1).invert();
      const d = v5.subVectors(b, a).setY(0);
      if (d.lengthSq() > 1e-4) {
        d.normalize().applyQuaternion(q1);
        const yaw = Math.atan2(d.x, d.z);
        const turn = Math.atan2(Math.sin(yaw - this.faceYaw), Math.cos(yaw - this.faceYaw));
        this.faceYaw += turn * ease(7, dt);
      }
    }
  }

  // ------------------------------------------------------------ the arms

  /** A reach, as a point in the torso's frame. False if it names a place nobody knows. */
  private reachPoint(arm: Arm, r: Reach, out: Vector3): boolean {
    if (Array.isArray(r)) {
      const [x, y, z] = r as unknown as Deg3;
      out.set(this.mid.x + arm.side * x * this.armLen, this.mid.y + y * this.armLen, this.mid.z + z * this.armLen);
      return true;
    }
    const spec = r as { to: string; dy?: number; far?: number };
    const name = spec.to === 'look' ? (this.lookName ?? 'ahead') : this.nameOf(spec.to);
    const torso = this.bones.torso;
    if (!torso || !this.resolve(name, out)) return false;
    out.y += spec.dy ?? 0;
    torso.worldToLocal(out);
    // As far toward it as the arm goes.
    const d = v5.subVectors(out, arm.shoulder);
    const far = (spec.far ?? 1) * (arm.lu + arm.lf);
    if (d.length() > far) out.copy(arm.shoulder).addScaledVector(d.normalize(), far);
    return true;
  }

  /** Put the wrist on `arm.target` (torso frame) through shoulder and elbow, as far as `arm.k` says. */
  private solve(arm: Arm): void {
    if (arm.k < 0.002) return;
    const t = v1.subVectors(arm.target, arm.shoulder);
    const reach = t.length();
    const d = clamp(reach, Math.abs(arm.lu - arm.lf) + 0.02, (arm.lu + arm.lf) * 0.985);
    const tn = t.multiplyScalar(1 / Math.max(reach, 1e-5));
    const a = (arm.lu * arm.lu - arm.lf * arm.lf + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(arm.lu * arm.lu - a * a, 0));
    // Elbows go down, out and a little back. For a hand above the shoulder they come forward and stay low:
    // an upper arm lifted out sideways past the shoulder shows the open top of its sleeve.
    const up = clamp(tn.y, 0, 1);
    const pole = v2.set(arm.side * (0.55 - 0.3 * up), -1, -0.35 + 0.7 * up);
    pole.addScaledVector(tn, -pole.dot(tn));
    if (pole.lengthSq() < 1e-6) pole.set(arm.side, 0, 0);
    pole.normalize();
    const elbow = v3.copy(tn).multiplyScalar(a).addScaledVector(pole, h);
    const u = v4.copy(elbow).normalize();
    const f = v5.copy(tn).multiplyScalar(d).sub(elbow).normalize();
    q1.setFromUnitVectors(v2.copy(arm.e).normalize(), u);
    f.applyQuaternion(q2.copy(q1).invert());
    q2.setFromUnitVectors(v2.copy(arm.w).normalize(), f);
    arm.upper.quaternion.slerp(q1, arm.k);
    arm.fore.quaternion.slerp(q2, arm.k);
  }

  /** Turn the hand so its fingers and palm face `gf` and `gp` (world), as far as `arm.g` says. */
  private aim(arm: Arm): void {
    if (arm.g < 0.002) return;
    const f = v1.copy(arm.gf).normalize();
    const p = v2.copy(arm.gp).addScaledVector(f, -arm.gp.dot(f));
    if (p.lengthSq() < 1e-6) return;
    p.normalize();
    m1.makeBasis(f, p, v3.crossVectors(f, p));
    const f0 = v3.copy(arm.fingers);
    const p0 = v4.copy(arm.palm).addScaledVector(f0, -arm.palm.dot(f0)).normalize();
    m2.makeBasis(f0, p0, v5.crossVectors(f0, p0)).transpose();
    q1.setFromRotationMatrix(m1.multiply(m2));
    arm.fore.updateWorldMatrix(true, false);
    arm.fore.getWorldQuaternion(q2).invert();
    arm.hand.quaternion.slerp(q2.multiply(q1), arm.g);
  }

  /** Where the pilot's wrists go: on the rim, a little below ten and two, following the wheel a short way. */
  private wheelPoint(arm: Arm, out: Vector3): boolean {
    const wheel = this.wheelNode;
    const torso = this.bones.torso;
    const hub = wheel?.parent;
    if (!wheel || !hub || !torso) return false;
    hub.updateWorldMatrix(true, false);
    hub.getWorldQuaternion(q3);
    const x = v3.set(1, 0, 0).applyQuaternion(q3);
    const y = v4.set(0, 1, 0).applyQuaternion(q3);
    const axle = v5.set(0, 0, 1).applyQuaternion(q3);
    this.model.getWorldQuaternion(q1);
    const leftW = v2.set(1, 0, 0).applyQuaternion(q1);
    const sx = (leftW.dot(x) >= 0 ? 1 : -1) * arm.side;
    const turn = clamp(-wheel.rotation.z * 0.3, -0.42, 0.42) + this.wheelJerk;
    const ang = sx * 1.08 + turn;
    const R = 0.215;
    wheel.getWorldPosition(out);
    out.addScaledVector(x, Math.sin(ang) * R).addScaledVector(y, Math.cos(ang) * R);
    // The fist closes round the rim from the pilot's side: fingers up and in, palm to the wheel.
    arm.gf.copy(y).multiplyScalar(0.85).addScaledVector(x, -sx * 0.55).addScaledVector(axle, -0.35);
    arm.gp.copy(axle).multiplyScalar(-1).addScaledVector(y, -0.25);
    out.addScaledVector(arm.gf.normalize(), -0.055 * this.size).addScaledVector(axle, 0.035);
    torso.worldToLocal(out);
    return true;
  }

  // ------------------------------------------------------------ every frame

  update(dt: number, calm: boolean): void {
    this.clock += dt;
    const t = this.clock;
    const tr = this.trait;
    const k = (calm ? 0.3 : 1) * (tr.still ?? 1);

    // Put somewhere new by the stage: whatever walk of our own was left over is forgotten.
    const parent = this.root.parent;
    this.root.getWorldPosition(v1);
    let moved = 0;
    if (this.hadRoot && parent === this.lastParent) moved = Math.hypot(v1.x - this.lastRoot.x, v1.z - this.lastRoot.z);
    const top = parent !== null && parent.parent === null; // standing in the world, not riding the boat
    if (parent !== this.lastParent || (this.walkedOff && !this.gone && this.speaking)) {
      this.comeBack();
      this.walkedOff = false;
    }
    if (top && moved > 1.2) {
      this.comeBack();
      moved = 0;
    }
    if (dt > 0 && (this.abreast !== 0 || this.aside.lengthSq() > 0)) {
      // Beside the path, on the side where the middle of the pier is; it eases in over the first steps.
      if (top && moved > 1e-4 && this.abreast !== 0) {
        v2.set(v1.z - this.lastRoot.z, 0, this.lastRoot.x - v1.x).multiplyScalar(this.abreast / moved);
        if (Math.abs(v1.x + v2.x - JX - 0.2) > Math.abs(v1.x - v2.x - JX - 0.2)) v2.negate();
        this.aside.lerp(v2, ease(2.5, dt));
      } else if (this.abreast === 0) this.aside.multiplyScalar(Math.exp(-dt * 4));
      if (this.abreast === 0 && this.aside.lengthSq() < 1e-6) this.aside.set(0, 0, 0);
    }
    this.lastParent = parent;
    this.lastRoot.copy(v1);
    this.hadRoot = true;

    // --- the gesture in progress
    let w = 0;
    let idle = 1;
    const a = this.act;
    this.actStance = -1;
    let jerk = 0;
    if (a) {
      a.t += dt;
      const d = a.def;
      const inT = Math.min(0.45, a.dur * 0.3);
      const outT = d.hold ? 0.6 : Math.min(0.7, a.dur * 0.35);
      w = smooth(clamp(a.t / inT, 0, 1)) * smooth(clamp((a.dur - a.t) / outT, 0, 1));
      idle = 1 - w * (1 - (d.idle ?? 0.6));
      if (d.stance !== undefined && !d.stay) this.actStance = d.stance;
      jerk = (d.wheel ?? 0) * w;
      if (a.t >= a.dur) {
        if (d.prop) this.onProp(this, null);
        this.act = null;
      }
    }
    idle *= 1 - 0.75 * this.closed;
    const idleK = idle * k;

    if (dt > 0) {
      const want = this.actStance >= 0 ? this.stanceTarget + (this.actStance - this.stanceTarget) * w : this.stanceTarget;
      this.stance += (want - this.stance) * ease(5, dt);
      this.brace *= Math.exp(-dt / 1.1);
      this.jolt *= Math.exp(-dt / 0.55);
      this.joltT += dt;
      this.closed += (this.closedTarget - this.closed) * ease(0.5, dt);
      this.speak += ((this.speaking ? 1 : 0) - this.speak) * ease(6, dt);
      this.lap += (this.lapTarget - this.lap) * ease(7, dt);
      this.wheelJerk = jerk * (Math.sin(t * 5.3) * 0.34 + Math.sin(t * 8.9 + 1) * 0.2);
    }
    const st = smooth(clamp(this.stance, 0, 1));

    // --- walking: our own short path, or the stage carrying the root along
    let stepped = this.stepWalk(dt);
    if (this.walk) this.gaitKind = this.walk.gait;
    else if (stepped === 0 && top && moved > 0 && dt > 0) {
      stepped = moved;
      this.gaitKind = moved / dt > 2.2 ? 'run' : 'walk';
    }
    const speed = dt > 0 ? stepped / dt : 0;
    const gd = GAIT[this.gaitKind];
    if (dt > 0) {
      this.gait += (clamp(speed / (gd.speed * 0.6), 0, 1) - this.gait) * ease(9, dt);
      const stride = (0.5 + 0.2 * Math.min(speed, 3.4)) * this.size * (this.gaitKind === 'hop' ? 0.7 : 1);
      this.phase += (Math.min(stepped, 4 * dt) * Math.PI) / stride;
    } else this.gait = 0;
    const g = this.gait * st * (calm ? 0.75 : 1);
    const sw = Math.sin(this.phase);
    const cw = Math.cos(this.phase);
    if (this.offset.lengthSq() > 0 || this.faceYaw !== 0 || this.aside.lengthSq() > 0) {
      if (!this.walk && top && moved > 1e-4 && dt > 0) {
        // The stage is taking them somewhere: let our own offset go.
        this.offset.multiplyScalar(Math.exp(-dt * 6));
        this.faceYaw *= Math.exp(-dt * 6);
        if (this.offset.lengthSq() < 1e-6) this.offset.set(0, 0, 0);
      }
      this.root.updateWorldMatrix(true, false);
      this.root.getWorldQuaternion(q1).invert();
      this.model.position.copy(this.offset).add(this.aside).applyQuaternion(q1);
      this.model.rotation.set(0, this.faceYaw, 0);
    }

    // --- weight shifts, wandering eyes, a look at the shore, a tighter hold
    if (t > this.nextShift) {
      this.shiftTarget = Math.sin(t * 12.9898 + this.seed * 78);
      this.nextShift = t + 6 + ((this.seed * 13 + t) % 7);
    }
    this.shift += (this.shiftTarget - this.shift) * ease(0.9, dt);
    if (t > this.nextWander) {
      const r = Math.sin(t * 43.7 + this.seed * 311) * 0.5 + 0.5;
      const away = r > 0.45;
      this.wanderYaw = away ? (Math.sin(t * 7.1 + this.seed * 5) > 0 ? 1 : -1) * (0.3 + r * 0.45) : 0;
      this.wanderPitch = away ? (r - 0.6) * 0.25 : 0;
      this.nextWander = t + (away ? 1.6 + r * 2.4 : 3 + r * 5);
    }
    const seated = this.aboard() && st < 0.3;
    if (t > this.nextShore) {
      const often = tr.shore ?? 1;
      const r = Math.sin(t * 91.3 + this.seed * 57) * 0.5 + 0.5;
      if (seated && often > 0 && !a && !this.speaking && t > this.lookUntil && this.closed < 0.4) {
        // Home, mostly; sometimes where they are going, or just the water.
        this.root.getWorldPosition(v2);
        const home = v2.z > MID_Z ? 'far_shore' : 'town';
        this.glanceAt(r < 0.62 ? home : r < 0.8 ? (home === 'town' ? 'far_shore' : 'town') : 'water', (calm ? 4.5 : 2.6) + r * 2.2);
      }
      this.nextShore = t + (11 + r * 16) / Math.max(0.3, often);
    }
    if (t > this.nextGrip) {
      if (tr.carries && seated && !a) this.gripUntil = t + 1.5 + this.seed;
      this.nextGrip = t + 9 + ((this.seed * 29 + t) % 11);
    }
    const hold = tr.carries ? smooth(clamp(Math.min(t - (this.gripUntil - 1.5 - this.seed), this.gripUntil - t) / 0.5, 0, 1)) * idleK + this.brace * 0.8 : 0;

    // --- where the head wants to turn
    let yaw = this.wanderYaw * idleK;
    let pitch = this.wanderPitch * idleK + 0.2 * this.closed;
    let rate = 2.2;
    const glancing = t < this.glanceUntil && this.glance !== null;
    const target = glancing ? this.glance : t < this.lookUntil && this.lookName ? this.lookName : null;
    if (target && this.resolve(target, v1)) {
      this.eyeWorld(v2);
      // In the frame the head turns in: the person's own, as they sit or stand.
      this.model.updateWorldMatrix(true, false);
      const lt = this.model.worldToLocal(v1);
      const le = this.model.worldToLocal(v2);
      const dx = lt.x - le.x;
      const dy = lt.y - le.y;
      const dz = lt.z - le.z;
      // Reduced motion: no looking right over the shoulder (that swings the whole upper body round).
      const far = calm ? 1 : 1.35;
      yaw = clamp(Math.atan2(dx, dz), -far, far);
      pitch = clamp(-Math.atan2(dy, Math.hypot(dx, dz)), -0.5, 0.7);
      rate = glancing ? (calm ? 2.4 : this.jolt > 0.1 ? 7 : 4) : 3.4;
    }
    if (dt > 0) {
      this.headYaw += (yaw - this.headYaw) * ease(rate, dt);
      this.headPitch += (pitch - this.headPitch) * ease(rate, dt);
    } else {
      this.headYaw = yaw;
      this.headPitch = pitch;
    }
    // A far turn takes the shoulders with it.
    const twist = this.headYaw * (0.18 + 0.2 * smooth(clamp((Math.abs(this.headYaw) - 0.5) / 0.7, 0, 1))) * (calm ? 0.6 : 1);

    // --- put it all on the bones
    const breath = Math.sin(t * 1.25 + this.seed * 6) * idleK;
    const talk = this.speak * (calm ? 0.4 : 1);
    const talkBeat = Math.sin(t * 6.2 + this.seed * 9) * Math.sin(t * 1.7 + 1);
    const jolt = this.jolt * Math.cos(this.joltT * 13) * (calm ? 0.4 : 1);
    const legSwing = (tr.swing ?? 0) * (1 - st) * idleK * (1 - this.closed);
    const tap = tr.tap ? Math.max(0, Math.sin(t * 0.21 + this.seed * 40) - 0.72) * 3.5 * Math.max(0, Math.sin(t * 7.5)) * idleK * (1 - st) : 0;
    const atWheel = this.atWheel() && this.arms.length === 2;
    const wobbles: readonly Wobble[] = a?.def.wobble ? (Array.isArray(a.def.wobble) ? (a.def.wobble as readonly Wobble[]) : [a.def.wobble as Wobble]) : [];
    let hipY = 0;
    for (const name of BONES) {
      const bone = this.bones[name];
      if (!bone) continue;
      // The right shin stands and sits as the left one does, unless the file says otherwise.
      const s = this.sit[name]?.rot ?? (name === 'shin_r' ? this.sit.shins?.rot : undefined);
      const u = this.stand[name]?.rot ?? (name === 'shin_r' ? this.stand.shins?.rot : undefined);
      let x = ((s?.[0] ?? 0) * (1 - st) + (u?.[0] ?? s?.[0] ?? 0) * st) * D2R;
      let y = ((s?.[1] ?? 0) * (1 - st) + (u?.[1] ?? s?.[1] ?? 0) * st) * D2R;
      let z = ((s?.[2] ?? 0) * (1 - st) + (u?.[2] ?? s?.[2] ?? 0) * st) * D2R;
      const gb = a?.def.bones?.[name];
      if (gb) {
        x += gb[0] * D2R * w;
        y += gb[1] * D2R * w;
        z += gb[2] * D2R * w;
      }
      if (a) {
        for (const wb of wobbles) {
          if (wb.bone !== name) continue;
          const turns = a.t * wb.freq;
          const fade = wb.cycles ? clamp(wb.cycles - turns, 0, 1) : 1;
          const v = Math.sin(turns * Math.PI * 2) * wb.amp * D2R * w * fade * (calm ? 0.5 : 1);
          if (wb.axis === 0) x += v;
          else if (wb.axis === 1) y += v;
          else z += v;
        }
      }
      switch (name) {
        case 'hips':
          z += -this.shift * 0.012 * idleK + g * 0.03 * sw;
          hipY = g * gd.bob * this.size * Math.abs(cw) * (calm ? 0.4 : 1);
          break;
        case 'torso':
          x += breath * 0.028 + 0.13 * this.closed - 0.07 * this.brace * (calm ? 0.5 : 1) + talk * 0.02 * talkBeat + g * gd.lean - jolt * 0.06 + hold * 0.03;
          x += atWheel ? 0.16 : 0;
          y += twist + g * 0.07 * sw;
          z += this.shift * 0.022 * idleK - g * 0.03 * sw + jolt * 0.05;
          break;
        case 'head':
          x += this.headPitch - breath * 0.012 + talk * 0.035 * talkBeat - g * gd.lean * 0.6 + jolt * 0.09 - (atWheel ? 0.12 : 0);
          y += this.headYaw - twist;
          z += this.shift * -0.015 * idleK + talk * 0.02 * Math.sin(t * 2.3) - jolt * 0.04;
          break;
        case 'legs':
          x += g * gd.swing * sw + legSwing * 0.05 * Math.sin(t * 2.1 + this.seed);
          break;
        case 'leg_r':
          x += -2 * g * gd.swing * sw;
          if (this.gaitKind === 'hop') x += -g * 0.5;
          break;
        case 'shins':
          x += g * gd.knee * Math.max(0, -cw) + legSwing * 0.34 * Math.sin(t * 2.1 + this.seed) - tap * 0.12 + this.brace * 0.1 * (1 - st);
          break;
        case 'shin_r':
          x += g * gd.knee * Math.max(0, cw) + legSwing * 0.34 * Math.sin(t * 2.1 + this.seed + 2.4) + this.brace * 0.1 * (1 - st);
          if (this.gaitKind === 'hop') x += g * 1.3;
          break;
        case 'arm_l':
        case 'arm_r': {
          const side = name === 'arm_l' ? 1 : -1;
          const carry = tr.carries ? 0.2 : 1;
          x += breath * 0.008 + 0.12 * this.brace - side * g * gd.arms * carry * sw - hold * 0.05;
          z += side * (-0.1 * this.brace - 0.05 * this.closed - hold * 0.07) - side * breath * 0.006;
          if (name === 'arm_r') x -= talk * (0.06 + 0.04 * talkBeat);
          break;
        }
        case 'fore_l':
        case 'fore_r':
          x -= g * (0.2 + gd.arms * 0.6) * (tr.carries ? 0.2 : 1) + hold * 0.1;
          if (name === 'fore_r') x -= talk * (0.2 + 0.16 * talkBeat);
          break;
        case 'hand_r':
          x += talk * 0.25 * talkBeat;
          break;
        case 'prop':
          x += -0.03 * this.brace - hold * 0.05 + jolt * 0.04;
          break;
        default:
          break;
      }
      bone.rotation.set(x, y, z);
      if (name === 'hips') {
        const loc = this.stand.hips?.loc;
        bone.position.set(this.hipsRest.x + (loc?.[0] ?? 0) * st, this.hipsRest.y + (loc?.[1] ?? 0) * st + hipY, this.hipsRest.z + (loc?.[2] ?? 0) * st);
      } else if (name === 'prop') bone.scale.setScalar(Math.max(this.lap, 0.0001));
    }

    // --- the hands: the gesture's reaches, the wheel, a brace on the seat
    if (this.arms.length > 0) {
      const torso = this.bones.torso;
      torso?.updateWorldMatrix(true, false);
      const bodyQ = this.model.getWorldQuaternion(this.bodyQ);
      const brace = smooth(clamp(this.brace * 1.4, 0, 1)) * (1 - st) * (tr.carries ? 0.35 : 1) * (calm ? 0.45 : 1);
      const wAct = w;
      for (const arm of this.arms) {
        const s = arm.side > 0 ? 'l' : 'r';
        let weight = 0;
        let grip = 0;
        // The pilot's hands live on the wheel.
        if (atWheel && this.wheelPoint(arm, v1)) {
          arm.target.copy(v1);
          weight = 1;
          grip = 1;
        } else if (brace > 0.01 && this.reachPoint(arm, [0.7, -0.88, 0.1], v1)) {
          arm.target.copy(v1);
          weight = brace;
        }
        const r = a?.def.hands?.[s];
        // A reach that lets go before the rest of the gesture does (a brim lifted, the head stays up).
        const w = a?.def.reachFor !== undefined ? wAct * smooth(clamp((a.def.reachFor - a.t) / 0.5, 0, 1)) : wAct;
        if (r && w > 0 && this.reachPoint(arm, r, v1)) {
          if (weight > 0) arm.target.lerp(v1, w);
          else arm.target.copy(v1);
          const gr: Grip | undefined = a?.def.grip?.[s];
          if (gr) {
            v2.set(gr.fingers[0], gr.fingers[1], gr.fingers[2]).applyQuaternion(bodyQ);
            v3.set(gr.palm[0], gr.palm[1], gr.palm[2]).applyQuaternion(bodyQ);
            if (grip > 0) {
              arm.gf.lerp(v2, w);
              arm.gp.lerp(v3, w);
            } else {
              arm.gf.copy(v2);
              arm.gp.copy(v3);
            }
            grip = Math.max(grip, w);
          } else grip *= 1 - w;
          weight = Math.max(weight, w);
        }
        arm.k = weight;
        arm.g = grip;
        this.solve(arm);
        this.aim(arm);
      }
      if (a?.def.both && w > 0.05) this.holdBetween();
    }
  }

  /** A thing held out in both hands: between them, its face turned up to whoever it is offered to. */
  private holdBetween(): void {
    if (this.arms.length < 2) return;
    const [l, r] = this.arms as [Arm, Arm];
    let thing: Object3D | null = null;
    for (const c of r.hand.children) if (!(c as Object3D & { isBone?: boolean }).isBone) thing = c;
    if (!thing) return;
    r.hand.updateWorldMatrix(true, false);
    l.hand.updateWorldMatrix(true, false);
    const pr = r.hand.getWorldPosition(v1);
    const pl = l.hand.getWorldPosition(v2);
    this.model.getWorldQuaternion(q1);
    const fwd = v3.set(0, 0, 1).applyQuaternion(q1);
    const across = v4.subVectors(pl, pr);
    const gap = across.length();
    if (gap < 1e-4) return;
    across.multiplyScalar(1 / gap);
    // Lying in the file: long side along x, face up. Tilt the face toward the one in front.
    const up = v5.set(0, 1, 0).applyQuaternion(q1).multiplyScalar(0.8).addScaledVector(fwd, 0.6);
    up.addScaledVector(across, -up.dot(across)).normalize();
    const z = new Vector3().crossVectors(across, up);
    m1.makeBasis(across, up, z);
    const mid = pr.add(pl).multiplyScalar(0.5).addScaledVector(fwd, 0.05 * this.size).addScaledVector(up, 0.012);
    m1.setPosition(mid);
    m2.copy(r.hand.matrixWorld).invert().multiply(m1);
    m2.decompose(thing.position, thing.quaternion, v3);
    thing.scale.copy(ONE);
  }
}

// ------------------------------------------------------------------ the cast

export class People {
  /** Actions asked for that have no gesture of their own yet, as "who:action". */
  readonly unknownActs: string[] = [];
  /** The night being played (13 = the epilogue): some people carry less on some nights. */
  night = 1;
  private readonly loaded = new Map<string, Person>();
  private readonly loading = new Map<string, Promise<Person | null>>();
  private readonly lapGone = new Set<string>();
  /** Who is carrying whose thing, and for how many seconds more at most (a walk out of the picture). */
  private readonly carriers = new Map<string, { from: string; left: number }>();
  private wheel: Object3D | null = null;
  private disposed = false;

  constructor(
    private readonly boat: Boat,
    private readonly baseUrl: string,
    private readonly debug: boolean,
  ) {
    void boat.loaded.then(() => {
      this.wheel = boat.group.getObjectByName('wheel') ?? null;
      for (const p of this.loaded.values()) p.wheelNode = this.wheel;
    });
  }

  get(id: string): Person | null {
    return this.loaded.get(id) ?? null;
  }
  all(): IterableIterator<Person> {
    return this.loaded.values();
  }

  /** Load somebody (once). null when there is no model for the id, or it cannot be fetched. */
  load(id: string): Promise<Person | null> {
    const have = this.loaded.get(id);
    if (have) return Promise.resolve(have);
    let p = this.loading.get(id);
    if (!p) {
      if (!hasModel(id)) return Promise.resolve(null);
      const setup = PERSON_SETUP[id];
      p = Promise.all([loadGlb(this.baseUrl, `models/people/${setup?.model ?? id}.glb`), this.boat.loaded])
        .then(([gltf]) => {
          this.loading.delete(id);
          if (this.disposed) {
            freeTree(gltf.scene);
            return null;
          }
          const person = new Person(id, gltf.scene, setup);
          // The loader's own geometry is copied into the lit layout by `adopt`; let the copy it came from go.
          const before: Array<{ dispose(): void }> = [];
          person.root.traverse((o) => {
            const g = (o as Mesh).geometry as { dispose(): void } | undefined;
            if (g) before.push(g);
          });
          this.boat.adopt(person.root);
          person.root.traverse((o) => {
            const mesh = o as Mesh;
            if (!mesh.isMesh) return;
            mesh.material = materialForPeople();
            const i = before.indexOf(mesh.geometry as unknown as { dispose(): void });
            if (i >= 0) before.splice(i, 1);
          });
          for (const g of before) g.dispose();
          person.wheelNode = this.wheel;
          person.setLap(!this.lapEmpty(id), true);
          this.loaded.set(id, person);
          return person;
        })
        .catch((err: unknown) => {
          this.loading.delete(id);
          console.warn(`[people] ${id} could not be loaded.`, err);
          return null;
        });
      this.loading.set(id, p);
    }
    return p;
  }

  private lapEmpty(id: string): boolean {
    return this.lapGone.has(id) || (LAP_RULES.empty[id]?.includes(this.night) ?? false);
  }

  /** A new night: everybody carries what that night's story says. */
  setNight(night: number): void {
    this.night = night;
    this.lapGone.clear();
    for (const id of [...this.carriers.keys()]) this.endCarry(id);
    for (const [id, p] of this.loaded) p.setLap(!this.lapEmpty(id), true);
  }

  /** Every `# act:<who>:<action>`, whoever answers it: some hand a thing on. */
  cue(who: string, action: string): void {
    const key = `${who}:${action}`;
    const taken = LAP_RULES.takes[key];
    if (taken) {
      // Handed on: the one who takes it carries a copy of it, in place of their own thing.
      const from = this.loaded.get(taken);
      const to = taken !== who && LAP_RULES.carried.includes(key) ? this.loaded.get(who) : undefined;
      const thing = from && to && !this.lapEmpty(taken) ? from.lapThing() : null;
      if (to && thing) {
        to.carry(thing);
        to.setLap(false, true);
        this.carriers.set(who, { from: taken, left: 30 });
        // They leave together (stage.ts LEAVES_WITH): the one who gave it walks beside, not through.
        if (from) from.abreast = 0.55;
      }
      this.lapGone.add(taken);
      from?.setLap(false, thing !== null);
    }
    const given = LAP_RULES.gives[key];
    if (given) {
      this.lapGone.delete(given);
      this.loaded.get(given)?.setLap(!this.lapEmpty(given));
    }
  }

  /** Note an action with no gesture, once. */
  noteUnknown(who: string, action: string): void {
    const key = `${who}:${action}`;
    if (this.unknownActs.includes(key)) return;
    this.unknownActs.push(key);
    if (this.debug) console.info(`[people] no gesture yet for act "${key}" (generic one played)`);
  }

  /** Free everybody not in `keep` (between nights). */
  retain(keep: ReadonlySet<string>): void {
    for (const [id, person] of [...this.loaded]) {
      if (keep.has(id)) continue;
      this.free(person);
      this.loaded.delete(id);
    }
  }

  private free(person: Person): void {
    person.stopAct();
    this.endCarry(person.id);
    person.root.removeFromParent();
    freeTree(person.root);
  }

  update(dt: number, calm: boolean): void {
    for (const p of this.loaded.values()) if (p.root.parent && p.root.visible) p.update(dt, calm);
    // Out of the picture with it: the thing is gone, and their own is back for the next time they are seen.
    for (const [id, c] of [...this.carriers]) {
      const p = this.loaded.get(id);
      c.left -= dt;
      if (!p || !p.root.parent || p.gone || c.left <= 0) this.endCarry(id);
    }
  }

  private endCarry(id: string): void {
    const c = this.carriers.get(id);
    if (!c) return;
    this.carriers.delete(id);
    const p = this.loaded.get(id);
    p?.carry(null);
    p?.setLap(!this.lapEmpty(id), true);
    const from = this.loaded.get(c.from);
    if (from) from.abreast = 0;
  }

  dispose(): void {
    this.disposed = true;
    for (const p of this.loaded.values()) this.free(p);
    this.loaded.clear();
    personMaterial?.dispose();
    personMaterial = null;
  }
}

/**
 * Let go of everything a loaded model holds on the graphics card: geometry,
 * the skeleton's bone texture, and any material or texture that is its own
 * (the shared lit materials are not: they belong to the boat and to People).
 */
function freeTree(root: Object3D): void {
  const seen = new Set<unknown>();
  root.traverse((o) => {
    const m = o as Object3D & { geometry?: { dispose(): void }; skeleton?: { dispose(): void; boneTexture?: unknown }; material?: Material | Material[] };
    if (m.geometry && !seen.has(m.geometry)) {
      seen.add(m.geometry);
      m.geometry.dispose();
    }
    if (m.skeleton && !seen.has(m.skeleton)) {
      seen.add(m.skeleton);
      m.skeleton.dispose();
    }
    const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
    for (const mat of mats) {
      if (seen.has(mat) || mat === personMaterial || mat.type === 'ShaderMaterial') continue;
      seen.add(mat);
      for (const v of Object.values(mat as unknown as Record<string, unknown>)) {
        const tex = v as { isTexture?: boolean; dispose?: () => void } | null;
        if (tex && tex.isTexture && tex.dispose) tex.dispose();
      }
      mat.dispose();
    }
  });
}
