/**
 * The places the story goes to when it leaves the boat: the back of Mama
 * Risi's shop, the clinic steps, a room by the water, the wedding hall's
 * ladder, the staff gate and the gate road on the Far Shore, the resort
 * balcony, the road out, and Gate Nine (the abutment and its bell, the
 * chained hand wheel, the gap in the rail, the gatehouse door and its room).
 *
 * The town of `townMesh.ts` already has the buildings; this file dresses
 * them so a camera can stand close, and says where people stand (`SPOTS`)
 * and where things are (`ANCHORS`). All of it is one mesh with the scenery
 * material (one draw call). Things the story switches on (`# show:buses`,
 * `# show:torches_hill`...) hang on light groups of their own, `PLACE_GROUPS`,
 * so they cost nothing while they are off.
 */
import type { BufferGeometry } from 'three';
import { MeshBuilder } from './build';
import { FAR_JETTY, JETTY_DECK_Y } from './layout';
import type { LightDef } from './lights';
import { BUILDINGS, EXTRA_GROUPS, GROUND, JETTY_OFFSET, LAMP, MAX_GROUPS, SHORE, TownState, type BuildingDef } from './town';

type V3 = readonly [number, number, number];

/** Switches of this file's own (all start off). `lit` 0..1 is also "how many": torches and boats come one by one. */
export const PLACE_GROUPS = ['x-hill', 'x-gateroad', 'x-buses', 'x-truck', 'x-flood', 'x-launch', 'x-farboats', 'x-tonye', 'x-room', 'x-risi'] as const;
export type PlaceGroup = (typeof PLACE_GROUPS)[number];

/** The town's switches plus this file's. If the shaders run out of switches, the last of ours are dropped (their things never show). */
export class PlacesTown extends TownState {
  constructor() {
    super(BUILDINGS, PlacesTown.groups());
    this.placesOff();
  }

  private static groups(): string[] {
    const room = Math.max(0, MAX_GROUPS - 2 - new TownState().ids.length);
    return [...EXTRA_GROUPS, ...PLACE_GROUPS.slice(0, room)];
  }

  private placesOff(): void {
    for (const id of PLACE_GROUPS) if (this.has(id) && this.get(id).lit > 0) this.set(id, { lit: 0 });
  }

  override reset(): void {
    super.reset();
    this.placesOff();
  }
}

const building = (id: string): BuildingDef => {
  const b = BUILDINGS.find((x) => x.id === id);
  if (!b) throw new Error(`places: no building "${id}"`);
  return b;
};

const SHOP = building('mama-risi');
const CLINIC = building('clinic');
const STATION = building('radio-station');
const HALL = building('wedding-hall');
const SCHOOL = building('school');
const LOBBY = building('resort-lobby');
const ROAD = building('road');

/** A point given in a building's own frame (x along its front, y above its ground, z out of its front), in the world. */
function loc(b: BuildingDef, lx: number, y: number, lz: number): [number, number, number] {
  const s = Math.sin(b.rot);
  const c = Math.cos(b.rot);
  return [b.x + lx * c + lz * s, b.ground + y, b.z - lx * s + lz * c];
}

/** A point in the frame of a building of the town (x along its front, y above its ground, z out from its middle; `front` adds half its depth). */
export function near(id: string, lx: number, y: number, lz: number, front = true): [number, number, number] {
  const b = building(id);
  return loc(b, lx, y, lz + (front ? b.d / 2 : 0));
}

/** Where somebody stands or sits: the world position of the feet (or of what is sat on), and the way they face. */
export interface PlaceSpot {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Radians about Y; 0 faces +Z. */
  readonly yaw: number;
  /** Sitting on something this high above `y`. */
  readonly sit?: number;
}

const spot = (p: V3, yaw: number, sit?: number): PlaceSpot => (sit === undefined ? { x: p[0], y: p[1], z: p[2], yaw } : { x: p[0], y: p[1], z: p[2], yaw, sit });

const SF = SHOP.d / 2;
const CF = CLINIC.d / 2;
const HF = HALL.d / 2;
const LF = LOBBY.d / 2;
const JX = -JETTY_OFFSET;
const FZ = FAR_JETTY.z;

/** Gate Nine, in the world. The walkway runs along Z at x -1054..-1048, its deck at y 38.2. */
export const GATE = {
  deck: 38.2,
  /** Middle of the walkway. */
  x: -1051,
  /** The lagoon-side rail. */
  railX: -1048.1,
  /** The bank end (the abutment starts here). */
  bankZ: 875,
  /** The gap in the rail, between two posts. */
  gapFrom: 857.5,
  gapTo: 862.5,
  /** The first pier's hoist housing, where the hand wheel is. */
  wheelZ: 865.8,
  /** The gatehouse door (the end wall of the cabin that faces the bank). */
  doorZ: 842.5,
} as const;

/** Mama Risi's new place, on the hill path above the low street. */
const RISI_HILL = { x: 131, y: 11.2, z: SHORE.oldZ - 151.5 } as const;
/** The little house by the water (Blessing's room). */
const ROOM = { x: -46, y: GROUND.old, z: -41.6 } as const;
/** The staff gate at the head of the Far Shore pier, and the gate road that leaves it westward. */
const STAFF = { x: JX, y: GROUND.far, z: SHORE.farZ + 4.4 } as const;
const GATE_ROAD_Z = SHORE.farZ + 8.2;

const roadRise = (lx: number): number => ((ROAD.w / 2 - lx) / ROAD.w) * 12.6 + 1.2;
const onRoad = (lx: number, lz: number, up = 0): [number, number, number] => loc(ROAD, lx, roadRise(lx) + up, lz);

/** Where people stand, by name. `<place>.<who or what>`. */
export const SPOTS = {
  // Mama Risi's shop: the front counter, and the lean-to round the back.
  'shop.front.tari': spot(loc(SHOP, 1.7, 0, SF + 1.9), Math.PI + SHOP.rot),
  'shop.front.risi': spot(loc(SHOP, 0.1, 0, SF + 1.7), Math.PI / 2 + 0.5 + SHOP.rot),
  'shop.front.b': spot(loc(SHOP, 3.4, 0, SF + 2.6), Math.PI + 0.5 + SHOP.rot),
  'shop.back.tari': spot(loc(SHOP, 2.2, 0, -SF - 2.1), SHOP.rot - 0.25),
  'shop.back.chair': spot(loc(SHOP, 0.9, 0, -SF - 1.25), Math.PI + 0.5 + SHOP.rot, 0.45),
  // The clinic: the door at the top of its two steps, and the chair beside it.
  'clinic.door': spot(loc(CLINIC, 0.7, 0.2, CF + 0.9), CLINIC.rot + 0.2),
  'clinic.chair': spot(loc(CLINIC, -0.9, 0.2, CF + 1.0), CLINIC.rot, 0.45),
  'clinic.a': spot(loc(CLINIC, 1.9, 0, CF + 2.9), CLINIC.rot + Math.PI - 0.5),
  'clinic.b': spot(loc(CLINIC, -2.3, 0, CF + 3.1), CLINIC.rot + Math.PI + 0.6),
  // The room by the water.
  'room.bed': spot([ROOM.x + 1.0, ROOM.y + 0.14, ROOM.z - 0.5], 0.15, 0.42),
  'room.door': spot([ROOM.x + 0.5, ROOM.y, ROOM.z + 2.5], Math.PI - 0.3),
  'room.a': spot([ROOM.x + 1.9, ROOM.y, ROOM.z + 3.2], Math.PI + 0.4),
  'room.window': spot([ROOM.x - 1.4, ROOM.y, ROOM.z + 2.3], Math.PI),
  // The wedding hall: its steps and the ladder against the front wall.
  'hall.steps.a': spot(loc(HALL, -0.7, 0, HF + 1.35), HALL.rot + 0.15, 0.42),
  'hall.steps.b': spot(loc(HALL, 0.8, 0, HF + 1.35), HALL.rot - 0.2, 0.42),
  'hall.ladder': spot(loc(HALL, 4.5, 1.5, HF + 0.75), HALL.rot + Math.PI),
  // The radio station's door.
  'station.door': spot(loc(STATION, -1.8, 0, STATION.d / 2 + 1.0), STATION.rot + Math.PI),
  // The Far Shore: the staff gate, the gate road, the balcony, the road out.
  'staff.guard': spot([STAFF.x - 1.2, STAFF.y, STAFF.z - 1.3], Math.PI),
  'staff.a': spot([STAFF.x + 0.9, STAFF.y, STAFF.z - 1.6], Math.PI + 0.3),
  'gateroad.start': spot([-14.5, GROUND.far, GATE_ROAD_Z], -Math.PI / 2),
  'gateroad.far': spot([-24, GROUND.far, GATE_ROAD_Z - 0.2], -Math.PI / 2),
  'gateroad.tari': spot([-11.4, GROUND.far, GATE_ROAD_Z + 0.9], -Math.PI / 2 - 0.2),
  'gateroad.b': spot([-13.2, GROUND.far, GATE_ROAD_Z - 1.0], -Math.PI / 2 + 0.4),
  'balcony.rail': spot(loc(LOBBY, -1.5, 15.3, LF + 3.3), LOBBY.rot),
  'balcony.b': spot(loc(LOBBY, 1.6, 15.3, LF + 2.4), LOBBY.rot + 0.6),
  'roadout.step': spot(onRoad(146, 1.9), ROAD.rot),
  'roadout.a': spot(onRoad(141, 1.6), ROAD.rot + 0.3),
  'roadout.b': spot(onRoad(137, 1.2), ROAD.rot - 0.3),
  'roadout.c': spot(onRoad(133, 1.7), ROAD.rot),
  // The yard of the school on the hill.
  'hill.a': spot(loc(SCHOOL, -3, 0, SCHOOL.d / 2 + 6.5), SCHOOL.rot + 0.3),
  'hill.b': spot(loc(SCHOOL, -0.8, 0, SCHOOL.d / 2 + 7.6), SCHOOL.rot - 0.2),
  'hill.c': spot(loc(SCHOOL, 1.6, 0, SCHOOL.d / 2 + 6.2), SCHOOL.rot - 0.5),
  'hill.d': spot(loc(SCHOOL, 3.6, 0, SCHOOL.d / 2 + 7.9), SCHOOL.rot + 0.1),
  // Gate Nine.
  'gate.bank.nengi': spot([-1050.4, GATE.deck, 878.6], Math.PI),
  'gate.bank.tari': spot([-1048.9, GATE.deck, 877.9], Math.PI / 2 + 0.5),
  'gate.bank.felix': spot([-1052.6, GATE.deck, 879.4], Math.PI - 0.5),
  'gate.bank.b': spot([-1051.6, GATE.deck, 881.2], Math.PI),
  'gate.bank.c': spot([-1049.4, GATE.deck, 882], Math.PI),
  'gate.walk.start': spot([GATE.x, GATE.deck, 869], Math.PI),
  'gate.walk.mid': spot([GATE.x - 0.4, GATE.deck, 853.5], Math.PI),
  'gate.walk.near': spot([-1050.6, GATE.deck, 866.5], 0),
  'gate.door': spot([-1052.7, GATE.deck, 843.5], 0.1),
  'gate.door.tari': spot([-1051.3, GATE.deck, 846.2], Math.PI - 0.2),
  'gate.wheel': spot([-1053.55, GATE.deck, GATE.wheelZ + 0.25], -Math.PI / 2),
  'gate.road': spot([-1050.2, GATE.deck, 888], Math.PI),
  'gate.truck': spot([-1049.2, GATE.deck, 893.2], Math.PI),
  'gate.in.desk': spot([-1054.3, GATE.deck + 0.02, 837.6], 0.55),
  'gate.in.tari': spot([-1052.6, GATE.deck + 0.02, 840.9], Math.PI + 0.5),
  'gate.in.bench': spot([-1051.1, GATE.deck + 0.02, 838.4], -Math.PI / 2, 0.45),
  'gate.in.b': spot([-1053.6, GATE.deck + 0.02, 839.4], Math.PI),
} as const satisfies Record<string, PlaceSpot>;
export type SpotName = keyof typeof SPOTS;

/** Things a camera or an eye can be pointed at, in the world. */
export const ANCHORS = {
  shop: loc(SHOP, 0, 1.9, SF),
  shop_back: loc(SHOP, 1.4, 1.3, -SF),
  stove: loc(SHOP, 2.7, 0.85, -SF - 1.0),
  hatch: loc(SHOP, 1.1, 1.45, -SF),
  clinic: loc(CLINIC, 0, 2.2, CF),
  clinic_window: loc(CLINIC, 0, 6.0, 2.9),
  clinic_steps: loc(CLINIC, 0, 1.2, CF + 1.0),
  room: [ROOM.x + 0.4, ROOM.y + 1.2, ROOM.z + 1.0],
  room_window: [ROOM.x - 1.4, ROOM.y + 1.5, ROOM.z + 1.8],
  hall: loc(HALL, 0, 2.4, HF),
  hall_steps: loc(HALL, 0, 1.1, HF + 1.2),
  station: loc(STATION, 2.8, 1.9, STATION.d / 2),
  mast: loc(STATION, 5.5, 53, 0),
  school: loc(SCHOOL, 0, 3.4, SCHOOL.d / 2),
  hill: [150, 20, SHORE.oldZ - 150],
  risi_hill: [RISI_HILL.x, RISI_HILL.y + 1.6, RISI_HILL.z + 2],
  low_street: [-48, 3.2, SHORE.oldZ - 6],
  market: [64, 4, SHORE.oldZ - 9],
  staff_gate: [STAFF.x, STAFF.y + 1.3, STAFF.z],
  gate_road: [-40, GROUND.far + 1.0, GATE_ROAD_Z],
  lobby_doors: loc(LOBBY, 0, 3.2, LF),
  balcony: loc(LOBBY, 0, 16.6, LF + 3),
  balcony_table: loc(LOBBY, 2.2, 16.1, LF + 2.2),
  road_out: onRoad(60, 0, 1.5),
  buses: onRoad(152, -1.2, 1.5),
  road_cam: onRoad(172, 0.9, 3.0),
  road_look: onRoad(104, 2.4, 0),
  hill_yard: loc(SCHOOL, 0, 1.3, SCHOOL.d / 2 + 6.5),
  hill_cam: loc(SCHOOL, 9, 2.6, SCHOOL.d / 2 + 19),
  far_lamp: [JX + 1.5, JETTY_DECK_Y + 4.1, FZ - 5.6],
  old_lamp: [JX + 1.5, JETTY_DECK_Y + 4.1, 5.6],
  gate_walkway: [GATE.x, GATE.deck + 1.0, 858],
  gate_gap: [GATE.railX, GATE.deck + 0.8, (GATE.gapFrom + GATE.gapTo) / 2],
  gate_door: [-1052.7, GATE.deck + 1.4, GATE.doorZ],
  gate_wheel: [-1054.3, GATE.deck + 1.35, GATE.wheelZ],
  gate_bell: [-1047.6, GATE.deck + 2.0, 877],
  gate_bank: [-1050.6, GATE.deck + 1.2, 879],
  gate_locker: [-1056.9, GATE.deck + 1.15, 839.6],
  gate_desk: [-1055.7, GATE.deck + 0.95, 837.25],
  gate_bench: [-1051.1, GATE.deck + 0.7, 838.4],
  gate_far: [-1052, 30, 800],
  gate_lamp: [SHORE.gateX + 13, 31, 720 - 129.6],
} as const satisfies Record<string, V3>;
export type AnchorId = keyof typeof ANCHORS;

export interface PlacesBuild {
  readonly geometry: BufferGeometry;
  readonly lights: LightDef[];
}

/** A small open boat on the water, bow toward +Z before `rot`, with somebody aft and a lamp on a pole. */
function skiff(m: MeshBuilder, lights: LightDef[], o: { x: number; z: number; rot: number; len: number; hull: number; lamp: number; group: number; when: number; pole?: number; white?: boolean }): void {
  const { len, group, when } = o;
  m.at(o.x, 0, o.z, o.rot);
  const n = 6;
  const halfW = (t: number): number => (o.white ? 0.85 : 0.62) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), 2.4)), 0.55);
  const sheer = (t: number): number => 0.4 + 0.28 * t * t;
  for (let i = 0; i < n; i++) {
    const t0 = -1 + (2 * i) / n;
    const t1 = -1 + (2 * (i + 1)) / n;
    const z0 = t0 * len;
    const z1 = t1 * len;
    const w0 = halfW(t0);
    const w1 = halfW(t1);
    m.paint(o.hull, { gloss: o.white ? 0.5 : 0.2, shade: 0.85 + (i % 2) * 0.2, group, when, floats: true });
    m.quad([w0, sheer(t0), z0], [w0 * 0.3, -0.3, z0], [w1 * 0.3, -0.3, z1], [w1, sheer(t1), z1]);
    m.quad([-w0 * 0.3, -0.3, z0], [-w0, sheer(t0), z0], [-w1, sheer(t1), z1], [-w1 * 0.3, -0.3, z1]);
    m.paint(o.white ? 0x6f7674 : 0x2a2018, { group, when, floats: true });
    m.quad([-w0 * 0.85, sheer(t0) - 0.12, z0], [w0 * 0.85, sheer(t0) - 0.12, z0], [w1 * 0.85, sheer(t1) - 0.12, z1], [-w1 * 0.85, sheer(t1) - 0.12, z1]);
  }
  if (o.white) {
    // A launch: a low white cabin forward.
    m.paint(0xdfe6e4, { gloss: 0.4, group, when, floats: true });
    m.box(0, 0.3, len * 0.15, 1.1, 0.75, len * 0.7);
    m.paint(0x10202a, { gloss: 0.7, group, when, floats: true });
    m.box(0, 0.62, len * 0.15, 1.14, 0.26, len * 0.5);
  }
  m.paint(0x3a4a52, { group, when, floats: true });
  m.box(0, 0.3, -len * 0.5, 0.46, 0.75, 0.4);
  m.paint(0x2a1e18, { group, when, floats: true });
  m.box(0, 1.05, -len * 0.5, 0.24, 0.26, 0.24);
  const poleH = o.pole ?? 2.4;
  m.paint(0x2e241c, { group, when, floats: true });
  m.box(0, 0.3, len * 0.55, 0.06, poleH, 0.06);
  m.paint(o.lamp, { glow: 5, group, when, floats: true });
  m.box(0, 0.3 + poleH, len * 0.55, 0.16, 0.22, 0.16);
  lights.push({
    x: o.x + Math.sin(o.rot) * len * 0.55,
    y: 0.42 + poleH,
    z: o.z + Math.cos(o.rot) * len * 0.55,
    color: o.lamp,
    size: 0.5,
    power: o.white ? 2.2 : 1.5,
    shape: 'point',
    rhythm: o.white ? 'steady' : 'flicker',
    period: 1.1,
    phase: (o.x * 0.37) % 1,
    group,
    after: when,
    floats: true,
    minPixels: 2.2,
    reflect: 0.8,
  });
}

/** Somebody far off with a torch: a dark shape and a point of light. */
function torchBearer(m: MeshBuilder, lights: LightDef[], p: V3, group: number, when: number, k: number, cast = false): void {
  m.at(p[0], p[1], p[2], k * 1.7);
  m.paint([0x3a4a52, 0x4a3a3a, 0x55503c, 0x2f4a44][k % 4] as number, { group, when, shade: 0.8 });
  m.box(0, 0, 0, 0.44, 1.1 + (k % 3) * 0.08, 0.3);
  m.paint(0x2a1e18, { group, when });
  m.box(0, 1.1 + (k % 3) * 0.08, 0, 0.24, 0.26, 0.24);
  m.paint(LAMP.crowdLantern, { glow: 4, group, when });
  m.box(0.34, 0.95, 0.12, 0.1, 0.14, 0.1);
  lights.push({
    x: p[0] + 0.3,
    y: p[1] + 1.05,
    z: p[2] + 0.1,
    color: LAMP.crowdLantern,
    size: 0.45,
    power: 2.0,
    shape: 'point',
    rhythm: 'flicker',
    period: 0.7 + (k % 5) * 0.13,
    phase: (k * 0.37) % 1,
    group,
    after: when,
    minPixels: 1.9,
    casts: cast,
  });
}

export function buildPlaces(town: TownState): PlacesBuild {
  const m = new MeshBuilder();
  const lights: LightDef[] = [];
  /** A switch that may not exist (see PlacesTown): its things are then left out. */
  const sw = (id: string): number => (town.has(id) ? town.index(id) : -1);
  const own = (id: PlaceGroup, fn: (g: number) => void): void => {
    const g = sw(id);
    if (g >= 0) fn(g);
  };
  const shop = sw('mama-risi');
  const whole = { group: sw('mama-risi:burned'), when: -1 };
  const clinic = sw('clinic');
  const cabin = sw('gate-cabin');
  const gate = sw('gate-nine');

  // ---------------------------------------------------------------- Mama Risi's: round the back
  m.at(SHOP.x, SHOP.ground, SHOP.z, SHOP.rot);
  // A lean-to on two posts, the stove under it, her chair, and the hatch in the back wall, open a hand.
  m.paint(0x5a4a40, { gloss: 0.25, ...whole });
  m.quad([-0.4, 2.15, -SF - 2.6], [3.9, 2.15, -SF - 2.6], [3.9, 2.75, -SF], [-0.4, 2.75, -SF]);
  m.paint(0x3a2c20, { ...whole });
  m.box(-0.3, 0, -SF - 2.5, 0.12, 2.15, 0.12);
  m.box(3.8, 0, -SF - 2.5, 0.12, 2.15, 0.12);
  m.paint(0x0e0a08);
  m.quad([1.8, 0.95, -SF - 0.04], [0.4, 0.95, -SF - 0.04], [0.4, 1.95, -SF - 0.04], [1.8, 1.95, -SF - 0.04]);
  m.paint(0xffa45c, { glow: 1.1, group: shop, when: 0.01 });
  m.quad([1.7, 1.0, -SF - 0.06], [0.5, 1.0, -SF - 0.06], [0.5, 1.22, -SF - 0.06], [1.7, 1.22, -SF - 0.06]);
  m.paint(0x6a4a30, { ...whole });
  m.quad([1.85, 1.2, -SF - 0.5], [0.35, 1.2, -SF - 0.5], [0.35, 1.97, -SF - 0.08], [1.85, 1.97, -SF - 0.08]);
  m.paint(0x23262a, { gloss: 0.4, group: shop });
  m.box(2.7, 0, -SF - 1.0, 0.62, 0.74, 0.5);
  m.paint(0x3a3f44, { gloss: 0.5, group: shop });
  m.cylinder(2.7, 0.78, -SF - 1.0, 0.2, 0.2, 8);
  m.paint(0x6fa8ff, { glow: 2.6, group: shop, when: 0.01 });
  m.box(2.7, 0.74, -SF - 1.0, 0.3, 0.045, 0.3);
  m.paint(0x4a2a18, { group: shop });
  m.box(2.52, 0, -SF - 1.42, 0.3, 0.05, 0.2);
  m.paint(0x5d4a36, { group: shop });
  m.box(0.9, 0, -SF - 1.25, 0.5, 0.45, 0.5);
  m.box(0.9, 0.45, -SF - 0.98, 0.5, 0.6, 0.07);
  m.box(-1.6, 0, -SF - 0.7, 1.0, 0.8, 0.7);
  {
    const p = loc(SHOP, 2.7, 1.05, -SF - 1.1);
    lights.push({ x: p[0], y: p[1], z: p[2], color: LAMP.kerosene, size: 0.3, power: 1.5, shape: 'point', rhythm: 'flicker', period: 1.4, group: Math.max(0, shop), casts: true });
  }

  // ---------------------------------------------------------------- the clinic: two steps, a chair, a porch bulb
  m.at(CLINIC.x, CLINIC.ground, CLINIC.z, CLINIC.rot);
  m.paint(0x8b918e, { gloss: 0.12 });
  m.box(0, 0, CF + 1.0, 3.4, 0.2, 2.0);
  m.box(0, 0, CF + 2.25, 2.8, 0.1, 0.6);
  m.paint(0x9fb0a8);
  m.box(-0.9, 0.2, CF + 1.0, 0.5, 0.45, 0.5);
  m.box(-0.9, 0.65, CF + 0.76, 0.5, 0.55, 0.06);
  m.paint(0x5d4a36);
  m.box(3.4, 0, CF + 0.5, 1.9, 0.45, 0.45);
  m.paint(LAMP.fluorescent, { glow: 4, group: clinic });
  m.box(0, 2.44, CF + 1.2, 0.5, 0.08, 0.12);
  {
    const p = loc(CLINIC, 0, 2.4, CF + 1.4);
    lights.push({ x: p[0], y: p[1], z: p[2], color: LAMP.fluorescent, size: 0.4, power: 1.7, shape: 'point', rhythm: 'steady', group: Math.max(0, clinic), casts: true });
  }

  // ---------------------------------------------------------------- the room by the water
  own('x-room', (room) => {
    m.at(ROOM.x, ROOM.y, ROOM.z, 0);
    m.paint(0x7c6a5c);
    m.box(0, -1.2, 0, 4.7, 1.34, 3.7);
    m.box(0, 0.14, -1.75, 4.7, 2.4, 0.16);
    m.box(-2.27, 0.14, 0, 0.16, 2.4, 3.5);
    m.box(2.27, 0.14, 0, 0.16, 2.4, 3.5);
    m.box(-1.45, 0.14, 1.77, 1.8, 2.4, 0.14);
    m.box(1.8, 0.14, 1.77, 1.0, 2.4, 0.14);
    m.box(0.4, 2.1, 1.77, 1.8, 0.44, 0.14);
    m.paint(0x5a4a40, { gloss: 0.3 });
    m.shedRoof(0, 2.54, 0, 4.7, 3.7, 0.6, 0.35);
    // The door stands open; the wall behind the bed is warm with one lamp.
    m.paint(0x4a3a2e);
    m.box(1.34, 0.14, 2.25, 0.06, 1.95, 0.9);
    m.paint(0xffb070, { glow: 0.55, group: room, when: 0.01 });
    m.quad([-2.1, 0.3, -1.64], [2.1, 0.3, -1.64], [2.1, 2.3, -1.64], [-2.1, 2.3, -1.64], [0.5, 0.5, 1, 1]);
    m.paint(0xffc58a, { glow: 1.4, group: room, when: 0.01 });
    m.quad([-1.95, 1.15, 1.85], [-0.95, 1.15, 1.85], [-0.95, 1.95, 1.85], [-1.95, 1.95, 1.85]);
    m.paint(0x10202a, { gloss: 0.6, group: room, when: -0.01 });
    m.quad([-1.95, 1.15, 1.85], [-0.95, 1.15, 1.85], [-0.95, 1.95, 1.85], [-1.95, 1.95, 1.85]);
    // Shut: the door back in its frame.
    m.paint(0x4a3a2e, { group: room, when: -0.01 });
    m.quad([-0.5, 0.14, 1.8], [1.3, 0.14, 1.8], [1.3, 2.1, 1.8], [-0.5, 2.1, 1.8]);
    m.paint(0xb9b3a0);
    m.box(1.0, 0.14, -0.95, 2.0, 0.42, 0.95);
    m.paint(0x7a4b3a);
    m.box(1.75, 0.56, -0.95, 0.5, 0.1, 0.8);
    m.paint(LAMP.kerosene, { glow: 4, group: room, when: 0.01 });
    m.box(-1.2, 1.2, -1.3, 0.12, 0.2, 0.12);
    m.paint(0x5d4a36);
    m.box(-1.2, 0.14, -1.3, 0.5, 1.06, 0.5);
    lights.push({ x: ROOM.x - 1.0, y: ROOM.y + 1.5, z: ROOM.z - 0.9, color: LAMP.kerosene, size: 0.35, power: 1.8, shape: 'point', rhythm: 'flicker', period: 1.2, group: room, casts: true, minPixels: 1.6, reflect: 0.6 });
  });

  // ---------------------------------------------------------------- the wedding hall: a ladder against the front wall
  m.at(HALL.x, HALL.ground, HALL.z, HALL.rot);
  m.paint(0x6a5a44);
  m.beam([4.2, 0, HF + 1.5], [4.2, 4.9, HF + 0.12], 0.08);
  m.beam([4.8, 0, HF + 1.5], [4.8, 4.9, HF + 0.12], 0.08);
  for (let i = 1; i < 10; i++) {
    const t = i / 10;
    m.beam([4.2, 4.9 * t, HF + 1.5 - 1.38 * t], [4.8, 4.9 * t, HF + 1.5 - 1.38 * t], 0.05);
  }

  // ---------------------------------------------------------------- the Far Shore: the staff gate and the gate road
  m.at(0, 0, 0, 0);
  // The path up from the pier head, and the road going west along the shore, toward the gate. No lamps on it.
  m.paint(0x57503f, { gloss: 0.05 });
  m.quad([JX - 2.2, GROUND.far + 0.03, SHORE.farZ + 0.6], [JX + 2.2, GROUND.far + 0.03, SHORE.farZ + 0.6], [JX + 2.2, GROUND.far + 0.03, GATE_ROAD_Z + 1.6], [JX - 2.2, GROUND.far + 0.03, GATE_ROAD_Z + 1.6]);
  for (let i = 0; i < 12; i++) {
    const a = JX - 2.2 - i * 14;
    const c = a - 14;
    const wob = (x: number): number => Math.sin(x * 0.05) * 1.3;
    m.paint(0x57503f, { shade: 0.8 + (i % 3) * 0.12, gloss: 0.05 });
    m.quad([c, GROUND.far + 0.03, GATE_ROAD_Z - 1.6 + wob(c)], [a, GROUND.far + 0.03, GATE_ROAD_Z - 1.6 + wob(a)], [a, GROUND.far + 0.03, GATE_ROAD_Z + 1.6 + wob(a)], [c, GROUND.far + 0.03, GATE_ROAD_Z + 1.6 + wob(c)]);
    // Old fence posts on the water side, none of them straight.
    m.paint(0x3d3128, { shade: 0.8 + (i % 2) * 0.3 });
    const px = a - 6;
    m.beam([px, GROUND.far, GATE_ROAD_Z - 2.3 + wob(px)], [px + Math.sin(i * 2.3) * 0.25, GROUND.far + 1.1, GATE_ROAD_Z - 2.3 + wob(px) + Math.cos(i * 1.7) * 0.2], 0.12);
  }
  // The staff gate: two posts, a leaf of iron bars, a watchman's box.
  m.at(STAFF.x, STAFF.y, STAFF.z, 0);
  m.paint(0x8f8d80);
  m.box(-2.3, 0, 0, 0.36, 2.5, 0.36);
  m.box(2.3, 0, 0, 0.36, 2.5, 0.36);
  m.paint(0x2c3233, { gloss: 0.4 });
  m.box(0, 0.25, 0, 4.3, 0.07, 0.07);
  m.box(0, 2.05, 0, 4.3, 0.07, 0.07);
  for (let x = -2; x <= 2.01; x += 0.4) m.box(x, 0.25, 0, 0.05, 1.85, 0.05);
  m.beam([-2.1, 0.3, 0.04], [2.1, 2.0, 0.04], 0.05);
  m.paint(0xd9d2bc, { gloss: 0.2 });
  m.box(0, 1.25, -0.06, 1.3, 0.42, 0.04);
  m.paint(0x2f6f6c);
  m.box(-3.8, 0, -0.4, 1.3, 2.2, 1.3, { top: false });
  m.paint(0x7a3b2c, { gloss: 0.3 });
  m.shedRoof(-3.8, 2.2, -0.4, 1.3, 1.3, 0.35, 0.25);
  m.paint(0x0e1a1e);
  m.quad([-3.2, 1.0, -1.07], [-4.4, 1.0, -1.07], [-4.4, 1.8, -1.07], [-3.2, 1.8, -1.07]);

  // ---------------------------------------------------------------- the resort: the balcony's table, the floodlights
  m.at(LOBBY.x, LOBBY.ground, LOBBY.z, LOBBY.rot);
  m.paint(0xeee8d8, { gloss: 0.2 });
  m.cylinder(2.2, 15.3, LF + 2.2, 0.55, 0.74, 8);
  m.paint(0xf3ead2);
  m.cylinder(2.1, 16.04, LF + 2.25, 0.2, 0.13, 8);
  m.paint(0x9fb4b8, { gloss: 0.8 });
  for (const [gx, gz] of [[2.55, 2.0], [1.85, 1.95], [2.5, 2.5]] as const) m.box(gx, 16.04, LF + gz, 0.06, 0.16, 0.06);
  own('x-flood', (flood) => {
    // A torch on the balcony (a man who does not come down); then the floodlights, turned on the water.
    m.paint(LAMP.headlight, { glow: 5, group: flood, when: 0.2 });
    m.box(-1.2, 16.5, LF + 3.7, 0.1, 0.1, 0.16);
    const t = loc(LOBBY, -1.2, 16.5, LF + 3.9);
    lights.push({ x: t[0], y: t[1], z: t[2], color: LAMP.headlight, size: 0.5, power: 2.6, shape: 'point', rhythm: 'flicker', period: 2.3, group: flood, after: 0.2, minPixels: 2.6, reflect: 1.2 });
    for (const fx of [-11, 0, 11]) {
      m.paint(0x3a4446, { group: flood, when: 0.9 });
      m.box(fx, 6.4, LF + 4.3, 0.9, 0.5, 0.4);
      m.paint(LAMP.resortWhite, { glow: 6, group: flood, when: 0.9 });
      m.box(fx, 6.45, LF + 4.52, 0.8, 0.4, 0.06);
      const p = loc(LOBBY, fx, 6.6, LF + 4.7);
      lights.push({ x: p[0], y: p[1], z: p[2], color: LAMP.resortWhite, size: 1.7, power: 5.5, shape: 'star', rhythm: 'steady', group: flood, after: 0.9, minPixels: 4, reflect: 3.4, spread: 9, casts: fx === 0 });
    }
  });

  // ---------------------------------------------------------------- the road out: two buses, a ministry truck
  const vehicle = (p: V3, rot: number, group: number, kind: 'bus' | 'truck', seed: number): void => {
    m.at(p[0], p[1], p[2], rot);
    const when = 0.5;
    if (kind === 'bus') {
      m.paint(seed % 2 === 0 ? 0xb9b3a0 : 0x8fa39c, { gloss: 0.3, group, when });
      m.box(0, 0.45, 0, 7.6, 2.3, 2.3);
      m.paint(0x7a3b2c, { group, when });
      m.box(0, 1.0, 0, 7.64, 0.3, 2.34);
      m.paint(LAMP.warmWindow, { glow: 1.5, group, when });
      m.box(-0.3, 1.6, 0, 6.2, 0.72, 2.36);
      // The door, open: a dark gap and a step.
      m.paint(0x14100c, { group, when });
      m.box(3.0, 0.5, 1.17, 0.8, 1.9, 0.06);
      m.paint(0x3a4446, { group, when });
      m.box(3.0, 0.2, 1.5, 0.9, 0.2, 0.5);
    } else {
      m.paint(0x4a5a4a, { gloss: 0.3, group, when });
      m.box(1.9, 0.5, 0, 2.0, 1.9, 2.1);
      m.paint(0x3f4a40, { group, when });
      m.box(-1.2, 0.5, 0, 4.2, 1.1, 2.2);
      m.paint(0xd9d2bc, { glow: 0.15, group, when });
      m.box(1.9, 1.0, 1.07, 1.1, 0.5, 0.04);
      m.paint(LAMP.warmWindow, { glow: 0.9, group, when });
      m.box(2.2, 1.6, 0, 1.3, 0.6, 2.14);
    }
    m.paint(0x15171a, { group, when });
    for (const wx of kind === 'bus' ? [-2.6, 2.4] : [-2.3, 1.9]) {
      m.box(wx, 0, 1.0, 0.9, 0.9, 0.3);
      m.box(wx, 0, -1.0, 0.9, 0.9, 0.3);
    }
    const front = kind === 'bus' ? 3.82 : 2.92;
    for (const side of [-0.75, 0.75]) {
      m.paint(LAMP.headlight, { glow: 5, group, when });
      m.box(front, 0.8, side, 0.06, 0.22, 0.3);
      const s = Math.sin(rot);
      const c = Math.cos(rot);
      lights.push({
        x: p[0] + (front + 0.1) * c + side * s,
        y: p[1] + 0.9,
        z: p[2] - (front + 0.1) * s + side * c,
        color: LAMP.headlight,
        size: 0.5,
        power: 2.8,
        shape: 'point',
        rhythm: 'steady',
        group,
        after: when,
        minPixels: 2.4,
        reflect: side > 0 ? 0.9 : 0,
        casts: side > 0 && seed === 0,
      });
    }
  };
  own('x-buses', (g) => {
    vehicle(onRoad(152, -1.3), ROAD.rot, g, 'bus', 0);
    vehicle(onRoad(163, -1.5), ROAD.rot + 0.03, g, 'bus', 1);
  });
  own('x-truck', (g) => {
    vehicle(onRoad(118, -1.6), ROAD.rot + Math.PI, g, 'truck', 2);
    vehicle([-1050.4, GATE.deck, 896], Math.PI / 2, g, 'truck', 3);
  });

  // ---------------------------------------------------------------- Gate Nine
  m.at(0, 0, 0, 0);
  // The abutment: where the gate road reaches the walkway.
  m.paint(0x565f60, { shade: 0.95 });
  m.box(-1052, -6, 893, 15, GATE.deck + 6, 36, { ground: 0.45 });
  m.paint(0x57503f);
  m.quad([-1056, GATE.deck + 0.02, 878], [-1047, GATE.deck + 0.02, 878], [-1047, GATE.deck + 0.02, 910.5], [-1056, GATE.deck + 0.02, 910.5]);
  m.paint(0x7a8284, { gloss: 0.4 });
  for (let z = 876; z <= 910; z += 4) m.box(-1044.8, GATE.deck, z, 0.1, 1.05, 0.1);
  m.box(-1044.8, GATE.deck + 1.02, 893, 0.1, 0.08, 34);
  // The walkway bell on its post, and a small work lamp over it.
  m.paint(0x3a4244);
  m.cylinder(-1047.6, GATE.deck, 877, 0.07, 2.7, 6);
  m.beam([-1047.6, GATE.deck + 2.45, 877], [-1048.3, GATE.deck + 2.45, 877], 0.06);
  m.paint(0xb58a3c, { gloss: 0.7 });
  m.cylinder(-1048.3, GATE.deck + 2.0, 877, 0.2, 0.36, 8, 0.07);
  m.paint(LAMP.sodium, { glow: 5, group: gate });
  m.box(-1047.6, GATE.deck + 2.75, 877, 0.2, 0.14, 0.2);
  lights.push({ x: -1047.7, y: GATE.deck + 2.7, z: 877.1, color: LAMP.sodium, size: 0.4, power: 1.9, shape: 'point', rhythm: 'steady', group: Math.max(0, gate), casts: true });
  // The hand wheel on the first hoist housing, chained and padlocked.
  {
    const wx = -1054.32;
    const wy = GATE.deck + 1.35;
    const wz = GATE.wheelZ;
    m.paint(0x3f4849);
    m.box(wx - 0.12, wy - 0.12, wz, 0.3, 0.24, 0.24);
    m.paint(0x8a2f24, { gloss: 0.35 });
    const r = 0.62;
    for (let i = 0; i < 10; i++) {
      const a0 = (i / 10) * Math.PI * 2;
      const a1 = ((i + 1) / 10) * Math.PI * 2;
      m.beam([wx, wy + Math.sin(a0) * r, wz + Math.cos(a0) * r], [wx, wy + Math.sin(a1) * r, wz + Math.cos(a1) * r], 0.09);
      if (i % 2 === 0) m.beam([wx, wy, wz], [wx, wy + Math.sin(a0) * r, wz + Math.cos(a0) * r], 0.06);
    }
    m.paint(0x9aa0a0, { gloss: 0.7 });
    m.beam([wx + 0.05, wy + 0.55, wz + 0.3], [wx + 0.05, wy - 0.75, wz - 0.75], 0.055);
    m.beam([wx + 0.05, wy - 0.75, wz - 0.75], [wx - 0.1, wy - 1.3, wz - 0.75], 0.055);
    m.beam([wx + 0.07, wy - 0.3, wz + 0.5], [wx + 0.07, wy + 0.2, wz - 0.55], 0.055);
    m.paint(0xb58a3c, { gloss: 0.7 });
    m.box(wx + 0.08, wy - 0.72, wz - 0.72, 0.1, 0.2, 0.16);
  }
  // The gap: a rail torn off its posts and hanging, and a plank somebody laid as a warning.
  m.paint(0x7a8284, { gloss: 0.4 });
  m.beam([GATE.railX, GATE.deck + 1.15, GATE.gapTo + 0.4], [GATE.railX + 0.75, GATE.deck + 0.2, GATE.gapTo - 1.5], 0.09);
  m.beam([GATE.railX, GATE.deck + 0.6, GATE.gapFrom - 0.4], [GATE.railX + 0.4, GATE.deck - 0.5, GATE.gapFrom + 0.9], 0.06);
  m.paint(0xa2452c, { gloss: 0.2 });
  m.beam([GATE.railX - 1.0, GATE.deck + 0.06, GATE.gapTo + 0.2], [GATE.railX - 0.25, GATE.deck + 0.06, GATE.gapFrom - 0.2], 0.16);
  // The gatehouse: a door in the end wall with a bulb over it, and the room behind.
  m.paint(0x1a2226);
  m.quad([-1053.25, GATE.deck, GATE.doorZ + 0.05], [-1052.15, GATE.deck, GATE.doorZ + 0.05], [-1052.15, GATE.deck + 2.1, GATE.doorZ + 0.05], [-1053.25, GATE.deck + 2.1, GATE.doorZ + 0.05]);
  m.paint(0xffc58a, { glow: 1.3, group: cabin });
  m.quad([-1052.45, GATE.deck + 0.05, GATE.doorZ + 0.07], [-1052.2, GATE.deck + 0.05, GATE.doorZ + 0.07], [-1052.2, GATE.deck + 2.05, GATE.doorZ + 0.07], [-1052.45, GATE.deck + 2.05, GATE.doorZ + 0.07]);
  m.paint(0x4a5a5a, { gloss: 0.3 });
  m.box(-1053.3, GATE.deck, GATE.doorZ + 0.45, 0.06, 2.05, 0.8);
  m.paint(LAMP.bareBulb, { glow: 5, group: cabin });
  m.box(-1052.7, GATE.deck + 2.42, GATE.doorZ + 0.3, 0.12, 0.16, 0.12);
  lights.push({ x: -1052.7, y: GATE.deck + 2.4, z: GATE.doorZ + 0.5, color: LAMP.bareBulb, size: 0.4, power: 2.2, shape: 'point', rhythm: 'steady', group: Math.max(0, cabin), casts: true, minPixels: 1.6 });
  // Inside: a floor, the board of dials on the hoist housing's wall, the desk under it, lockers, a bench under the windows.
  m.paint(0x4a4038);
  m.box(-1054, GATE.deck - 0.3, 838, 6.9, 0.32, 8.9);
  m.paint(0x3f4849);
  m.box(-1056, GATE.deck, 835.2, 3.0, 3.4, 2.5);
  m.paint(0x1c2628, { gloss: 0.3 });
  m.box(-1055.9, GATE.deck + 1.15, 836.5, 2.5, 1.25, 0.08);
  for (let i = 0; i < 6; i++) {
    const dx = -1056.9 + (i % 3) * 0.95;
    const dy = GATE.deck + 1.45 + Math.floor(i / 3) * 0.55;
    m.paint(i === 4 ? LAMP.onAir : 0xcfe6d8, { glow: i === 4 ? 2.2 : 0.9, group: cabin });
    m.cylinder(dx, dy, 836.56, 0.17, 0.02, 8);
  }
  m.paint(0x5d4a36);
  m.box(-1055.7, GATE.deck + 0.02, 837.25, 2.0, 0.76, 0.85);
  m.paint(0xd9cfae);
  m.box(-1055.3, GATE.deck + 0.78, 837.3, 0.5, 0.05, 0.36);
  m.paint(0x23201c);
  m.cylinder(-1056.4, GATE.deck + 0.78, 837.15, 0.1, 0.32, 6, 0.03);
  m.paint(LAMP.warmWindow, { glow: 5, group: cabin });
  m.cylinder(-1056.4, GATE.deck + 1.1, 837.15, 0.13, 0.14, 6, 0.06);
  lights.push({ x: -1055.9, y: GATE.deck + 1.6, z: 838.2, color: LAMP.warmWindow, size: 0.3, power: 2.4, shape: 'point', rhythm: 'steady', group: Math.max(0, cabin), casts: true });
  for (let i = 0; i < 4; i++) {
    m.paint(0x5a6a6a, { shade: 0.9 + (i % 2) * 0.12, gloss: 0.3 });
    m.box(-1057.15, GATE.deck + 0.02, 838.5 + i * 0.6, 0.5, 1.9, 0.56);
    m.paint(0x1c2628);
    m.box(-1056.88, GATE.deck + 1.2, 838.5 + i * 0.6, 0.03, 0.12, 0.08);
  }
  m.paint(0x5d4a36);
  m.box(-1051.1, GATE.deck + 0.02, 838.4, 0.5, 0.45, 2.3);

  // Torches on the gate road: the people the bell woke.
  own('x-gateroad', (g) => {
    for (let k = 0; k < 9; k++) {
      const p: V3 = [-1054.5 + ((k * 2.3) % 8), GATE.deck, 882.5 + k * 2.9 + (k % 2) * 0.8];
      torchBearer(m, lights, p, g, (k + 1) / 9, k, k === 1);
    }
  });

  // ---------------------------------------------------------------- the hill: torches climbing to the school
  own('x-hill', (g) => {
    const n = 16;
    for (let k = 0; k < n; k++) {
      const t = k / (n - 1);
      const x = 112 + t * 92 + Math.sin(k * 1.9) * 5;
      const y = 6.5 + t * 22.5;
      const p: V3 = [x, y, SHORE.oldZ - 148.6];
      // The first to show are spread along the whole path: a few torches, far apart.
      const order = (k * 5) % n;
      torchBearer(m, lights, p, g, (order + 1) / n, k);
    }
    // The school yard at the top: the people who climbed, standing in their groups.
    const yard: readonly (readonly [number, number])[] = [
      [-8.6, 4.2], [-7.7, 4.9], [-8.1, 5.9], [-6.9, 4.1],
      [-2.6, 6.8], [-1.7, 7.5], [-2.9, 7.9], [-1.2, 6.5], [-2.0, 8.6],
      [3.4, 4.4], [4.3, 5.1], [3.1, 5.6],
      [8.2, 7.1], [9.1, 6.4], [9.4, 7.7], [7.6, 8.0],
    ];
    yard.forEach(([lx, lz], k) => torchBearer(m, lights, loc(SCHOOL, lx, 0.55, SCHOOL.d / 2 + lz), g, 0.9, k + 3));
  });

  // ---------------------------------------------------------------- Mama Risi's new place on the hill
  own('x-risi', (g) => {
    m.at(RISI_HILL.x, RISI_HILL.y, RISI_HILL.z, 0);
    m.paint(0x8a6f58);
    m.box(0, -3, 0, 6.4, 3.1, 4.4);
    m.box(0, 0.1, -0.2, 6, 2.7, 3.6);
    m.paint(0x5c4a40, { gloss: 0.3 });
    m.shedRoof(0, 2.8, 0.2, 6.8, 5.2, 0.7, 0.4);
    // Open: the door wide, the counter hatch up, every lamp lit. Shut: boards.
    m.paint(0xffa45c, { glow: 2.2, group: g, when: 0.5 });
    m.quad([-2.5, 0.9, 1.62], [0.6, 0.9, 1.62], [0.6, 2.1, 1.62], [-2.5, 2.1, 1.62]);
    m.quad([1.3, 0.1, 1.62], [2.4, 0.1, 1.62], [2.4, 2.2, 1.62], [1.3, 2.2, 1.62]);
    m.paint(0x3a2c20, { group: g, when: -0.5 });
    m.quad([-2.5, 0.9, 1.62], [0.6, 0.9, 1.62], [0.6, 2.1, 1.62], [-2.5, 2.1, 1.62]);
    m.quad([1.3, 0.1, 1.62], [2.4, 0.1, 1.62], [2.4, 2.2, 1.62], [1.3, 2.2, 1.62]);
    for (const [lx, k] of [[-2.9, 0], [0.95, 1], [2.9, 2]] as const) {
      m.paint(LAMP.kerosene, { glow: 5, group: g, when: 0.5 });
      m.box(lx, 2.25, 2.3, 0.16, 0.24, 0.16);
      lights.push({ x: RISI_HILL.x + lx, y: RISI_HILL.y + 2.4, z: RISI_HILL.z + 2.3, color: LAMP.kerosene, size: 0.7, power: 2.4, shape: 'point', rhythm: 'flicker', period: 1.2 + k * 0.3, phase: k * 0.3, group: g, after: 0.5, minPixels: 2.6, casts: k === 1 });
    }
  });

  // ---------------------------------------------------------------- boats: Tonye's, the launches, the lamps coming across
  own('x-tonye', (g) => {
    skiff(m, lights, { x: 5.2, z: 11.5, rot: Math.PI + 0.5, len: 2.7, hull: 0x2f5a5c, lamp: LAMP.poleLamp, group: g, when: 0.5, pole: 1.9 });
    skiff(m, lights, { x: 6.4, z: FZ - 13.5, rot: 0.4, len: 2.7, hull: 0x2f5a5c, lamp: LAMP.poleLamp, group: g, when: 0.5, pole: 1.9 });
  });
  own('x-launch', (g) => {
    const at: ReadonlyArray<readonly [number, number]> = [[13, FZ - 16], [24, FZ - 27], [38, FZ - 36], [55, FZ - 49]];
    at.forEach(([x, z], k) => skiff(m, lights, { x, z, rot: Math.PI - 0.12 * k, len: 4.2, hull: 0xe6ebe8, lamp: LAMP.resortWhite, group: g, when: (k + 1) / 4, pole: 1.6, white: true }));
  });
  own('x-farboats', (g) => {
    for (let k = 0; k < 9; k++) {
      // The first to come is nearest the landing; the rest are strung out behind it, toward the fog.
      const x = 9 + k * 5.5 + Math.sin(k * 2.1) * 4;
      const z = FZ - 20 - k * 13;
      skiff(m, lights, { x, z, rot: 0.1 + Math.sin(k) * 0.2, len: 2.8, hull: [0x4a3a2c, 0x2f5a5c, 0x6a4034][k % 3] as number, lamp: LAMP.poleLamp, group: g, when: (k + 1) / 9 });
    }
  });

  return { geometry: m.build(), lights };
}
