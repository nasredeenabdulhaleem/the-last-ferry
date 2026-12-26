/**
 * Where everybody is: at the wheel, on a seat, waiting on the jetty, stepping
 * aboard or going ashore. The story says who (`setWaiting`, `setSeat`,
 * `# act:<id>:board`, `# act:<id>:leave`...); this file knows the places and
 * moves people between them with a short step-across, no walk cycles.
 *
 * It also answers "where is <name>?" for looks, hotspots and the camera
 * (`pointOf`), and keeps the few one-off props the story shows.
 */
import { Group, Mesh, Object3D, Vector3 } from 'three';
import type { AnchorName } from './boat';
import { MeshBuilder } from './build';
import { NIGHT_CAST } from './cast';
import { FOG_BANK, PALETTE, env } from './env';
import { FAR_JETTY, JETTY_DECK_Y, OLD_JETTY } from './layout';
import { People, SEAT_H, hasModel, resolveAct, type Person } from './people';
import { ANCHORS, SPOTS, type AnchorId, type PlaceSpot, type SpotName } from './places';
import { JETTY_OFFSET } from './town';
import type { World } from './world';

export type Side = 'old' | 'far';

interface Spot {
  x: number;
  z: number;
  /** Facing, radians about Y (0 = toward +Z). */
  yaw: number;
  /** Sitting on something this high above the deck (a bench, a post). */
  sit?: number;
  /** Height of the ground there. Default: the pier's deck. */
  y?: number;
  /**
   * `z` is a place in the world as it stands. Without it, `z` is measured along the pier the boat lies at,
   * from the mooring toward the land (negative) or the pier's end (positive), and the Far Shore mirrors the Old Jetty.
   */
  abs?: boolean;
}

const fromPlace = (p: PlaceSpot): Spot => (p.sit === undefined ? { x: p.x, y: p.y, z: p.z, yaw: p.yaw, abs: true } : { x: p.x, y: p.y, z: p.z, yaw: p.yaw, sit: p.sit, abs: true });

const DECK = JETTY_DECK_Y;
const JX = OLD_JETTY.x - JETTY_OFFSET;
const TO_BOAT = Math.PI / 2;

/** Facing the boat's bow end from a place on the pier: where the hub's camera stands, and where the lamp is. */
const facing = (x: number, z: number): number => Math.atan2(1.2 - x, 3.5 - z);
const wait = (dx: number, z: number): Spot => ({ x: JX + dx, z, yaw: facing(JX + dx, z) });
const BENCH: Spot = { x: JX - 0.9, z: -21.5, yaw: TO_BOAT, sit: 0.45 };
/** The mooring post at the pier's end, under the lamp. */
const POST: Spot = { x: JX + 1.65, z: 6.4, yaw: 0, sit: 0.75 };

/** The top of the water steps, looking down at them. */
const STEPS_TOP: Spot = { x: JX + 1.75, z: 0.6, yaw: TO_BOAT };
/** Night 1 as its story places it: "Dauda, at the ticket booth", "Mama Risi, on the bench", "the child at the end of the jetty". */
const NIGHT1_SPOTS: Readonly<Record<string, Spot>> = {
  dauda: { x: JX + 0.85, z: -23.2, yaw: 1.05 },
  risi: BENCH,
  girl: { x: JX + 0.55, z: 4.3, yaw: 2.25 },
};
/** Where somebody waits on particular nights (`<night>:<id>`), and Dauda's place on all of them. */
const NAMED_SPOTS: Readonly<Record<string, Spot>> = {
  dauda: { x: JX + 0.95, z: -21.4, yaw: facing(JX + 0.95, -21.4) },
  // "The passenger is on the mooring post, under the lamp."
  '11:tari2': POST,
};
/**
 * Everybody else, in the order the story names them: toward the lamp end of the jetty, where the light is,
 * staggered across the planks so that from the boat's end no one stands behind another.
 */
const WAITING_SPOTS: readonly Spot[] = [
  wait(1.05, -4.6),
  wait(-0.85, -6.2),
  wait(0.25, -8.4),
  wait(1.3, -10.6),
  wait(-1.05, -11.6),
  wait(0.3, -13.8),
  wait(1.25, -16.0),
  wait(-0.95, -16.8),
  wait(0.2, -18.8),
  wait(-1.2, -8.9),
  wait(1.35, -13.2),
  wait(-0.3, -15.2),
  wait(-1.3, -14.0),
];
/** Before dawn and at first light: by the booth. */
const DAWN_SPOTS: readonly Spot[] = [
  { x: JX + 0.85, z: -23.2, yaw: 0.7 },
  { x: JX + 0.2, z: -20.6, yaw: 2.2 },
  { x: JX + 1.2, z: -18.4, yaw: 2.6 },
  { x: JX - 0.6, z: -17.2, yaw: 2.2 },
];
/** Where a person is at dawn or first light on particular nights, when nothing else places them (`<night>:<id>`). */
const DAWN_NAMED: Readonly<Record<string, Spot>> = {
  '6:halima2': BENCH,
  '7:sunny': BENCH,
  '9:dauda': BENCH,
  '11:tari2': POST,
  '11:dauda': BENCH,
  // The epilogue: "A child on a mooring post."
  '13:girl': POST,
  // "Wariso at the top of the jetty steps, looking down at the water."
  '8:wariso': STEPS_TOP,
};

/** Actions that move somebody rather than (only) making a gesture. */
const BOARD = /^(board|jump_aboard|step_aboard|climb_aboard)/;
const LEAVE = /^(leave$|leave_with_basket$|step_off|go_ashore|get_off|climb_out|walk_off|go_up)/;
/** Departures that have a walk of their own (acts.ts): from a seat the stage takes them ashore; on land the gesture walks them off. */
const LEAVE_OWN = /^(leave_with_cooler|leave_fast|leave_seat)$/;
const RETURN = /^(return|come_back|step_back_aboard)/;
/** Somebody who leaves takes these people along (night 1: "They go up the steps"). */
const LEAVES_WITH: Readonly<Record<string, readonly string[]>> = { 'dauda:leave_with_basket': ['risi'] };

/**
 * Actions that put somebody at a place the story names (places.ts). `from`: they walk there from that spot.
 * `with`: others who are there too. `play`: the gesture to go with it.
 */
interface ActSpot {
  readonly at: SpotName | 'bench' | 'post' | 'pilot' | 'landing';
  readonly from?: SpotName;
  readonly seconds?: number;
  readonly with?: Readonly<Record<string, SpotName | 'bench'>>;
}
const ACT_SPOTS: Readonly<Record<string, ActSpot>> = {
  // Night 2: the shop, front and back.
  'tari:knock': { at: 'shop.front.tari' },
  'risi:open_shutter': { at: 'shop.front.risi' },
  'risi:hold_rag': { at: 'shop.front.risi' },
  'risi:asleep': { at: 'shop.back.chair' },
  'risi:stir_in_sleep': { at: 'shop.back.chair' },
  'tari:stove_off': { at: 'shop.back.tari' },
  'tari:return_bucket': { at: 'pilot' },
  // Nights 4 and 5: the gate road and Gate Nine.
  'nengi:walk_gate_road': { at: 'gateroad.far', from: 'gateroad.start', seconds: 5 },
  'tari:cross_walkway': { at: 'gate.walk.mid', from: 'gate.walk.start', seconds: 6 },
  'boma:at_door': { at: 'gate.door', with: { tari: 'gate.door.tari' } },
  'nengi:sulk': { at: 'gate.bank.nengi' },
  'tari:ring_gate_bell': { at: 'gate.bank.tari', with: { nengi: 'gate.bank.nengi' } },
  'boma:cross_walkway': { at: 'gate.walk.near', from: 'gate.walk.mid', seconds: 6 },
  'boma:lead_across': { at: 'gate.walk.mid', from: 'gate.walk.near', seconds: 7, with: { nengi: 'gate.walk.start' } },
  'dauda:cover_nengi': { at: 'bench', with: {} },
  'boma:open_locker': { at: 'gate.in.b' },
  'boma:lock_locker': { at: 'gate.in.b' },
  'boma:give_photos': { at: 'gate.in.b' },
  // Night 8: the balcony.
  'wariso_tonight:turn': { at: 'balcony.rail' },
  'wariso_tonight:raise_glass': { at: 'balcony.rail' },
  // Night 10: the clinic.
  'ese:strip_cot': { at: 'clinic.door', with: { blessing: 'clinic.chair' } },
  // Night 12.
  'ifeoma:wave_list': { at: 'roadout.step' },
  'ese:wave_torch': { at: 'clinic.door', with: { blessing: 'clinic.chair' } },
  'ese:pass_baby': { at: 'room.window' },
  'risi:lift_sacks': { at: 'shop.front.risi' },
  'tari:key_on_counter': { at: 'shop.front.tari' },
  'felix:hold_order': { at: 'gate.bank.felix' },
  'boma:pull_wheel': { at: 'gate.wheel' },
  'boma:wave_torch': { at: 'gate.road' },
  'halima:climb_down': { at: 'gate.truck' },
  'wariso:wave_boats': { at: 'staff.a' },
};

type Place =
  | { kind: 'none' }
  | { kind: 'seat'; index: number }
  | { kind: 'pilot' }
  | { kind: 'engine' }
  | { kind: 'spot'; spot: Spot; side: Side }
  | { kind: 'gone' };

interface Move {
  person: Person;
  /** World points to pass through, the last one being the goal (re-read every frame: the boat bobs). */
  path: Array<(out: Vector3) => void>;
  /** Seconds for each leg. */
  legs: number[];
  t: number;
  from: Vector3;
  fromYaw: number;
  /** Stand until this leg begins. */
  sitFromLeg: number;
  goalYaw: () => number;
  done: () => void;
}

const SEATS: readonly AnchorName[] = ['seat_1', 'seat_2', 'seat_3'];

/** The engine box: a low locker on the after deck, to starboard of the wheel. In the boat's own frame. */
const ENGINE_BOX = { x: -0.62, z: -4.42, w: 0.62, h: 0.44, d: 0.7 } as const;
/** The thwart by the wheel, where small things are laid: places along it, in the boat's frame. */
const SHELF: ReadonlyArray<readonly [number, number, number]> = [
  [0.52, 0.86, -2.55],
  [0.22, 0.86, -2.52],
  [-0.08, 0.86, -2.55],
  [-0.38, 0.86, -2.52],
  [0.72, 0.86, -2.3],
];

/** Other names for things: the first that is in the picture is the place meant. */
const ALIASES: Readonly<Record<string, readonly string[]>> = {
  note: ['banknote'],
  flask: ['nengi.hands', 'prop:flask_two_cups', 'booth'],
  boot: ['prop:one_boot', 'nengi.boots', 'girl.boots'],
  boots: ['nengi.boots', 'girl.boots'],
  calendar: ['gate_desk'],
  uniform: ['boma'],
  planks: ['gate_walkway'],
  walkway: ['gate_walkway'],
  letter: ['kunle2.hands', 'ifeoma.hands', 'boma.hands', 'ledger'],
  file: ['halima2.hands', 'halima.hands'],
  files: ['halima2.hands', 'halima.hands'],
  ticket: ['halima2.hands', 'ledger'],
  tickets: ['ledger'],
  shoe: ['wariso.boots', 'wariso_tonight.boots'],
  watch: ['prop:watch', 'wariso.hands', 'felix.hands', 'wariso_tonight.hands', 'ledger'],
  hands: ['dauda.hands', 'tari2.hands', 'wariso.hands', 'halima2.hands', 'tari.hands'],
  coins: ['nengi.hands', 'dauda.hands', 'tari.hands'],
  key: ['prop:burned_key', 'risi.hands', 'sunny.hands', 'tari.hands'],
  bundle: ['prop:risi_bundle', 'ledger'],
  cooler: ['ebi.hands'],
  locker: ['gate_locker'],
  old_ledger: ['prop:old_ledger', 'tari.hands'],
  page: ['tari2.hands', 'ledger'],
  cap: ['prop:cap_on_hook', 'tari.hands'],
  cap_on_hook: ['prop:cap_on_hook', 'wheel'],
  baby: ['blessing2.hands', 'blessing.hands', 'nengi.hands', 'ese.hands'],
  wristband: ['prop:wristband', 'blessing2.hands', 'third_seat'],
  husband: ['jetty'],
  staff: ['staff_gate'],
  landing_lamp: ['far_lamp'],
  rain: ['sky'],
  booth_note: ['prop:booth_note', 'booth'],
  stove: ['stove'],
  fuel_can: ['engine_box'],
  fuel_gauge: ['radio'],
  clock: ['radio'],
  log: ['water'],
  cleat: ['bow'],
};

type Box = readonly [x: number, y: number, z: number, w: number, h: number, d: number, color: number, glow?: number];
/** A one-off thing the story shows: boxes (metres) or a ledger object's model, in the boat's frame or in the world. */
interface PropDef {
  readonly where: 'boat' | 'world' | 'seat3';
  readonly at: readonly [number, number, number];
  readonly rot?: number;
  readonly boxes?: readonly Box[];
  /** A model from public/models/items. */
  readonly item?: string;
  readonly scale?: number;
  /** Stands for another prop (the same book, shown under several names). */
  readonly same?: string;
}
const BOOTH: readonly [number, number, number] = [JX - 0.9, DECK, -25];
const PAPER = 0xd9d2bc;
const CHALK = 0xe6e6dc;
const chalkLine = (y: number, words: readonly number[], h: number): Box[] => {
  const out: Box[] = [];
  let x = -0.55;
  for (const w of words) {
    out.push([x + w / 2, y, 1.15, w, h, 0.012, CHALK]);
    x += w + 0.07;
  }
  return out;
};
const PROPS: Readonly<Record<string, PropDef>> = {
  // A small newspaper parcel left on the thwart by the wheel.
  // Night 12: "A newspaper parcel, left in her place" on the bench.
  fish_parcel_bench: { where: 'world', at: [JX - 0.9, DECK + 0.45, -21.2], rot: 0.4, boxes: [[0, 0, 0, 0.2, 0.07, 0.13, 0xb9b3a0]] },
  fish_parcel: { where: 'boat', at: SHELF[0] as readonly [number, number, number], rot: 0.4, boxes: [[0, 0, 0, 0.2, 0.07, 0.13, 0xb9b3a0]] },
  blanket_folded: { where: 'seat3', at: [0.34, 0, 0], boxes: [[0, 0, 0, 0.34, 0.09, 0.26, 0x7a4b3a], [0, 0.065, 0, 0.345, 0.03, 0.08, 0xcbb98a]] },
  // A handkerchief knotted round something small.
  risi_bundle: { where: 'boat', at: SHELF[1] as readonly [number, number, number], rot: 0.3, boxes: [[0, 0, 0, 0.16, 0.09, 0.14, 0xc9b89a], [0, 0.09, 0, 0.06, 0.05, 0.06, 0xb5a586]] },
  // "One boot sticks out" of the blanket on the engine box.
  boot_out: {
    where: 'boat',
    at: [ENGINE_BOX.x, 0, ENGINE_BOX.z],
    boxes: [[0, ENGINE_BOX.h + 0.02, -0.02, 0.6, 0.2, 0.74, 0x7a4b3a], [0, ENGINE_BOX.h + 0.2, -0.02, 0.5, 0.1, 0.5, 0x7a4b3a], [0.36, ENGINE_BOX.h + 0.04, 0.3, 0.11, 0.1, 0.24, PALETTE.nengiYellow]],
  },
  one_boot: { where: 'world', at: [ANCHORS.gate_desk[0] + 0.55, ANCHORS.gate_desk[1] - 0.17, ANCHORS.gate_desk[2] + 0.1], rot: 0.5, boxes: [[0, 0, 0, 0.1, 0.2, 0.11, PALETTE.nengiYellow], [0, 0, 0.09, 0.1, 0.08, 0.12, PALETTE.nengiYellow]] },
  old_ledger: { where: 'boat', at: SHELF[2] as readonly [number, number, number], rot: -0.2, item: 'old_ledger', scale: 1.25 },
  old_ledger_signed: { where: 'boat', at: [0, 0, 0], same: 'old_ledger' },
  old_ledger_open: { where: 'boat', at: [0, 0, 0], same: 'old_ledger' },
  proof_old_ledger: { where: 'boat', at: [0, 0, 0], same: 'old_ledger' },
  old_ledger_on_counter: { where: 'world', at: [BOOTH[0] - 0.25, BOOTH[1] + 1.06, BOOTH[2] + 1.27], rot: 0.15, item: 'old_ledger', scale: 1.2 },
  recorder: { where: 'boat', at: SHELF[1] as readonly [number, number, number], rot: 0.3, item: 'recording', scale: 1.5 },
  watch: { where: 'boat', at: SHELF[3] as readonly [number, number, number], rot: -0.4, item: 'watch', scale: 1.6 },
  wristband: { where: 'seat3', at: [-0.3, -0.44, 0.42], rot: 0.6, item: 'wristband', scale: 1.6 },
  proof_photos: { where: 'boat', at: SHELF[0] as readonly [number, number, number], rot: 0.2, item: 'photos', scale: 1.3 },
  proof_log: { where: 'boat', at: SHELF[1] as readonly [number, number, number], rot: -0.15, item: 'gate_log', scale: 1.3 },
  proof_report: { where: 'boat', at: SHELF[3] as readonly [number, number, number], rot: 0.1, item: 'report', scale: 1.3 },
  proof_wariso: { where: 'boat', at: SHELF[4] as readonly [number, number, number], rot: 0.5, item: 'recording', scale: 1.5 },
  // "The note on the booth": a sheet stuck beside the window.
  booth_note: { where: 'world', at: BOOTH, boxes: [[0.98, 1.35, 1.12, 0.2, 0.27, 0.012, PAPER]] },
  // The booth shut: the shutter down, and Dauda's capitals across it.
  chalk_back_soon: { where: 'world', at: BOOTH, boxes: [[0, 1.04, 1.125, 1.52, 0.93, 0.03, 0x2a4f4c], [0, 1.0, 1.15, 0.12, 0.09, 0.05, 0xb58a3c], ...chalkLine(1.56, [0.4, 0.46], 0.14)] },
  chalk_dont_go: { where: 'world', at: BOOTH, boxes: [...chalkLine(1.36, [0.3], 0.08), ...chalkLine(1.22, [0.28, 0.14, 0.4, 0.14], 0.08)] },
  flask_two_cups: { where: 'world', at: BOOTH, boxes: [[-0.5, 1.05, 1.26, 0.1, 0.26, 0.1, 0x3f6a5c], [-0.5, 1.31, 1.26, 0.07, 0.05, 0.07, 0xb9bfbd], [-0.3, 1.05, 1.3, 0.07, 0.07, 0.07, 0xd9cfae], [-0.16, 1.05, 1.24, 0.07, 0.07, 0.07, 0xd9cfae]] },
  // The third seat, dark with water in the shape of somebody sitting.
  seat_three_wet: { where: 'seat3', at: [0, 0.005, 0], boxes: [[0, 0, 0, 0.42, 0.012, 0.36, 0x14262b], [0, 0, -0.2, 0.36, 0.2, 0.02, 0x14262b]] },
  cap_on_hook: { where: 'boat', at: [0.74, 1.52, -3.0], rot: 1.2, item: 'cap', scale: 1.15 },
  burned_key: { where: 'world', at: [SPOTS['shop.front.tari'].x - 0.25, SPOTS['shop.front.tari'].y + 0.97, SPOTS['shop.front.tari'].z - 1.25], rot: 0.7, item: 'burned_key', scale: 2.4 },
  // Three goats on a roof with the water round it.
  roof_goats: {
    where: 'world',
    at: [ANCHORS.room[0] - 0.4, ANCHORS.room[1] + 1.75, ANCHORS.room[2] - 1.0],
    boxes: [[-1, 0, 0, 0.5, 0.3, 0.22, 0xd9d2bc], [-0.72, 0.22, 0, 0.16, 0.22, 0.16, 0xd9d2bc], [0.2, 0, 0.5, 0.46, 0.28, 0.2, 0x3a2c20], [0.45, 0.2, 0.5, 0.15, 0.2, 0.15, 0x3a2c20], [1.1, 0, -0.3, 0.42, 0.26, 0.2, 0xb9a98a], [1.33, 0.2, -0.3, 0.14, 0.2, 0.14, 0xb9a98a]],
  },
  // A year of mooring: pale scores along her port side.
  patience_scratched: { where: 'boat', at: [1.43, 0.55, 0.6], boxes: [[0, 0, 0, 0.012, 0.03, 0.9, 0xd9d2bc], [0, -0.12, 0.5, 0.012, 0.025, 0.6, 0xc9c2ac], [0, 0.1, -0.6, 0.012, 0.02, 0.5, 0xc9c2ac]] },
  // Seen in the ledger itself (the UI); nothing to add to the boat.
  note_in_pocket: { where: 'boat', at: [0, 0, 0] },
  // A sheet of paper in the hand (Felix's posting).
  gate_order: { where: 'world', at: [SPOTS['gate.bank.felix'].x + 0.3, SPOTS['gate.bank.felix'].y + 1.2, SPOTS['gate.bank.felix'].z - 0.35], rot: 0.4, boxes: [[0, 0, 0, 0.2, 0.28, 0.012, PAPER]] },
};

const tmp = new Vector3();
const tmp2 = new Vector3();
const smooth = (t: number): number => t * t * (3 - 2 * t);

export class Stage {
  readonly people: People;
  /** Names nobody could place, for the report: `look`, hotspot and `show` ids. */
  readonly unknownTargets: string[] = [];
  readonly unknownShows: string[] = [];
  night = 1;
  phase = 'recap';
  /** Who the story has given each seat to. */
  readonly seats: (string | null)[] = [null, null, null];
  private readonly places = new Map<string, Place>();
  private readonly moves: Move[] = [];
  private waiting: string[] = [];
  private readonly props = new Map<string, Object3D>();
  /** Props the story wants shown now (a model may still be loading). */
  private readonly shown = new Set<string>();
  private readonly propGroup = new Group();
  private readonly worldProps = new Group();
  private calm = false;
  private readonly held = new Map<string, Object3D>();
  private readonly holding = new Set<string>();
  private readonly off: () => void;
  private generation = 0;
  /** Things that must wait until the boat lies alongside (nobody steps off onto water). */
  private readonly whenMoored: Array<() => void> = [];
  /** Where people who speak or act appear when the scene is away from the pier (places.ts), in order. */
  private freeSpots: readonly SpotName[] | null = null;
  private readonly engineSeat = new Object3D();
  private engineBox: Mesh | null = null;

  constructor(
    private readonly world: World,
    baseUrl: string,
    private readonly debug: boolean,
    private readonly loadProp: (name: string) => Promise<Object3D | null>,
  ) {
    this.people = new People(world.boat, baseUrl, debug);
    this.propGroup.name = 'story-props';
    world.boat.group.add(this.propGroup);
    this.worldProps.name = 'story-props-ashore';
    world.scene.add(this.worldProps);
    this.engineSeat.name = 'engine_seat';
    world.boat.group.add(this.engineSeat);
    this.off = world.addUpdater((dt, time) => this.update(dt, time));
    void world.boat.loaded.then(() => this.buildEngineBox());
    void this.ensure('tari');
  }

  // ------------------------------------------------------------ who

  get side(): Side {
    return this.world.boat.state.z > (OLD_JETTY.z + FAR_JETTY.z) / 2 ? 'far' : 'old';
  }

  private get moored(): boolean {
    return this.world.crossing.mooredAt !== null;
  }

  private placeOf(id: string): Place {
    return this.places.get(id) ?? { kind: 'none' };
  }

  /** Where somebody is, for the camera: on the boat, on the pier the boat lies at, somewhere else in the world, or not in the picture. */
  whereIs(id: string): 'boat' | 'pier' | 'world' | 'none' {
    const at = this.placeOf(id);
    if (at.kind === 'seat' || at.kind === 'pilot' || at.kind === 'engine') return 'boat';
    if (at.kind === 'spot') return at.spot.abs ? 'world' : 'pier';
    return 'none';
  }

  /** Somebody sits on the engine box. */
  get engineTaken(): boolean {
    for (const [, place] of this.places) if (place.kind === 'engine') return true;
    return false;
  }

  /** Load the people of a night ahead of time and let go of the rest. */
  async prepare(night: number, also: readonly string[] = []): Promise<void> {
    this.night = night;
    (this.people as { setNight?: (n: number) => void }).setNight?.(night);
    const cast = NIGHT_CAST[night];
    const ids = new Set<string>(['tari', ...also]);
    if (cast) for (const list of Object.values(cast.phases)) for (const id of list) ids.add(id);
    for (const [id] of this.places) if (!ids.has(id)) this.remove(id);
    this.people.retain(ids);
    await Promise.all([...ids].filter(hasModel).map((id) => this.people.load(id)));
    this.attach('tari', { kind: 'pilot' });
  }

  /** Start loading without waiting (the next night, while this one plays). */
  preload(night: number): void {
    const cast = NIGHT_CAST[night];
    if (!cast) return;
    for (const list of Object.values(cast.phases)) for (const id of list) if (hasModel(id)) void this.people.load(id);
  }

  private async ensure(id: string): Promise<Person | null> {
    const p = await this.people.load(id);
    if (!p) return null;
    p.resolve = (name, out) => this.pointOf(name, out);
    p.onProp = (person, name) => this.setHeld(person, name);
    if (id === 'tari' && this.placeOf('tari').kind === 'none') this.attach('tari', { kind: 'pilot' });
    return p;
  }

  private remove(id: string): void {
    this.places.delete(id);
    const p = this.people.get(id);
    if (p) {
      p.root.removeFromParent();
      p.stopAct();
    }
    for (let i = this.moves.length - 1; i >= 0; i--) if (this.moves[i]?.person.id === id) this.moves.splice(i, 1);
  }

  /** Take everybody but the pilot out of the picture (a new night, a time cut). */
  clear(): void {
    this.generation++;
    for (const id of [...this.places.keys()]) if (id !== 'tari') this.remove(id);
    this.waiting = [];
    this.moves.length = 0;
    this.whenMoored.length = 0;
    this.freeSpots = null;
    const tari = this.people.get('tari');
    tari?.stopAct();
    this.tariHome();
  }

  // ------------------------------------------------------------ places

  private spotWorld(spot: Spot, side: Side, out: Vector3): Vector3 {
    const y = (spot.y ?? DECK) + (spot.sit ?? SEAT_H);
    if (spot.abs) return out.set(spot.x, y, spot.z);
    // The far pier is the same pier turned round: it runs back from the water toward +Z.
    return out.set(spot.x, y, side === 'old' ? spot.z : FAR_JETTY.z - spot.z);
  }

  private spotYaw(spot: Spot, side: Side): number {
    return spot.abs || side === 'old' ? spot.yaw : Math.PI - spot.yaw;
  }

  /** Put somebody somewhere at once. */
  private attach(id: string, place: Place): void {
    const p = this.people.get(id);
    this.places.set(id, place);
    if (!p) return;
    for (let i = this.moves.length - 1; i >= 0; i--) if (this.moves[i]?.person === p) this.moves.splice(i, 1);
    p.resolve = (name, out) => this.pointOf(name, out);
    p.onProp = (person, name) => this.setHeld(person, name);
    const boat = this.world.boat;
    p.root.visible = true;
    p.gone = false;
    p.root.position.set(0, 0, 0);
    p.root.rotation.set(0, 0, 0);
    switch (place.kind) {
      case 'seat':
        boat.anchor(SEATS[place.index] ?? 'seat_1').add(p.root);
        p.stanceTarget = p.stance = 0;
        break;
      case 'pilot':
        boat.anchor('pilot').add(p.root);
        p.root.position.y = SEAT_H;
        p.stanceTarget = p.stance = 1;
        p.reach = id === 'tari' ? 8 : 0;
        break;
      case 'engine':
        this.engineSeat.add(p.root);
        p.stanceTarget = p.stance = 0;
        break;
      case 'spot':
        this.world.scene.add(p.root);
        this.spotWorld(place.spot, place.side, p.root.position);
        p.root.rotation.y = this.spotYaw(place.spot, place.side);
        p.stanceTarget = p.stance = place.spot.sit !== undefined ? 0 : 1;
        break;
      case 'gone':
      case 'none':
        p.root.removeFromParent();
        break;
    }
  }

  /** The low locker on the after deck that the story calls the engine box, and the place on its lid. */
  private buildEngineBox(): void {
    const boat = this.world.boat;
    boat.group.updateWorldMatrix(true, true);
    const deck = boat.group.worldToLocal(boat.anchorWorld('pilot', tmp)).y;
    const b = new MeshBuilder();
    const { x, z, w, h, d } = ENGINE_BOX;
    b.at(x, deck, z, 0.06);
    b.paint(0x2f6f6c, { gloss: 0.2 });
    b.box(0, 0, 0, w, h - 0.04, d);
    b.paint(0x8a7a62, { gloss: 0.25 });
    b.box(0, h - 0.04, 0, w + 0.05, 0.04, d + 0.05);
    b.paint(0x1c2628);
    for (const k of [-0.2, 0, 0.2]) b.box(w / 2 + 0.005, h * 0.45, k, 0.01, 0.16, 0.05);
    const mesh = new Mesh(b.build(), this.world.sceneryMaterial);
    mesh.name = 'engine-box';
    mesh.frustumCulled = false;
    boat.group.add(mesh);
    this.engineBox = mesh;
    this.engineSeat.position.set(x, deck + h, z + 0.04);
    this.engineSeat.rotation.y = 0.45;
  }

  private waitingSpot(id: string, index: number): Spot {
    const dawn = this.phase === 'dawn' || this.phase === 'lastbeat';
    const named = (dawn ? DAWN_NAMED[`${this.night}:${id}`] : undefined) ?? NAMED_SPOTS[`${this.night}:${id}`] ?? (this.night === 1 || this.night === 13 ? NIGHT1_SPOTS[id] : undefined);
    if (named) return named;
    const taken = new Set<Spot>();
    for (const [other, place] of this.places) if (other !== id && place.kind === 'spot') taken.add(place.spot);
    if (this.freeSpots) {
      for (const name of this.freeSpots) {
        const used = [...taken].some((t) => t.abs && Math.hypot(t.x - SPOTS[name].x, t.z - SPOTS[name].z) < 0.5);
        if (!used) return fromPlace(SPOTS[name]);
      }
    }
    if (dawn) return DAWN_SPOTS.find((s) => !taken.has(s)) ?? (DAWN_SPOTS[index % DAWN_SPOTS.length] as Spot);
    if (id === 'dauda' && NAMED_SPOTS['dauda']) return NAMED_SPOTS['dauda'];
    return WAITING_SPOTS.find((s) => !taken.has(s)) ?? (WAITING_SPOTS[index % WAITING_SPOTS.length] as Spot);
  }

  /** Who stands on the jetty. People already aboard or on their way stay where they are. */
  setWaiting(ids: readonly string[]): void {
    this.waiting = ids.slice();
    const gen = this.generation;
    // One after another, in the story's order, so each takes the next free place.
    let chain: Promise<unknown> = Promise.resolve();
    ids.forEach((id, i) => {
      chain = chain
        .then(() => this.ensure(id))
        .then((p) => {
          if (!p || gen !== this.generation || !this.waiting.includes(id)) return;
          const at = this.placeOf(id);
          if (at.kind === 'none' || at.kind === 'gone') this.attach(id, { kind: 'spot', spot: this.waitingSpot(id, i), side: this.side });
        });
    });
    // Somebody no longer waiting and not seated has gone home.
    for (const [id, place] of [...this.places]) {
      if (place.kind === 'spot' && id !== 'tari' && !ids.includes(id) && !this.seats.includes(id) && this.phase === 'jetty') this.remove(id);
    }
  }

  /** Make sure somebody who speaks or acts is in the picture (dawn, the last beat). */
  present(id: string): void {
    if (id === 'tari' || !hasModel(id)) return;
    const at = this.placeOf(id);
    // Night 12's last scene: those who climbed out at the landing earlier are standing on it.
    const back = at.kind === 'gone' && this.night === 12 && this.phase === 'shore' && !this.moves.some((m) => m.person.id === id);
    if (at.kind !== 'none' && !back) return;
    this.places.set(id, { kind: 'gone' }); // claimed, until the model is here
    const gen = this.generation;
    void this.ensure(id).then((p) => {
      if (!p || gen !== this.generation || this.placeOf(id).kind !== 'gone') return;
      const seat = this.seats.indexOf(id);
      const aboard = this.phase === 'boarding' || this.phase === 'crossing' || this.phase === 'fog' || this.phase === 'shore';
      if (seat >= 0 && aboard) this.attach(id, { kind: 'seat', index: seat });
      else if (aboard && this.phase !== 'boarding' && this.night === 12 && (this.freeSpots !== null || this.moored || this.phase === 'shore')) {
        // Night 12 goes from place to place and keeps no seat list: whoever speaks or acts is where the story is,
        // at the place it has cut to, or on the landing the boat lies at (in its last scene, the Far Shore landing).
        let n = 0;
        for (const [, pl] of this.places) if (pl.kind === 'spot') n++;
        this.attach(id, { kind: 'spot', spot: this.freeSpots !== null ? this.waitingSpot(id, n) : this.landingSpot(), side: this.side });
      } else if (aboard && this.phase !== 'boarding') this.places.delete(id);
      else {
        let n = 0;
        for (const [, pl] of this.places) if (pl.kind === 'spot') n++;
        this.attach(id, { kind: 'spot', spot: this.waitingSpot(id, n), side: this.side });
      }
    });
  }

  /** Where people who turn up appear from now on: spots of a place away from the pier, or null for the pier. */
  setFree(spots: readonly SpotName[] | null): void {
    this.freeSpots = spots;
  }

  /**
   * Put somebody at a named spot (places.ts), the bench, the post, or back at the wheel. With `from` they are
   * stood there first and walk across in `seconds`.
   */
  placeAt(id: string, where: SpotName | 'bench' | 'post' | 'pilot' | 'landing' | 'steps', from?: SpotName, seconds = 5): void {
    if (!hasModel(id)) return;
    const gen = this.generation;
    if (this.placeOf(id).kind === 'none') this.places.set(id, { kind: 'gone' });
    void this.ensure(id).then((p) => {
      if (!p || gen !== this.generation) return;
      if (where === 'pilot') {
        if (this.placeOf(id).kind !== 'pilot') this.attach(id, { kind: 'pilot' });
        return;
      }
      if (where === 'landing' && this.placeOf(id).kind === 'spot' && !(this.placeOf(id) as { spot: Spot }).spot.abs) return;
      const spot = where === 'bench' ? BENCH : where === 'post' ? POST : where === 'landing' ? this.landingSpot() : where === 'steps' ? STEPS_TOP : fromPlace(SPOTS[where]);
      const place: Place = { kind: 'spot', spot, side: this.side };
      const here = this.placeOf(id);
      if (here.kind === 'spot' && here.spot.abs === spot.abs && Math.hypot(here.spot.x - spot.x, here.spot.z - spot.z) < 0.3) return;
      if (!from) {
        this.attach(id, place);
        return;
      }
      this.attach(id, { kind: 'spot', spot: fromPlace(SPOTS[from]), side: this.side });
      this.places.set(id, place);
      this.startMove(
        p,
        [(o) => void this.spotWorld({ ...spot, sit: undefined }, place.side, o)],
        [seconds],
        99,
        () => spot.yaw,
        () => this.attach(id, place),
      );
    });
  }

  /** The boat is empty but for the pilot (the epilogue's dawn: a year has gone by). */
  clearBoat(): void {
    for (const [id, place] of [...this.places]) if (id !== 'tari' && (place.kind === 'seat' || place.kind === 'engine')) this.remove(id);
    this.seats.fill(null);
    this.whenMoored.length = 0;
  }

  /** Stand somebody who is on the pier at its edge, abeam of a point in the world (`z`), facing the boat. */
  standAtEdge(id: string, z: number): void {
    const here = this.placeOf(id);
    if (!this.people.get(id) || here.kind !== 'spot' || here.spot.abs || this.moves.some((m) => m.person.id === id)) return;
    const side = this.side;
    const along = side === 'old' ? z : FAR_JETTY.z - z;
    if (Math.abs(here.spot.z - along) < 0.5 && Math.abs(here.spot.x - (JX + 1.85)) < 0.5) return;
    this.attach(id, { kind: 'spot', spot: { x: JX + 1.85, z: along, yaw: TO_BOAT }, side });
  }

  /** Everybody in a seat climbs out and goes up the landing (night 12 sets down load after load). Whoever is on the engine box stays. */
  landSeats(): void {
    this.seats.forEach((id, index) => {
      if (!id) return;
      this.seats[index] = null;
      if (this.placeOf(id).kind === 'seat') this.goAshore(id, true);
    });
  }

  /** Everybody who was somewhere away from the pier leaves the picture; the pilot goes back to the wheel. */
  leaveAway(): void {
    for (const [id, place] of [...this.places]) {
      if (place.kind !== 'spot' || !place.spot.abs) continue;
      if (id === 'tari') this.attach('tari', { kind: 'pilot' });
      else this.remove(id);
    }
    this.freeSpots = null;
  }

  /** The name a thing goes by right now: `coins` is `nengi.hands` while she holds them. */
  aliasOf(name: string, depth = 0): string {
    const head = name.split('.')[0] ?? '';
    const p = this.people.get(head);
    if ((p && p.root.parent) || head.startsWith('prop:') || depth > 2) return name;
    for (const other of ALIASES[head] ?? []) if (other !== name && this.pointOf(other, tmp2, depth + 1)) return this.aliasOf(other, depth + 1);
    return name;
  }

  /** Could this name ever be placed (a person, a part of one, a thing, a place)? */
  knows(name: string): boolean {
    const head = name.split('.')[0] ?? '';
    return hasModel(head) || head in ALIASES || head in ANCHORS || head in PROPS || this.pointOf(name, tmp);
  }

  /** A gesture for somebody who is in the picture (no placing). */
  play(id: string, action: string): void {
    void this.ensure(id).then((p) => p?.play(action));
  }

  /** The pilot back at the wheel. */
  tariHome(): void {
    if (this.placeOf('tari').kind !== 'pilot' && this.people.get('tari')) this.attach('tari', { kind: 'pilot' });
  }

  // ------------------------------------------------------------ seats and moving

  private boardsOnCue(id: string): boolean {
    return NIGHT_CAST[this.night]?.boards.includes(id) ?? false;
  }

  setSeat(index: number, id: string | null): void {
    const before = this.seats[index] ?? null;
    this.seats[index] = id;
    if (before && before !== id && !this.seats.includes(before)) {
      // Asked to wait after all: back to the jetty.
      const at = this.placeOf(before);
      if (at.kind === 'seat') this.goAshore(before, false);
    }
    if (!id) return;
    void this.ensure(id).then((p) => {
      if (!p || this.seats[index] !== id) return;
      const at = this.placeOf(id);
      if (at.kind === 'seat' && at.index === index) return;
      const onJetty = this.phase === 'jetty' || this.phase === 'boarding' || this.phase === 'recap';
      if (!onJetty) this.attach(id, { kind: 'seat', index });
      else if (!this.boardsOnCue(id) && at.kind !== 'none') this.board(id);
      else if (at.kind === 'none') this.attach(id, { kind: 'spot', spot: this.waitingSpot(id, index), side: 'old' });
    });
  }

  /** Everybody with a seat is in it, now (casting off, a load, a cue that never came). */
  seatAll(): void {
    this.seats.forEach((id, index) => {
      if (!id) return;
      const at = this.placeOf(id);
      if (at.kind === 'seat' && at.index === index) return;
      if (at.kind === 'engine') return;
      if (this.moves.some((m) => m.person.id === id)) return;
      void this.ensure(id).then((p) => {
        if (p && this.seats[index] === id) this.attach(id, { kind: 'seat', index });
      });
    });
  }

  private yawOfAnchor(name: AnchorName): number {
    const a = this.world.boat.anchor(name);
    a.updateWorldMatrix(true, false);
    const e = a.matrixWorld.elements;
    return Math.atan2(e[8] as number, e[10] as number);
  }

  private stepsTop(out: Vector3): void {
    const s = this.world.boat.state;
    out.set(JX + 1.85, DECK + SEAT_H, s.z - (this.side === 'far' ? -2.0 : 2.0));
  }
  private boardPoint(out: Vector3): void {
    this.world.boat.anchorWorld('board_point', out);
    out.y += SEAT_H + 0.12;
    out.x -= 0.25;
  }

  private startMove(person: Person, path: Move['path'], legs: number[], sitFromLeg: number, goalYaw: () => number, done: () => void): void {
    for (let i = this.moves.length - 1; i >= 0; i--) if (this.moves[i]?.person === person) this.moves.splice(i, 1);
    const from = person.root.getWorldPosition(new Vector3());
    const fromYaw = person.root.parent === this.world.scene ? person.root.rotation.y : this.yawOfRoot(person);
    this.world.scene.add(person.root);
    person.root.position.copy(from);
    person.root.rotation.set(0, fromYaw, 0);
    person.root.visible = true;
    this.moves.push({ person, path, legs, t: 0, from, fromYaw, sitFromLeg, goalYaw, done });
  }

  private yawOfRoot(person: Person): number {
    person.root.updateWorldMatrix(true, false);
    const e = person.root.matrixWorld.elements;
    return Math.atan2(e[8] as number, e[10] as number);
  }

  /** Step down from the jetty and take the seat the story gave. */
  board(id: string): void {
    const index = this.seats.indexOf(id);
    const p = this.people.get(id);
    if (!p) {
      void this.ensure(id).then((loaded) => {
        if (loaded && this.seats.includes(id)) this.attach(id, { kind: 'seat', index: this.seats.indexOf(id) });
      });
      return;
    }
    if (index < 0) return;
    const at = this.placeOf(id);
    if (at.kind === 'seat' && at.index === index) return;
    if (!this.moored) {
      // Under way: nobody crosses water. They are simply in their seat.
      this.attach(id, { kind: 'seat', index });
      return;
    }
    if (at.kind === 'none' || at.kind === 'gone') {
      // Nobody saw where they were: they come from the top of the steps.
      this.world.scene.add(p.root);
      this.stepsTop(p.root.position);
      p.root.position.z += this.side === 'far' ? 2.5 : -2.5;
      p.root.rotation.set(0, 0, 0);
    } else if (at.kind === 'spot') {
      // No long walks: a long way along the jetty is cut short while the camera is elsewhere.
      this.stepsTop(tmp);
      const far = p.root.position.distanceTo(tmp);
      if (far > 4) p.root.position.lerp(tmp, 1 - 3.2 / far).setY(DECK + SEAT_H);
    }
    p.stanceTarget = 1;
    const seat = SEATS[index] ?? 'seat_1';
    this.places.set(id, { kind: 'seat', index });
    this.startMove(
      p,
      [(o) => this.stepsTop(o), (o) => this.boardPoint(o), (o) => void this.world.boat.anchorWorld(seat, o)],
      [1.1, 1.5, 1.2],
      2,
      () => this.yawOfAnchor(seat),
      () => this.attach(id, { kind: 'seat', index }),
    );
  }

  /** Off the boat. `away`: up the pier and out of sight; otherwise to a place on the landing. Waits for the boat to lie alongside. */
  goAshore(id: string, away: boolean, to?: Spot): void {
    if (!this.moored) {
      const gen = this.generation;
      this.whenMoored.push(() => {
        if (gen === this.generation) this.goAshore(id, away, to);
      });
      return;
    }
    const p = this.people.get(id);
    if (!p) {
      this.places.set(id, { kind: 'gone' });
      return;
    }
    const side = this.side;
    // In the pier's own frame: toward the land is negative on both shores.
    const spot: Spot = to ?? (away ? { x: JX + 0.2, z: -15, yaw: Math.PI } : this.landingSpot());
    const place: Place = away ? { kind: 'gone' } : { kind: 'spot', spot, side };
    const here = this.placeOf(id);
    this.places.set(id, place);
    p.stanceTarget = 1;
    const path: Move['path'] = [];
    const legs: number[] = [];
    if (here.kind === 'seat' || here.kind === 'engine' || here.kind === 'pilot') {
      path.push((o) => this.boardPoint(o), (o) => this.stepsTop(o));
      legs.push(1.2, 1.5);
    }
    path.push((o) => void this.spotWorld({ ...spot, sit: undefined }, side, o));
    legs.push(away ? 2.6 : 1.3);
    this.startMove(
      p,
      path,
      legs,
      99,
      () => this.spotYaw(spot, side),
      () => {
        if (away) {
          p.root.removeFromParent();
          p.gone = true;
        } else this.attach(id, place);
      },
    );
  }

  /** A free place on the landing by the steps, for somebody who steps off and stays. */
  private landingSpot(): Spot {
    const at: ReadonlyArray<readonly [number, number]> = [[1.3, -1.6], [0.2, -3.1], [1.2, -4.6], [-0.7, -2.2], [0.1, -5.6], [-0.9, -4.4]];
    const taken: Spot[] = [];
    for (const [, place] of this.places) if (place.kind === 'spot' && !place.spot.abs) taken.push(place.spot);
    const free = at.find(([dx, z]) => !taken.some((t) => Math.hypot(t.x - (JX + dx), t.z - z) < 0.7)) ?? (at[0] as readonly [number, number]);
    return { x: JX + free[0], z: free[1], yaw: TO_BOAT };
  }

  private updateMoves(dt: number): void {
    for (let i = this.moves.length - 1; i >= 0; i--) {
      const m = this.moves[i] as Move;
      m.t += dt;
      let t = m.t;
      let leg = 0;
      while (leg < m.legs.length - 1 && t > (m.legs[leg] as number)) {
        t -= m.legs[leg] as number;
        leg++;
      }
      const k = smooth(Math.min(1, t / (m.legs[leg] as number)));
      const a = leg === 0 ? tmp.copy(m.from) : ((m.path[leg - 1] as (o: Vector3) => void)(tmp), tmp);
      (m.path[leg] as (o: Vector3) => void)(tmp2);
      const root = m.person.root;
      const dx = tmp2.x - a.x;
      const dz = tmp2.z - a.z;
      root.position.lerpVectors(a, tmp2, k);
      // A little rise and fall, as feet would give.
      const steps = Math.max(1, Math.round(Math.hypot(dx, dz) / 0.55));
      root.position.y += Math.abs(Math.sin(k * Math.PI * steps)) * 0.035 * (this.calm ? 0.3 : 1);
      const last = leg === m.legs.length - 1;
      let yaw = Math.hypot(dx, dz) > 0.15 ? Math.atan2(dx, dz) : root.rotation.y;
      if (last) {
        const goal = m.goalYaw();
        const d = Math.atan2(Math.sin(goal - yaw), Math.cos(goal - yaw));
        yaw += d * smooth(Math.max(0, Math.min(1, (k - 0.75) * 4)));
      }
      const turn = Math.atan2(Math.sin(yaw - root.rotation.y), Math.cos(yaw - root.rotation.y));
      root.rotation.y += turn * Math.min(1, dt * 9);
      m.person.stanceTarget = leg >= m.sitFromLeg && k > 0.45 ? 0 : 1;
      if (last && t >= (m.legs[leg] as number)) {
        this.moves.splice(i, 1);
        m.done();
      }
    }
  }

  // ------------------------------------------------------------ cues

  /** `# act:<who>:<action>`. */
  act(who: string, action: string): void {
    (this.people as { cue?: (w: string, a: string) => void }).cue?.(who, action);
    if (!hasModel(who)) {
      this.people.noteUnknown(who, action);
      return;
    }
    const key = `${who}:${action}`;
    const set = ACT_SPOTS[key];
    if (set && (who !== 'tari' || set.at !== 'pilot' || this.placeOf('tari').kind !== 'pilot')) {
      for (const [other, where] of Object.entries(set.with ?? {})) this.placeAt(other, where);
      if (key === 'dauda:cover_nengi') {
        this.placeAt('nengi', 'bench');
        this.present('dauda');
        void this.ensure('nengi').then((p) => p?.play('sleep'));
      } else this.placeAt(who, set.at, set.from, set.seconds);
      if (set.at !== 'pilot') void this.ensure(who).then((p) => p && !set.from && p.play(action));
      return;
    }
    if (who === 'tari' && action === 'board') {
      this.tariHome();
      return;
    }
    this.present(who);
    if (BOARD.test(action)) {
      void this.ensure(who).then(() => this.board(who));
      return;
    }
    if (action === 'sit_engine_box') {
      void this.ensure(who).then((p) => p && this.attach(who, { kind: 'engine' }));
      return;
    }
    if (action === 'sit_post' || action === 'sit_bench' || action === 'stand_post') {
      const side = this.side;
      const spot: Spot = action === 'sit_post' ? POST : action === 'stand_post' ? { x: JX + 0.9, z: 5.6, yaw: 0 } : side === 'far' ? { x: JX - 0.9, z: -6, yaw: TO_BOAT, sit: 0.45 } : BENCH;
      const at = this.placeOf(who);
      if (at.kind === 'seat' || at.kind === 'engine') this.goAshore(who, false, spot);
      else void this.ensure(who).then((p) => p && this.attach(who, { kind: 'spot', spot, side }));
      return;
    }
    if (LEAVE_OWN.test(action) && (this.placeOf(who).kind === 'seat' || this.placeOf(who).kind === 'engine')) {
      this.goAshore(who, true);
      return;
    }
    if (LEAVE.test(action)) {
      const stays = action.startsWith('step_off');
      for (const id of [who, ...(LEAVES_WITH[key] ?? [])]) {
        const at = this.placeOf(id);
        if (at.kind === 'seat' || at.kind === 'engine') this.goAshore(id, !stays);
        else if (at.kind === 'spot' && !stays) this.goAshore(id, true);
      }
      return;
    }
    if (RETURN.test(action)) {
      const index = this.seats.indexOf(who);
      if (index >= 0) {
        this.places.set(who, { kind: 'none' });
        void this.ensure(who).then(() => this.board(who));
      }
      return;
    }
    if (action === 'stand') {
      const p = this.people.get(who);
      if (p) p.stanceTarget = 1;
      return;
    }
    if (action === 'sit') {
      const p = this.people.get(who);
      if (p) p.stanceTarget = 0;
      return;
    }
    const play = (): void =>
      void this.ensure(who).then((p) => {
        if (!p) return;
        if (!p.play(action)) this.people.noteUnknown(who, action);
      });
    // A gesture that walks somebody off the boat waits until she lies alongside.
    const here = this.placeOf(who).kind;
    const walks = resolveAct(action).def.move !== undefined && (here === 'seat' || here === 'engine');
    if (walks && !this.moored) {
      const gen = this.generation;
      this.whenMoored.push(() => {
        if (gen === this.generation) play();
      });
    } else play();
  }

  /** `# look:<who>:<target>` for anybody but the player's own eye. */
  look(who: string, target: string): void {
    if (!hasModel(who)) return;
    this.present(who);
    if (hasModel(target.split('.')[0] ?? '')) this.present(target.split('.')[0] ?? '');
    this.noteTarget(target);
    void this.ensure(who).then((p) => p?.lookAt(target, 7));
  }

  /** Record a look or hotspot target nobody can place. */
  noteTarget(target: string): boolean {
    if (this.knows(target)) return true;
    if (!this.unknownTargets.includes(target)) {
      this.unknownTargets.push(target);
      if (this.debug) console.info(`[stage] nowhere to look for "${target}"`);
    }
    return false;
  }

  /** A line begins: its speaker gestures, the others glance over. null: nobody speaks. */
  speak(id: string | null, radio = false): void {
    for (const p of this.people.all()) p.speaking = false;
    if (!id || radio) return;
    this.present(id);
    const sp = this.people.get(id);
    if (sp) sp.speaking = true;
    for (const p of this.people.all()) {
      if (p.id === id || !p.root.parent) continue;
      // Not everybody turns every time: the further the seed, the lazier.
      if (p.id === 'tari' || (p.id.length + id.length + Math.floor(this.world.time)) % 3 !== 0) p.glanceAt(id, 1.8 + (p.id.length % 3) * 0.6);
    }
  }

  bump(severity: number): void {
    for (const p of this.people.all()) if (p.id !== 'tari' && this.placeOf(p.id).kind === 'seat') p.bump(severity);
  }

  /** The ride has turned rough (or smooth again): passengers close up or ease. */
  setRough(rough: boolean): void {
    for (const p of this.people.all()) p.closedTarget = rough && p.id !== 'tari' && this.placeOf(p.id).kind === 'seat' ? 1 : 0;
  }

  setCalm(on: boolean): void {
    this.calm = on;
  }

  /** A phase begins. Time cuts clear the boat. */
  setPhase(phase: string): void {
    const before = this.phase;
    this.phase = phase;
    if (phase === before) return;
    if (phase === 'jetty' || phase === 'dawn' || phase === 'lastbeat') {
      if (phase !== 'lastbeat' || before !== 'dawn') {
        this.clear();
        this.hideProps();
      }
    }
    if (phase === 'crossing') {
      this.tariHome();
      this.seatAll();
    }
  }

  /** Before dawn and at first light on the Old Jetty: Dauda is at his booth, whatever else happens. */
  dawnAtJetty(): void {
    const ids = NIGHT_CAST[this.night]?.phases[this.phase] ?? [];
    if (this.side === 'old' && ids.includes('dauda') && this.night !== 12) this.present('dauda');
    for (const id of ids) if (DAWN_NAMED[`${this.night}:${id}`] && this.side === 'old' && this.phase === 'lastbeat') this.present(id);
  }

  // ------------------------------------------------------------ where is it?

  /** World position of a person, a part of one (`girl.boots`, `tari.hands`) or a named thing. False if unknown. */
  pointOf(name: string, out: Vector3, depth = 0): boolean {
    const [head, part] = name.split('.') as [string, string | undefined];
    if (head.startsWith('prop:')) {
      const prop = this.props.get(this.propKey(head.slice(5)));
      if (!prop || !prop.visible || !prop.parent) return false;
      prop.getWorldPosition(out);
      return true;
    }
    const p = this.people.get(head);
    if (p && p.root.parent) {
      if (part === 'boots' || part === 'feet' || part === 'hems') p.bootsWorld(out);
      else if (part === undefined || part === 'cap' || part === 'head' || part === 'face') p.eyeWorld(out);
      else p.handsWorld(out);
      return true;
    }
    if (depth < 3) {
      const alias = ALIASES[head];
      if (alias) for (const other of alias) if (other !== name && this.pointOf(other, out, depth + 1)) return true;
    }
    if (head in ANCHORS) {
      const a = ANCHORS[head as AnchorId];
      out.set(a[0], a[1], a[2]);
      return true;
    }
    const boat = this.world.boat;
    const local = (x: number, y: number, z: number): boolean => {
      out.set(x, y, z);
      boat.group.localToWorld(out);
      return true;
    };
    const far = this.side === 'far';
    const pier = (dx: number, y: number, z: number): boolean => {
      out.set(JX + dx, DECK + y, far ? FAR_JETTY.z - z : z);
      return true;
    };
    switch (head) {
      case 'bell':
        boat.anchorWorld('bell_anchor', out);
        return true;
      case 'radio':
        boat.anchorWorld('radio_anchor', out);
        return true;
      case 'engine':
        boat.anchorWorld('engine_anchor', out);
        return true;
      case 'engine_box':
        this.engineSeat.getWorldPosition(out);
        return true;
      case 'lantern':
      case 'lamp':
        boat.anchorWorld('lantern_light', out);
        return true;
      case 'ledger':
      case 'banknote':
      case 'tari_hands':
      case 'wheel':
      case 'book':
        boat.anchorWorld('pilot', out);
        out.y += 1.0;
        out.x += Math.sin(boat.state.heading) * 0.45;
        out.z += Math.cos(boat.state.heading) * 0.45;
        return true;
      case 'shelf':
        return local(SHELF[1]?.[0] ?? 0, 0.9, -2.55);
      case 'seat': {
        // "The seat where she sat": the first seat that is empty now, else the first.
        const empty = SEATS.find((_, i) => this.seats[i] && this.placeOf(this.seats[i] as string).kind !== 'seat') ?? 'seat_1';
        boat.anchorWorld(empty, out);
        return true;
      }
      case 'seats':
      case 'third_seat':
        boat.anchorWorld('seat_3', out);
        return true;
      case 'boat':
      case 'bow':
        boat.anchorWorld('bow_top', out);
        return true;
      case 'water':
        return local(9, 0, 3);
      case 'astern':
      case 'shore_back':
        return local(0, 1.5, -40);
      case 'dark':
      case 'night':
        return local(-12, 1.5, 8);
      case 'ahead':
        return local(0, 2, 60);
      case 'far_shore':
      case 'resort':
        out.set(-30, 14, FAR_JETTY.z + 110);
        return true;
      case 'fog':
        out.set(boat.state.x, 6, FOG_BANK.z);
        return true;
      case 'booth':
        if (far) return pier(0, 1.4, -8);
        out.set(JX - 0.9, DECK + 1.5, -24);
        return true;
      case 'bench':
        return pier(-0.9, 0.6, far ? -6 : -21.5);
      case 'steps':
      case 'water_steps':
        out.set(JX + 3.2, env.waterLevel + 0.25, (far ? FAR_JETTY.z : 0) + (far ? -1.5 : 0.8));
        return true;
      case 'mooring_post':
      case 'post':
        return pier(1.65, 0.8, 6.4);
      case 'jetty_lamp':
        return pier(1.5, 4.1, 5.6);
      case 'jetty':
      case 'crowd':
      case 'queue':
        return pier(0, 1.2, far ? -8 : -12);
      case 'landing':
        return pier(0.5, 1.2, -3);
      case 'town':
      case 'shore':
      case 'home':
        out.set(-10, 9, -70);
        return true;
      case 'road':
        if (far) out.set(ANCHORS.road_out[0], ANCHORS.road_out[1], ANCHORS.road_out[2]);
        else out.set(-10, 9, -70);
        return true;
      case 'gate':
      case 'upstream':
        out.set(-1060, 12, 700);
        return true;
      case 'sky':
        return local(0, 30, 20);
      default:
        return false;
    }
  }

  // ------------------------------------------------------------ things

  private setHeld(person: Person, name: string | null): void {
    const old = this.held.get(person.id);
    if (old) {
      old.removeFromParent();
      this.held.delete(person.id);
    }
    this.holding.delete(person.id);
    if (!name) return;
    this.holding.add(person.id);
    void this.loadProp(name).then((model) => {
      if (!model || !this.holding.has(person.id)) return;
      const hand = person.bone('hand_r');
      if (!hand) return;
      this.world.boat.adopt(model);
      // Paper lies flat in the file: stand it up across the fingers.
      model.rotation.set(-0.9, 0, 0);
      model.position.set(-0.05, -0.02, 0.07);
      hand.add(model);
      this.held.set(person.id, model);
    });
  }

  private propKey(thing: string): string {
    return PROPS[thing]?.same ?? thing;
  }

  /** Does the stage have a thing of its own for this `show` id? */
  hasProp(thing: string): boolean {
    return thing in PROPS;
  }

  /** `# show:<thing>` / `# hide:<thing>`. False when the stage has nothing by that name. */
  show(thing: string, visible: boolean): boolean {
    const def = PROPS[thing];
    if (!def) return false;
    const key = this.propKey(thing);
    const base = PROPS[key] as PropDef;
    if (visible) this.shown.add(key);
    else this.shown.delete(key);
    let prop = this.props.get(key);
    if (!prop && visible && (base.boxes || base.item)) {
      const g = new Group();
      g.name = `prop:${key}`;
      const parent = base.where === 'world' ? this.worldProps : this.propGroup;
      if (base.where === 'seat3') {
        this.world.boat.group.updateWorldMatrix(true, true);
        this.world.boat.group.worldToLocal(this.world.boat.anchorWorld('seat_3', g.position));
        g.position.x += base.at[0];
        g.position.y += base.at[1];
        g.position.z += base.at[2];
      } else g.position.set(base.at[0], base.at[1], base.at[2]);
      g.rotation.y = base.rot ?? 0;
      if (base.boxes) {
        const b = new MeshBuilder();
        for (const [x, y, z, w, h, d, color, glow] of base.boxes) {
          b.paint(color, { glow: glow ?? 0, gloss: 0.15 });
          b.box(x, y, z, w, h, d, { ground: 0.9, bottom: true });
        }
        const mesh = new Mesh(b.build(), this.world.sceneryMaterial);
        mesh.frustumCulled = false;
        g.add(mesh);
      }
      if (base.item) {
        const item = base.item;
        void this.loadProp(item).then((model) => {
          if (!model) return;
          this.world.boat.adopt(model);
          model.scale.setScalar(base.scale ?? 1);
          g.add(model);
        });
      }
      parent.add(g);
      this.props.set(key, g);
      prop = g;
    }
    if (prop) prop.visible = visible;
    return true;
  }

  private hideProps(): void {
    this.shown.clear();
    for (const p of this.props.values()) p.visible = false;
  }

  /** Who has a thing in the hand right now (the camera's `close:note`). */
  holder(): string | null {
    for (const id of this.holding) return id;
    return null;
  }

  // ------------------------------------------------------------ every frame

  private update(dt: number, _time: number): void {
    const tari = this.people.get('tari');
    if (tari) tari.wheel = this.world.boat.state.rudder;
    if (this.whenMoored.length > 0 && this.moored) for (const fn of this.whenMoored.splice(0)) fn();
    if (dt > 0) this.updateMoves(dt);
    this.people.update(dt, this.calm);
  }

  /** Where somebody who is walking will end up standing (false if they are not on their way to a place ashore). */
  goalOf(id: string, out: Vector3): boolean {
    const place = this.places.get(id);
    if (!place || place.kind !== 'spot' || !this.moves.some((m) => m.person === this.people.get(id))) return false;
    this.spotWorld({ ...place.spot, sit: undefined }, place.side, out);
    return true;
  }

  /** Is anybody still on their way somewhere? */
  get moving(): boolean {
    return this.moves.length > 0;
  }

  /** Is somebody waiting for the boat to lie alongside before stepping off? */
  get waitingToLand(): boolean {
    return this.whenMoored.length > 0;
  }

  dispose(): void {
    this.off();
    this.propGroup.removeFromParent();
    this.worldProps.removeFromParent();
    this.engineSeat.removeFromParent();
    this.engineBox?.removeFromParent();
    this.engineBox?.geometry.dispose();
    for (const g of [this.propGroup, this.worldProps]) g.traverse((o) => (o as Mesh).geometry?.dispose());
    this.people.dispose();
  }
}
