/**
 * The ride simulation: scripted pilots sail all twelve nights with the REAL
 * game loop (src/game/game.ts, timed lines, the real ink), the REAL crossing
 * rules (src/world/crossing.ts, hazards.ts, ride.ts), the REAL story drive
 * (src/world/drive.ts) and a copy of the boat's motion (boat.ts `step` and
 * `jolt`, which cannot be loaded without the 3D model). No picture.
 *
 *   npx vitest run --config tools/ridesim/vitest.config.ts
 *   RIDESIM_OUT=/some/dir  to choose where the JSON and the table go
 *   RIDESIM_NIGHTS=1,9     to run only some nights
 *   RIDESIM_PILOTS=attentive,hands-off
 *
 * The pilots are scripts, not people. They show what the tuning in
 * src/world/rideTuning.ts does; whether it FEELS right is for a person.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { MemoryBackend, SafeStorage, SaveManager } from '../../src/save';
import { diskNightLoader } from '../../src/story/testkit';
import { ROUGH } from '../../src/story';
import { Game, orderForScreen } from '../../src/game/game';
import { MockAudio } from '../../src/game/mockAudio';
import { MockWorld } from '../../src/game/mockWorld';
import type { RideReading, SceneState } from '../../src/game/ports';
import { InstantClock } from '../../src/game/testkit';
import { BOAT, type BoatInput, type BoatState } from '../../src/world/boat';
import { Crossing } from '../../src/world/crossing';
import { StoryDrive, routeToProgress } from '../../src/world/drive';
import { env, setEnv } from '../../src/world/env';
import { fixedThreats, hazardsForNight, seededRandom } from '../../src/world/hazards';
import { FAR_JETTY, OLD_JETTY } from '../../src/world/layout';
import { CROSSING, FOG_PROGRESS } from '../../src/world/path';
import { weatherForNight } from '../../src/world/scenes';
import { gustAt } from '../../src/world/weather';

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

// ------------------------------------------------------------------ the boat (copy of boat.ts step/jolt/place)
class SimBoat {
  state: BoatState = { x: 0, z: 0, heading: 0, speed: 0, vx: 0, vz: 0, rudder: 0, throttle: 0 };
  step(dt: number, input: BoatInput): void {
    const s = this.state;
    if (input.throttleTarget !== undefined && input.throttleTarget !== null) {
      const want = clamp(input.throttleTarget, -0.35, 1);
      s.throttle += clamp(want - s.throttle, -dt * 0.5, dt * 0.5);
    } else s.throttle = clamp(s.throttle + input.power * dt * 0.45, -0.35, 1);
    s.rudder += (clamp(input.steer, -1, 1) - s.rudder) * ease(1 / BOAT.rudderLag, dt);
    s.speed += (s.throttle * BOAT.maxSpeed * clamp(input.speedScale ?? 1, 1, 1.6) - s.speed) * ease(1 / BOAT.speedLag, dt);
    const flow = clamp(s.speed / BOAT.maxSpeed, -0.5, 1);
    const bite = Math.sign(flow) * Math.sqrt(Math.abs(flow));
    s.heading += -s.rudder * BOAT.turnRate * bite * dt;
    const tx = Math.sin(s.heading) * s.speed;
    const tz = Math.cos(s.heading) * s.speed;
    const g = ease(BOAT.grip, dt);
    s.vx += (tx - s.vx) * g;
    s.vz += (tz - s.vz) * g;
    s.x += s.vx * dt;
    s.z += s.vz * dt;
  }
  jolt(severity: number, nx: number, nz: number): void {
    const s = this.state;
    const k = clamp(severity, 0, 1);
    s.speed *= 1 - 0.45 * k;
    s.throttle = Math.min(s.throttle, 0.55);
    s.vx += nx * (0.5 + 1.2 * k);
    s.vz += nz * (0.5 + 1.2 * k);
  }
  place(p: Partial<BoatState>): void {
    const s = this.state;
    Object.assign(s, { rudder: 0 }, p);
    s.throttle = (p.speed ?? 0) / BOAT.maxSpeed;
    s.vx = Math.sin(s.heading) * s.speed;
    s.vz = Math.cos(s.heading) * s.speed;
  }
}

// ------------------------------------------------------------------ the pilots
interface PilotView {
  night: number;
  time: number;
  state: Readonly<BoatState>;
  outbound: boolean;
  fogDepth: number;
  logs: Array<{ x: number; z: number }>;
}
type Pilot = (v: PilotView, dt: number) => number;

/** Everything a person could see beside the channel: where along it, and the lateral of its near edge. */
function seen(v: PilotView): Array<{ id: string; s: number; edge: number; side: number }> {
  const out = fixedThreats().map((t) => ({ id: `${t.kind}@${Math.round(t.s)}`, s: t.s, edge: t.edge, side: t.side as number }));
  v.logs.forEach((p, i) => {
    const pr = CROSSING.project(p.x, p.z);
    const side = Math.sign(pr.lateral) || 1;
    if (Math.abs(pr.lateral) < 30) out.push({ id: `log${i}`, s: pr.s, edge: pr.lateral - side * 1.5, side });
  });
  return out;
}

/** The wheel that would carry her to `wantLateral`. */
function steerTo(v: PilotView, wantLateral: number, firmness: number): number {
  const at = CROSSING.project(v.state.x, v.state.z);
  const h = CROSSING.headingAt(at.s);
  const w = clamp((wantLateral - at.lateral) * 0.11, -0.4, 0.4);
  const wantHeading = v.outbound ? h + Math.asin(w) : h + Math.PI - Math.asin(w);
  return clamp(-wrap(wantHeading - v.state.heading) * 2.6, -firmness, firmness);
}

/** Which hazard is looming within `look` metres ahead, if the hull's present line would pass within `margin` of it. */
function looming(v: PilotView, look: number, margin: number): { id: string; clear: number } | null {
  const at = CROSSING.project(v.state.x, v.state.z);
  let best: { id: string; clear: number; d: number } | null = null;
  for (const h of seen(v)) {
    const ahead = v.outbound ? h.s - at.s : at.s - h.s;
    if (ahead < -12 || ahead > look) continue;
    const clear = h.edge - h.side * (1.35 + margin);
    const safe = h.side > 0 ? at.lateral <= clear : at.lateral >= clear;
    if (safe) continue;
    if (!best || ahead < best.d) best = { id: h.id, clear, d: ahead };
  }
  return best;
}

const PILOTS: Record<string, (night: number) => Pilot> = {
  /** Watches the water. Sees a hazard 70 m off and eases round it with small, slow wheel. Otherwise leaves the wheel alone. */
  attentive: () => {
    let wheel = 0;
    return (v, dt) => {
      const h = v.fogDepth > 0.15 ? null : looming(v, 70, 3.5);
      const want = h ? steerTo(v, h.clear - Math.sign(h.clear || 1) * 0, 0.55) : 0;
      wheel += clamp(want - wheel, -1.1 * dt, 1.1 * dt);
      return wheel;
    };
  },
  /** Reads the story. Notices a hazard only 24 m off, and only four times in ten; then yanks the wheel. Fiddles now and then. */
  careless: (night) => {
    const rnd = seededRandom(night * 31 + 7);
    const notice = new Map<string, boolean>();
    let fiddleAt = 15 + rnd() * 20;
    let fiddle = 0;
    let fiddleLeft = 0;
    return (v, dt) => {
      const h = v.fogDepth > 0.15 ? null : looming(v, 24, 1);
      if (h) {
        if (!notice.has(h.id)) notice.set(h.id, rnd() < 0.4);
        if (notice.get(h.id)) return steerTo(v, h.clear, 1) > 0 ? 1 : -1;
      }
      if (fiddleLeft > 0) {
        fiddleLeft -= dt;
        return fiddle;
      }
      if (v.time > fiddleAt) {
        fiddleAt = v.time + 18 + rnd() * 25;
        fiddle = rnd() < 0.5 ? 1 : -1;
        fiddleLeft = 0.7;
      }
      return 0;
    };
  },
  /** Never touches the wheel. */
  'hands-off': () => () => 0,
  /** Throws the wheel from lock to lock without stopping. */
  sawing: () => (v) => (Math.floor(v.time / 0.8) % 2 === 0 ? 1 : -1),
  /** Story mode: the game steers. */
  story: () => () => 0,
};

// ------------------------------------------------------------------ the world with no picture
class SimWorld extends MockWorld {
  readonly crossing = new Crossing();
  readonly drive = new StoryDrive();
  readonly boat = new SimBoat();
  time = 0;
  pilot: Pilot = () => 0;
  night = 1;
  bumps: Array<{ t: number; kind: string; severity: number; s: number }> = [];
  cuts = 0;
  /** Stretches of the line really sailed (between cuts), as [from, to] metres along it. */
  legs: Array<[number, number]> = [];
  private readonly waiters: Array<{ done: () => boolean; resolve: () => void; left: number }> = [];
  private readonly bumpFns = new Set<(severity: number) => void>();

  constructor() {
    super();
    this.crossing.events.on('bump', (b) => {
      this.bumps.push({ t: this.time, kind: b.kind, severity: b.severity, s: CROSSING.project(this.boat.state.x, this.boat.state.z).s });
      for (const fn of [...this.bumpFns]) fn(b.severity);
    });
  }

  private until(done: () => boolean, seconds: number): Promise<void> {
    return new Promise((resolve) => {
      if (done()) resolve();
      else this.waiters.push({ done, resolve, left: seconds });
    });
  }
  private placeAt(p: Partial<BoatState>): void {
    this.boat.place(p);
    this.crossing.sync(this.boat.state);
    this.crossing.resetRide();
  }
  private teleport(progress: number, speed: number, toward: 'far' | 'old' = 'far'): void {
    this.cuts++;
    const d = clamp(progress, 0, 1) * CROSSING.length;
    const p = CROSSING.pointAt(d);
    // The real world resets the ride on a teleport too (world.ts placeBoat); smoothness is kept here as there.
    const keep = { ...this.crossing.ride };
    this.placeAt({ x: p.x, z: p.z, heading: CROSSING.headingAt(d) + (toward === 'old' ? Math.PI : 0), speed });
    if (process.env.RIDESIM_KEEP_RIDE_OVER_CUTS === '1') Object.assign(this.crossing.ride, keep);
    this.crossing.destination = toward;
  }
  private moor(at: 'old' | 'far'): void {
    const m = at === 'old' ? OLD_JETTY : FAR_JETTY;
    this.placeAt({ x: m.x, z: m.z, heading: m.heading, speed: 0 });
  }
  private placeBoat(place: SceneState['place'], r: number): void {
    this.drive.target = routeToProgress(r);
    if (place === 'old_jetty') {
      this.moor('old');
      this.drive.mode = 'hold';
    } else if (place === 'far_shore') {
      this.moor('far');
      this.drive.mode = 'hold';
    } else {
      const p =
        place === 'fog' ? clamp(routeToProgress(r), FOG_PROGRESS.enter + 0.02, FOG_PROGRESS.exit - 0.02) : clamp(routeToProgress(r), 0.012, 0.985);
      this.teleport(p, 2.6);
      this.drive.mode = 'cruise';
    }
  }
  private distTo(m: { x: number; z: number }): number {
    return Math.hypot(this.boat.state.x - m.x, this.boat.state.z - m.z);
  }

  override restoreScene(scene: SceneState): void {
    super.restoreScene(scene);
    this.night = scene.night;
    this.crossing.setNight(scene.night);
    setEnv({ weather: weatherForNight(scene.night) });
    this.placeBoat(scene.place, scene.route);
  }
  override setRoute(progress: number, isCut: boolean): void {
    super.setRoute(progress, isCut);
    this.drive.target = routeToProgress(progress);
    if (!isCut) return;
    if (progress <= 1) this.placeBoat('old_jetty', progress);
    else if (progress >= 99) this.placeBoat('far_shore', progress);
    else this.placeBoat('crossing', progress);
  }
  override async castOff(): Promise<void> {
    const from = this.crossing.mooredAt;
    if (from === null) {
      this.drive.mode = 'cruise';
      return;
    }
    if (from === 'far') {
      this.drive.mode = 'back-off';
      await this.until(() => this.crossing.mooredAt === null, 9);
      void this.until(() => this.distTo(FAR_JETTY) > 34, 9).then(() => {
        if (this.drive.mode === 'back-off') this.drive.mode = 'cruise';
      });
      return;
    }
    this.drive.mode = 'cruise';
    this.drive.target = Math.max(this.drive.target, 0.012);
    await this.until(() => this.crossing.mooredAt === null, 9);
  }
  override async dock(): Promise<void> {
    const outbound = this.crossing.destination === 'far';
    const jetty = outbound ? FAR_JETTY : OLD_JETTY;
    if (this.crossing.mooredAt !== null) return;
    if (this.distTo(jetty) > 62) {
      const p = 48 / CROSSING.length;
      this.teleport(outbound ? 1 - p : p, 2.3, outbound ? 'far' : 'old');
    }
    this.drive.mode = 'dock';
    await this.until(() => this.crossing.mooredAt !== null, 26);
    this.drive.mode = 'hold';
    if (this.crossing.mooredAt === null) this.moor(outbound ? 'far' : 'old');
  }
  override async enterFog(): Promise<void> {
    if (this.drive.mode !== 'cruise') this.drive.mode = 'cruise';
    const outbound = this.crossing.destination === 'far';
    const edge = outbound ? FOG_PROGRESS.enter : FOG_PROGRESS.exit;
    this.drive.target = outbound ? Math.max(this.drive.target, edge + 0.02) : Math.min(this.drive.target, edge - 0.02);
    if (!this.crossing.inFog) {
      const gap = Math.abs(this.crossing.progress - edge) * CROSSING.length;
      if (gap > 70) this.teleport(edge + (outbound ? -0.012 : 0.012), 3.6, outbound ? 'far' : 'old');
    }
    await this.until(() => this.crossing.inFog, 10);
  }
  override async leaveFog(): Promise<void> {
    if (this.drive.mode !== 'cruise') this.drive.mode = 'cruise';
    const outbound = this.crossing.destination === 'far';
    const edge = outbound ? FOG_PROGRESS.exit : FOG_PROGRESS.enter;
    this.drive.target = outbound ? Math.max(this.drive.target, edge + 0.03) : Math.min(this.drive.target, edge - 0.03);
    if (this.crossing.inFog) {
      const gap = Math.abs(this.crossing.progress - edge) * CROSSING.length;
      if (gap > 34) this.teleport(edge + (outbound ? -0.011 : 0.011), 3.8, outbound ? 'far' : 'old');
    }
    await this.until(() => !this.crossing.inFog, 10);
  }
  override setSlow(slow: boolean): void {
    this.drive.slow = slow;
  }
  override ride(): RideReading {
    return { smoothness: this.autopilot ? 1 : this.crossing.ride.smoothness, fogDepth: this.crossing.fogDepth };
  }
  override onBump(listener: (severity: number) => void): () => void {
    this.bumpFns.add(listener);
    return () => void this.bumpFns.delete(listener);
  }

  /** One frame. */
  step(dt: number): void {
    if (this.paused) return;
    this.time += dt;
    const s = this.boat.state;
    if (this.crossing.mooredAt === null) {
      const at = Math.round(CROSSING.project(s.x, s.z).s);
      const leg = this.legs[this.legs.length - 1];
      if (leg && Math.abs(at - leg[1]) < 12) leg[1] = at;
      else this.legs.push([at, at]);
    }
    const outbound = this.crossing.destination === 'far';
    const steer = this.steering
      ? this.pilot(
          {
            night: this.night,
            time: this.time,
            state: s,
            outbound,
            fogDepth: this.crossing.fogDepth,
            logs: hazardsForNight(this.night).logs.map((l) => ({ x: l.x, z: l.z })),
          },
          dt,
        )
      : 0;
    this.boat.step(
      dt,
      this.drive.input(s, { steer, power: 0 }, { path: this.crossing.path, outbound, steering: this.steering, autopilot: this.autopilot, fogDepth: this.crossing.fogDepth }),
    );
    if (env.wind > 0.5 && this.crossing.mooredAt === null) {
      const push = (env.wind - 0.5) * gustAt(this.time) * 0.5;
      s.vx += push * dt * 0.8;
      s.vz += push * dt * 0.25;
    }
    this.crossing.storyMode = this.autopilot;
    this.crossing.update(dt, this.boat, this.time);
    for (let i = this.waiters.length - 1; i >= 0; i--) {
      const w = this.waiters[i]!;
      w.left -= dt;
      if (w.done() || w.left <= 0) {
        this.waiters.splice(i, 1);
        w.resolve();
      }
    }
  }
}

// ------------------------------------------------------------------ one pilot, all the nights
interface NightResult {
  night: number;
  pilot: string;
  crossingSeconds: number;
  roughSeconds: number;
  longestRough: number;
  shortestRough: number;
  roughSpells: number;
  bumps: number;
  bumpKinds: string;
  minSmoothness: number;
  losableMet: number;
  linesLost: number;
  linesUnderRough: number;
  rideOverall: string;
  rideEvents: number;
  metresSailed: number;
  cuts: number;
  stuckSeconds: number;
  legs: string;
  threats: string;
  offSet: number;
  trace: Array<[number, number, number]>;
}

async function sail(pilotName: string, nights: number[]): Promise<NightResult[]> {
  const clock = new InstantClock();
  clock.manual = true;
  let ids = 0;
  const saves = new SaveManager({
    storage: SafeStorage.over(new MemoryBackend()),
    lifecycle: null,
    now: () => 1_800_000_000_000 + clock.t,
    randomId: () => `r${(ids++).toString(36).padStart(7, '0')}`,
    autosaveDelayMs: 0,
    autosaveMaxWaitMs: 0,
    timers: { set: () => 0, clear: () => undefined },
  });
  const world = new SimWorld();
  const all = Array.from({ length: 13 }, (_, i) => i + 1);
  const game = new Game({ world, audio: new MockAudio(), saves, loader: diskNightLoader(all), scheduler: clock });
  game.applySettings({ lineAdvance: 'timed', storyMode: pilotName === 'story' });

  // A reader who answers: picks a reply two and a half seconds after it appears (seeded), looks at everyone, then rings the bell.
  const looked = new Set<string>();
  let turn = 0;
  game.events.on('choices', (set) => {
    const shown = orderForScreen(set);
    let pick = shown[0]!;
    if (set.kind === 'hotspots') {
      const bell = shown.find((c) => c.id === 'bell');
      const fresh = shown.filter((c) => c.id !== 'bell' && !looked.has(`${game.night}:${c.id}`));
      pick = fresh[0] ?? bell ?? shown[turn++ % shown.length]!;
      looked.add(`${game.night}:${pick.id}`);
    } else if (set.kind === 'actions') {
      pick = shown.find((c) => c.kind === 'seat') ?? shown[turn++ % shown.length]!;
    } else if (set.kind === 'marks') {
      pick = shown[0]!;
    } else {
      const key = shown.map((c) => c.label).join('|');
      let h = 2166136261;
      for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619) >>> 0;
      pick = shown[h % shown.length]!;
    }
    if (process.env.RIDESIM_DEBUG) console.log(game.night, game.phase, set.kind, shown.map((c) => `${c.kind}:${c.id}:${c.label}`).join(' | '), '->', pick.id);
    clock.setTimeout(() => void game.choose(pick.index), set.kind === 'hotspots' ? 1200 : 2500);
  });

  let ended = false;
  game.events.on('nightEnd', () => (ended = true));
  let cur: NightResult | null = null;
  let rideEvents = 0;
  game.events.on('ride', () => rideEvents++);
  game.events.on('line', (p) => {
    if (!cur) return;
    const crossing = game.phase === 'crossing' || game.phase === 'fog';
    if (p.line.tags.losable) cur.losableMet++;
    if (p.line.lost) cur.linesLost++;
    if (crossing && game.ride === ROUGH && p.line.kind === 'speech') cur.linesUnderRough++;
  });

  const results: NightResult[] = [];
  await game.newGame(0);
  const DT = 0.05;
  for (let night = 1; night <= 12; night++) {
    ended = false;
    rideEvents = 0;
    world.bumps = [];
    world.cuts = 0;
    world.legs = [];
    world.pilot = PILOTS[pilotName]!(night);
    cur = {
      night, pilot: pilotName, crossingSeconds: 0, roughSeconds: 0, longestRough: 0, shortestRough: 0, roughSpells: 0, bumps: 0, bumpKinds: '',
      minSmoothness: 1, losableMet: 0, linesLost: 0, linesUnderRough: 0, rideOverall: '', rideEvents: 0, metresSailed: 0, cuts: 0, stuckSeconds: 0, legs: '', threats: '', offSet: 0, trace: [],
    };
    let spell = 0;
    const spells: number[] = [];
    let guard = 0;
    let lastTrace = -10;
    while (!ended) {
      for (let k = 0; k < 2; k++) {
        const before = { x: world.boat.state.x, z: world.boat.state.z };
        world.step(DT);
        const crossing = (game.phase === 'crossing' || game.phase === 'fog') && world.crossing.mooredAt === null && !world.paused;
        if (crossing) {
          const moved = Math.hypot(world.boat.state.x - before.x, world.boat.state.z - before.z);
          if (moved < 3) cur.metresSailed += moved;
          cur.crossingSeconds += DT;
          {
            const pr = CROSSING.project(world.boat.state.x, world.boat.state.z);
            if (pr.s > 200 && pr.s < 700) cur.offSet = Math.max(cur.offSet, Math.abs(pr.lateral - world.crossing.setTarget(world.boat.state)));
          }
          const sm = world.crossing.ride.smoothness;
          cur.minSmoothness = Math.min(cur.minSmoothness, sm);
          if (game.ride === ROUGH) {
            cur.roughSeconds += DT;
            spell += DT;
          } else if (spell > 0) {
            spells.push(spell);
            spell = 0;
          }
          if (world.drive.mode === 'cruise' && world.drive.gap > 25 && Math.abs(world.boat.state.speed) < 0.3) cur.stuckSeconds += DT;
          if (world.time - lastTrace >= 2) {
            lastTrace = world.time;
            cur.trace.push([Math.round(cur.crossingSeconds), Math.round(sm * 100) / 100, game.ride === ROUGH ? 1 : 0]);
          }
        }
      }
      await clock.advance(DT * 2 * 1000);
      if (++guard > 40 * 60 * 10) throw new Error(`night ${night} (${pilotName}) did not end in 40 minutes of game time; phase ${game.phase}`);
    }
    if (spell > 0) spells.push(spell);
    cur.roughSpells = spells.length;
    cur.longestRough = spells.length ? Math.max(...spells) : 0;
    cur.shortestRough = spells.length ? Math.min(...spells) : 0;
    cur.bumps = world.bumps.filter((b) => b.kind !== 'jetty').length;
    const kinds: Record<string, number> = {};
    for (const b of world.bumps) if (b.kind !== 'jetty') kinds[b.kind] = (kinds[b.kind] ?? 0) + 1;
    cur.bumpKinds = Object.entries(kinds).map(([k, n]) => `${k}×${n}`).join(' ');
    cur.rideOverall = String(game.globals()['ride_overall'] ?? '?');
    cur.rideEvents = rideEvents;
    cur.cuts = world.cuts;
    cur.legs = world.legs.filter((l) => Math.abs(l[1] - l[0]) > 5).map((l) => `${l[0]}-${l[1]}`).join(' ');
    cur.threats = hazardsForNight(night).threats.map((t) => `${t.kind}@${Math.round(t.s)}${t.side > 0 ? 'P' : 'S'}`).join(' ') + ' | bumped at ' + world.bumps.map((b) => Math.round(b.s)).join(',');
    if (nights.includes(night)) results.push(cur);
    cur = null;
    if (night < 12) {
      const ok = await game.beginNextNight();
      if (!ok) throw new Error(`could not begin night ${night + 1}`);
    }
  }
  game.dispose();
  return results;
}

const r1 = (v: number): string => (Math.round(v * 10) / 10).toFixed(1);

it('sails every night with every pilot', async () => {
  const nights = (process.env.RIDESIM_NIGHTS ?? '1,2,3,4,5,6,7,8,9,10,11,12').split(',').map(Number);
  const pilots = (process.env.RIDESIM_PILOTS ?? 'attentive,careless,hands-off,sawing,story').split(',');
  const out = process.env.RIDESIM_OUT ?? 'tools/ridesim/out';
  mkdirSync(out, { recursive: true });
  const all: NightResult[] = [];
  const lines: string[] = [];
  lines.push('night  pilot       crossing s  sailed m  cuts  bumps  what                     min smooth  rough s  spells  shortest  longest  losable met  LOST  spoken under rough  ride_overall  ride events  stuck s');
  for (const p of pilots) {
    const res = await sail(p, Math.max(...nights) < 12 ? nights : nights);
    for (const r of res) {
      all.push(r);
      lines.push(
        `${String(r.night).padStart(5)}  ${r.pilot.padEnd(10)}  ${r1(r.crossingSeconds).padStart(10)}  ${String(Math.round(r.metresSailed)).padStart(8)}  ${String(r.cuts).padStart(4)}  ${String(r.bumps).padStart(5)}  ${r.bumpKinds.padEnd(23)}  ${r.minSmoothness.toFixed(2).padStart(10)}  ${r1(r.roughSeconds).padStart(7)}  ${String(r.roughSpells).padStart(6)}  ${r1(r.shortestRough).padStart(8)}  ${r1(r.longestRough).padStart(7)}  ${String(r.losableMet).padStart(11)}  ${String(r.linesLost).padStart(4)}  ${String(r.linesUnderRough).padStart(18)}  ${r.rideOverall.padStart(12)}  ${String(r.rideEvents).padStart(11)}  ${r1(r.stuckSeconds).padStart(7)}`,
      );
    }
    const sum = (f: (r: NightResult) => number): number => res.reduce((a, r) => a + f(r), 0);
    lines.push(`  ALL  ${p.padEnd(10)}  bumps ${sum((r) => r.bumps)}  rough ${r1(sum((r) => r.roughSeconds))} s of ${r1(sum((r) => r.crossingSeconds))} s  lost ${sum((r) => r.linesLost)} of ${sum((r) => r.losableMet)} losable met`);
    lines.push('');
  }
  for (const r of all) lines.push(`${r.pilot} n${r.night}: sailed ${r.legs} :: off the set line by up to ${r.offSet.toFixed(1)} m :: threats ${r.threats}`);
  const table = lines.join('\n');
  writeFileSync(`${out}/ridesim.txt`, table);
  writeFileSync(`${out}/ridesim.json`, JSON.stringify(all));
  console.log(table);
});
