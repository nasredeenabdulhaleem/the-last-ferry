/**
 * The real WorldPort: everything src/game asks of the picture (ports.ts),
 * done with the 3D world of src/world.
 *
 *   const real = createRealWorld({ world, canvas, baseUrl, ... });
 *   const game = createGame({ world: real, audio, saves, loader });
 *
 * Besides the port it has a few things the main loop needs: `update(dt)`
 * every frame, `paused`, `showMenu(...)` for the start screen, `speak(...)`
 * so people gesture while their line shows, and lists of every cue the
 * story asked for that the picture does not know yet (`unknown`).
 */
import { Vector3 } from 'three';
import type { SaveMeta } from '../save';
import type { ActCue, LookCue, Phase } from '../story';
import type { CameraCue } from '../world/camera';
import { routeToProgress } from '../world/drive';
import { env, resetEnv, setEnv, WEATHERS, type Env, type Weather } from '../world/env';
import { createItemRenderer, loadItem } from '../world/items';
import { FAR_JETTY, OLD_JETTY, waterLevelForStep } from '../world/layout';
import { CROSSING, FOG_PROGRESS } from '../world/path';
import { hasModel } from '../world/people';
import { CAMERA_CUES, weatherForNight } from '../world/scenes';
import { Stage } from '../world/stage';
import type { World } from '../world/world';
import type { Hotspot, ObjectRenderer, RideReading, SceneState, ScreenPoint, TownView, WorldPort } from './ports';

export interface RealWorldDeps {
  world: World;
  canvas: HTMLCanvasElement;
  baseUrl: string;
  /** The year the ledger is written in (the banknote says the year after). */
  year: number;
  /** Everything runs this many times faster (tools). 1 for players. */
  speed?: () => number;
  debug?: boolean;
  /** Draw the town as it looks now into a small JPEG data URL. */
  thumbnail(): string | null;
}

/** Cues the story asked for that the picture has no answer to yet, for whoever fills them in. */
export interface UnknownCues {
  cams: string[];
  acts: readonly string[];
  looks: readonly string[];
  shows: readonly string[];
  hotspots: string[];
}

export interface RealWorld extends WorldPort {
  readonly stage: Stage;
  readonly paused: boolean;
  readonly clock: string;
  readonly night: number;
  readonly phase: Phase;
  readonly unknown: UnknownCues;
  /** The last `# cam:` shot in use. */
  readonly shot: string;
  /** Call once a frame, after `world.update`, with real seconds times `speed`. */
  update(dt: number): void;
  /** The start screen: the town as it is in the latest save (null: night 1), the ferry moored, nobody about. */
  showMenu(meta: SaveMeta | null): void;
  /** A line begins (speaker gestures, others glance) or ends (null). */
  speak(speakerId: string | null, radio?: boolean): void;
  /** The ride turned rough or smooth: passengers close up or ease. */
  setRough(rough: boolean): void;
  /** The radio set glows or goes dark. */
  setRadio(on: boolean): void;
  /** The epilogue's `epilogue_past`: while true the town is night 1's, whatever the save's `town_*` say. */
  setPastTown(on: boolean): void;
  /** For tools that try camera positions: a shot given relative to the pier the boat lies at. */
  pierCue(c: readonly [number, number, number], l: readonly [number, number, number], fov: number): CameraCue;
  /** Start loading the people of a night. */
  preloadNight(night: number): void;
  dispose(): void;
}

type Waiter = { done: () => boolean; resolve: () => void; left: number };

const v = new Vector3();
const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
const ABOARD: readonly Phase[] = ['boarding', 'crossing', 'fog', 'shore'];
const MOORED_PHASES: readonly Phase[] = ['recap', 'jetty', 'boarding', 'dawn', 'lastbeat'];

/** First grey light (the last beat), on top of the night's weather. */
const FIRST_LIGHT: Partial<Env> = {
  skyZenith: 0x10222b,
  skyHorizon: 0x54707a,
  fogColor: 0x3a5961,
  ambientColor: 0x6a8894,
  ambientIntensity: 1.05,
  starIntensity: 0.12,
  moonIntensity: 0.25,
  lanternIntensity: 0.7,
};
/** The small hours (before dawn): the moon is down. */
const SMALL_HOURS: Partial<Env> = { moonIntensity: 0.45, starIntensity: 1 };
/** Lights that stay on when "every window is dark". */
const NIGHT_LIGHTS = ['old-jetty-lamp', 'ticket-booth', 'far-jetty-lamp', 'gate-nine', 'gate-lamp', 'gate-cabin', 'water-tank', 'road'];

export function createRealWorld(deps: RealWorldDeps): RealWorld {
  const { world, canvas } = deps;
  const sp = (): number => Math.max(1, deps.speed?.() ?? 1);
  const debug = deps.debug === true;
  const stage = new Stage(world, deps.baseUrl, debug, async (name) => {
    try {
      return await loadItem(name, { baseUrl: deps.baseUrl, year: deps.year, night });
    } catch {
      return null;
    }
  });

  let night = 1;
  let phase: Phase = 'recap';
  let town: TownView | null = null;
  /** `epilogue_past`: draw night 1's town (every `town_*` at its state.ink default). */
  let past = false;
  let waterSteps = 1;
  const PAST_TOWN: TownView = { shop: 0, water: 1, radio: 0, wedding: 0, nengi: 0, resort: 0, boats: false, school: false, clinic: false, crowd: 1 };
  const drawTown = (): void => {
    setEnv({ waterLevel: waterLevelForStep(past ? 1 : clamp(waterSteps, 1, 8)) });
    applyTown(past ? PAST_TOWN : (town ?? PAST_TOWN));
  };
  let clock = '';
  let paused = false;
  let reduced = false;
  let shot = '';
  let closeUntil = 0;
  let now = 0;
  let route = 0;
  let generation = 0;
  let hotspots: Hotspot[] = [];
  let weatherOverride: Weather | null = null;
  const picks = new Set<(id: string) => void>();
  const bumps = new Set<(severity: number) => void>();
  const waiters: Waiter[] = [];
  const unknownCams: string[] = [];
  const unknownHotspots: string[] = [];

  // ------------------------------------------------------------ the black curtain
  // Time cuts and the recap (the radio over a dark picture) are a plain black sheet over the canvas, under the UI.
  const curtain = document.createElement('div');
  curtain.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;transition:opacity .35s ease;z-index:1';
  canvas.insertAdjacentElement('afterend', curtain);
  let black = false;
  let cutting = 0;
  const showCurtain = (): void => {
    const on = black || cutting > 0;
    curtain.style.transitionDuration = `${(on ? 0.22 : 0.5) / sp()}s`;
    curtain.style.opacity = on ? '1' : '0';
  };
  const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms / sp()));
  /** Do something the eye should not follow (a jump along the crossing) behind a quick dip to black. */
  const cut = async (fn: () => void): Promise<void> => {
    if (reduced || sp() > 4) {
      fn();
      return;
    }
    cutting++;
    showCurtain();
    await sleep(240);
    fn();
    await sleep(120);
    cutting--;
    showCurtain();
  };

  // ------------------------------------------------------------ night, town, light

  const applyTown = (t: TownView): void => {
    const tw = world.town;
    const set = (id: string, patch: Parameters<typeof tw.set>[1]): void => {
      if (tw.has(id)) tw.set(id, patch);
    };
    tw.reset();
    // town_* (story/state.ink section 5) -> the switches of src/world/town.ts.
    if (t.shop === 1) set('mama-risi', { state: 'burned' });
    if (t.wedding === 1) set('wedding-hall', { state: 'wedding' });
    else if (t.wedding === 3) set('wedding-hall', { state: 'dark' });
    if (t.radio === 2) set('radio-station', { state: 'dark' });
    if (t.resort === 1) set('resort-lobby', { state: 'party' });
    else if (t.resort === 2) {
      set('resort-lobby', { state: 'flooded' });
      set('resort-west', { lit: 0.35 });
      set('resort-east', { lit: 0.35 });
      set('promenade', { lit: 0.2 });
    }
    set('boats', { lit: t.boats ? 1 : 0 });
    if (t.school) set('school', { state: 'open' });
    set('jetty-crowd', { lit: t.crowd >= 2 ? 1 : 0 });
    // TODO(town): no picture yet for these; they are heard and said, not seen.
    //   town_radio 1 (the stranger reads the news)   same lit station as Sunny's
    //   town_wedding 2 (postponed)                   the hall as on any night
    //   town_nengi 1 / town_clinic                   the clinic window is lit on every night already
    //   town_crowd 0 (empty jetty)                   nobody is placed; no change to the lights
    if (phase === 'dawn' || phase === 'lastbeat') for (const id of tw.ids) if (!id.includes(':') && !NIGHT_LIGHTS.includes(id) && tw.get(id).lit > 0 && tw.get(id).state !== 'burned') tw.set(id, { lit: 0 });
  };

  const applyLight = (): void => {
    const water = env.waterLevel;
    resetEnv();
    setEnv({ weather: weatherOverride ?? weatherForNight(night), waterLevel: water });
    if (phase === 'lastbeat') setEnv(FIRST_LIGHT);
    else if (phase === 'dawn') setEnv(SMALL_HOURS);
  };

  // ------------------------------------------------------------ the camera

  /** A camera somewhere in the world, as a cue in the boat's frame (which is how the rig thinks). */
  const worldShot = (cx: number, cy: number, cz: number, lx: number, ly: number, lz: number, fov: number): CameraCue => {
    const s = world.boat.state;
    const sh = Math.sin(s.heading);
    const ch = Math.cos(s.heading);
    const rel = (x: number, y: number, z: number): [number, number, number] => {
      const dx = x - s.x;
      const dz = z - s.z;
      return [dx * ch - dz * sh, y - env.waterLevel, dx * sh + dz * ch];
    };
    return { offset: rel(cx, cy, cz), look: rel(lx, ly, lz), fov, fixed: true };
  };
  /** A shot given relative to the pier the boat lies at: the far pier is the old one turned round. */
  const pierShot = (c: readonly [number, number, number], l: readonly [number, number, number], fov: number): CameraCue => {
    const far = stage.side === 'far';
    const z0 = far ? FAR_JETTY.z : OLD_JETTY.z;
    const k = far ? -1 : 1;
    return worldShot(c[0], c[1], z0 + k * c[2], l[0], l[1], z0 + k * l[2], fov);
  };

  // The crossing's own view: off the port quarter at head height, so the open side shows Tari at the wheel, the
  // passengers under the awning and the water ahead. (A view from above only shows the roof.)
  /** A phone held upright: shots that spread people across the picture need another place to stand. */
  const narrow = (): boolean => canvas.clientWidth < canvas.clientHeight;
  const HELM: CameraCue = { offset: [3.4, 2.3, -4.6], look: [-0.2, 1.0, 2.2], fov: 50, inside: true };
  /** Tied up: from off the port bow, the benches with the steps and the pier behind them. */
  const BOARDING: CameraCue = { offset: [4.6, 2.5, 2.5], look: [-1.6, 1.3, -1.8], fov: 46, inside: true };
  /** The benches, from over the port rail. */
  const SEATS: CameraCue = { offset: [4.2, 2.6, -2.5], look: [-0.4, 0.9, 2.6], fov: 48, inside: true };
  const SHOTS: Readonly<Record<string, () => CameraCue>> = {
    // --- the jetty
    jetty_wide: () => pierShot([5.2, 4.4, 18.5], [-6.2, 2.2, -9], 44),
    // The hub: from over the water by the booth, down the jetty to the lamp and the boat at its end.
    over_tari: () => (narrow() ? pierShot([0.5, 4.2, -29], [-7.0, 2.9, -20], 40) : pierShot([4.2, 3.9, -27.5], [-6.6, 2.9, -16], 44)),
    jetty_dawn: () => pierShot([5.2, 4.4, 18.5], [-6.2, 2.2, -9], 44),
    jetty_far: () => pierShot([9, 5, 30], [-6.2, 2.2, -9], 40),
    jetty_steps: () => CAMERA_CUES.steps,
    steps: () => CAMERA_CUES.steps,
    booth: () => pierShot([-1.4, 3.75, -17.6], [-6.0, 3.35, -23.6], 36),
    queue: () => pierShot([-1.0, 4.2, -2], [-6.2, 3.0, -14], 46),
    // --- aboard
    seats: () => (moored() ? BOARDING : SEATS),
    third_seat: () => (moored() ? BOARDING : SEATS),
    helm: () => HELM,
    // First light: the pilot alone at the wheel, seen from the port side, the pier and the booth behind.
    helm_dawn: () => ({ offset: [2.6, 1.9, -1.2], look: [0, 1.25, -3.3], fov: 40, inside: true }),
    bow: () => ({ offset: [1.3, 3.5, -9.6], look: [0, 2.2, 30], fov: 40 }),
    stern_to_bow: () => CAMERA_CUES.stern,
    ledger: () => ({ offset: [0.5, 1.72, -3.15], look: [0, 0.85, 0.9], fov: 58, inside: true }),
    // The book in the pilot's hands: close on Tari from the bow side of the wheel.
    ledger_close: () => ({ offset: [0.7, 1.55, 0.4], look: [0, 1.3, -3.2], fov: 34, inside: true }),
    clock: () => HELM,
    wide_fog: () => ({ offset: [15, 5.2, -11], look: [0, 1.3, 0.5], fov: 36 }),
    // --- the shores
    landing: () => CAMERA_CUES.arrival,
    landing_road: () => CAMERA_CUES.arrival,
    mooring_post: () => CAMERA_CUES.arrival,
    shore_back: () => CAMERA_CUES.chase,
    town_lights: () => CAMERA_CUES.astern,
    town_far: () => CAMERA_CUES.astern,
    town_morning: () => CAMERA_CUES.jetty,
    upstream: () => ({ offset: [6, 3.4, -9], look: [-30, 3, 6], fov: 40 }),
    far_shore_balcony: () => ({ offset: [1.3, 3.5, -9.6], look: [-6, 5, 30], fov: 30 }),
  };

  const closeOn = (name: string): CameraCue | null => {
    let target = name;
    if (name === 'note' || name === 'banknote') {
      const holder = stage.holder();
      if (holder) target = `${holder}.hands`;
    }
    if (!stage.pointOf(target, v)) return null;
    const [head, part] = target.split('.');
    const boat = world.boat;
    const p = v.clone();
    const person = head ? stage.people.get(head) : null;
    const aboard = person ? person.root.parent !== world.scene : !['shop', 'booth', 'bench', 'steps', 'town', 'jetty', 'crowd', 'queue'].includes(head ?? '');
    if (aboard) {
      // A three-quarter view: from in front of the face, a little round toward the wheel (the pilot's side).
      const local = boat.group.worldToLocal(p.clone());
      const dir = new Vector3(0.15, 1.72, -3.2).sub(local).setY(0);
      const far = dir.length();
      if (far > 0.01) dir.multiplyScalar(1 / far);
      if (person && person.id !== 'tari') {
        const front = person.root.localToWorld(new Vector3(0, 0, 1)).sub(person.root.getWorldPosition(new Vector3()));
        const f = boat.group.worldToLocal(p.clone().add(front)).sub(local).setY(0);
        if (f.lengthSq() > 0.0001) dir.multiplyScalar(0.5).addScaledVector(f.normalize(), 0.8).normalize();
      } else if (person) dir.set(0.75, 0, 0.66); // the pilot: from the port bow quarter, the wheel between
      const dist = part ? 0.95 : Math.min(1.5, Math.max(1.15, far * 0.62));
      const c = local.clone().addScaledVector(dir, dist);
      c.y = local.y + (part === 'boots' ? 0.5 : part ? 0.3 : 0.06);
      return { offset: [c.x, c.y, c.z], look: [local.x, local.y - (part ? 0 : 0.06), local.z], fov: part ? 36 : 38, inside: true };
    }
    // Somebody on the pier: from over the water, a little toward the boat's bow.
    const far = stage.side === 'far' ? -1 : 1;
    if (part === 'boots') return worldShot(p.x + 1.9, p.y + 0.75, p.z + 0.7 * far, p.x, p.y + 0.1, p.z, 30);
    if (!person) return worldShot(p.x + 6, p.y + 1.2, p.z + 5 * far, p.x, p.y, p.z, 40);
    // From in front of the face, a little round toward the boat (where the pilot stands).
    const front = person.root.localToWorld(new Vector3(0, 0, 1)).sub(person.root.getWorldPosition(new Vector3())).setY(0);
    const toBoat = new Vector3(boat.state.x - p.x, 0, boat.state.z - 2.5 * far - p.z);
    if (toBoat.lengthSq() > 0.01) toBoat.normalize();
    const d = front.lengthSq() > 0.0001 ? front.normalize().multiplyScalar(0.8).addScaledVector(toBoat, 0.5).normalize() : toBoat;
    // Never from the land side of the rail: keep the camera over the water or the deck.
    if (d.x < 0.15) d.setX(0.15).normalize();
    return worldShot(p.x + d.x * 2.8, p.y + 0.12, p.z + d.z * 2.8, p.x, p.y - 0.12, p.z, 32);
  };

  const moored = (): boolean => world.crossing.mooredAt !== null;

  const cueFor = (name: string): CameraCue | null => {
    if (name.startsWith('close:')) return closeOn(name.slice(6));
    if (name === 'dauda_to_boots') return closeOn(stage.pointOf('girl', v) ? 'girl.boots' : 'nengi.boots');
    if (name === 'two_faces') return SEATS;
    return SHOTS[name]?.() ?? null;
  };

  const steering = (): boolean => phase === 'crossing' || phase === 'fog';

  const applyShot = (name: string, record: boolean): void => {
    if (record) shot = name;
    if (name === 'black') {
      black = true;
      showCurtain();
      return;
    }
    if (black) {
      black = false;
      showCurtain();
    }
    // Somebody is still stepping down or walking off: hold the shot we have, and cut to them when they are there.
    if (record && name.startsWith('close:') && stage.moving && !steering()) {
      reaim = now + 0.3;
      closeUntil = 0;
      return;
    }
    let cue = cueFor(name);
    if (!cue) {
      const known = name.startsWith('close:') ? hasModel(name.slice(6).split('.')[0] ?? '') : false;
      if (!known && !unknownCams.includes(name)) {
        unknownCams.push(name);
        if (debug) console.info(`[cam] no shot yet for "${name}"`);
      }
      // A sensible stand-in: the wide jetty view when tied up, the helm under way.
      cue = moored() ? (stage.side === 'far' ? CAMERA_CUES.arrival : (SHOTS['over_tari'] as () => CameraCue)()) : steering() ? HELM : SEATS;
    }
    const before = world.cameraCue;
    const soft = !reduced && sp() <= 4 && !cue.fixed && !before.fixed && steering();
    world.setCameraCue(cue, soft ? 1.5 : 0);
    // Off the wheel a new shot is a cut, as in a film; under way the view swings round.
    if (!soft && !steering()) world.snapCamera();
    // While the player steers, a close-up is a glance: the view comes back to the helm.
    closeUntil = steering() && (name.startsWith('close:') || name === 'dauda_to_boots' || name === 'wide_fog') ? now + 7 : 0;
  };

  // A close-up of somebody who is still loading or walking: aim again once they are there.
  let reaim = 0;

  // ------------------------------------------------------------ waiting for the boat

  const until = (done: () => boolean, seconds: number): Promise<void> =>
    new Promise((resolve) => {
      if (done()) resolve();
      else waiters.push({ done, resolve, left: seconds });
    });

  const distTo = (m: { x: number; z: number }): number => Math.hypot(world.boat.state.x - m.x, world.boat.state.z - m.z);

  const offBump = world.events.on('bump', (b) => {
    stage.bump(b.severity);
    for (const fn of [...bumps]) fn(b.severity);
  });

  // ------------------------------------------------------------ hotspots in the picture

  let downAt: { x: number; y: number; t: number } | null = null;
  const screenOf = (id: string): ScreenPoint | null => {
    if (!stage.pointOf(id, v)) return null;
    if (stage.people.get(id)) v.y += 0.55; // the label sits over the head, not on the face
    v.project(world.camera);
    const w = window.innerWidth;
    const h = window.innerHeight;
    const x = (v.x * 0.5 + 0.5) * w;
    const y = (-v.y * 0.5 + 0.5) * h;
    const visible = v.z > -1 && v.z < 1 && x > 12 && x < w - 12 && y > 40 && y < h - 40;
    return { x, y, visible };
  };
  const onDown = (e: PointerEvent): void => {
    downAt = { x: e.clientX, y: e.clientY, t: performance.now() };
  };
  const onUp = (e: PointerEvent): void => {
    const d = downAt;
    downAt = null;
    if (!d || hotspots.length === 0 || paused) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 10 || performance.now() - d.t > 600) return;
    const reach = e.pointerType === 'mouse' ? 64 : 84;
    let best: string | null = null;
    let bestD = reach;
    for (const h of hotspots) {
      const p = screenOf(h.id);
      if (!p || !p.visible) continue;
      // People are tall: measure to the nearest point of a line from the head down.
      const dy = clamp(e.clientY - p.y, 0, 90);
      const dist = Math.hypot(e.clientX - p.x, e.clientY - (p.y + dy));
      if (dist < bestD) {
        bestD = dist;
        best = h.id;
      }
    }
    if (best) for (const fn of [...picks]) fn(best);
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointerup', onUp);

  // ------------------------------------------------------------ placing the boat

  const placeBoat = (place: SceneState['place'], r: number): void => {
    route = r;
    world.drive.target = routeToProgress(r);
    if (place === 'old_jetty') {
      world.moor('old');
      world.drive.mode = 'hold';
    } else if (place === 'far_shore') {
      world.moor('far');
      world.drive.mode = 'hold';
    } else {
      const p = place === 'fog' ? clamp(routeToProgress(r), FOG_PROGRESS.enter + 0.02, FOG_PROGRESS.exit - 0.02) : clamp(routeToProgress(r), 0.012, 0.985);
      world.teleport(p, 2.6);
      world.drive.mode = 'cruise';
    }
  };

  const real: RealWorld = {
    stage,
    get paused() {
      return paused;
    },
    get clock() {
      return clock;
    },
    get night() {
      return night;
    },
    get phase() {
      return phase;
    },
    get shot() {
      return shot;
    },
    unknown: {
      cams: unknownCams,
      get acts() {
        return stage.people.unknownActs;
      },
      get looks() {
        return stage.unknownTargets;
      },
      get shows() {
        return stage.unknownShows;
      },
      hotspots: unknownHotspots,
    },

    // ---------------------------------------------------------- the night
    async restoreScene(scene) {
      const gen = ++generation;
      night = scene.night;
      phase = scene.phase;
      town = { ...scene.town };
      clock = scene.clock;
      weatherOverride = null;
      for (const w of waiters.splice(0)) w.resolve();
      stage.clear();
      stage.night = night;
      stage.phase = 'none';
      stage.setPhase(phase);
      scene.seats.forEach((id, i) => (stage.seats[i] = id));
      town = { ...scene.town };
      waterSteps = scene.town.water;
      setEnv({ waterLevel: waterLevelForStep(past ? 1 : clamp(waterSteps, 1, 8)) });
      applyLight();
      drawTown();
      placeBoat(scene.place, scene.route);
      black = phase === 'recap' || scene.cam === 'black';
      showCurtain();
      // The people of the night, loaded before anybody is seen (but never hold the story up for long).
      const wanted = [...scene.seats, ...scene.waiting].filter((x): x is string => typeof x === 'string');
      await Promise.race([stage.prepare(night, wanted), new Promise<void>((r) => setTimeout(r, 9000))]);
      if (gen !== generation) return;
      if (ABOARD.includes(phase) && phase !== 'boarding') stage.seatAll();
      else if (phase === 'boarding') {
        stage.setWaiting(wanted.filter((id) => !scene.seats.includes(id)));
        stage.seatAll();
      } else if (phase === 'jetty' || phase === 'recap') stage.setWaiting(scene.waiting);
      for (const thing of scene.shown) stage.show(thing, true);
      world.steeringEnabled = false;
      const fallback = phase === 'crossing' || phase === 'fog' ? 'helm' : scene.place === 'far_shore' ? 'landing' : 'jetty_wide';
      applyShot(scene.cam && scene.cam !== 'black' ? scene.cam : fallback, false);
      if (scene.cam) shot = scene.cam;
      reaim = now + 0.6;
    },
    setWeather(weather) {
      if (!(WEATHERS as readonly string[]).includes(weather)) return;
      weatherOverride = weather as Weather;
      applyLight();
    },
    setWaterLevel(steps) {
      waterSteps = steps;
      if (!past) setEnv({ waterLevel: waterLevelForStep(clamp(steps, 1, 8)) });
    },
    setTown(t) {
      town = { ...t };
      drawTown();
    },
    setPhase(next) {
      const before = phase;
      phase = next;
      stage.setPhase(next);
      if (next === 'dawn' || next === 'lastbeat' || before === 'dawn' || before === 'lastbeat') {
        applyLight();
        drawTown();
      }
      if (next === 'jetty' || next === 'dawn' || next === 'lastbeat') {
        // A time cut: the boat is tied up at the Old Jetty again.
        if (world.crossing.mooredAt !== 'old') placeBoat('old_jetty', 0);
        world.drive.mode = 'hold';
      }
      if (next !== 'recap' && black && shot === 'black') {
        // The story did not say where to look: do not leave the picture dark.
        applyShot(MOORED_PHASES.includes(next) ? 'jetty_wide' : 'helm', false);
      }
    },
    setClock(c) {
      clock = c;
    },

    // ---------------------------------------------------------- the jetty
    setWaiting(people) {
      stage.setWaiting(people);
    },
    setHotspots(list) {
      hotspots = list.slice();
      for (const h of list) {
        if (!stage.pointOf(h.id, v) && !hasModel(h.id) && !unknownHotspots.includes(h.id)) {
          unknownHotspots.push(h.id);
          if (debug) console.info(`[hotspot] nowhere in the picture for "${h.id}" (the UI lists it instead)`);
        }
      }
    },
    hotspotScreenPosition: (id) => screenOf(id),
    onHotspotPick(listener) {
      picks.add(listener);
      return () => void picks.delete(listener);
    },

    // ---------------------------------------------------------- the seats
    setSeat(index, person) {
      stage.setSeat(index, person);
    },

    // ---------------------------------------------------------- cues
    act(cue: ActCue) {
      stage.act(cue.who, cue.action);
      if (shot.startsWith('close:')) reaim = now + 0.35;
    },
    look(cue: LookCue) {
      if (cue.who !== 'tari') {
        stage.look(cue.who, cue.target);
        return;
      }
      // The player's own eye: the pilot's head turns, and so does the picture, unless a shot already shows it.
      void stage.people.load('tari').then((p) => p?.lookAt(cue.target, 6));
      if (steering()) return;
      if (shot === `close:${cue.target}` || shot === `close:${cue.target.split('.')[0]}`) {
        if (cue.target.includes('.')) applyShot(`close:${cue.target}`, false);
        return;
      }
      if (stage.pointOf(cue.target, v) || hasModel(cue.target.split('.')[0] ?? '')) applyShot(`close:${cue.target}`, false);
    },
    cam(name) {
      applyShot(name, true);
      // The person may still be stepping into place: aim once more when they have.
      if (name.startsWith('close:')) reaim = now + 0.5;
    },
    show(thing, visible) {
      stage.show(thing, visible);
    },

    // ---------------------------------------------------------- the boat
    setRoute(progress, isCut) {
      route = progress;
      world.drive.target = routeToProgress(progress);
      if (!isCut) return;
      if (progress <= 1) placeBoat('old_jetty', progress);
      else if (progress >= 99) placeBoat('far_shore', progress);
      else placeBoat('crossing', progress);
      // (A dawn can be at the Far Shore: the phase's people are stood on whichever pier the boat lies at once their
      // models are in, which is after this cut.)
    },
    async castOff() {
      stage.seatAll();
      const from = world.crossing.mooredAt;
      if (from === null) {
        world.drive.mode = 'cruise';
        return;
      }
      if (from === 'far') {
        // Bow to the shore: she backs away from the landing, then turns for home.
        world.drive.mode = 'back-off';
        await until(() => world.crossing.mooredAt === null, 9);
        void until(() => distTo(FAR_JETTY) > 34, 9).then(() => {
          if (world.drive.mode === 'back-off') world.drive.mode = 'cruise';
        });
        return;
      }
      world.drive.mode = 'cruise';
      world.drive.target = Math.max(world.drive.target, 0.012);
      await until(() => world.crossing.mooredAt === null, 9);
    },
    async dock() {
      const outbound = world.crossing.destination === 'far';
      const jetty = outbound ? FAR_JETTY : OLD_JETTY;
      if (world.crossing.mooredAt !== null) return;
      if (distTo(jetty) > 62) {
        await cut(() => {
          const p = 48 / CROSSING.length;
          world.teleport(outbound ? 1 - p : p, 2.3, outbound ? 'far' : 'old');
        });
      }
      world.drive.mode = 'dock';
      await until(() => world.crossing.mooredAt !== null, 26);
      world.drive.mode = 'hold';
      if (world.crossing.mooredAt === null) world.moor(outbound ? 'far' : 'old');
    },
    async enterFog() {
      if (world.drive.mode !== 'cruise') world.drive.mode = 'cruise';
      const outbound = world.crossing.destination === 'far';
      const edge = outbound ? FOG_PROGRESS.enter : FOG_PROGRESS.exit;
      world.drive.target = outbound ? Math.max(world.drive.target, edge + 0.02) : Math.min(world.drive.target, edge - 0.02);
      if (!world.crossing.inFog) {
        const gap = Math.abs(world.crossing.progress - edge) * CROSSING.length;
        if (gap > 70) await cut(() => world.teleport(edge + (outbound ? -0.012 : 0.012), 3.6, outbound ? 'far' : 'old'));
      }
      await until(() => world.crossing.inFog, 10);
    },
    async leaveFog() {
      if (world.drive.mode !== 'cruise') world.drive.mode = 'cruise';
      const outbound = world.crossing.destination === 'far';
      const edge = outbound ? FOG_PROGRESS.exit : FOG_PROGRESS.enter;
      world.drive.target = outbound ? Math.max(world.drive.target, edge + 0.03) : Math.min(world.drive.target, edge - 0.03);
      if (world.crossing.inFog) {
        const gap = Math.abs(world.crossing.progress - edge) * CROSSING.length;
        if (gap > 34) await cut(() => world.teleport(edge + (outbound ? -0.011 : 0.011), 3.8, outbound ? 'far' : 'old'));
      }
      await until(() => !world.crossing.inFog, 10);
    },
    ringBell() {
      world.ringBell();
    },
    setSlow(slow) {
      world.drive.slow = slow;
    },

    // ---------------------------------------------------------- the ride
    ride(): RideReading {
      return { smoothness: world.storyMode ? 1 : world.crossing.ride.smoothness, fogDepth: world.crossing.fogDepth };
    },
    onBump(listener) {
      bumps.add(listener);
      return () => void bumps.delete(listener);
    },

    // ---------------------------------------------------------- comfort
    setAutopilot(on) {
      world.setStoryMode(on);
    },
    setReducedMotion(on) {
      reduced = on;
      world.setReducedMotion(on);
      stage.setCalm(on);
    },
    setPaused(p) {
      paused = p;
    },
    setSteeringEnabled(enabled) {
      world.steeringEnabled = enabled;
    },

    // ---------------------------------------------------------- pictures
    captureThumbnail() {
      try {
        return deps.thumbnail();
      } catch {
        return null;
      }
    },
    objectRenderer(itemId): ObjectRenderer | null {
      // The banknote keeps the UI's own drawing: its small print is the clue and is sharpest there.
      if (itemId === 'banknote') return null;
      try {
        return createItemRenderer(itemId, { baseUrl: deps.baseUrl, year: deps.year, night, reducedMotion: reduced });
      } catch {
        return null;
      }
    },

    // ---------------------------------------------------------- beyond the port
    update(dt) {
      now += dt;
      for (let i = waiters.length - 1; i >= 0; i--) {
        const w = waiters[i] as Waiter;
        w.left -= dt;
        if (w.left <= 0 || w.done()) {
          waiters.splice(i, 1);
          w.resolve();
        }
      }
      if (closeUntil > 0 && now > closeUntil && steering()) {
        closeUntil = 0;
        world.setCameraCue(HELM, reduced ? 0 : 1.8);
      }
      if (reaim > 0 && now > reaim) {
        reaim = stage.moving ? now + 0.3 : 0;
        if (reaim === 0 && shot.startsWith('close:') && closeUntil === 0 && !steering()) {
          const cue = cueFor(shot);
          if (cue) {
            world.setCameraCue(cue, 0);
            world.snapCamera();
          }
        }
      }
    },
    showMenu(meta) {
      generation++;
      for (const w of waiters.splice(0)) w.resolve();
      const marks = meta?.town.marks ?? {};
      const num = (k: string, d: number): number => (typeof marks[k] === 'number' ? (marks[k] as number) : d);
      night = meta?.night ?? 1;
      phase = 'jetty';
      weatherOverride = null;
      stage.clear();
      stage.night = night;
      stage.setPhase('jetty');
      stage.seats.fill(null);
      town = {
        shop: num('shop', 0),
        water: num('water', 1),
        radio: num('radio', 0),
        wedding: num('wedding', 0),
        nengi: num('nengi', 0),
        resort: num('resort', 0),
        boats: marks['boats'] === true,
        school: marks['school'] === true,
        clinic: marks['clinic'] === true,
        crowd: num('crowd', 1),
      };
      setEnv({ waterLevel: waterLevelForStep(clamp(town.water, 1, 8)) });
      applyLight();
      applyTown(town);
      placeBoat('old_jetty', 0);
      hotspots = [];
      black = false;
      showCurtain();
      shot = '';
      world.steeringEnabled = false;
      world.setCameraCue(CAMERA_CUES.jetty, 0);
    },
    speak(id, radio = false) {
      stage.speak(id, radio);
    },
    setRough(rough) {
      stage.setRough(rough);
    },
    pierCue: (c, l, fov) => pierShot(c, l, fov),
    setPastTown(on) {
      if (on === past) return;
      past = on;
      drawTown();
    },
    setRadio(on) {
      world.boat.setRadio(on ? 0.85 : 0.04);
    },
    preloadNight(n) {
      stage.preload(n);
    },
    dispose() {
      offBump();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointerup', onUp);
      curtain.remove();
      stage.dispose();
    },
  };
  void route;
  return real;
}
