/**
 * Kelewe as data: every building, what it looks like and, above all, its
 * light. The town is seen mostly as lights across the water, so each important
 * building has a light the player can learn: a colour AND a shape AND a rhythm
 * AND a place, never colour alone. When a later night switches one off, the
 * gap is noticed.
 *
 * No three.js here. `townMesh.ts` turns this into geometry; `lights.ts` turns
 * the lamps into glows and reflections; `TownState` holds what is lit.
 */
import { PALETTE } from './env';
import { FAR_JETTY, JETTY_DECK_Y, OLD_JETTY } from './layout';

export type Side = 'old' | 'far' | 'gate';
export type LightShape = 'point' | 'soft' | 'bar' | 'tall' | 'cross' | 'star';
export type LightRhythm = 'steady' | 'blink' | 'flicker' | 'pulse' | 'double';

export interface LampDef {
  /** Position relative to the building's origin (its centre on the ground), before rotation. */
  readonly at: readonly [number, number, number];
  readonly color: number;
  /** Radius of the glow in metres. */
  readonly size: number;
  /** Brightness; 1 is an ordinary window. */
  readonly power: number;
  readonly shape: LightShape;
  readonly rhythm: LightRhythm;
  /** Seconds per cycle for blink, pulse and flicker. */
  readonly period?: number;
  /** Share of the cycle a blink is on. */
  readonly duty?: number;
  readonly phase?: number;
  /** 0 = no streak on the water. Larger = more important when the water has to choose. */
  readonly reflect?: number;
  /** Width in metres of the thing this lamp stands for (a row of windows reflects as a wide band). */
  readonly spread?: number;
  /** Lights the ground and walls near it (jetty lamps). */
  readonly casts?: boolean;
  /** Never drawn smaller than this many pixels: a landmark stays a shape across the lagoon. */
  readonly minPixels?: number;
  /** Lit only in this state of its building (`burned`: the ember; `wedding`: the bulb strings...). */
  readonly when?: BuildingState;
}

export type BuildingKind =
  | 'house'
  | 'shop'
  | 'clinic'
  | 'station'
  | 'market'
  | 'booth'
  | 'school'
  | 'hall'
  | 'pool'
  | 'gate-lamp'
  | 'jetty'
  | 'tank'
  | 'resort-wing'
  | 'resort-lobby'
  | 'promenade'
  | 'road'
  | 'gate'
  | 'gate-cabin';

export interface WindowsDef {
  readonly rows: number;
  readonly cols: number;
  readonly color: number;
  /** Share of windows that are lit. */
  readonly lit: number;
  readonly seed: number;
  /** Window size in metres [width, height]. */
  readonly size?: readonly [number, number];
}

export interface BuildingDef {
  /** Stable name used by the story: `town.set('mama-risi', { lit: false })`. */
  readonly id: string;
  readonly title: string;
  readonly side: Side;
  readonly kind: BuildingKind;
  /** Centre on the map and the height of the ground under it. */
  readonly x: number;
  readonly z: number;
  readonly ground: number;
  /** Width (across the view from the lagoon), depth, wall height. */
  readonly w: number;
  readonly d: number;
  readonly h: number;
  /** Radians about Y. 0 = front faces +Z (towards the lagoon from the Old Jetty side). */
  readonly rot: number;
  readonly wall: number;
  readonly roof: number;
  readonly roofKind: 'flat' | 'pitch' | 'shed';
  readonly windows?: WindowsDef;
  readonly lamps: readonly LampDef[];
  /** One line on how to recognise its light. Shown in the debug panel; documents the design. */
  readonly signature?: string;
  /** Which switch its lights are on. Defaults to its own id. Houses share a switch per neighbourhood. */
  readonly group?: string;
}

/** Lamp colours. None of them is Nengi's yellow. */
export const LAMP = {
  kerosene: 0xff8a3c,
  warmWindow: 0xffc58a,
  dimAmber: 0xe89a58,
  tvBlue: 0x8fb4ff,
  bareBulb: 0xfff0d2,
  clinicGreen: 0xb8ffd6,
  mastRed: 0xff3524,
  guyAmber: 0xff9440,
  onAir: 0xff5a48,
  fluorescent: 0xcfe6ff,
  champagne: 0xfff0cf,
  resortWhite: 0xe6f0ff,
  balcony: 0xffcf9a,
  sodium: 0xff7a1e,
  headlight: 0xf2f6ff,
  tail: 0xff2a1a,
  jettyLamp: 0xffd9a0,
  farJettyLamp: 0xdcecff,
  canoe: 0xffa85a,
  netLamp: 0x9fe8c8,
  beacon: 0xff4a2a,
  poolCyan: 0x6fe0e6,
  partyPink: 0xff6fae,
  partyBlue: 0x7fb8ff,
  partyGreen: 0x8dffa6,
  partyOrange: 0xff9a4a,
  candle: 0xffb070,
  ember: 0xff4a18,
  smoke: 0x8fa2ac,
  /** Smoke where the ember still lights it from below. */
  smokeWarm: 0xb08a78,
  gateLamp: 0xeaf4ff,
  /** White water under a raised shutter. */
  spill: 0xc4dcdc,
  poleLamp: 0xffb46a,
  crowdLantern: 0xffb878,
} as const;

/** Heights of the land. */
export const GROUND = { old: 2.3, oldHill: 31, far: 2.6, gate: 3.2 } as const;

/** The shore lines: the lagoon edge on each side. */
export const SHORE = { oldZ: -38, farZ: 2188, gateX: -1060 } as const;

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const WALLS = [0x6f7d76, 0x8a7a62, 0x9a8f7c, 0x58706e, 0x7c6a5c, 0xa39a86, 0x64756a] as const;
const ROOFS = [0x5a4a40, 0x6a5148, 0x4a5356, 0x7a4a3a, 0x555d5a] as const;

function houses(): BuildingDef[] {
  const out: BuildingDef[] = [];
  const rand = rng(1140);
  // Kept clear for the landmarks along the waterfront.
  const reserved: Array<[number, number]> = [
    [-36, -8], // Mama Risi and the jetty head
    [28, 100], // market
    [-96, -50], // clinic
    [-134, -102], // wedding hall
    [90, 124], // radio station
  ];
  let n = 0;
  for (let row = 0; row < 4; row++) {
    const z = SHORE.oldZ - 16 - row * 27;
    let x = -345 + rand() * 12;
    while (x < 345) {
      const w = 6.5 + rand() * 5.5;
      const d = 6 + rand() * 3.5;
      const two = rand() < 0.22 + row * 0.05;
      const h = two ? 5.6 + rand() * 1.2 : 2.9 + rand() * 0.9;
      const cx = x + w / 2;
      const blocked = row === 0 && reserved.some(([a, b]) => cx + w / 2 > a && cx - w / 2 < b);
      const gap = rand() < 0.14;
      if (!blocked && !gap) {
        const group = cx < -115 ? 'homes-west' : cx > 115 ? 'homes-east' : 'homes-centre';
        const warm = rand();
        out.push({
          id: `home-${n++}`,
          title: 'Home',
          side: 'old',
          kind: 'house',
          x: cx,
          z: z + (rand() - 0.5) * 7,
          ground: GROUND.old + row * 0.9,
          w,
          d,
          h,
          rot: (rand() - 0.5) * 0.22,
          wall: WALLS[Math.floor(rand() * WALLS.length)] as number,
          roof: ROOFS[Math.floor(rand() * ROOFS.length)] as number,
          roofKind: rand() < 0.8 ? 'pitch' : 'shed',
          windows: {
            rows: two ? 2 : 1,
            cols: Math.max(2, Math.round(w / 2.8)),
            color: warm < 0.12 ? LAMP.tvBlue : warm < 0.5 ? LAMP.dimAmber : LAMP.warmWindow,
            lit: 0.34 + rand() * 0.3,
            seed: Math.floor(rand() * 1e6),
          },
          lamps: [],
          group,
        });
      }
      x += w + 2.5 + rand() * 7;
    }
  }
  return out;
}

/** The radio mast: its height, where the guy wires leave it (share of the height) and how far out they are pegged. */
export const MAST = { height: 64, guyTop: 0.74, guyReach: 24 } as const;

/** How far the middle of each pier is from the moored ferry's centre line. */
export const JETTY_OFFSET = 6.3;

const jx = OLD_JETTY.x;
const jz = OLD_JETTY.z;
const fx = FAR_JETTY.x;
const fz = FAR_JETTY.z;

const LANDMARKS: BuildingDef[] = [
  {
    id: 'old-jetty-lamp',
    title: 'Old Jetty lamp',
    side: 'old',
    kind: 'jetty',
    x: jx - JETTY_OFFSET,
    z: jz - 16,
    ground: 0,
    w: 4,
    d: 46,
    h: JETTY_DECK_Y,
    rot: 0,
    wall: 0x6b5a48,
    roof: 0x7a6a56,
    roofKind: 'flat',
    lamps: [
      {
        at: [1.5, JETTY_DECK_Y + 4.1, 21.6],
        color: LAMP.jettyLamp,
        size: 1.5,
        power: 3.4,
        shape: 'star',
        rhythm: 'steady',
        reflect: 3,
        casts: true,
        minPixels: 2.6,
      },
    ],
    signature: 'One warm lamp on a tall post at the very end of the jetty, low over the water, steady.',
  },
  {
    id: 'ticket-booth',
    title: "Dauda's ticket booth",
    side: 'old',
    kind: 'booth',
    x: jx - JETTY_OFFSET - 0.9,
    z: jz - 25,
    ground: JETTY_DECK_Y,
    w: 2.2,
    d: 2.2,
    h: 2.5,
    rot: 0,
    wall: 0x2f6f6c,
    roof: 0x7a3b2c,
    roofKind: 'shed',
    lamps: [
      {
        at: [0, 2.15, 1.5],
        color: LAMP.bareBulb,
        size: 0.6,
        power: 2.6,
        shape: 'point',
        rhythm: 'steady',
        reflect: 1.4,
        casts: true,
      },
    ],
    signature: 'A single bare white bulb, small and hard, halfway along the jetty.',
  },
  {
    id: 'mama-risi',
    title: "Mama Risi's shop",
    side: 'old',
    kind: 'shop',
    x: -23,
    z: SHORE.oldZ - 9,
    ground: GROUND.old,
    w: 9,
    d: 7,
    h: 3.3,
    rot: 0.06,
    wall: 0x8c6b4a,
    roof: 0x6a4034,
    roofKind: 'shed',
    lamps: [
      {
        at: [0, 2.0, 4.6],
        color: LAMP.kerosene,
        size: 5.4,
        power: 4.2,
        shape: 'soft',
        rhythm: 'flicker',
        period: 0.9,
        reflect: 5.2,
        spread: 9,
        casts: true,
        minPixels: 7.5,
      },
      // What is left after the fire: one ember low in the ruin, and smoke standing over it.
      // One ember: small, deep red, breathing. The only light left where the widest glow in town used to be.
      { at: [1.2, 1.3, 2.2], color: LAMP.ember, size: 0.8, power: 3.2, shape: 'point', rhythm: 'pulse', period: 3.7, reflect: 1.3, minPixels: 2.8, when: 'burned' },
      { at: [0.6, 1.8, 1.6], color: LAMP.ember, size: 3.4, power: 0.42, shape: 'soft', rhythm: 'pulse', period: 5.3, phase: 0.3, when: 'burned' },
      // A thin column of smoke standing over the ruin, leaning down the wind and catching the jetty lamp:
      // soft puffs that overlap, each a little further over and a little fainter. Seen from mid-lagoon as a grey thread.
      ...Array.from({ length: 11 }, (_, i): LampDef => ({
        at: [0.5 + i * i * 0.16, 3.6 + i * 3.4, -0.2 * i],
        color: i < 2 ? LAMP.smokeWarm : LAMP.smoke,
        size: 3.4 + i * 0.5,
        power: 0.62 - i * 0.04,
        shape: 'soft',
        rhythm: 'pulse',
        period: 6 + (i % 4) * 1.9,
        phase: i * 0.37,
        minPixels: 2.2 + i * 0.22,
        when: 'burned',
      })),
      { at: [-2.6, 2.3, 4.9], color: LAMP.kerosene, size: 0.5, power: 2.2, shape: 'point', rhythm: 'flicker', period: 0.7, phase: 0.4 },
      { at: [2.4, 2.3, 4.9], color: LAMP.kerosene, size: 0.5, power: 2.0, shape: 'point', rhythm: 'flicker', period: 1.1, phase: 0.7 },
    ],
    signature: 'A wide, low, orange kerosene glow under an awning at the foot of the jetty, always flickering.',
  },
  {
    id: 'clinic',
    title: 'The clinic',
    side: 'old',
    kind: 'clinic',
    x: -73,
    z: SHORE.oldZ - 16,
    ground: GROUND.old,
    w: 20,
    d: 9,
    h: 4.2,
    rot: -0.04,
    wall: 0xc9d2cc,
    roof: 0x56666a,
    roofKind: 'flat',
    windows: { rows: 1, cols: 6, color: LAMP.clinicGreen, lit: 1, seed: 4, size: [1.5, 1.3] },
    lamps: [
      {
        at: [0, 6.8, 2.6],
        color: LAMP.clinicGreen,
        size: 2.6,
        power: 3.4,
        shape: 'cross',
        rhythm: 'steady',
        reflect: 2.8,
        minPixels: 5.5,
      },
    ],
    signature: 'A steady green-white cross above a long row of pale green windows, to the left of the jetty seen from the water.',
  },
  {
    id: 'market',
    title: 'The market',
    side: 'old',
    kind: 'market',
    x: 64,
    z: SHORE.oldZ - 9,
    ground: GROUND.old,
    w: 62,
    d: 9,
    h: 3.1,
    rot: 0,
    wall: 0x5d5346,
    roof: 0x4d5a5c,
    roofKind: 'shed',
    lamps: [
      ...Array.from({ length: 13 }, (_, i): LampDef => {
        const t = i / 12;
        // A string between poles: it sags between each pair.
        const sag = Math.sin(((t * 4) % 1) * Math.PI) * 0.55;
        return {
          at: [-29 + t * 58, 4.7 - sag, 5.6],
          color: i % 4 === 2 ? 0xffe3b8 : LAMP.warmWindow,
          size: 0.55,
          power: 1.9,
          shape: 'point',
          rhythm: 'steady',
        };
      }),
      { at: [0, 4.3, 5.6], color: LAMP.warmWindow, size: 1, power: 2.4, shape: 'soft', rhythm: 'steady', reflect: 2.2, spread: 52 },
    ],
    signature: 'A long sagging string of small bulbs along the waterfront, to the right of the jetty seen from the water.',
  },
  {
    id: 'radio-station',
    title: "Midnight Sunny's radio station",
    side: 'old',
    kind: 'station',
    x: 106,
    z: SHORE.oldZ - 30,
    ground: GROUND.old + 0.9,
    w: 11,
    d: 8,
    h: 4,
    rot: 0,
    wall: 0x7b8790,
    roof: 0x3f4a50,
    roofKind: 'flat',
    lamps: [
      {
        at: [5.5, MAST.height, 0],
        color: LAMP.mastRed,
        size: 2.2,
        power: 5.2,
        shape: 'star',
        rhythm: 'blink',
        period: 3.2,
        duty: 0.5,
        reflect: 3.6,
        minPixels: 5.5,
      },
      // Steady reds down the mast: with the blink on top, a dotted red line no other light makes.
      { at: [5.5, MAST.height * 0.75, 0], color: LAMP.mastRed, size: 0.9, power: 2.6, shape: 'point', rhythm: 'steady', minPixels: 2.6 },
      { at: [5.5, MAST.height * 0.5, 0], color: LAMP.mastRed, size: 0.9, power: 2.6, shape: 'point', rhythm: 'steady', minPixels: 2.6 },
      { at: [5.5, MAST.height * 0.25, 0], color: LAMP.mastRed, size: 0.9, power: 2.4, shape: 'point', rhythm: 'steady', minPixels: 2.6, reflect: 1.4 },
      // Small ambers down the two guy wires that face the water: with the reds they draw a tall narrow tent.
      ...[-1, 1].flatMap((side): LampDef[] =>
        [0.3, 0.6, 0.9].map((t): LampDef => ({
          at: [5.5 + side * (0.6 + (MAST.guyReach - 0.6) * t), MAST.height * MAST.guyTop * (1 - t), 0.6 + (MAST.guyReach - 0.6) * t],
          color: LAMP.guyAmber,
          size: 0.5,
          power: 1.7,
          shape: 'point',
          rhythm: 'steady',
          minPixels: 1.9,
        })),
      ),
      { at: [-1.8, 2.5, 4.2], color: LAMP.onAir, size: 1.2, power: 2.4, shape: 'bar', rhythm: 'steady', reflect: 0.8 },
    ],
    signature: 'The tallest thing in town: a slow red blink on top of the mast, three steady reds in a line below it, small ambers down its guy wires like a tent, a red bar at its foot.',
  },
  {
    id: 'school',
    title: 'The school on high ground',
    side: 'old',
    kind: 'school',
    x: 208,
    z: SHORE.oldZ - 196,
    ground: GROUND.oldHill,
    w: 34,
    d: 9,
    h: 6.4,
    rot: -0.1,
    wall: 0xb9b3a0,
    roof: 0x5c4a40,
    roofKind: 'pitch',
    windows: { rows: 2, cols: 9, color: LAMP.fluorescent, lit: 0.78, seed: 9, size: [2.2, 1.2] },
    lamps: [
      { at: [0, 4.6, 5], color: LAMP.fluorescent, size: 2.0, power: 1.6, shape: 'bar', rhythm: 'steady', reflect: 1.6, spread: 30, minPixels: 3 },
      // The row of classroom windows: seven cold dots in a level line, high above every other light.
      ...Array.from({ length: 7 }, (_, i): LampDef => ({
        at: [-14.4 + i * 4.8, 4.7, 5.1],
        color: LAMP.fluorescent,
        size: 0.9,
        power: 2.3,
        shape: 'point',
        rhythm: 'steady',
        minPixels: 2.5,
      })),
      // Opened as a shelter: every room lit, lanterns in the yard.
      { at: [0, 4.6, 5.2], color: LAMP.fluorescent, size: 3.4, power: 3.2, shape: 'bar', rhythm: 'steady', reflect: 2, spread: 30, minPixels: 4.5, when: 'open' },
      { at: [-12, 1.6, 9], color: LAMP.crowdLantern, size: 0.6, power: 2, shape: 'point', rhythm: 'flicker', period: 0.8, minPixels: 1.6, when: 'open' },
      { at: [-3, 1.6, 10.5], color: LAMP.crowdLantern, size: 0.6, power: 2, shape: 'point', rhythm: 'flicker', period: 1.1, phase: 0.3, minPixels: 1.6, when: 'open' },
      { at: [6, 1.6, 9.5], color: LAMP.crowdLantern, size: 0.6, power: 2, shape: 'point', rhythm: 'flicker', period: 0.9, phase: 0.6, minPixels: 1.6, when: 'open' },
      { at: [14, 1.6, 10], color: LAMP.crowdLantern, size: 0.6, power: 2, shape: 'point', rhythm: 'flicker', period: 1.3, phase: 0.8, minPixels: 1.6, when: 'open' },
    ],
    signature: 'High above everything else on the hill: a level row of seven cold blue-white classroom windows.',
  },
  {
    id: 'wedding-hall',
    title: 'The wedding hall',
    side: 'old',
    kind: 'hall',
    x: -118,
    z: SHORE.oldZ - 13,
    ground: GROUND.old,
    w: 16,
    d: 9,
    h: 5.2,
    rot: 0.03,
    wall: 0xb7a98c,
    roof: 0x6a4034,
    roofKind: 'pitch',
    windows: { rows: 1, cols: 5, color: LAMP.warmWindow, lit: 1, seed: 61, size: [1.2, 2.6] },
    lamps: [
      { at: [0, 2.6, 4.8], color: LAMP.warmWindow, size: 1.8, power: 1.8, shape: 'bar', rhythm: 'steady', reflect: 1.5, spread: 12, minPixels: 2.4 },
      // The wedding: two strings of coloured bulbs from the gable down to poles by the water.
      ...Array.from({ length: 16 }, (_, i): LampDef => {
        const side = i < 8 ? -1 : 1;
        const t = ((i % 8) + 0.5) / 8;
        const sag = Math.sin(t * Math.PI) * 0.8;
        return {
          at: [side * (1 + t * 11), 8.4 - t * 4.6 - sag, 4.6 + t * 9],
          color: [LAMP.bareBulb, LAMP.partyPink, LAMP.warmWindow, LAMP.partyBlue][i % 4] as number,
          size: 0.5,
          power: 2.2,
          shape: 'point',
          rhythm: 'steady',
          minPixels: 1.5,
          when: 'wedding',
        };
      }),
      { at: [0, 5.2, 9], color: LAMP.warmWindow, size: 2.6, power: 2.2, shape: 'soft', rhythm: 'steady', reflect: 2.2, spread: 22, minPixels: 3, when: 'wedding' },
    ],
    signature: 'Five tall warm windows under a steep roof, left of the clinic seen from the water. On the wedding night, two strings of coloured bulbs fan out from its gable.',
  },
  {
    id: 'water-tank',
    title: 'Water tank',
    side: 'old',
    kind: 'tank',
    x: -168,
    z: SHORE.oldZ - 58,
    ground: GROUND.old + 2,
    w: 6,
    d: 6,
    h: 15,
    rot: 0,
    wall: 0x4d5a5c,
    roof: 0x3a4446,
    roofKind: 'flat',
    lamps: [],
  },
  // ---- Far Shore ---------------------------------------------------------
  {
    id: 'far-jetty-lamp',
    title: 'Far jetty lamp',
    side: 'far',
    kind: 'jetty',
    x: fx - JETTY_OFFSET,
    z: fz + 16,
    ground: 0,
    w: 4,
    d: 46,
    h: JETTY_DECK_Y,
    rot: 0,
    wall: 0x8d9290,
    roof: 0xa3a7a2,
    roofKind: 'flat',
    lamps: [
      {
        at: [1.5, JETTY_DECK_Y + 4.4, -21.6],
        color: LAMP.farJettyLamp,
        size: 1.5,
        power: 3.6,
        shape: 'star',
        rhythm: 'steady',
        reflect: 3,
        casts: true,
        minPixels: 2.6,
      },
      { at: [-1.7, JETTY_DECK_Y + 1.0, -8], color: LAMP.farJettyLamp, size: 0.45, power: 1.6, shape: 'point', rhythm: 'steady', casts: true },
      { at: [-1.7, JETTY_DECK_Y + 1.0, 6], color: LAMP.farJettyLamp, size: 0.45, power: 1.6, shape: 'point', rhythm: 'steady' },
      { at: [-1.7, JETTY_DECK_Y + 1.0, 20], color: LAMP.farJettyLamp, size: 0.45, power: 1.6, shape: 'point', rhythm: 'steady' },
    ],
    signature: 'A cold white lamp on a post at the end of the concrete pier, with small bollard lights behind it.',
  },
  {
    id: 'resort-west',
    title: 'The resort, west wing',
    side: 'far',
    kind: 'resort-wing',
    x: -62,
    z: SHORE.farZ + 78,
    ground: GROUND.far + 1.5,
    w: 86,
    d: 18,
    h: 15.5,
    rot: Math.PI + 0.07,
    wall: 0xd7d2c4,
    roof: 0x8a8f8c,
    roofKind: 'flat',
    windows: { rows: 4, cols: 16, color: LAMP.champagne, lit: 0.66, seed: 21, size: [1.7, 1.9] },
    lamps: [{ at: [8, 8, 9.5], color: LAMP.champagne, size: 2.5, power: 2.4, shape: 'soft', rhythm: 'steady', reflect: 2.8, spread: 60 }],
    signature: 'A long block that steps down from four floors to two, ruled into rows of champagne balcony doors: far more regular than anything on the Old Jetty side.',
  },
  {
    id: 'resort-east',
    title: 'The resort, east wing',
    side: 'far',
    kind: 'resort-wing',
    x: 96,
    z: SHORE.farZ + 86,
    ground: GROUND.far + 1.5,
    w: 86,
    d: 18,
    h: 15.5,
    rot: Math.PI - 0.1,
    wall: 0xd7d2c4,
    roof: 0x8a8f8c,
    roofKind: 'flat',
    windows: { rows: 4, cols: 16, color: LAMP.resortWhite, lit: 0.6, seed: 22, size: [1.7, 1.9] },
    lamps: [{ at: [-8, 8, 9.5], color: LAMP.resortWhite, size: 2.5, power: 2.4, shape: 'soft', rhythm: 'steady', reflect: 2.8, spread: 60 }],
    signature: 'The same stepped rows, cooler white, on the other side of the lobby.',
  },
  {
    id: 'resort-lobby',
    title: 'The resort lobby and the balcony',
    side: 'far',
    kind: 'resort-lobby',
    x: 17,
    z: SHORE.farZ + 70,
    ground: GROUND.far + 1.5,
    w: 30,
    d: 22,
    h: 23,
    rot: Math.PI,
    wall: 0xe2dccb,
    roof: 0x8a8f8c,
    roofKind: 'flat',
    windows: { rows: 1, cols: 5, color: LAMP.balcony, lit: 1, seed: 23, size: [4.2, 4.6] },
    lamps: [
      { at: [0, 17.5, 12.5], color: LAMP.balcony, size: 3.2, power: 3.0, shape: 'soft', rhythm: 'steady', reflect: 2.6, spread: 16 },
      { at: [0, 26.5, 0], color: LAMP.resortWhite, size: 1.2, power: 3.2, shape: 'star', rhythm: 'pulse', period: 6, reflect: 1, minPixels: 2.4 },
      // The power is out: one candle in the lobby doorway.
      { at: [-3, 2.2, 11.6], color: LAMP.candle, size: 0.7, power: 3.6, shape: 'point', rhythm: 'flicker', period: 0.6, reflect: 3.4, minPixels: 4.2, when: 'candle' },
      { at: [-3, 2.4, 11.2], color: LAMP.candle, size: 2.6, power: 0.5, shape: 'soft', rhythm: 'flicker', period: 0.8, phase: 0.3, minPixels: 6, when: 'candle' },
      // Flooded: the terrace is black water, so the lobby's doors are doubled in it down to the lagoon,
      // and a few chairs' worth of pale flotsam catches the light.
      { at: [0, 1.25, 20], color: LAMP.balcony, size: 4.6, power: 2.6, shape: 'bar', rhythm: 'flicker', period: 2.3, reflect: 3, spread: 26, minPixels: 6.5, when: 'flooded' },
      { at: [0, 5.5, 16], color: LAMP.balcony, size: 3.4, power: 1.5, shape: 'tall', rhythm: 'flicker', period: 3.1, phase: 0.2, minPixels: 4.5, when: 'flooded' },
      { at: [-9, 1.25, 26], color: LAMP.balcony, size: 1.6, power: 1.2, shape: 'bar', rhythm: 'flicker', period: 1.7, phase: 0.4, minPixels: 2.6, when: 'flooded' },
      { at: [10, 1.25, 30], color: LAMP.balcony, size: 1.6, power: 1.1, shape: 'bar', rhythm: 'flicker', period: 2.9, phase: 0.7, minPixels: 2.6, when: 'flooded' },
      // The party: coloured bulbs strung along the terrace, beating slowly.
      ...Array.from({ length: 14 }, (_, i): LampDef => ({
        at: [-26 + i * 4, 5.2 - Math.sin(((i % 4) / 3) * Math.PI) * 0.5, 24],
        color: [LAMP.partyPink, LAMP.partyBlue, LAMP.partyOrange, LAMP.partyGreen][i % 4] as number,
        size: 0.6,
        power: 2.6,
        shape: 'point',
        rhythm: 'pulse',
        period: 1.6,
        phase: (i % 4) * 0.25,
        minPixels: 1.9,
        when: 'party',
      })),
      { at: [0, 5, 24], color: LAMP.partyPink, size: 2.4, power: 1.8, shape: 'soft', rhythm: 'pulse', period: 3.2, reflect: 2.2, spread: 50, when: 'party' },
    ],
    signature: 'The tallest block on the Far Shore: one warm balcony high up, and a slow white pulse on the roof.',
  },
  {
    id: 'resort-pool',
    title: 'The resort pool',
    side: 'far',
    kind: 'pool',
    x: 17,
    z: SHORE.farZ + 40,
    ground: GROUND.far + 1.5,
    w: 30,
    d: 11,
    h: 0.5,
    rot: Math.PI,
    wall: 0xd7d2c4,
    roof: 0x2f8f96,
    roofKind: 'flat',
    lamps: [
      { at: [0, 0.9, 0], color: LAMP.poolCyan, size: 2.6, power: 1.5, shape: 'bar', rhythm: 'pulse', period: 7, reflect: 1.8, spread: 26, minPixels: 3.4 },
    ],
    signature: 'Low between the two wings, at the foot of the lobby: a wide bar of pool light, the only blue-green on the Far Shore, breathing slowly.',
  },
  {
    id: 'promenade',
    title: 'The resort beach lights',
    side: 'far',
    kind: 'promenade',
    x: 18,
    z: SHORE.farZ + 16,
    ground: GROUND.far,
    w: 250,
    d: 4,
    h: 3.4,
    rot: Math.PI,
    wall: 0x3a4446,
    roof: 0x3a4446,
    roofKind: 'flat',
    lamps: [
      ...Array.from({ length: 15 }, (_, i): LampDef => ({
        at: [-119 + i * 17, 3.6, 0],
        color: LAMP.resortWhite,
        size: 0.6,
        power: 2.0,
        shape: 'point',
        rhythm: 'steady',
      })),
      { at: [-60, 3.4, 0], color: LAMP.resortWhite, size: 0.8, power: 1.4, shape: 'point', rhythm: 'steady', reflect: 1.6, spread: 110 },
      { at: [60, 3.4, 0], color: LAMP.resortWhite, size: 0.8, power: 1.4, shape: 'point', rhythm: 'steady', reflect: 1.6, spread: 110 },
    ],
    signature: 'An evenly spaced line of small cold lamps right along the beach.',
  },
  {
    id: 'road',
    title: 'The road out',
    side: 'far',
    kind: 'road',
    x: 330,
    z: SHORE.farZ + 60,
    ground: GROUND.far + 3,
    w: 420,
    d: 8,
    h: 7,
    rot: Math.PI - 0.16,
    wall: 0x2a3234,
    roof: 0x2a3234,
    roofKind: 'flat',
    lamps: Array.from({ length: 6 }, (_, i): LampDef => ({
      at: [-190 + i * 76, 7.4 + (5 - i) * 2.1, 0],
      color: LAMP.fluorescent,
      size: 0.9,
      power: 1.9,
      shape: 'point',
      rhythm: 'steady',
      reflect: i === 1 ? 0.9 : 0,
    })),
    signature: 'A sparse climbing line of street lamps leading away to the left, with headlights moving along it.',
  },
  // ---- Gate Nine ---------------------------------------------------------
  {
    id: 'gate-nine',
    title: 'Gate Nine',
    side: 'gate',
    kind: 'gate',
    x: SHORE.gateX,
    z: 720,
    ground: 0,
    w: 310,
    d: 26,
    h: 37,
    rot: Math.PI / 2,
    wall: 0x4a5354,
    roof: 0x3a4244,
    roofKind: 'flat',
    lamps: [
      // Nine work-lights, one on each pier but the last: the line stops short of shutter nine,
      // where the single white lamp hangs lower, alone.
      ...Array.from({ length: 9 }, (_, i): LampDef => ({
        at: [-145.8 + i * 32.4, 41.5, 12],
        color: LAMP.sodium,
        size: 1.7,
        power: 3.4,
        shape: 'star',
        rhythm: 'steady',
        minPixels: 3.2,
      })),
      { at: [-82, 41, 12], color: LAMP.sodium, size: 2, power: 2.6, shape: 'soft', rhythm: 'steady', reflect: 2.6, spread: 120 },
      { at: [48, 41, 12], color: LAMP.sodium, size: 2, power: 2.6, shape: 'soft', rhythm: 'steady', reflect: 2.6, spread: 120 },
      { at: [0, 58, 0], color: LAMP.beacon, size: 1.5, power: 3.6, shape: 'point', rhythm: 'pulse', period: 2.2, reflect: 1, minPixels: 2.6 },
      // Open: white water boils out under every raised shutter, and two amber warning lamps flash on the tower.
      ...Array.from({ length: 9 }, (_, i): LampDef => ({
        at: [-129.6 + i * 32.4, 2.2, 15],
        color: LAMP.spill,
        size: 2.4,
        power: 1.5,
        shape: 'bar',
        rhythm: 'flicker',
        period: 0.5 + (i % 3) * 0.13,
        phase: i * 0.21,
        minPixels: 3.4,
        when: 'open',
      })),
      { at: [0, 2.4, 15], color: LAMP.spill, size: 2.4, power: 1.5, shape: 'soft', rhythm: 'steady', reflect: 3, spread: 260, when: 'open' },
      { at: [-5, 52, 3], color: LAMP.guyAmber, size: 1.3, power: 3.6, shape: 'point', rhythm: 'blink', period: 1.1, duty: 0.45, minPixels: 3, when: 'open' },
      { at: [5, 52, 3], color: LAMP.guyAmber, size: 1.3, power: 3.6, shape: 'point', rhythm: 'blink', period: 1.1, duty: 0.45, phase: 0.5, minPixels: 3, when: 'open' },
    ],
    signature: 'A long dark wall upstream with a level row of nine orange sodium work-lights and a quick red beacon on its tower. Open: a line of white water at its foot and two amber lamps flashing in turn.',
  },
  {
    id: 'gate-lamp',
    title: 'The lamp over shutter nine',
    side: 'gate',
    kind: 'gate-lamp',
    x: SHORE.gateX + 13,
    z: 720 - 129.6,
    ground: 0,
    w: 1,
    d: 1,
    h: 31,
    rot: Math.PI / 2,
    wall: 0x3a4244,
    roof: 0x3a4244,
    roofKind: 'flat',
    lamps: [
      { at: [0, 31, 0], color: LAMP.gateLamp, size: 1.9, power: 4.4, shape: 'star', rhythm: 'steady', reflect: 3.4, minPixels: 5 },
      { at: [0, 31, 0], color: LAMP.gateLamp, size: 2.1, power: 5, shape: 'star', rhythm: 'double', period: 4.5, reflect: 3.6, minPixels: 5.6, when: 'signal' },
    ],
    signature: 'One cold white lamp alone over the last shutter, away from the row of orange work-lights. As a signal it blinks twice, then waits.',
  },
  {
    id: 'gate-cabin',
    title: "Boma's control cabin",
    side: 'gate',
    kind: 'gate-cabin',
    x: SHORE.gateX + 6,
    z: 720 + 118,
    ground: 38,
    w: 9,
    d: 7,
    h: 4.4,
    rot: Math.PI / 2,
    wall: 0x69777a,
    roof: 0x3a4244,
    roofKind: 'shed',
    windows: { rows: 1, cols: 3, color: LAMP.warmWindow, lit: 1, seed: 5, size: [1.9, 1.5] },
    lamps: [{ at: [0, 2.4, 3.9], color: LAMP.warmWindow, size: 1.6, power: 2.4, shape: 'bar', rhythm: 'steady', reflect: 1.2, spread: 5 }],
    signature: 'One warm window on top of the gate, at its downstream end: the only homely light upstream.',
  },
];

export const BUILDINGS: readonly BuildingDef[] = [...LANDMARKS, ...houses()];

/** The neighbourhood switches houses share, and the switches for things that are not buildings. */
export const EXTRA_GROUPS = ['homes-west', 'homes-centre', 'homes-east', 'canoes', 'nets', 'traffic', 'boats', 'jetty-crowd'] as const;

/**
 * Switches that start off. `boats`: the row of boats with pole lamps gathered
 * off the Old Jetty. `jetty-crowd`: people with lanterns on the jetty. For
 * both, `lit` is also how many have come: 0.5 shows half of them.
 */
export const DEFAULT_OFF: readonly string[] = ['boats', 'jetty-crowd'];

/** How many boats and lanterns a full gathering has. */
export const GATHERING = { boats: 9, crowd: 12 } as const;

/**
 * What a building can be.
 *
 *   lit      its ordinary night
 *   dark     lights out
 *   burned   lights out, walls charred (Mama Risi's shop: also an ember and smoke)
 *   flooded  water has come in (the resort lobby); lights stay as they were
 *   candle   lights out but for one candle (the resort lobby)
 *   party    lit, plus party lights (the resort lobby)
 *   wedding  lit, plus bunting and bulb strings (the wedding hall)
 *   open     lit, every room, lanterns outside (the school as a shelter); for Gate Nine: shutters raised
 *   signal   its lamp blinks twice, waits, and again (the gate lamp)
 */
export type BuildingState = 'lit' | 'dark' | 'burned' | 'flooded' | 'candle' | 'party' | 'wedding' | 'open' | 'signal';

/** States in which a building's ordinary lights are out. */
const LIGHTS_OUT: readonly BuildingState[] = ['dark', 'burned', 'candle', 'signal'];

/**
 * The special states each building has something to show for. Each one is a
 * switch of its own, named `<id>:<state>`, which `TownState.set` turns on and
 * off; lamps and geometry made for that state hang on it.
 */
export const STATE_EXTRAS: Readonly<Record<string, readonly BuildingState[]>> = {
  'mama-risi': ['burned'],
  'wedding-hall': ['wedding'],
  'resort-lobby': ['party', 'candle', 'flooded'],
  school: ['open'],
  'gate-nine': ['open'],
  'gate-lamp': ['signal'],
};

/** The switch that holds a building's special state. */
export const extraId = (id: string, state: BuildingState): string => `${id}:${state}`;

export interface GroupStatus {
  /** 0..1 how much of its light is on. */
  lit: number;
  state: BuildingState;
}

/** How many separate switches the shaders support. */
export const MAX_GROUPS = 48;

/** Reserved switch numbers for the ferry's own glows. */
export const FERRY_GROUPS = { radio: MAX_GROUPS - 2, lantern: MAX_GROUPS - 1 } as const;

/**
 * Which lights are on. One entry per landmark and per neighbourhood; the story
 * flips them, and the town, the glows and the reflections all follow.
 */
export class TownState {
  readonly ids: readonly string[];
  private readonly status = new Map<string, GroupStatus>();
  private readonly listeners = new Set<(id: string, status: Readonly<GroupStatus>) => void>();
  private readonly extras: Readonly<Record<string, readonly BuildingState[]>>;

  constructor(
    buildings: readonly BuildingDef[] = BUILDINGS,
    extra: readonly string[] = EXTRA_GROUPS,
    stateExtras: Readonly<Record<string, readonly BuildingState[]>> = STATE_EXTRAS,
  ) {
    const ids: string[] = [];
    for (const b of buildings) {
      const g = b.group ?? b.id;
      if (!ids.includes(g)) ids.push(g);
    }
    for (const g of extra) if (!ids.includes(g)) ids.push(g);
    const kept: Record<string, readonly BuildingState[]> = {};
    for (const [id, states] of Object.entries(stateExtras)) {
      if (!ids.includes(id)) continue;
      kept[id] = states;
      for (const st of states) ids.push(extraId(id, st));
    }
    this.extras = kept;
    if (ids.length > MAX_GROUPS - 2) throw new Error(`Too many light groups: ${ids.length}`);
    this.ids = ids;
    for (const id of ids) this.status.set(id, this.initial(id));
  }

  private initial(id: string): GroupStatus {
    const off = id.includes(':') || DEFAULT_OFF.includes(id);
    return off ? { lit: 0, state: 'dark' } : { lit: 1, state: 'lit' };
  }

  /** Position of a group in the shaders' switch array. */
  index(id: string): number {
    const i = this.ids.indexOf(id);
    if (i < 0) throw new Error(`Unknown building or light group "${id}". Known: ${this.ids.join(', ')}`);
    return i;
  }

  has(id: string): boolean {
    return this.status.has(id);
  }

  get(id: string): Readonly<GroupStatus> {
    const s = this.status.get(id);
    if (!s) throw new Error(`Unknown building or light group "${id}". Known: ${this.ids.join(', ')}`);
    return s;
  }

  /** The special states `id` can show (beyond lit, dark and a dimmed light). */
  statesOf(id: string): readonly BuildingState[] {
    return this.extras[id] ?? [];
  }

  /**
   * Switch a building. `lit` may be true/false or 0..1 (a dimmed light; for
   * `boats` and `jetty-crowd`, how many have gathered). `state` picks one of
   * the states listed at `BuildingState`: `'dark'`, `'burned'`, `'candle'` and
   * `'signal'` put the ordinary lights out, `'flooded'` leaves them as they
   * were, the others light them. A state the building has nothing special
   * for (see `STATE_EXTRAS`) still sets its lights.
   */
  set(id: string, patch: { lit?: boolean | number; state?: BuildingState }): Readonly<GroupStatus> {
    const s = this.status.get(id);
    if (!s) throw new Error(`Unknown building or light group "${id}". Known: ${this.ids.join(', ')}`);
    if (patch.state !== undefined) {
      s.state = patch.state;
      s.lit = LIGHTS_OUT.includes(patch.state) ? 0 : patch.state === 'flooded' ? s.lit : 1;
      for (const st of this.extras[id] ?? []) {
        const e = this.status.get(extraId(id, st));
        if (!e) continue;
        e.lit = st === patch.state ? 1 : 0;
        e.state = e.lit > 0 ? 'lit' : 'dark';
      }
    }
    if (patch.lit !== undefined) {
      s.lit = typeof patch.lit === 'boolean' ? (patch.lit ? 1 : 0) : Math.min(1, Math.max(0, patch.lit));
      if (patch.state === undefined) {
        if (s.lit === 0 && s.state === 'lit') s.state = 'dark';
        else if (s.lit > 0 && s.state === 'dark') s.state = 'lit';
      }
    }
    for (const fn of this.listeners) fn(id, s);
    return s;
  }

  /** The first night: every landmark and home lit, nothing burned, nobody gathered. */
  reset(): void {
    for (const id of this.ids) {
      if (id.includes(':')) continue;
      const start = this.initial(id);
      this.set(id, { state: start.state, lit: start.lit });
    }
  }

  /** A plain copy for saving or for tools. */
  snapshot(): Record<string, GroupStatus> {
    const out: Record<string, GroupStatus> = {};
    for (const id of this.ids) out[id] = { ...this.get(id) };
    return out;
  }

  onChange(fn: (id: string, status: Readonly<GroupStatus>) => void): () => void {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }
}

/**
 * The gate lamp's signal as a one-off: brightness 0..1 at `seconds` after it
 * starts. Two flashes and then dark. For a story beat that wants exactly one
 * signal: drive `town.set('gate-lamp', { lit: gateSignalAt(t) })` for two seconds.
 */
export function gateSignalAt(seconds: number): number {
  const flash = (from: number): number => (seconds >= from && seconds < from + 0.32 ? 1 : 0);
  return Math.max(flash(0), flash(0.62));
}

/** Every lamp colour in use, for the test that keeps Nengi's yellow reserved. */
export function allLampColors(): number[] {
  const out = new Set<number>(Object.values(LAMP));
  for (const b of BUILDINGS) {
    for (const l of b.lamps) out.add(l.color);
    if (b.windows) out.add(b.windows.color);
  }
  return [...out];
}

/** True if a colour is too close to Nengi's yellow to be used for anything else. */
export function tooCloseToNengiYellow(color: number): boolean {
  const r = (color >> 16) & 255;
  const g = (color >> 8) & 255;
  const b = color & 255;
  const nr = (PALETTE.nengiYellow >> 16) & 255;
  const ng = (PALETTE.nengiYellow >> 8) & 255;
  const nb = PALETTE.nengiYellow & 255;
  // A saturated yellow: red and green both high and close together, blue low.
  const saturatedYellow = r > 200 && g > 185 && b < 110 && Math.abs(r - g) < 60;
  // 40: lantern gold (#ffb65c), the palette's other warm colour, is 47 away from the boots and must pass.
  return saturatedYellow || Math.hypot(r - nr, g - ng, b - nb) < 40;
}
