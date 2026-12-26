/**
 * Where everybody is: at the wheel, on a seat, waiting on the jetty, stepping
 * aboard or going ashore. The story says who (`setWaiting`, `setSeat`,
 * `# act:<id>:board`, `# act:<id>:leave`...); this file knows the places and
 * moves people between them with a short step-across, no walk cycles.
 *
 * It also answers "where is <name>?" for looks, hotspots and the camera
 * (`pointOf`), and keeps the few one-off props the story shows.
 */
import { BoxGeometry, BufferAttribute, Color, Group, Mesh, MeshBasicMaterial, Vector3, type Object3D } from 'three';
import type { AnchorName } from './boat';
import { NIGHT_CAST } from './cast';
import { FOG_BANK } from './env';
import { FAR_JETTY, JETTY_DECK_Y, OLD_JETTY } from './layout';
import { People, SEAT_H, hasModel, type Person } from './people';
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
}

const DECK = JETTY_DECK_Y;
const JX = OLD_JETTY.x - JETTY_OFFSET;
const TO_BOAT = Math.PI / 2;

/** Where the people the story places by name wait on the Old Jetty. */
const NAMED_SPOTS: Readonly<Record<string, Spot>> = {
  // "Dauda, at the ticket booth": in front of the window, by the bare bulb.
  dauda: { x: JX + 0.85, z: -23.2, yaw: 1.05 },
  // "Mama Risi, on the bench".
  risi: { x: JX - 0.9, z: -21.5, yaw: TO_BOAT, sit: 0.45 },
  // "The child at the end of the jetty", under the lamp, facing the boat.
  girl: { x: JX + 0.55, z: 4.3, yaw: 2.25 },
};
/** Everybody else, in the order the story names them: along the jetty between the booth and the steps. */
const WAITING_SPOTS: readonly Spot[] = [
  { x: JX + 0.9, z: -8.2, yaw: 1.3 },
  { x: JX - 0.5, z: -11.0, yaw: 1.2 },
  { x: JX + 1.0, z: -13.6, yaw: 1.5 },
  { x: JX - 0.4, z: -16.4, yaw: 1.25 },
  { x: JX + 0.9, z: -18.8, yaw: 1.4 },
  { x: JX + 0.2, z: -5.6, yaw: 1.7 },
  { x: JX - 0.9, z: -21.5, yaw: TO_BOAT, sit: 0.45 },
];
/** Before dawn and at first light: by the booth, counting the takings. */
const DAWN_SPOTS: readonly Spot[] = [
  { x: JX + 0.85, z: -23.2, yaw: 0.7 },
  { x: JX + 0.2, z: -20.6, yaw: 2.2 },
  { x: JX + 1.2, z: -18.4, yaw: 2.6 },
  { x: JX - 0.6, z: -17.2, yaw: 2.2 },
];

/** Actions that move somebody rather than (only) making a gesture. */
const BOARD = /^(board|jump_aboard|step_aboard|climb_aboard)/;
const LEAVE = /^(leave|step_off|go_ashore|get_off|climb_out|walk_off|go_up)/;
const RETURN = /^(return|come_back|step_back_aboard)/;
/** Somebody who leaves takes these people along (night 1: "They go up the steps"). */
const LEAVES_WITH: Readonly<Record<string, readonly string[]>> = { 'dauda:leave_with_basket': ['risi'] };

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
  private readonly propGroup = new Group();
  private calm = false;
  private readonly held = new Map<string, Object3D>();
  private readonly holding = new Set<string>();
  private readonly off: () => void;
  private generation = 0;

  constructor(
    private readonly world: World,
    baseUrl: string,
    private readonly debug: boolean,
    private readonly loadProp: (name: string) => Promise<Object3D | null>,
  ) {
    this.people = new People(world.boat, baseUrl, debug);
    this.propGroup.name = 'story-props';
    world.boat.group.add(this.propGroup);
    this.off = world.addUpdater((dt, time) => this.update(dt, time));
    void this.ensure('tari');
  }

  // ------------------------------------------------------------ who

  get side(): Side {
    return this.world.boat.state.z > (OLD_JETTY.z + FAR_JETTY.z) / 2 ? 'far' : 'old';
  }

  private placeOf(id: string): Place {
    return this.places.get(id) ?? { kind: 'none' };
  }

  /** Load the people of a night ahead of time and let go of the rest. */
  async prepare(night: number, also: readonly string[] = []): Promise<void> {
    this.night = night;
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
    const tari = this.people.get('tari');
    tari?.stopAct();
  }

  // ------------------------------------------------------------ places

  private spotWorld(spot: Spot, side: Side, out: Vector3): Vector3 {
    // The far pier is the same pier turned round: it runs back from the water toward +Z.
    if (side === 'old') return out.set(spot.x, DECK + (spot.sit ?? SEAT_H), spot.z);
    return out.set(spot.x, DECK + (spot.sit ?? SEAT_H), FAR_JETTY.z + spot.z);
  }

  /** Put somebody somewhere at once. */
  private attach(id: string, place: Place): void {
    const p = this.people.get(id);
    this.places.set(id, place);
    if (!p) return;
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
        boat.anchor('engine_anchor').add(p.root);
        p.root.position.set(0, -0.32, 0.1);
        p.stanceTarget = p.stance = 0;
        break;
      case 'spot':
        this.world.scene.add(p.root);
        this.spotWorld(place.spot, place.side, p.root.position);
        p.root.rotation.y = place.spot.yaw;
        p.stanceTarget = p.stance = place.spot.sit !== undefined ? 0 : 1;
        break;
      case 'gone':
      case 'none':
        p.root.removeFromParent();
        break;
    }
  }

  private waitingSpot(id: string, index: number): Spot {
    if (this.phase === 'dawn' || this.phase === 'lastbeat') return DAWN_SPOTS[index % DAWN_SPOTS.length] as Spot;
    const named = NAMED_SPOTS[id];
    if (named) return named;
    const taken = new Set<Spot>();
    for (const [other, place] of this.places) if (other !== id && place.kind === 'spot') taken.add(place.spot);
    return WAITING_SPOTS.find((s) => !taken.has(s)) ?? (WAITING_SPOTS[index % WAITING_SPOTS.length] as Spot);
  }

  /** Who stands on the jetty. People already aboard or on their way stay where they are. */
  setWaiting(ids: readonly string[]): void {
    this.waiting = ids.slice();
    const gen = this.generation;
    ids.forEach((id, i) => {
      void this.ensure(id).then((p) => {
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
  private present(id: string): void {
    if (id === 'tari' || !hasModel(id)) return;
    const at = this.placeOf(id);
    if (at.kind !== 'none') return;
    this.places.set(id, { kind: 'gone' }); // claimed, until the model is here
    const gen = this.generation;
    void this.ensure(id).then((p) => {
      if (!p || gen !== this.generation) return;
      const seat = this.seats.indexOf(id);
      const aboard = this.phase === 'boarding' || this.phase === 'crossing' || this.phase === 'fog' || this.phase === 'shore';
      if (seat >= 0 && aboard) this.attach(id, { kind: 'seat', index: seat });
      else if (aboard && this.phase !== 'boarding') this.places.delete(id);
      else {
        let n = 0;
        for (const [, pl] of this.places) if (pl.kind === 'spot') n++;
        this.attach(id, { kind: 'spot', spot: this.waitingSpot(id, n), side: this.side });
      }
    });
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
    out.set(JX + 1.85, DECK + SEAT_H, s.z - 2.0);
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
    if (at.kind === 'none' || at.kind === 'gone') {
      // Nobody saw where they were: they come from the top of the steps.
      this.world.scene.add(p.root);
      this.stepsTop(p.root.position);
      p.root.position.z -= 2.5;
      p.root.rotation.set(0, 0, 0);
    } else if (at.kind === 'spot') {
      // No walk cycles: a long way along the jetty is cut short while the camera is elsewhere.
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

  /** Off the boat. `away`: up the pier and out of sight; otherwise to a place on the landing. */
  goAshore(id: string, away: boolean, to?: Spot): void {
    const p = this.people.get(id);
    if (!p) {
      this.places.set(id, { kind: 'gone' });
      return;
    }
    const side = this.side;
    const dir = side === 'old' ? -1 : 1;
    const spot: Spot = to ?? (away ? { x: JX + 0.2, z: dir * 15 - (side === 'far' ? 0 : 0), yaw: dir > 0 ? 0 : Math.PI } : { x: JX + 1.3, z: 1.6 * dir, yaw: TO_BOAT });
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
      () => spot.yaw,
      () => {
        if (away) {
          p.root.removeFromParent();
          p.gone = true;
        } else this.attach(id, place);
      },
    );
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
        yaw += d * smooth(Math.min(1, k * 1.4));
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
    if (!hasModel(who)) {
      this.people.noteUnknown(who, action);
      return;
    }
    this.present(who);
    const key = `${who}:${action}`;
    if (BOARD.test(action)) {
      void this.ensure(who).then(() => this.board(who));
      return;
    }
    if (action === 'sit_engine_box') {
      void this.ensure(who).then((p) => p && this.attach(who, { kind: 'engine' }));
      return;
    }
    if (action === 'sit_post' || action === 'sit_bench') {
      const side = this.side;
      const spot: Spot =
        action === 'sit_post'
          ? { x: JX + 1.65, z: side === 'far' ? -6.4 : -4.6, yaw: side === 'far' ? Math.PI : 0, sit: 0.75 }
          : { x: JX - 0.9, z: side === 'far' ? 6 : -21.5, yaw: TO_BOAT, sit: 0.45 };
      const at = this.placeOf(who);
      if (at.kind === 'seat') this.goAshore(who, false, spot);
      else void this.ensure(who).then((p) => p && this.attach(who, { kind: 'spot', spot, side }));
      return;
    }
    if (LEAVE.test(action)) {
      const stays = action.startsWith('step_off');
      for (const id of [who, ...(LEAVES_WITH[key] ?? [])]) {
        const at = this.placeOf(id);
        if (at.kind === 'seat' || at.kind === 'engine') this.goAshore(id, !stays);
        else if (at.kind === 'spot' && !stays) this.goAshore(id, true);
      }
      const p = this.people.get(who);
      if (p && action in { leave_fish: 1 }) p.play(action);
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
    void this.ensure(who).then((p) => {
      if (!p) return;
      if (!p.play(action)) this.people.noteUnknown(who, action);
    });
  }

  /** `# look:<who>:<target>` for anybody but the player's own eye. */
  look(who: string, target: string): void {
    if (!hasModel(who)) return;
    this.present(who);
    if (hasModel(target.split('.')[0] ?? '')) this.present(target.split('.')[0] ?? '');
    if (!this.pointOf(target, tmp) && !this.unknownTargets.includes(target) && !hasModel(target.split('.')[0] ?? '')) {
      this.unknownTargets.push(target);
      if (this.debug) console.info(`[stage] nowhere to look for "${target}"`);
    }
    void this.ensure(who).then((p) => p?.lookAt(target, 7));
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
      if (phase !== 'lastbeat' || before !== 'dawn') this.clear();
      this.hideProps();
      const ids = NIGHT_CAST[this.night]?.phases[phase] ?? [];
      if (phase !== 'jetty') ids.forEach((id) => this.present(id));
    }
    if (phase === 'crossing') this.seatAll();
  }

  // ------------------------------------------------------------ where is it?

  /** World position of a person, a part of one (`girl.boots`, `tari.hands`) or a named thing. False if unknown. */
  pointOf(name: string, out: Vector3): boolean {
    const [head, part] = name.split('.') as [string, string | undefined];
    const p = this.people.get(head);
    if (p && p.root.parent) {
      if (part === 'boots' || part === 'feet') p.bootsWorld(out);
      else if (part === 'hands' || part === 'hand') p.handsWorld(out);
      else p.eyeWorld(out);
      return true;
    }
    const boat = this.world.boat;
    const local = (x: number, y: number, z: number): boolean => {
      out.set(x, y, z);
      boat.group.localToWorld(out);
      return true;
    };
    const far = this.side === 'far';
    switch (head) {
      case 'bell':
        boat.anchorWorld('bell_anchor', out);
        return true;
      case 'radio':
        boat.anchorWorld('radio_anchor', out);
        return true;
      case 'engine_box':
      case 'engine':
        boat.anchorWorld('engine_anchor', out);
        return true;
      case 'lantern':
      case 'lamp':
        boat.anchorWorld('lantern_light', out);
        return true;
      case 'ledger':
      case 'banknote':
      case 'note':
      case 'tari_hands':
      case 'wheel':
      case 'book':
        boat.anchorWorld('pilot', out);
        out.y += 1.0;
        out.x += Math.sin(boat.state.heading) * 0.45;
        out.z += Math.cos(boat.state.heading) * 0.45;
        return true;
      case 'seats':
      case 'third_seat':
        boat.anchorWorld('seat_3', out);
        return true;
      case 'boat':
      case 'bow':
        boat.anchorWorld('bow_top', out);
        return true;
      case 'water':
        return local(far ? 9 : 9, 0, 3);
      case 'dark':
      case 'night':
        return local(-12, 1.5, 8);
      case 'ahead':
      case 'far_shore':
      case 'resort':
      case 'balcony':
        out.set(-30, 14, FAR_JETTY.z + 110);
        return true;
      case 'fog':
        out.set(boat.state.x, 6, FOG_BANK.z);
        return true;
      case 'shop':
        out.set(-23, 5, -47);
        return true;
      case 'booth':
        out.set(JX - 0.9, DECK + 1.5, -24);
        return true;
      case 'bench':
        out.set(JX - 0.9, DECK + 0.6, -21.5);
        return true;
      case 'steps':
      case 'water_steps':
        out.set(JX + 3.2, 0.6, (far ? FAR_JETTY.z : 0) + (far ? -1.5 : 0.8));
        return true;
      case 'jetty':
      case 'crowd':
      case 'queue':
        out.set(JX, DECK + 1.2, far ? FAR_JETTY.z + 8 : -12);
        return true;
      case 'town':
      case 'shore':
      case 'home':
      case 'road':
      case 'hill':
        out.set(-10, 9, -70);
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

  private box(w: number, h: number, d: number, color: number): Mesh {
    const g = new BoxGeometry(w, h, d);
    const n = g.getAttribute('position').count;
    const c = new Color(color);
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new BufferAttribute(col, 3));
    const m = new Mesh(g, new MeshBasicMaterial());
    m.position.y = h / 2;
    return m;
  }

  /** `# show:<thing>` / `# hide:<thing>`. */
  show(thing: string, visible: boolean): void {
    let prop = this.props.get(thing);
    if (!prop && visible) {
      const g = new Group();
      g.name = `prop:${thing}`;
      switch (thing) {
        case 'fish_parcel': {
          // A small newspaper parcel left on the thwart by the wheel.
          g.add(this.box(0.2, 0.07, 0.13, 0xb9b3a0));
          g.position.set(0.5, 0.86, -2.55);
          g.rotation.y = 0.4;
          break;
        }
        case 'blanket_folded': {
          g.add(this.box(0.34, 0.09, 0.26, 0x7a4b3a));
          const stripe = this.box(0.345, 0.03, 0.08, 0xcbb98a);
          stripe.position.y = 0.065;
          g.add(stripe);
          this.world.boat.group.worldToLocal(this.world.boat.anchorWorld('seat_3', g.position));
          g.position.x += 0.34;
          break;
        }
        case 'note_in_pocket':
          // Seen in the ledger itself (the UI); nothing to add to the boat.
          this.props.set(thing, g);
          return;
        default:
          if (!this.unknownShows.includes(thing)) {
            this.unknownShows.push(thing);
            if (this.debug) console.info(`[stage] nothing to show for "${thing}" yet`);
          }
          return;
      }
      this.world.boat.adopt(g);
      this.propGroup.add(g);
      this.props.set(thing, g);
      prop = g;
    }
    if (prop) prop.visible = visible;
  }

  private hideProps(): void {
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
    if (dt > 0) this.updateMoves(dt);
    this.people.update(dt, this.calm);
  }

  /** Is anybody still on their way somewhere? */
  get moving(): boolean {
    return this.moves.length > 0;
  }

  dispose(): void {
    this.off();
    this.propGroup.removeFromParent();
    this.propGroup.traverse((o) => (o as Mesh).geometry?.dispose());
    this.people.dispose();
  }
}
