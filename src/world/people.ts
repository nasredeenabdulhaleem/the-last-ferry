/**
 * The people: loading their models and the small acting that makes them
 * alive. Passengers mostly sit, so everything here is procedural, on the
 * bones of the simple rig tools/blender builds (hips, legs, shins, prop,
 * torso, head, arm_l, hand_l, arm_r, hand_r; every joint identity at rest,
 * `rotation.y` turns, `.x` nods or lifts, `.z` tilts):
 *
 *   breathing, slow shifts of weight, eyes that wander to the water and back,
 *   the head turning to whoever speaks or to a `# look:` target, a small
 *   gesture while their own line shows, bracing at a bump with a glance at
 *   the pilot, going still and closed after a rough ride, and the story's
 *   `# act:<id>:<action>` cues (ACTS below; unknown ones get a small generic
 *   gesture and are listed in `unknownActs`).
 *
 * Where people are (seats, the jetty, walking aboard) is src/world/stage.ts.
 */
import { Group, Vector3, type Object3D } from 'three';
import type { Boat } from './boat';
import { extrasOf, loadGlb } from './gltf';

export const BONES = ['hips', 'legs', 'shins', 'prop', 'torso', 'head', 'arm_l', 'hand_l', 'arm_r', 'hand_r'] as const;
export type Bone = (typeof BONES)[number];
type Deg3 = readonly [number, number, number];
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

// ------------------------------------------------------------------ acts

export interface ActDef {
  /** Seconds the gesture lasts (a held one: the longest it is kept). */
  dur: number;
  /** Stays until the person's next act. */
  hold?: boolean;
  /** Bone offsets in degrees at the height of the gesture. */
  bones?: Partial<Record<Bone, Deg3>>;
  /** A small repeated movement on top: a nod, a shake, a wave. */
  wobble?: { bone: Bone; axis: 0 | 1 | 2; amp: number; freq: number };
  /** Look here while it lasts. */
  look?: string;
  /** Show a thing in the hand ('banknote'); 'none' puts it away when the act ends. */
  prop?: string;
  /** 0..1: how much of the usual idle movement is left while it lasts (0 = frozen). */
  idle?: number;
}

const arms = (x: number, spread = 0): Partial<Record<Bone, Deg3>> => ({ arm_l: [x, 0, -spread], arm_r: [x, 0, spread] });

/**
 * `# act:<who>:<action>` gestures, by action name. Night 1's are all here;
 * later nights add theirs. Moving about (board, leave, stand...) is the
 * stage's business and is listed in STAGE_ACTS there.
 */
export const ACTS: Readonly<Record<string, ActDef>> = {
  // --- the child, night 1
  look_up: { dur: 2.6, bones: { head: [-17, 0, 0] }, look: 'tari' },
  shake_head: { dur: 1.7, wobble: { bone: 'head', axis: 1, amp: 15, freq: 1.5 }, idle: 0.3 },
  touch_rail: { dur: 2.8, bones: { arm_r: [-58, 0, 20], hand_r: [-18, 0, 0], torso: [6, -10, 0], head: [10, -12, 0] } },
  offer_note: { dur: 40, hold: true, bones: { ...arms(-52, 4), hand_l: [-12, 0, 0], hand_r: [-12, 0, 0], torso: [5, 0, 0], head: [-9, 0, 0] }, look: 'tari', prop: 'banknote', idle: 0.4 },
  press_note: { dur: 2.6, bones: { ...arms(-66, 2), torso: [11, 0, 0], head: [-4, 0, 0] }, look: 'tari', prop: 'none' },
  lay_note: { dur: 3, bones: { ...arms(-44, 2), torso: [15, 0, 0], head: [14, 0, 0] }, prop: 'none' },
  small_nod: { dur: 1.2, wobble: { bone: 'head', axis: 0, amp: 7, freq: 1.4 } },
  nod: { dur: 1.5, wobble: { bone: 'head', axis: 0, amp: 9, freq: 1.3 } },
  palm_on_wood: { dur: 4.5, bones: { arm_r: [12, 0, 16], hand_r: [-42, 0, 0], torso: [2, 0, 4], head: [13, -12, 0] }, idle: 0.4 },
  open_locker: { dur: 3.2, bones: { torso: [30, 0, 0], ...arms(-24, 6), head: [16, 0, 0] } },
  hand_to_pocket: { dur: 9, hold: true, bones: { arm_r: [16, 0, -12], hand_r: [32, 0, 0], head: [8, 0, 0] }, idle: 0.3 },
  count_lips: { dur: 7, bones: { head: [11, 0, 0] }, wobble: { bone: 'head', axis: 0, amp: 1.3, freq: 2.1 }, idle: 0.15 },
  almost_smile: { dur: 2.8, bones: { head: [-6, 0, 6] } },
  turn: { dur: 2, bones: { head: [-4, 0, 0] }, look: 'tari' },
  // --- Mama Risi
  hug_basket: { dur: 12, hold: true, bones: { ...arms(-9, -9), torso: [8, 0, 0], prop: [-5, 0, 0], head: [6, 0, 0] } },
  grip_seat: { dur: 5, bones: { ...arms(20, 13), torso: [-6, 0, 0], head: [-5, 0, 0] }, look: 'tari', idle: 0.3 },
  soften: { dur: 7, bones: { torso: [4, 0, 3], head: [7, 0, 7] } },
  leave_fish: { dur: 2.4, bones: { arm_r: [-48, 0, 10], torso: [10, 0, 0], head: [10, 0, 0] } },
  // --- Dauda
  check_tin: { dur: 4.5, bones: { head: [24, 0, 0], torso: [10, 0, 0], prop: [-12, 0, 0], arm_r: [-12, 0, 0] }, idle: 0.4 },
  hand_on_engine: { dur: 5.5, bones: { torso: [2, 26, 0], arm_l: [-28, 0, -26], head: [9, 18, 0] } },
  hold_note_to_light: { dur: 10, hold: true, bones: { arm_r: [-98, 0, 8], hand_r: [-18, 0, 0], head: [-19, 0, 0] }, prop: 'banknote', idle: 0.4 },
  pocket_note: { dur: 2.6, bones: { arm_r: [-42, 0, -26], hand_r: [40, 0, 0], head: [15, 0, 0] }, prop: 'none' },
  // --- Tari
  offer_hand: { dur: 3.2, bones: { arm_r: [-46, 0, 34], hand_r: [-10, 0, 0], torso: [4, -22, 0], head: [6, -24, 0] } },
  tear_ticket: { dur: 1.8, bones: { ...arms(-40, -8) }, wobble: { bone: 'hand_r', axis: 0, amp: 16, freq: 2.2 } },
  take_note: { dur: 2.4, bones: { arm_r: [-50, 0, 6], torso: [5, 0, 0], head: [10, 0, 0] } },
  turn_page: { dur: 2.2, bones: { arm_r: [-30, 0, -14], head: [24, 0, 0], torso: [8, 0, 0] } },
  draw_page: { dur: 3, bones: { arm_r: [-34, 0, -10], hand_r: [-16, 0, 0], head: [22, 0, 0], torso: [8, 0, 0] } },
  write: { dur: 2.6, bones: { arm_r: [-30, 0, -12], head: [24, 0, 0], torso: [8, 0, 0] }, wobble: { bone: 'hand_r', axis: 1, amp: 8, freq: 3 } },
  // --- common later
  wave: { dur: 2.4, bones: { arm_r: [-120, 0, 14] }, wobble: { bone: 'hand_r', axis: 2, amp: 22, freq: 2 } },
  wave_off: { dur: 1.8, bones: { arm_r: [-60, 0, 14] }, wobble: { bone: 'hand_r', axis: 1, amp: 24, freq: 2 } },
  listen: { dur: 4, bones: { head: [-4, 0, 9] }, idle: 0.3 },
  freeze: { dur: 4, idle: 0 },
  mumble: { dur: 3, bones: { head: [12, 0, 0] }, wobble: { bone: 'head', axis: 0, amp: 1.5, freq: 2.4 } },
  mouth_along: { dur: 4, wobble: { bone: 'head', axis: 0, amp: 2, freq: 1.8 } },
  read: { dur: 5, bones: { head: [22, 0, 0], ...arms(-26, -4) }, idle: 0.4 },
  count: { dur: 4, bones: { head: [18, 0, 0] }, wobble: { bone: 'hand_r', axis: 0, amp: 10, freq: 1.6 } },
  show_hands: { dur: 4, bones: { ...arms(-50, 8), hand_l: [-30, 0, 0], hand_r: [-30, 0, 0], head: [14, 0, 0] } },
  hug_flask: { dur: 10, hold: true, bones: { ...arms(-9, -9), torso: [6, 0, 0] } },
  hold_cooler: { dur: 10, hold: true, bones: { ...arms(-12, -8), torso: [10, 0, 0] } },
  grip_box: { dur: 6, bones: { ...arms(20, 13), torso: [-4, 0, 0] }, idle: 0.3 },
  wake: { dur: 2.5, bones: { head: [-14, 0, 0], torso: [-6, 0, 0] } },
  lift_brim: { dur: 2.5, bones: { arm_r: [-110, 0, -18], head: [-8, 0, 0] } },
  look_at_sleeves: { dur: 3.5, bones: { ...arms(-30, 4), head: [22, 0, 0] } },
};

/** What an action nobody has drawn yet looks like: a small lift of a hand and a tilt of the head. */
const GENERIC_ACT: ActDef = { dur: 2.2, bones: { arm_r: [-16, 0, 4], hand_r: [-10, 0, 0], head: [5, 0, 4], torso: [3, 0, 0] } };

// ------------------------------------------------------------------ a person

const D2R = Math.PI / 180;
const ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const smooth = (t: number): number => t * t * (3 - 2 * t);

interface Running {
  def: ActDef;
  name: string;
  t: number;
}

export type PointFn = (out: Vector3) => boolean;

const v1 = new Vector3();
const v2 = new Vector3();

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
  /** Extra forward lean of both arms, degrees (the pilot's hands on the wheel). */
  reach = 0;
  /** -1..1: the wheel, for the pilot's arms. */
  wheel = 0;
  /** Faded out (walking off up the road). */
  gone = false;
  held: Object3D | null = null;
  heldName = '';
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
  private act: Running | null = null;
  private lookName: string | null = null;
  private lookUntil = 0;
  private glance: string | null = null;
  private glanceUntil = 0;
  private nextWander = 0;
  private wanderYaw = 0;
  private wanderPitch = 0;
  private headYaw = 0;
  private headPitch = 0;
  private speak = 0;
  private shift = 0;
  private shiftTarget = 0;
  private nextShift = 0;
  private clock = 0;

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
    model.traverse((o) => {
      const x = extrasOf(o);
      if (typeof x['poses'] === 'string') {
        try {
          poses = JSON.parse(x['poses']) as Record<string, PoseDef>;
        } catch {
          /* a file without poses still sits */
        }
      }
      if (typeof x['variants'] === 'string') {
        try {
          variants = JSON.parse(x['variants']) as Record<string, boolean>;
        } catch {
          /* none */
        }
      }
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
    let h = 7;
    for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 9973;
    this.seed = h / 9973;
    this.clock = this.seed * 40;
    this.nextWander = this.clock + 2 + this.seed * 5;
    this.nextShift = this.clock + 4 + this.seed * 7;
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

  /** `# look:<me>:<target>`: keep looking there for a while. */
  lookAt(name: string | null, seconds = 6): void {
    this.lookName = name;
    this.lookUntil = this.clock + seconds;
  }
  /** A quick look that does not replace what the story asked for (at whoever speaks, at the pilot after a bump). */
  glanceAt(name: string, seconds = 1.6): void {
    this.glance = name;
    this.glanceUntil = this.clock + seconds;
  }

  /** Start a gesture. Returns false when the action has no gesture of its own (the generic one plays). */
  play(action: string): boolean {
    const def = ACTS[action];
    const before = this.act;
    if (before?.def.prop && before.def.prop !== 'none' && before.def.hold && (!def || def.prop === undefined)) this.onProp(this, null);
    this.act = { def: def ?? GENERIC_ACT, name: action, t: 0 };
    const d = this.act.def;
    if (d.prop && d.prop !== 'none') this.onProp(this, d.prop);
    if (d.look) this.lookAt(d.look, Math.min(d.dur, 8));
    return def !== undefined;
  }
  stopAct(): void {
    if (this.act?.def.prop) this.onProp(this, null);
    this.act = null;
  }

  bump(severity: number): void {
    this.brace = Math.max(this.brace, clamp(0.35 + severity * 1.2, 0, 1));
    this.glanceAt('tari', 1.4 + severity * 2);
  }

  update(dt: number, calm: boolean): void {
    this.clock += dt;
    const t = this.clock;
    const k = calm ? 0.3 : 1;
    if (dt > 0) {
      this.stance += (this.stanceTarget - this.stance) * ease(5, dt);
      this.brace *= Math.exp(-dt / 1.1);
      this.closed += (this.closedTarget - this.closed) * ease(0.5, dt);
      this.speak += ((this.speaking ? 1 : 0) - this.speak) * ease(6, dt);
    }
    const st = smooth(clamp(this.stance, 0, 1));

    // --- the gesture in progress
    let w = 0;
    let idle = 1;
    const a = this.act;
    if (a) {
      a.t += dt;
      const d = a.def;
      const inT = Math.min(0.45, d.dur * 0.3);
      const outT = d.hold ? 0.6 : Math.min(0.7, d.dur * 0.35);
      w = smooth(clamp(a.t / inT, 0, 1)) * smooth(clamp((d.dur - a.t) / outT, 0, 1));
      idle = 1 - w * (1 - (d.idle ?? 0.6));
      if (a.t >= d.dur) {
        if (d.prop) this.onProp(this, null);
        this.act = null;
      }
    }
    idle *= (1 - 0.75 * this.closed) * k;

    // --- weight shifts and wandering eyes
    if (t > this.nextShift) {
      this.shiftTarget = (Math.sin(t * 12.9898 + this.seed * 78) * 0.5) * 2;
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

    // --- where the head wants to turn
    let yaw = this.wanderYaw * idle;
    let pitch = this.wanderPitch * idle + 0.2 * this.closed;
    let rate = 2.2;
    const target = t < this.glanceUntil && this.glance ? this.glance : t < this.lookUntil && this.lookName ? this.lookName : null;
    if (target && this.resolve(target, v1)) {
      this.eyeWorld(v2);
      const head = this.bones.head;
      // In the frame the head turns in: the person's own, as they sit or stand.
      this.root.updateWorldMatrix(true, false);
      const lt = this.root.worldToLocal(v1.clone());
      const le = this.root.worldToLocal(v2.clone());
      const dx = lt.x - le.x;
      const dy = lt.y - le.y;
      const dz = lt.z - le.z;
      void head;
      yaw = clamp(Math.atan2(dx, dz), -1.25, 1.25);
      pitch = clamp(-Math.atan2(dy, Math.hypot(dx, dz)), -0.5, 0.7);
      rate = t < this.glanceUntil ? 7 : 3.4;
    }
    if (dt > 0) {
      this.headYaw += (yaw - this.headYaw) * ease(rate, dt);
      this.headPitch += (pitch - this.headPitch) * ease(rate, dt);
    } else {
      this.headYaw = yaw;
      this.headPitch = pitch;
    }

    // --- put it all on the bones
    const breath = Math.sin(t * 1.25 + this.seed * 6) * idle;
    const talk = this.speak * (calm ? 0.4 : 1);
    const talkBeat = Math.sin(t * 6.2 + this.seed * 9) * Math.sin(t * 1.7 + 1);
    for (const name of BONES) {
      const bone = this.bones[name];
      if (!bone) continue;
      const s = this.sit[name]?.rot;
      const u = this.stand[name]?.rot;
      let x = ((s?.[0] ?? 0) * (1 - st) + (u?.[0] ?? s?.[0] ?? 0) * st) * D2R;
      let y = ((s?.[1] ?? 0) * (1 - st) + (u?.[1] ?? s?.[1] ?? 0) * st) * D2R;
      let z = ((s?.[2] ?? 0) * (1 - st) + (u?.[2] ?? s?.[2] ?? 0) * st) * D2R;
      const g = a?.def.bones?.[name];
      if (g) {
        x += g[0] * D2R * w;
        y += g[1] * D2R * w;
        z += g[2] * D2R * w;
      }
      const wb = a?.def.wobble;
      if (wb && wb.bone === name && a) {
        const v = Math.sin(a.t * wb.freq * Math.PI * 2) * wb.amp * D2R * w * (calm ? 0.5 : 1);
        if (wb.axis === 0) x += v;
        else if (wb.axis === 1) y += v;
        else z += v;
      }
      switch (name) {
        case 'torso':
          x += breath * 0.014 + 0.13 * this.closed - 0.07 * this.brace + talk * 0.02 * talkBeat;
          y += this.headYaw * 0.18;
          z += this.shift * 0.022 * idle;
          break;
        case 'hips':
          z += -this.shift * 0.012 * idle;
          break;
        case 'head':
          x += this.headPitch - breath * 0.008 + talk * 0.035 * talkBeat;
          y += this.headYaw * 0.82;
          z += this.shift * -0.015 * idle + talk * 0.02 * Math.sin(t * 2.3);
          break;
        case 'arm_l':
        case 'arm_r': {
          const side = name === 'arm_l' ? 1 : -1;
          x += breath * 0.006 + 0.12 * this.brace - this.reach * D2R + side * this.wheel * 0.16;
          z += side * (-0.1 * this.brace - 0.05 * this.closed);
          if (name === 'arm_r') x -= talk * (0.1 + 0.07 * talkBeat);
          break;
        }
        case 'hand_r':
          x += talk * 0.25 * talkBeat;
          break;
        case 'prop':
          x += -0.03 * this.brace;
          break;
        default:
          break;
      }
      bone.rotation.set(x, y, z);
      if (name === 'hips') {
        const loc = this.stand.hips?.loc;
        bone.position.set(this.hipsRest.x + (loc?.[0] ?? 0) * st, this.hipsRest.y + (loc?.[1] ?? 0) * st, this.hipsRest.z + (loc?.[2] ?? 0) * st);
      }
    }
  }
}

// ------------------------------------------------------------------ the cast

export class People {
  /** Actions asked for that have no gesture of their own yet, as "who:action". */
  readonly unknownActs: string[] = [];
  private readonly loaded = new Map<string, Person>();
  private readonly loading = new Map<string, Promise<Person | null>>();
  private disposed = false;

  constructor(
    private readonly boat: Boat,
    private readonly baseUrl: string,
    private readonly debug: boolean,
  ) {}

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
          if (this.disposed) return null;
          const person = new Person(id, gltf.scene, setup);
          this.boat.adopt(person.root);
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
    person.root.removeFromParent();
    person.root.traverse((o) => {
      const m = o as Object3D & { geometry?: { dispose(): void }; skeleton?: { dispose(): void } };
      m.geometry?.dispose();
      m.skeleton?.dispose();
    });
  }

  update(dt: number, calm: boolean): void {
    for (const p of this.loaded.values()) if (p.root.parent && p.root.visible) p.update(dt, calm);
  }

  dispose(): void {
    this.disposed = true;
    for (const p of this.loaded.values()) this.free(p);
    this.loaded.clear();
  }
}
