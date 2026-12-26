/**
 * The gesture vocabulary: what every `# act:<who>:<action>` in the story looks
 * like on a person. Pure data, no three.js, so the story checks can read it.
 *
 * There are three layers:
 *
 *  1. GESTURES: about ninety small pieces of acting (an arm that offers, a
 *     hand to a pocket, a head that turns away, a short walk), each described
 *     as bone offsets, hand targets for the two-bone arm solver in people.ts,
 *     a stance, a repeated movement and, for the verbs that go somewhere, a
 *     short path to walk.
 *  2. ACT_TABLE: every action id the story uses, mapped by hand to one of
 *     them.
 *  3. VERBS: for ids added to the story later, a guess from the words of the
 *     id itself (`give_*`, `hold_*`, `walk_*`...).
 *
 * `resolveAct(action)` goes through the three in that order; what is left
 * over gets a small generic gesture and is listed (People.unknownActs).
 *
 * Moving between places the stage knows (board, leave, step_off, sit_post...)
 * is the stage's business (stage.ts); the walk cycle for those moves is here
 * all the same, because a person who is being moved walks by themselves.
 */

export const BONES = [
  'hips', 'legs', 'shins', 'leg_r', 'shin_r', 'prop', 'torso', 'head',
  'arm_l', 'fore_l', 'hand_l', 'arm_r', 'fore_r', 'hand_r',
] as const;
export type Bone = (typeof BONES)[number];
export type Deg3 = readonly [number, number, number];

/**
 * Where a hand goes. A triple is a place on the person's own body, in arm
 * lengths from the point between the shoulders: [out to that hand's side
 * (negative = across the body), up, forward]. `to` is a named place in the
 * world (stage.pointOf): the hand reaches toward it as far as the arm goes.
 */
export type Reach = Deg3 | { readonly to: string; readonly dy?: number; readonly far?: number };

/** How a hand is held at the end of a reach: which way the fingers and the palm face, in the person's own frame (x = their left, y = up, z = forward). */
export interface Grip {
  readonly fingers: Deg3;
  readonly palm: Deg3;
}

export type Gait = 'walk' | 'slow' | 'run' | 'wade' | 'hop';

/** A short walk, for the verbs that go somewhere. Distances in metres. */
export interface MoveDef {
  /**
   * away: get up, walk off away from the boat and go out of the picture.
   * in: come into the picture from that way and arrive where the person stands.
   * forth: walk forward a few steps and stay there.
   * pace: forward and back, twice.
   * side: a shuffle along the bench.
   * hop: over the side and back (a start, a slip).
   */
  readonly kind: 'away' | 'in' | 'forth' | 'pace' | 'side' | 'hop';
  readonly dist: number;
  readonly gait: Gait;
}

export interface Wobble {
  readonly bone: Bone;
  readonly axis: 0 | 1 | 2;
  readonly amp: number;
  readonly freq: number;
  /** Fades out after this many cycles (a single shrug, two coughs). */
  readonly cycles?: number;
}

export interface ActDef {
  /** Seconds the gesture lasts (a held one: the longest it is kept). */
  dur: number;
  /** Stays until the person's next act. */
  hold?: boolean;
  /** Bone offsets in degrees at the height of the gesture. */
  bones?: Partial<Record<Bone, Deg3>>;
  /** Where the hands go (solved through shoulder and elbow). */
  hands?: { l?: Reach; r?: Reach };
  /** How the hands are held there. */
  grip?: { l?: Grip; r?: Grip };
  /** Small repeated movements on top: a nod, a shake, a wave. */
  wobble?: Wobble | readonly Wobble[];
  /** Look here while it lasts ('listener' = whoever this person last looked at, else the pilot). */
  look?: string;
  /** Show a thing in the hand ('banknote'); 'none' puts it away when the act ends. */
  prop?: string;
  /** The thing in the hand is held between both hands. */
  both?: boolean;
  /** 0..1: how much of the usual idle movement is left while it lasts (0 = frozen). */
  idle?: number;
  /** 0 sitting .. 1 standing, while it lasts. */
  stance?: number;
  /** The stance is kept afterwards (sit down, stand up). */
  stay?: boolean;
  /** Go somewhere. */
  move?: MoveDef;
  /** Show or put away the thing on the lap when the gesture starts (true = shown). */
  lap?: boolean;
  /** The pilot's wheel jerks about (fighting it). */
  wheel?: number;
  /** Seconds the hands stay at their reach; the rest of the gesture goes on without them. */
  reachFor?: number;
}

const arms = (x: number, spread = 0): Partial<Record<Bone, Deg3>> => ({ arm_l: [x, 0, -spread], arm_r: [x, 0, spread] });
const both = (r: Deg3): { l: Reach; r: Reach } => ({ l: r, r });

// Grips, in the person's frame.
const PALMS_IN: { l: Grip; r: Grip } = { l: { fingers: [0, 0.1, 1], palm: [-1, 0, 0] }, r: { fingers: [0, 0.1, 1], palm: [1, 0, 0] } };
const PALMS_UP: { l: Grip; r: Grip } = { l: { fingers: [-0.2, 0, 1], palm: [0, 1, 0.1] }, r: { fingers: [0.2, 0, 1], palm: [0, 1, 0.1] } };
const PALM_DOWN_R: Grip = { fingers: [-0.35, 0, 1], palm: [0, -1, 0] };
const PALM_DOWN_L: Grip = { fingers: [0.35, 0, 1], palm: [0, -1, 0] };
const PALM_OUT_R: Grip = { fingers: [0, 1, 0.15], palm: [0, 0, 1] };
const PALM_UP_R: Grip = { fingers: [0.1, 0.1, 1], palm: [0, 1, 0] };

// Places on the body, in arm lengths from between the shoulders: [out, up, forward].
const LAP: Deg3 = [0.14, -0.62, 0.52];
const LAP_FAR: Deg3 = [0.16, -0.55, 0.78];
const CHEST: Deg3 = [0.06, -0.26, 0.3];
const MOUTH: Deg3 = [0.03, 0.2, 0.36];
const BROW: Deg3 = [0.2, 0.5, 0.26];
const EAR: Deg3 = [0.26, 0.4, 0.06];
const FACE: Deg3 = [0.1, 0.36, 0.34];
const POCKET: Deg3 = [0.42, -0.95, 0.12];
const SEAT_BESIDE: Deg3 = [0.72, -0.88, 0.12];
const RAIL: Deg3 = [0.95, -0.42, -0.1];
const OUT_FRONT: Deg3 = [0.24, -0.16, 0.92];
const OUT_LOW: Deg3 = [0.2, -0.48, 0.86];
const UP_FRONT: Deg3 = [0.3, 0.42, 0.7];
const HIGH: Deg3 = [0.42, 0.78, 0.35];
const DOWN_FRONT: Deg3 = [0.2, -0.86, 0.6];
const BACK: Deg3 = [0.26, -0.8, -0.3];

const nodW = (amp: number, freq = 1.3): Wobble => ({ bone: 'head', axis: 0, amp, freq });

/** The pieces of acting. Names are verbs; ACT_TABLE and VERBS point at them. */
export const GESTURES = {
  // ------------------------------------------------------------ head and body
  nod: { dur: 1.5, wobble: nodW(9) },
  small_nod: { dur: 1.2, wobble: nodW(7, 1.4) },
  nod_thanks: { dur: 1.8, bones: { torso: [6, 0, 0] }, wobble: nodW(8, 1.1), look: 'listener' },
  shake_head: { dur: 1.7, wobble: { bone: 'head', axis: 1, amp: 15, freq: 1.5 }, idle: 0.3 },
  look_up: { dur: 2.6, bones: { head: [-17, 0, 0] }, look: 'listener' },
  look_down: { dur: 4, bones: { head: [24, 0, 0], torso: [5, 0, 0] }, idle: 0.3 },
  look_away: { dur: 5, bones: { head: [6, 0, 0] }, look: 'water', idle: 0.3 },
  look_back: { dur: 2.6, bones: { torso: [0, 38, 0], head: [-4, 46, 0] } },
  look_lamp: { dur: 4, look: 'lantern', idle: 0.3 },
  look_radio: { dur: 3, look: 'radio' },
  turn: { dur: 2, bones: { head: [-4, 0, 0] }, look: 'listener' },
  turn_away: { dur: 7, hold: true, bones: { torso: [4, -30, 0], head: [8, -22, 0] }, idle: 0.3 },
  half_turn: { dur: 3, bones: { torso: [0, 28, 0], head: [0, 30, 0] } },
  almost_smile: { dur: 2.8, bones: { head: [-6, 0, 6] } },
  soften: { dur: 7, bones: { torso: [4, 0, 3], head: [7, 0, 7], ...arms(4, -3) } },
  listen: { dur: 4, bones: { head: [-4, 0, 9] }, idle: 0.3 },
  freeze: { dur: 4, idle: 0 },
  mumble: { dur: 3, bones: { head: [12, 0, 0] }, wobble: nodW(1.5, 2.4) },
  mouth_along: { dur: 4, wobble: nodW(2, 1.8) },
  count_lips: { dur: 7, bones: { head: [11, 0, 0] }, wobble: nodW(1.3, 2.1), idle: 0.15 },
  sleep: { dur: 60, hold: true, bones: { head: [30, 0, 9], torso: [11, 0, 3], ...arms(4, -4) }, idle: 0.35 },
  nod_off: { dur: 6, bones: { torso: [6, 0, 0] }, wobble: [{ bone: 'head', axis: 0, amp: 14, freq: 0.34 }, { bone: 'head', axis: 2, amp: 4, freq: 0.17 }], idle: 0.2 },
  stir: { dur: 2.6, bones: { head: [18, 0, 0] }, wobble: { bone: 'head', axis: 2, amp: 5, freq: 0.6, cycles: 1 }, idle: 0.3 },
  wake: { dur: 2.5, bones: { head: [-14, 0, 0], torso: [-6, 0, 0] } },
  lift_head: { dur: 3, bones: { head: [-12, 0, 0], torso: [-4, 0, 0] }, look: 'listener' },
  head_down: { dur: 30, hold: true, bones: { torso: [34, 0, 0], head: [30, 0, 0] }, hands: both([0.04, -0.5, 0.62]), idle: 0.2 },
  eyes_shut: { dur: 9, hold: true, bones: { head: [13, 0, 0], torso: [3, 0, 0] }, idle: 0.1 },
  laugh: { dur: 2.4, bones: { head: [-13, 0, 0], torso: [-5, 0, 0] }, wobble: [{ bone: 'torso', axis: 0, amp: 2.6, freq: 4.6 }, { bone: 'head', axis: 0, amp: 2, freq: 4.6 }] },
  short_laugh: { dur: 1.2, bones: { head: [-8, 0, 0] }, wobble: { bone: 'torso', axis: 0, amp: 2.4, freq: 4.4, cycles: 3 } },
  sigh: { dur: 3.4, bones: { torso: [9, 0, 0], head: [8, 0, 0], ...arms(5, -2) }, idle: 0.3 },
  draw_breath: { dur: 1.8, bones: { torso: [-7, 0, 0], head: [-6, 0, 0], ...arms(-3, 3) } },
  cough: { dur: 2.6, bones: { torso: [16, 0, 0], head: [12, 0, 0] }, hands: { r: MOUTH }, wobble: { bone: 'torso', axis: 0, amp: 6, freq: 2.4, cycles: 4 } },
  yawn: { dur: 3.2, bones: { head: [-16, 0, 4], torso: [-5, 0, 0] }, hands: { r: MOUTH } },
  sniff: { dur: 2.2, bones: { head: [-12, 0, 0] }, wobble: { bone: 'head', axis: 1, amp: 9, freq: 0.9, cycles: 2 } },
  squint: { dur: 3, bones: { head: [8, 0, 0], torso: [9, 0, 0] } },
  flinch: { dur: 0.9, bones: { torso: [-9, 0, 0], head: [8, 0, 0], ...arms(-10, -6) }, idle: 0 },
  sulk: { dur: 6, bones: { head: [14, -24, 0], torso: [5, -8, 0] }, hands: both([-0.12, -0.36, 0.34]), idle: 0.2 },
  swallow: { dur: 2.4, bones: { head: [16, 0, 0] }, wobble: { bone: 'head', axis: 0, amp: 4, freq: 0.9, cycles: 1 }, idle: 0.2 },
  lean_in: { dur: 4, bones: { torso: [19, 0, 0], head: [-9, 0, 0] }, look: 'listener' },
  sit_back: { dur: 3, bones: { torso: [-9, 0, 0], head: [3, 0, 0] }, stance: 0, stay: true },
  bow: { dur: 2.2, bones: { torso: [24, 0, 0], head: [12, 0, 0] } },
  rock: { dur: 8, wobble: [{ bone: 'torso', axis: 0, amp: 4.5, freq: 0.42 }, { bone: 'head', axis: 0, amp: -2, freq: 0.42 }], idle: 0.5 },
  shoulder_bump: { dur: 1.3, wobble: { bone: 'torso', axis: 2, amp: 11, freq: 0.9, cycles: 1 }, look: 'listener' },
  huddle: { dur: 9, hold: true, bones: { torso: [20, 0, 0], head: [22, 0, 0] }, hands: both(CHEST), idle: 0.2 },

  // ------------------------------------------------------------ giving, showing, taking
  offer_both: { dur: 40, hold: true, bones: { torso: [7, 0, 0], head: [-9, 0, 0] }, hands: both([0.17, -0.2, 0.9]), grip: PALMS_IN, look: 'listener', both: true, idle: 0.35 },
  offer_one: { dur: 5, bones: { torso: [6, 0, 0], head: [-5, 0, 0] }, hands: { r: OUT_FRONT }, grip: { r: PALM_UP_R }, look: 'listener', idle: 0.4 },
  offer_hand: { dur: 3.2, bones: { torso: [6, -18, 0], head: [6, -20, 0] }, hands: { r: [0.5, -0.3, 0.8] }, grip: { r: PALM_UP_R } },
  give: { dur: 3, bones: { torso: [9, 0, 0], head: [4, 0, 0] }, hands: { r: OUT_FRONT }, grip: { r: PALM_UP_R }, look: 'listener' },
  give_both: { dur: 3.4, bones: { torso: [10, 0, 0], head: [5, 0, 0] }, hands: both([0.15, -0.28, 0.9]), grip: PALMS_UP, look: 'listener' },
  share: { dur: 5, bones: { torso: [8, 0, 0], head: [10, 0, 0] }, hands: { l: LAP, r: OUT_LOW }, wobble: { bone: 'arm_r', axis: 1, amp: 16, freq: 0.5 } },
  take: { dur: 2.4, bones: { torso: [7, 0, 0], head: [10, 0, 0] }, hands: { r: OUT_LOW }, grip: { r: PALM_UP_R } },
  take_both: { dur: 3.4, bones: { torso: [9, 0, 0], head: [8, 0, 0] }, hands: both([0.16, -0.3, 0.86]), grip: PALMS_UP, look: 'listener' },
  press: { dur: 2.6, bones: { torso: [11, 0, 0], head: [-4, 0, 0] }, hands: both([0.08, -0.3, 0.92]), look: 'listener', prop: 'none' },
  put: { dur: 3, bones: { torso: [15, 0, 0], head: [14, 0, 0] }, hands: { r: [0.12, -0.5, 0.92] }, grip: { r: PALM_DOWN_R }, prop: 'none' },
  put_both: { dur: 3, bones: { torso: [15, 0, 0], head: [14, 0, 0] }, hands: both([0.14, -0.5, 0.9]), grip: { l: PALM_DOWN_L, r: PALM_DOWN_R }, prop: 'none' },
  show: { dur: 5, bones: { head: [4, 0, 0] }, hands: { r: [0.26, 0.04, 0.84] }, look: 'listener', idle: 0.4 },
  show_hands: { dur: 4, bones: { head: [14, 0, 0] }, hands: both([0.2, -0.3, 0.74]), grip: PALMS_UP, idle: 0.4 },
  turn_hands: { dur: 4.5, bones: { head: [18, 0, 0] }, hands: both([0.2, -0.3, 0.7]), wobble: [{ bone: 'hand_l', axis: 2, amp: 50, freq: 0.3 }, { bone: 'hand_r', axis: 2, amp: -50, freq: 0.3 }], idle: 0.4 },
  hold_up: { dur: 5, bones: { head: [-12, 0, 0] }, hands: { r: UP_FRONT }, idle: 0.4 },
  hold_to_light: { dur: 10, hold: true, bones: { head: [-16, 0, 0] }, hands: { r: { to: 'lantern', far: 0.9 } }, look: 'lantern', idle: 0.4 },
  hold_high: { dur: 5, bones: { head: [-8, 0, 0] }, hands: { r: HIGH }, idle: 0.5 },
  hands_up: { dur: 3, bones: { head: [-6, 0, 0], torso: [-4, 0, 0] }, hands: both([0.5, 0.62, 0.3]), grip: { l: { fingers: [0, 1, 0], palm: [0, 0, 1] }, r: PALM_OUT_R } },
  pocket: { dur: 9, hold: true, bones: { head: [8, 0, 0] }, hands: { r: POCKET }, idle: 0.3 },
  to_pocket: { dur: 2.6, bones: { head: [15, 0, 0] }, hands: { r: [0.1, -0.2, 0.3] }, prop: 'none' },
  pat_pocket: { dur: 2.4, hands: { r: [0.08, -0.22, 0.32] }, wobble: { bone: 'fore_r', axis: 0, amp: 7, freq: 2.2 } },
  cover_chest: { dur: 5, bones: { torso: [4, 0, 0] }, hands: { r: [-0.1, -0.24, 0.3] }, idle: 0.3 },

  // ------------------------------------------------------------ holding on
  hug: { dur: 12, hold: true, bones: { ...arms(-9, -9), fore_l: [-8, 0, 0], fore_r: [-8, 0, 0], torso: [8, 0, 0], prop: [-5, 0, 0], head: [6, 0, 0] } },
  hold: { dur: 10, hold: true, bones: { ...arms(-10, -7), fore_l: [-6, 0, 0], fore_r: [-6, 0, 0], torso: [6, 0, 0] }, idle: 0.6 },
  grip: { dur: 6, bones: { ...arms(-6, -12), fore_l: [-10, 0, 0], fore_r: [-10, 0, 0], torso: [5, 0, 0], prop: [-4, 0, 0], head: [8, 0, 0] }, idle: 0.2 },
  to_chest: { dur: 8, hold: true, bones: { torso: [6, 0, 0], head: [8, 0, 0] }, hands: both(CHEST), idle: 0.3 },
  clasp: { dur: 5, bones: { head: [12, 0, 0] }, hands: both([0.02, -0.5, 0.5]), idle: 0.3 },
  grip_seat: { dur: 5, bones: { torso: [-6, 0, 0], head: [-5, 0, 0] }, hands: both(SEAT_BESIDE), grip: { l: PALM_DOWN_L, r: PALM_DOWN_R }, look: 'tari', idle: 0.3 },
  grip_both: { dur: 8, hold: true, bones: { torso: [-7, 0, 0] }, hands: both(RAIL), idle: 0.15 },
  grab_rail: { dur: 4, bones: { torso: [4, -8, 0] }, hands: { r: RAIL }, idle: 0.3 },
  let_go: { dur: 3.6, bones: { head: [10, -14, 0] }, hands: { r: [0.9, -0.3, 0.1] }, wobble: { bone: 'hand_r', axis: 0, amp: -24, freq: 0.28, cycles: 1 } },
  touch_rail: { dur: 2.8, bones: { torso: [6, -10, 0], head: [10, -12, 0] }, hands: { r: [0.62, -0.34, 0.7] } },
  palm_on_wood: { dur: 4.5, bones: { torso: [2, 0, -4], head: [13, -14, 0] }, hands: { r: SEAT_BESIDE }, grip: { r: PALM_DOWN_R }, idle: 0.4 },
  rest_hand: { dur: 5.5, bones: { head: [9, 0, 0] }, hands: { r: LAP_FAR }, grip: { r: PALM_DOWN_R }, idle: 0.4 },
  hand_on_engine: { dur: 5.5, bones: { torso: [2, 20, 0], head: [9, 14, 0] }, hands: { l: { to: 'engine_box', dy: 0.12 } }, grip: { l: PALM_DOWN_L } },
  hand_on_other: { dur: 3, bones: { torso: [5, 0, 0] }, hands: { r: { to: 'listener', dy: -0.22, far: 0.95 } }, look: 'listener' },
  shake_other: { dur: 2.4, bones: { torso: [8, 0, 0] }, hands: { r: { to: 'listener', dy: -0.22, far: 0.95 } }, wobble: { bone: 'arm_r', axis: 0, amp: 5, freq: 2.6 }, look: 'listener' },
  hold_other: { dur: 5, bones: { torso: [10, 0, 0], head: [10, 0, 0] }, hands: both([0.26, -0.22, 0.8]), grip: PALMS_IN, look: 'listener' },
  catch: { dur: 2.4, bones: { torso: [16, 0, 0] }, hands: { r: [0.2, 0.0, 0.98] }, look: 'listener', idle: 0 },
  cradle: { dur: 12, hold: true, bones: { torso: [8, 0, 0], head: [20, 8, 0] }, hands: { l: [0.0, -0.36, 0.36], r: [-0.06, -0.46, 0.36] }, wobble: { bone: 'torso', axis: 1, amp: 4, freq: 0.36 }, idle: 0.4 },
  shelter: { dur: 9, hold: true, bones: { torso: [26, 30, 0], head: [24, 0, 0] }, hands: both(CHEST), idle: 0.2 },
  hide_hands: { dur: 8, hold: true, bones: { torso: [4, 0, 0], head: [10, 0, 0] }, hands: both(BACK), idle: 0.3 },
  hand_to_back: { dur: 5, bones: { torso: [-6, 0, 0] }, hands: { r: BACK }, idle: 0.5 },
  wrist: { dur: 4, bones: { head: [22, 12, 0] }, hands: { l: [-0.08, -0.3, 0.5], r: [0.04, -0.44, 0.46] }, idle: 0.3 },
  wrist_cover: { dur: 6, hold: true, bones: { head: [8, 0, 0] }, hands: { l: [-0.04, -0.52, 0.48], r: [-0.1, -0.46, 0.5] }, idle: 0.3 },
  foot_up: { dur: 8, hold: true, bones: { leg_r: [-22, 0, 0], shin_r: [16, 0, 0], torso: [8, 0, 0] }, hands: { r: [0.3, -0.56, 0.62] } },

  // ------------------------------------------------------------ pointing, calling, greeting
  point: { dur: 3.4, bones: { head: [-3, 0, 0] }, hands: { r: [0.3, 0.02, 0.96] }, grip: { r: { fingers: [0, 0, 1], palm: [0, -1, 0] } } },
  point_at: { dur: 3.4, hands: { r: { to: 'look', far: 0.98 } } },
  beckon: { dur: 2.6, hands: { r: [0.3, 0.1, 0.78] }, wobble: { bone: 'fore_r', axis: 0, amp: 16, freq: 1.6 }, look: 'listener' },
  wave: { dur: 2.6, hands: { r: [0.6, 0.66, 0.3] }, grip: { r: PALM_OUT_R }, wobble: { bone: 'fore_r', axis: 2, amp: 20, freq: 2 }, look: 'listener' },
  wave_big: { dur: 4, stance: 1, hands: { r: [0.5, 0.84, 0.2] }, grip: { r: PALM_OUT_R }, wobble: { bone: 'arm_r', axis: 2, amp: 20, freq: 1.3 }, look: 'listener' },
  wave_off: { dur: 1.8, hands: { r: [0.36, -0.08, 0.76] }, wobble: { bone: 'fore_r', axis: 1, amp: 22, freq: 2 } },
  wave_on: { dur: 2, hands: { r: [0.34, -0.14, 0.7] }, wobble: { bone: 'fore_r', axis: 0, amp: 18, freq: 1.7 } },
  salute: { dur: 2.2, bones: { torso: [-4, 0, 0] }, hands: { r: BROW }, look: 'listener' },
  raise_hand: { dur: 2.6, hands: { r: [0.36, 0.3, 0.5] }, grip: { r: PALM_OUT_R } },
  call: { dur: 3, bones: { head: [-10, 0, 0], torso: [-4, 0, 0] }, hands: { r: [0.14, 0.24, 0.34] }, wobble: { bone: 'torso', axis: 0, amp: 2, freq: 2 }, look: 'listener' },
  knock: { dur: 2, stance: 1, hands: { r: [0.2, 0.16, 0.78] }, wobble: { bone: 'fore_r', axis: 0, amp: 16, freq: 3.2 } },

  // ------------------------------------------------------------ face and head
  cover_face: { dur: 8, hold: true, bones: { head: [16, 0, 0], torso: [8, 0, 0] }, hands: both(FACE), idle: 0.15 },
  cover_ears: { dur: 7, hold: true, bones: { head: [12, 0, 0], torso: [6, 0, 0] }, hands: both(EAR), idle: 0.15 },
  to_mouth: { dur: 4, bones: { head: [-3, 0, 0] }, hands: { r: MOUTH }, idle: 0.4 },
  to_ear: { dur: 4.5, bones: { head: [0, 0, -9] }, hands: { r: EAR }, idle: 0.3 },
  both_ears: { dur: 5, bones: { head: [6, 0, 0] }, hands: both(EAR), wobble: { bone: 'head', axis: 2, amp: 8, freq: 0.4 }, idle: 0.2 },
  brim_up: { dur: 2.5, bones: { head: [-8, 0, 0] }, hands: { r: BROW } },
  brim_down: { dur: 2.8, bones: { head: [14, 0, 0] }, hands: { r: BROW } },
  hood_down: { dur: 2.8, bones: { head: [16, 0, 0] }, hands: both([0.2, 0.52, 0.2]) },
  loosen: { dur: 3, bones: { head: [-6, 0, 6] }, hands: { r: [0.02, 0.06, 0.26] }, wobble: { bone: 'hand_r', axis: 1, amp: 14, freq: 1.4 } },
  look_sleeves: { dur: 3.5, bones: { head: [22, 0, 0] }, hands: both([0.2, -0.32, 0.66]) },

  // ------------------------------------------------------------ paper, pens, small things
  write: { dur: 2.8, bones: { head: [24, 0, 0], torso: [9, 0, 0] }, hands: { l: [0.02, -0.56, 0.5], r: [0.08, -0.5, 0.56] }, wobble: [{ bone: 'hand_r', axis: 1, amp: 12, freq: 3 }, { bone: 'fore_r', axis: 1, amp: 3, freq: 0.7 }], idle: 0.3 },
  pen_ready: { dur: 4, bones: { head: [6, 0, 0] }, hands: { l: [0.02, -0.56, 0.5], r: [0.1, -0.44, 0.56] }, look: 'listener', idle: 0.3 },
  read: { dur: 5, bones: { head: [24, 0, 0], torso: [5, 0, 0] }, hands: both([0.14, -0.4, 0.6]), grip: PALMS_UP, idle: 0.35 },
  read_up: { dur: 5, bones: { head: [-6, 0, 0] }, hands: both([0.14, 0.1, 0.66]), look: 'lantern', idle: 0.35 },
  turn_page: { dur: 2.2, bones: { head: [24, 0, 0], torso: [8, 0, 0] }, hands: { l: [0.1, -0.5, 0.56], r: [0.06, -0.48, 0.6] }, wobble: { bone: 'fore_r', axis: 1, amp: 16, freq: 0.5, cycles: 1 } },
  thumb_pages: { dur: 4, bones: { head: [24, 0, 0], torso: [8, 0, 0] }, hands: { l: [0.1, -0.5, 0.56], r: [0.06, -0.48, 0.6] }, wobble: { bone: 'fore_r', axis: 1, amp: 12, freq: 1.5 } },
  take_out: { dur: 3, bones: { head: [22, 0, 0], torso: [8, 0, 0] }, hands: { l: [0.1, -0.5, 0.56], r: [0.1, -0.34, 0.62] } },
  open_lap: { dur: 3.4, bones: { head: [22, 0, 0], torso: [9, 0, 0] }, hands: both([0.22, -0.52, 0.56]), wobble: { bone: 'arm_r', axis: 2, amp: 7, freq: 0.32, cycles: 1 }, idle: 0.4 },
  fold: { dur: 3.6, bones: { head: [22, 0, 0], torso: [7, 0, 0] }, hands: both([0.08, -0.48, 0.54]), wobble: [{ bone: 'fore_l', axis: 2, amp: 9, freq: 0.8 }, { bone: 'fore_r', axis: 2, amp: 9, freq: 0.8 }], idle: 0.4 },
  tear: { dur: 1.8, bones: { head: [16, 0, 0] }, hands: both([0.08, -0.34, 0.58]), wobble: [{ bone: 'fore_r', axis: 0, amp: 16, freq: 1.1, cycles: 1 }, { bone: 'fore_l', axis: 0, amp: -10, freq: 1.1, cycles: 1 }] },
  turn_over: { dur: 5, bones: { head: [22, 0, 0], torso: [5, 0, 0] }, hands: both([0.07, -0.5, 0.52]), wobble: [{ bone: 'hand_r', axis: 2, amp: 40, freq: 0.5 }, { bone: 'fore_r', axis: 0, amp: 4, freq: 0.5 }], idle: 0.3 },
  fiddle: { dur: 4, bones: { head: [22, 0, 0], torso: [8, 0, 0] }, hands: both([0.08, -0.5, 0.52]), wobble: [{ bone: 'hand_r', axis: 0, amp: 14, freq: 1.4 }, { bone: 'hand_l', axis: 0, amp: 9, freq: 1.1 }], idle: 0.4 },
  count: { dur: 4.5, bones: { head: [18, 0, 0] }, hands: { l: [0.1, -0.4, 0.56], r: [0.02, -0.34, 0.6] }, grip: { l: PALMS_UP.l }, wobble: { bone: 'fore_r', axis: 0, amp: 8, freq: 1.5 }, idle: 0.3 },
  count_fingers: { dur: 3.5, bones: { head: [10, 0, 0] }, hands: { l: [0.14, -0.1, 0.56], r: [0.02, -0.08, 0.6] }, grip: { l: { fingers: [0, 1, 0.2], palm: [0, 0, -1] } }, wobble: { bone: 'fore_r', axis: 0, amp: 9, freq: 1.2 }, look: 'listener' },
  check_lap: { dur: 4.5, bones: { head: [24, 0, 0], torso: [10, 0, 0], prop: [-12, 0, 0] }, hands: { r: [0.1, -0.5, 0.62] }, idle: 0.4 },
  cover_lap: { dur: 6, bones: { torso: [18, 0, 0], head: [16, 0, 0] }, hands: both([0.1, -0.5, 0.6]), grip: { l: PALM_DOWN_L, r: PALM_DOWN_R }, idle: 0.3 },
  pat: { dur: 2.4, bones: { head: [14, 0, 0] }, hands: { r: [0.14, -0.5, 0.6] }, grip: { r: PALM_DOWN_R }, wobble: { bone: 'fore_r', axis: 0, amp: 7, freq: 2 } },
  wipe: { dur: 3, bones: { torso: [14, 0, 0], head: [16, 0, 0] }, hands: { r: [0.2, -0.6, 0.8] }, grip: { r: PALM_DOWN_R }, wobble: { bone: 'arm_r', axis: 1, amp: 14, freq: 1.3 } },
  wring: { dur: 3.4, bones: { head: [20, 0, 0], torso: [8, 0, 0] }, hands: both([0.05, -0.44, 0.6]), wobble: [{ bone: 'hand_r', axis: 2, amp: 34, freq: 1 }, { bone: 'hand_l', axis: 2, amp: -34, freq: 1 }] },

  // ------------------------------------------------------------ reaching and working
  reach_down: { dur: 3.2, bones: { torso: [30, 0, 0], head: [16, 0, 0] }, hands: both(DOWN_FRONT) },
  reach_up: { dur: 2.6, bones: { head: [-14, 0, 0], torso: [-4, 0, 0] }, hands: { r: HIGH } },
  reach_fwd: { dur: 2.6, bones: { torso: [12, 0, 0] }, hands: { r: [0.22, -0.1, 0.96] } },
  reach_back: { dur: 4, bones: { torso: [0, -30, 0], head: [0, -30, 0] }, hands: { r: [0.8, -0.46, -0.4] }, grip: { r: PALM_DOWN_R } },
  twist: { dur: 2.6, bones: { torso: [12, 0, 0], head: [8, 0, 0] }, hands: { r: [0.2, -0.16, 0.94] }, wobble: { bone: 'hand_r', axis: 2, amp: 38, freq: 0.7, cycles: 1 } },
  press_button: { dur: 1.8, bones: { torso: [10, 0, 0], head: [12, 0, 0] }, hands: { r: [0.16, -0.46, 0.9] }, grip: { r: PALM_DOWN_R } },
  pour: { dur: 4, bones: { torso: [10, 0, 0], head: [16, 0, 0] }, hands: { l: [0.1, -0.5, 0.66], r: [0.12, -0.3, 0.72] }, wobble: { bone: 'hand_r', axis: 2, amp: 26, freq: 0.25, cycles: 1 } },
  rope: { dur: 4, stance: 1, bones: { torso: [18, 0, 0], head: [16, 0, 0] }, hands: both([0.14, -0.56, 0.72]), wobble: [{ bone: 'arm_l', axis: 0, amp: 9, freq: 1 }, { bone: 'arm_r', axis: 0, amp: -9, freq: 1 }] },
  throw: { dur: 2.4, stance: 1, bones: { torso: [6, 12, 0] }, hands: { r: [0.36, 0.2, 0.84] }, wobble: [{ bone: 'arm_r', axis: 0, amp: 34, freq: 0.5, cycles: 1 }, { bone: 'torso', axis: 1, amp: 14, freq: 0.5, cycles: 1 }] },
  pull: { dur: 3.6, stance: 1, bones: { torso: [8, 0, 0] }, hands: both([0.2, -0.1, 0.8]), wobble: [{ bone: 'torso', axis: 0, amp: 9, freq: 0.7 }, { bone: 'fore_l', axis: 0, amp: 12, freq: 0.7 }, { bone: 'fore_r', axis: 0, amp: 12, freq: 0.7 }] },
  lift: { dur: 3.4, bones: { torso: [22, 0, 0], head: [8, 0, 0] }, hands: both([0.2, -0.5, 0.74]), grip: PALMS_UP, wobble: { bone: 'torso', axis: 0, amp: -9, freq: 0.3, cycles: 1 } },
  carry: { dur: 9, hold: true, stance: 1, bones: { torso: [-4, 0, 0] }, hands: both([0.2, -0.46, 0.66]), grip: PALMS_UP, idle: 0.5 },
  lay_over: { dur: 3.6, bones: { torso: [24, 0, 0], head: [14, 0, 0] }, hands: both([0.3, -0.42, 0.86]), grip: { l: PALM_DOWN_L, r: PALM_DOWN_R } },
  sweep: { dur: 4.5, stance: 1, bones: { torso: [20, 0, 0], head: [18, 0, 0] }, hands: { l: [0.0, -0.3, 0.6], r: [0.1, -0.62, 0.72] }, wobble: [{ bone: 'torso', axis: 1, amp: 13, freq: 0.8 }, { bone: 'arm_r', axis: 1, amp: 10, freq: 0.8 }] },
  bail: { dur: 5, bones: { torso: [34, 0, 0], head: [6, 0, 0] }, hands: both([0.16, -0.76, 0.7]), wobble: [{ bone: 'torso', axis: 1, amp: 22, freq: 0.7 }, { bone: 'arm_r', axis: 0, amp: 16, freq: 0.7 }, { bone: 'arm_l', axis: 0, amp: 16, freq: 0.7 }] },
  fight_wheel: { dur: 3.4, bones: { torso: [10, 0, 0] }, wobble: [{ bone: 'torso', axis: 2, amp: 5, freq: 1.1 }, { bone: 'torso', axis: 1, amp: 5, freq: 0.8 }], wheel: 1, idle: 0.2 },
  steady_wheel: { dur: 5, bones: { torso: [7, 0, 0], head: [-4, 0, 0] }, look: 'ahead', wheel: 0.25, idle: 0.15 },
  whistle: { dur: 3.2, bones: { head: [4, 0, 0] }, hands: { l: [0.0, 0.14, 0.4], r: [0.04, 0.2, 0.36] }, wobble: { bone: 'hand_r', axis: 0, amp: 6, freq: 2.4 } },

  // ------------------------------------------------------------ sitting, standing, lying
  stand: { dur: 1.6, stance: 1, stay: true },
  stand_look: { dur: 4, stance: 1, stay: true, look: 'listener' },
  stand_watch: { dur: 8, stance: 1, stay: true, look: 'fog', idle: 0.3 },
  sit: { dur: 1.6, stance: 0, stay: true },
  sit_still: { dur: 8, hold: true, stance: 0, hands: both([0.3, -0.62, 0.7]), grip: { l: PALM_DOWN_L, r: PALM_DOWN_R }, idle: 0.08 },
  half_rise: { dur: 2.2, stance: 0.55, bones: { torso: [16, 0, 0] }, hands: both([0.5, -0.7, 0.3]) },
  lie_down: { dur: 90, hold: true, stance: 0, stay: true, bones: { hips: [-78, 0, 0], legs: [52, 0, 0], shins: [34, 0, 0], shin_r: [34, 0, 0], head: [16, 0, 0], ...arms(10, -4) }, idle: 0.3 },
  foot_tap: { dur: 4, wobble: { bone: 'shins', axis: 0, amp: 7, freq: 1.4 }, bones: { head: [18, 0, 0] } },

  // ------------------------------------------------------------ going somewhere
  walk_away: { dur: 6, stance: 1, stay: true, bones: { head: [14, 0, 0] }, move: { kind: 'away', dist: 6.5, gait: 'walk' } },
  go_slow: { dur: 8, stance: 1, stay: true, move: { kind: 'away', dist: 6, gait: 'slow' } },
  go_fast: { dur: 4.2, stance: 1, stay: true, move: { kind: 'away', dist: 8, gait: 'run' } },
  run_off: { dur: 3.6, stance: 1, stay: true, move: { kind: 'away', dist: 10, gait: 'run' } },
  hop_away: { dur: 5.5, stance: 1, stay: true, move: { kind: 'away', dist: 5, gait: 'hop' } },
  wade: { dur: 7, stance: 1, stay: true, hands: both([0.62, -0.3, 0.3]), move: { kind: 'away', dist: 5, gait: 'wade' } },
  carry_away: { dur: 7, stance: 1, stay: true, hands: both([0.2, -0.46, 0.66]), grip: PALMS_UP, move: { kind: 'away', dist: 6, gait: 'slow' } },
  come: { dur: 3.4, stance: 1, stay: true, move: { kind: 'in', dist: 3.4, gait: 'walk' } },
  come_slow: { dur: 5, stance: 1, stay: true, move: { kind: 'in', dist: 3.6, gait: 'slow' } },
  run_in: { dur: 3, stance: 1, stay: true, hands: { r: [0.5, 0.5, 0.4] }, move: { kind: 'in', dist: 8.5, gait: 'run' }, look: 'tari' },
  carry_in: { dur: 5, stance: 1, stay: true, hands: both([0.2, -0.46, 0.66]), grip: PALMS_UP, move: { kind: 'in', dist: 4.5, gait: 'slow' } },
  cross: { dur: 6, stance: 1, stay: true, hands: { r: RAIL }, bones: { head: [14, 0, 0] }, move: { kind: 'forth', dist: 3.2, gait: 'slow' } },
  lead: { dur: 7, stance: 1, stay: true, hands: { l: [0.5, -0.3, -0.5] }, bones: { head: [6, 30, 0] }, move: { kind: 'forth', dist: 3.2, gait: 'slow' } },
  pace: { dur: 9, stance: 1, stay: true, bones: { head: [20, 0, 0] }, move: { kind: 'pace', dist: 2.2, gait: 'slow' } },
  shuffle: { dur: 2.4, stance: 0, bones: { torso: [8, 0, -6] }, hands: both(SEAT_BESIDE), move: { kind: 'side', dist: 0.42, gait: 'slow' } },
  jump_off: { dur: 3.4, stance: 1, bones: { torso: [10, 0, 0] }, move: { kind: 'hop', dist: 1.1, gait: 'run' } },
  slip: { dur: 1.6, stance: 1, bones: { torso: [-14, 0, 9] }, hands: both([0.7, 0.2, 0.3]), move: { kind: 'hop', dist: 0.3, gait: 'run' }, idle: 0 },
} satisfies Record<string, ActDef>;

export type GestureName = keyof typeof GESTURES;

/** A table row: a gesture, with what is particular to this action. */
type Row = GestureName | readonly [GestureName, Partial<ActDef>];

/**
 * Actions with something of their own: a prop in the hand, somewhere to look,
 * a lap prop that goes. Everything else is in ACT_LIST below.
 */
const SPECIAL: Readonly<Record<string, Row>> = {
  offer_note: ['offer_both', { prop: 'banknote' }],
  press_note: 'press',
  lay_note: ['put_both', { prop: 'none' }],
  hold_note_to_light: ['hold_to_light', { prop: 'banknote' }],
  note_to_lamp: ['hold_to_light', { prop: 'banknote', dur: 6, hold: false }],
  pocket_note: 'to_pocket',
  take_note: 'take',
  open_locker: ['reach_down', { bones: { torso: [30, 0, 0], head: [16, 0, 0] } }],
  look_up: 'look_up',
  hug_basket: 'hug',
  leave_fish: 'put',
  check_tin: 'check_lap',
  // Things on the lap that leave with the gesture.
  give_bundle: ['give_both', {}],
  leave_with_cooler: ['carry_away', {}],
  // Tomorrow's pilot, one hand still steering in sleep.
  steer_asleep: ['sleep', { hands: { r: RAIL }, wobble: { bone: 'fore_r', axis: 1, amp: 9, freq: 0.3 } }],
  // Night 11, the two faces: the brim goes up and the face stays up, toward the pilot, while the shot lasts.
  lift_brim: ['brim_up', { dur: 16, hold: true, bones: { head: [-21, 0, 0], torso: [-12, 0, 0] }, hands: { r: [0.27, 0.5, 0.22] }, reachFor: 2.2, look: 'tari', idle: 0.3 }],
  look_at_lamp: 'look_lamp',
  look_at_radio: 'look_radio',
  point_radio: ['point_at', { look: 'radio' }],
  watch_lamp: 'look_lamp',
  walk_fog: ['go_slow', { look: 'fog' }],
  stand_post: 'stand_watch',
  stand_on_post: 'stand_watch',
  hand_on_engine: 'hand_on_engine',
  wake_ebi: ['shake_other', { look: 'ebi' }],
  hand_on_shoulder: ['hand_on_other', { look: 'tari' }],
  hold_tari: ['hold_other', { look: 'tari' }],
  hold_nengi: ['hold_other', { look: 'nengi' }],
  lift_nengi: ['hold_other', { look: 'nengi' }],
  cover_nengi: ['lay_over', { look: 'nengi' }],
  catch_hood: ['catch', { look: 'nengi' }],
  raise_glass: ['hold_high', { look: 'tari' }],
};

/** `gesture: action action ...` for every other action in the story. */
const ACT_LIST = `
nod: nod
small_nod: small_nod
nod_thanks: nod_thanks
shake_head: shake_head
look_down: look_down look_hands
look_away: look_away
look_back: look_back
turn: turn
turn_away: turn_away
half_turn: half_turn
almost_smile: almost_smile
soften: soften
listen: listen
freeze: freeze stop pen_stops stop_mouthing
mumble: mumble try_hum rehearse lower_voice
mouth_along: mouth_along
count_lips: count_lips
sleep: sleep asleep
nod_off: nod_off
stir: stir_in_sleep
wake: wake
lift_head: lift_head
head_down: head_down
eyes_shut: eyes_shut close_eyes
laugh: laugh laugh_wet
short_laugh: short_laugh
sigh: breathe_out
draw_breath: draw_breath
cough: cough
yawn: yawn
sniff: sniff
squint: squint
flinch: flinch
sulk: sulk
swallow: swallow_words
lean_in: lean_in
sit_back: sit_back
bow: small_bow
rock: rock
shoulder_bump: shoulder_bump
huddle: under_blanket
offer_one: offer_key give_ticket show_letter
offer_hand: offer_hand hand_down
give: give_letter give_parcel give_recorder give_report pass_torch send_word
give_both: give_photos give_hands pass_baby
share: share_fish tip_coins
take: receive_watch take_tea keep_card
take_both: take_baby take_report hold_baby
put: lay_ticket lay_watch put_down_watch key_on_counter notebook_on_sill leave_note shelve_bundle
put_both: leave_old_ledger show_ledger open_ledger open_old_ledger
show: show_key show_finger show_hand show_ring show_glass
show_hands: show_hands
turn_hands: turn_hands
hold_up: hold_key_up hold_up_list hold_lamp read_book
hold_high: hold_jacket_high raise_extinguisher lamp_up
hands_up: hands_up
pocket: hand_to_pocket
pat_pocket: tap_pocket touch_pocket
cover_chest: cover_pocket
hug: hug_basin hug_flask hug_bag hug_extinguisher hug_propeller shield_file
hold: hold_cooler hold_bag hold_books hold_cap hold_cuffs hold_dead_mic hold_order hold_rag hold_key gather_books
grip: grip_bag grip_file grip_flask grip_whistle grip_box close_fist
to_chest: save_suitcase
clasp: close_hands close_bag close_flask lock_locker
grip_seat: grip_seat
grip_both: grip_both hook_elbows
grab_rail: grab_rail hold_rail
let_go: let_go unpeel_fingers
touch_rail: touch_rail child_greets_boat
palm_on_wood: palm_on_wood
rest_hand: hand_on_file touch_coins
reach_back: hand_on_blanket
catch: catch_jacket
cradle: rock_baby feed turn_baby
shelter: shelter_child
hide_hands: hide_hands
hand_to_back: hand_to_back
wrist: check_watch check_bare_wrist read_watch turn_watch compare_watches second_watch unbuckle_watch
wrist_cover: cover_wrist
foot_up: foot_on_cooler foot_on_gunwale
point: point
beckon: beckon
wave: wave
wave_big: wave_boats wave_list wave_torch wave_bucket
wave_off: wave_off
wave_on: wave_on
salute: salute
raise_hand: raise_hand lift_hand
call: call_out call_back shout_from_bank shout_street
knock: knock ring_gate_bell
cover_face: cover_face
cover_ears: cover_ears
to_mouth: lift_whistle
whistle: play_whistle
to_ear: phone
both_ears: listen_watches
brim_up: cap_on page_from_cap
brim_down: lower_brim pull_scarf scarf_low
hood_down: hood_down
loosen: loosen
look_sleeves: look_at_sleeves
write: write write_debt write_ledger write_note write_notebook sign_old_ledger mark_book mark_books copy_log tick_list
pen_ready: pen_ready uncap_pen
read: read read_list read_old_ledger count_lines
turn_page: turn_page
thumb_pages: thumb_pages turn_pages
take_out: draw_page draw_bag untie_bag
open_lap: open_file open_flask unfold_paper unwrap_book
fold: fold_blanket fold_envelope fold_letter fold_note
tear: tear_ticket tear_page
turn_over: turn_key turn_keys compare_keys hide_blade bend_blade
fiddle: check_torch torch clip_wires
count: count count_coins pretend_count
count_fingers: count_fingers
check_lap: check_cooler
cover_lap: cover_page
pat: pat_extinguisher polish_gauge
wipe: wipe_seat mop
wring: wring_cuff
reach_down: fuel_boat strip_cot
reach_up: reach_bell reach_lamp
twist: radio_knob radio_low stove_off try_key
press_button: press_record
pour: pour_tea pour_fuel
rope: coil_rope tie tie_up untie hold_rope lift_rope hang_bunting cast_off cast_bow_rope
throw: throw_line throw_rope cast_rope miss_post push_off
pull: pull_wheel open_gate open_shutter
lift: lift_cooler lift_sacks
carry: carry_transmitter
carry_in: bring_pot return_bucket
lay_over: blanket
sweep: sweep_step
bail: bail
fight_wheel: fight_wheel
steady_wheel: hold_line
stand_look: at_door wait_ladder stand_in_boat
sit: take_seat sit_crate sit_deck sit_on_carton sit_steps
sit_still: sit_still
half_rise: half_rise
lie_down: lie_down
foot_tap: count_steps
walk_away: walk_away back_to_booth walk_gate_road
go_slow: walk_resort_road leave_seat
go_fast: go go_to_station leave_fast
run_off: run_off
hop_away: hop_away hop_up_steps
wade: wade
come: come_to_edge arrive climb_down
come_slow: come_down
run_in: run run_torch
cross: cross_walkway
lead: lead_across
pace: pace_plot
shuffle: make_room move_away
jump_off: jump_off
slip: slip
`;

/**
 * For ids the story adds later: the first pattern that matches the whole id
 * wins, so the particular come before the general.
 */
const VERBS: ReadonlyArray<readonly [RegExp, GestureName]> = [
  [/^(run|rush|dash|chase)_(in|up_to|to|down|aboard)/, 'run_in'],
  [/^(run|rush|dash|flee)/, 'run_off'],
  [/^(wade)/, 'wade'],
  [/^(hop)/, 'hop_away'],
  [/^(come|arrive|approach|climb_down|step_down|walk_(in|up_to|down|to_boat))/, 'come'],
  [/^(walk|go|leave|step_off|climb_out|move_off|head)_?/, 'walk_away'],
  [/^(cross)/, 'cross'],
  [/^(pace|measure)/, 'pace'],
  [/^(jump_off|jump_out)/, 'jump_off'],
  [/^(slip|stumble|trip)/, 'slip'],
  [/^(make_room|move_(away|along|over)|shuffle|slide)/, 'shuffle'],
  [/^(lie|lay_down)/, 'lie_down'],
  [/^(half_rise|start_up)/, 'half_rise'],
  [/^(stand|rise|get_up)/, 'stand'],
  [/^(sit_still)/, 'sit_still'],
  [/^(sit|take_seat|settle)/, 'sit'],
  [/^(sleep|asleep|doze)/, 'sleep'],
  [/^(nod_off)/, 'nod_off'],
  [/^(wake|stir)/, 'wake'],
  [/^(offer_hand|hand_down|help)/, 'offer_hand'],
  [/^(offer|hold_out)/, 'offer_one'],
  [/^(give|hand_over|pass|send|share)/, 'give'],
  [/^(take|receive|accept|keep)/, 'take'],
  [/^(pocket|tuck)/, 'to_pocket'],
  [/^(hand_to_pocket|hand_in_pocket)/, 'pocket'],
  [/^(tap|touch|pat)_pocket/, 'pat_pocket'],
  [/^(hold_up|show_hands|turn_hands)$/, 'show_hands'],
  [/^(hold_up|hold_high|raise|lift_up|hoist)/, 'hold_up'],
  [/^(show|present|display)/, 'show'],
  [/^(lay|put|place|leave|set_down|shelve|drop)/, 'put'],
  [/^(hug|shield|clutch|shelter)/, 'hug'],
  [/^(grip_seat|brace)/, 'grip_seat'],
  [/^(grab|hold)_(rail|gunwale|side)/, 'grab_rail'],
  [/^(grip|squeeze|clench|close_fist)/, 'grip'],
  [/^(hold|carry|keep_hold|gather)/, 'hold'],
  [/^(close|shut|lock|clasp)/, 'clasp'],
  [/^(open|unfold|unwrap|untie|undo)/, 'open_lap'],
  [/^(point)/, 'point'],
  [/^(beckon|call_over)/, 'beckon'],
  [/^(wave_off|shoo|dismiss)/, 'wave_off'],
  [/^(wave)/, 'wave'],
  [/^(salute)/, 'salute'],
  [/^(call|shout|yell|cry_out)/, 'call'],
  [/^(knock|ring|beat)/, 'knock'],
  [/^(cover_face|hide_face)/, 'cover_face'],
  [/^(cover_ears)/, 'cover_ears'],
  [/^(cover|hide)/, 'cover_lap'],
  [/^(eyes_shut|close_eyes|shut_eyes)/, 'eyes_shut'],
  [/^(lift_brim|cap_on|hat_on)/, 'brim_up'],
  [/^(lower_brim|hood|pull_scarf|scarf)/, 'brim_down'],
  [/^(write|sign|mark|copy|tick|note_down|scribble)/, 'write'],
  [/^(read|study|scan)/, 'read'],
  [/^(turn_page|turn_pages|thumb)/, 'thumb_pages'],
  [/^(fold|roll_up)/, 'fold'],
  [/^(tear|rip)/, 'tear'],
  [/^(count)/, 'count'],
  [/^(check|inspect|examine|look_in)/, 'check_lap'],
  [/^(wipe|mop|polish|dry)/, 'wipe'],
  [/^(wring|twist_cloth)/, 'wring'],
  [/^(pour|fill|fuel)/, 'pour'],
  [/^(tie|coil|knot|cast_off|untie)/, 'rope'],
  [/^(throw|cast|toss|push_off)/, 'throw'],
  [/^(pull|haul|heave|drag)/, 'pull'],
  [/^(lift|pick_up|raise_up)/, 'lift'],
  [/^(reach_up|reach_bell|reach_lamp)/, 'reach_up'],
  [/^(reach)/, 'reach_fwd'],
  [/^(turn_(key|knob|dial)|radio|twist|switch)/, 'twist'],
  [/^(press|push|click)/, 'press_button'],
  [/^(sweep)/, 'sweep'],
  [/^(bail|scoop)/, 'bail'],
  [/^(fight|wrestle)/, 'fight_wheel'],
  [/^(nod)/, 'nod'],
  [/^(shake_head|refuse)/, 'shake_head'],
  [/^(look_up)/, 'look_up'],
  [/^(look_down|look_at_(feet|hands|shoes|floor))/, 'look_down'],
  [/^(look_back|glance_back)/, 'look_back'],
  [/^(look_away|avoid)/, 'look_away'],
  [/^(turn_away|turn_back|face_away)/, 'turn_away'],
  [/^(turn|face)/, 'turn'],
  [/^(lean_in|lean_close|whisper|lower_voice)/, 'lean_in'],
  [/^(laugh|chuckle|giggle)/, 'laugh'],
  [/^(sigh|breathe_out|exhale|slump)/, 'sigh'],
  [/^(breathe_in|draw_breath|gasp)/, 'draw_breath'],
  [/^(cough|sneeze)/, 'cough'],
  [/^(yawn)/, 'yawn'],
  [/^(flinch|start|jump|wince)/, 'flinch'],
  [/^(freeze|stop|go_still|stiffen)/, 'freeze'],
  [/^(smile|almost_smile|grin)/, 'almost_smile'],
  [/^(listen|tilt_head)/, 'listen'],
  [/^(mumble|mutter|hum|rehearse|mouth)/, 'mumble'],
  [/^(rock|sway)/, 'rock'],
  [/^(bow)/, 'bow'],
  [/^(soften|relax|ease)/, 'soften'],
];

/** What an action nobody has drawn yet looks like: a small lift of a hand and a tilt of the head. */
export const GENERIC_ACT: ActDef = { dur: 2.2, bones: { arm_r: [-16, 0, 4], fore_r: [-14, 0, 0], hand_r: [-10, 0, 0], head: [5, 0, 4], torso: [3, 0, 0] } };

function build(): Map<string, ActDef> {
  const out = new Map<string, ActDef>();
  const G: Readonly<Record<string, ActDef>> = GESTURES;
  for (const line of ACT_LIST.split('\n')) {
    const at = line.indexOf(':');
    if (at < 0) continue;
    const gesture = line.slice(0, at).trim();
    const def = G[gesture];
    if (!def) throw new Error(`acts.ts: no gesture "${gesture}"`);
    for (const id of line.slice(at + 1).trim().split(/\s+/)) if (id) out.set(id, def);
  }
  for (const [id, row] of Object.entries(SPECIAL)) {
    if (typeof row === 'string') out.set(id, G[row] as ActDef);
    else out.set(id, { ...(G[row[0]] as ActDef), ...row[1] });
  }
  return out;
}

/** Every action with a gesture chosen by hand. */
export const ACTS: ReadonlyMap<string, ActDef> = build();

export type ActSource = 'table' | 'verb' | 'generic';

/** The gesture for an action id, and how it was found. */
export function resolveAct(action: string): { def: ActDef; via: ActSource; gesture: string } {
  const def = ACTS.get(action);
  if (def) return { def, via: 'table', gesture: action };
  for (const [re, name] of VERBS) if (re.test(action)) return { def: (GESTURES as Record<string, ActDef>)[name] as ActDef, via: 'verb', gesture: name };
  return { def: GENERIC_ACT, via: 'generic', gesture: 'generic' };
}

/**
 * Actions the stage answers by moving somebody between places it knows
 * (stage.ts BOARD, LEAVE, RETURN and the named seats). They never reach a
 * gesture; the person walks there on their own legs (people.ts).
 */
export const STAGE_MOVES = /^(board|jump_aboard|step_aboard|climb_aboard|leave|step_off|go_ashore|get_off|climb_out|walk_off|go_up|return|come_back|step_back_aboard|sit_engine_box|sit_post|sit_bench|stand$|sit$)/;

/**
 * Things that are part of a person's own model and that the story takes away:
 * who has nothing on their lap on which night, and which act hands the thing
 * on the lap to somebody else.
 */
export const LAP_RULES: {
  /** `<who>`: nights (13 = the epilogue) on which the lap is empty from the start. */
  readonly empty: Readonly<Record<string, readonly number[]>>;
  /** `<who>:<action>` -> whose lap is emptied by it. */
  readonly takes: Readonly<Record<string, string>>;
  /** `<who>:<action>` -> whose lap is filled again by it. */
  readonly gives: Readonly<Record<string, string>>;
  /** The `takes` after which the one who acts is seen carrying the thing away. */
  readonly carried: readonly string[];
} = {
  // Night 2: "No basket." "Fire has fried everything I own. Even the basket."
  empty: { risi: [2] },
  // "Dauda, carry this basket."
  takes: { 'dauda:leave_with_basket': 'risi', 'ebi:leave_with_cooler': 'ebi' },
  gives: {},
  carried: ['dauda:leave_with_basket'],
};
