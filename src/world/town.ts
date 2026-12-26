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
export type LightRhythm = 'steady' | 'blink' | 'flicker' | 'pulse';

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
}

export type BuildingKind =
  | 'house'
  | 'shop'
  | 'clinic'
  | 'station'
  | 'market'
  | 'booth'
  | 'school'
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
    [106, 140], // radio station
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
        size: 3.4,
        power: 2.6,
        shape: 'soft',
        rhythm: 'flicker',
        period: 0.9,
        reflect: 3,
        spread: 5,
        casts: true,
      },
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
        size: 2.1,
        power: 3.2,
        shape: 'cross',
        rhythm: 'steady',
        reflect: 2.6,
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
    x: 122,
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
        at: [5.5, 52, 0],
        color: LAMP.mastRed,
        size: 1.5,
        power: 4.2,
        shape: 'point',
        rhythm: 'blink',
        period: 3.2,
        duty: 0.5,
        reflect: 2.4,
      },
      { at: [5.5, 27, 0], color: LAMP.mastRed, size: 0.8, power: 2.2, shape: 'point', rhythm: 'steady' },
      { at: [-1.8, 2.5, 4.2], color: LAMP.onAir, size: 1.2, power: 2.4, shape: 'bar', rhythm: 'steady', reflect: 0.8 },
    ],
    signature: 'The tallest thing in town: a slow red blink on top of the mast, a small steady red halfway down, a red bar at its foot.',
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
    windows: { rows: 2, cols: 9, color: LAMP.fluorescent, lit: 0.5, seed: 9, size: [2.2, 1.2] },
    lamps: [
      { at: [0, 4.6, 5], color: LAMP.fluorescent, size: 2.0, power: 2.0, shape: 'bar', rhythm: 'steady', reflect: 1.2, spread: 24 },
    ],
    signature: 'High above everything else on the hill: a long, cold, blue-white bar of classroom windows.',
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
    windows: { rows: 4, cols: 16, color: LAMP.champagne, lit: 0.9, seed: 21, size: [2.6, 1.9] },
    lamps: [{ at: [0, 9, 9.5], color: LAMP.champagne, size: 2.5, power: 2.6, shape: 'soft', rhythm: 'steady', reflect: 2.8, spread: 74 }],
    signature: 'Four ruler-straight rows of champagne-white windows, far brighter and more regular than anything on the Old Jetty side.',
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
    windows: { rows: 4, cols: 16, color: LAMP.resortWhite, lit: 0.86, seed: 22, size: [2.6, 1.9] },
    lamps: [{ at: [0, 9, 9.5], color: LAMP.resortWhite, size: 2.5, power: 2.6, shape: 'soft', rhythm: 'steady', reflect: 2.8, spread: 74 }],
    signature: 'The same four rows, cooler white, on the other side of the lobby.',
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
      { at: [0, 26.5, 0], color: LAMP.resortWhite, size: 1.2, power: 3.2, shape: 'star', rhythm: 'pulse', period: 6, reflect: 1 },
    ],
    signature: 'The tallest block on the Far Shore: one warm balcony high up, and a slow white pulse on the roof.',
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
      ...Array.from({ length: 10 }, (_, i): LampDef => ({
        at: [-146 + i * 32.4, 41.5, 12],
        color: LAMP.sodium,
        size: 1.5,
        power: 3.0,
        shape: 'star',
        rhythm: 'steady',
      })),
      { at: [-60, 41, 12], color: LAMP.sodium, size: 2, power: 2.6, shape: 'soft', rhythm: 'steady', reflect: 2.6, spread: 130 },
      { at: [70, 41, 12], color: LAMP.sodium, size: 2, power: 2.6, shape: 'soft', rhythm: 'steady', reflect: 2.6, spread: 130 },
      { at: [0, 58, 0], color: LAMP.beacon, size: 1.5, power: 3.6, shape: 'point', rhythm: 'pulse', period: 2.2, reflect: 1 },
    ],
    signature: 'A long dark wall upstream with a level row of orange sodium work-lights and a quick red beacon on its tower.',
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
export const EXTRA_GROUPS = ['homes-west', 'homes-centre', 'homes-east', 'canoes', 'nets', 'traffic'] as const;

export type BuildingState = 'lit' | 'dark' | 'burned' | 'flooded';

export interface GroupStatus {
  /** 0..1 how much of its light is on. */
  lit: number;
  state: BuildingState;
}

/** How many separate switches the shaders support. */
export const MAX_GROUPS = 40;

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

  constructor(buildings: readonly BuildingDef[] = BUILDINGS, extra: readonly string[] = EXTRA_GROUPS) {
    const ids: string[] = [];
    for (const b of buildings) {
      const g = b.group ?? b.id;
      if (!ids.includes(g)) ids.push(g);
    }
    for (const g of extra) if (!ids.includes(g)) ids.push(g);
    if (ids.length > MAX_GROUPS - 2) throw new Error(`Too many light groups: ${ids.length}`);
    this.ids = ids;
    for (const id of ids) this.status.set(id, { lit: 1, state: 'lit' });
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

  /**
   * Switch a building. `lit` may be true/false or 0..1 (a dimmed light).
   * `state: 'burned'` puts the lights out and chars the walls; `'dark'` only
   * puts the lights out; `'lit'` restores them.
   */
  set(id: string, patch: { lit?: boolean | number; state?: BuildingState }): Readonly<GroupStatus> {
    const s = this.status.get(id);
    if (!s) throw new Error(`Unknown building or light group "${id}". Known: ${this.ids.join(', ')}`);
    if (patch.state !== undefined) {
      s.state = patch.state;
      s.lit = patch.state === 'lit' ? 1 : patch.state === 'flooded' ? s.lit : 0;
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

  /** Everything on, nothing burned. */
  reset(): void {
    for (const id of this.ids) this.set(id, { state: 'lit', lit: 1 });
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
  return saturatedYellow || Math.hypot(r - nr, g - ng, b - nb) < 60;
}
