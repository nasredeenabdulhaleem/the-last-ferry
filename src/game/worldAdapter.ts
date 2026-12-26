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
 *
 * How the story's cues become pictures, all by table:
 *   `# cam:<id>`        SHOTS: a camera, and for the places away from the boat (the shop, the clinic, Gate Nine,
 *                       the balcony...) who stands where and which lights are on. `close:<person>` finds the
 *                       person wherever they are; `close:<thing>` finds the thing (THINGS, then the stage).
 *   `# show:` `# hide:` SHOWS: a switch of the town (lamps, boats, torches, buses), a prop of the stage, or both,
 *                       and where to look if the shot in use would not show it (SHOW_SHOT).
 *   `town_*`            applyTown.
 */
import { Vector3 } from 'three';
import type { SaveMeta } from '../save';
import type { ActCue, LookCue, Phase } from '../story';
import type { CameraCue } from '../world/camera';
import { progressToRoute, routeToProgress } from '../world/drive';
import { env, resetEnv, setEnv, WEATHER_PRESETS, WEATHERS, type Env, type Weather } from '../world/env';
import { createItemRenderer, loadItem } from '../world/items';
import { FAR_JETTY, JETTY_DECK_Y, OLD_JETTY, waterLevelForStep } from '../world/layout';
import { CROSSING, FOG_PROGRESS } from '../world/path';
import { hasModel } from '../world/people';
import { ANCHORS, GATE, near, type SpotName } from '../world/places';
import { CAMERA_CUES, weatherForNight } from '../world/scenes';
import { Stage } from '../world/stage';
import { BUILDINGS, GROUND, JETTY_OFFSET, SHORE, gateSignalAt, type BuildingState } from '../world/town';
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
type V3 = readonly [number, number, number];
type Patch = { lit?: number; state?: BuildingState };

const v = new Vector3();
const v2 = new Vector3();
const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
const smooth = (t: number): number => t * t * (3 - 2 * t);
const ABOARD: readonly Phase[] = ['boarding', 'crossing', 'fog', 'shore'];
const MOORED_PHASES: readonly Phase[] = ['recap', 'jetty', 'boarding', 'dawn', 'lastbeat'];
const JX = -JETTY_OFFSET;
const DECK = JETTY_DECK_Y;
const FZ = FAR_JETTY.z;
const A = ANCHORS;
/** Who sits where in the epilogue, which has no seat list of its own: as on the first night. */
const EPILOGUE_SEATS: readonly string[] = ['risi', 'dauda', 'girl'];
const up = (p: V3, dy: number): V3 => [p[0], p[1] + dy, p[2]];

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
  // The sky, fog, water and finishing pass draw first light from this (rose band behind the Old Jetty side, mist, cool shadows).
  timeOfNight: 1,
};
/** The small hours (before dawn): the moon is down. */
const SMALL_HOURS: Partial<Env> = { moonIntensity: 0.45, starIntensity: 1 };
/** Lights that stay on when "every window is dark". */
const NIGHT_LIGHTS = ['old-jetty-lamp', 'ticket-booth', 'far-jetty-lamp', 'gate-nine', 'gate-lamp', 'gate-cabin', 'water-tank', 'road'];
/** Windows the story says are still lit before dawn on particular nights. */
const DAWN_LIT: Readonly<Record<number, readonly string[]>> = {
  2: ['mama-risi'],
  7: ['radio-station'],
  8: ['resort-lobby', 'resort-pool'],
  9: ['clinic'],
  10: ['clinic'],
};
/** The lights of Kelewe, in the order they go out "from the left, in a row" (night 12). */
const TOWN_ROW: readonly string[] = [
  ...BUILDINGS.filter((b) => b.side === 'old' && !['old-jetty-lamp'].includes(b.id))
    .map((b) => ({ id: b.id, x: b.x }))
    .concat([
      { id: 'homes-west', x: -160 },
      { id: 'homes-centre', x: 0 },
      { id: 'homes-east', x: 150 },
      { id: 'traffic', x: 60 },
      { id: 'canoes', x: -40 },
      { id: 'nets', x: 40 },
      { id: 'boats', x: 2 },
      { id: 'jetty-crowd', x: -6 },
      { id: 'x-risi', x: 131 },
      { id: 'x-room', x: -46 },
    ])
    .sort((p, q) => p.x - q.x)
    .map((b) => b.id),
  'old-jetty-lamp',
];

/** Where a shot is. People who were somewhere else leave the picture when the story cuts to a new place. */
type Region = 'pier' | 'shop' | 'clinic' | 'room' | 'hall' | 'station' | 'hill' | 'gate' | 'staff' | 'balcony' | 'road';

interface Shot {
  cue: () => CameraCue;
  /** Default: the pier the boat lies at (and the boat). 'same': wherever the story already is. */
  region?: Region | 'same';
  /** Where people who speak or act here turn up, in order. */
  free?: readonly SpotName[];
  /** Where the pilot stands. */
  tari?: SpotName;
  /** Who is here whatever happens. */
  who?: () => { readonly [id: string]: SpotName | 'bench' | 'post' | 'steps' | undefined };
  /** Lights this place needs. */
  town?: Readonly<Record<string, number | BuildingState>>;
  /** Under way: a look across the water, and back to the helm. */
  glance?: boolean;
}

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
  /** The shot the camera is really on (a `show` or a look may have cut away from `shot`). */
  let showing = '';
  let region: Region = 'pier';
  let closeUntil = 0;
  let now = 0;
  let route = 0;
  let generation = 0;
  let hotspots: Hotspot[] = [];
  let weatherOverride: Weather | null = null;
  let wantSteer = false;
  /** Night 12, alone: Tari ties up at the Far Shore in the last scene (`# do:dock` in the shore phase). */
  let shoreDock = false;
  /** Who the small hours are about: the last person the story looked at or heard there, the pilot aside. */
  let dawnWho: string | null = null;
  let dawnDauda = false;
  const picks = new Set<(id: string) => void>();
  const bumps = new Set<(severity: number) => void>();
  const waiters: Waiter[] = [];
  const unknownCams: string[] = [];
  const unknownHotspots: string[] = [];
  const unknownShows: string[] = [];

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

  const tw = world.town;
  /** What the story's cues have switched tonight, on top of `town_*` (kept through `setTown`). */
  const cueTown = new Map<string, Patch>();
  /** Lights on their way up or down. */
  const ramps = new Map<string, { from: number; to: number; t: number; dur: number; delay: number }>();
  const townSet = (id: string, patch: Patch): void => {
    if (tw.has(id)) tw.set(id, patch);
  };
  const cueSet = (id: string, patch: Patch): void => {
    ramps.delete(id);
    cueTown.set(id, patch.state !== undefined ? patch : { ...cueTown.get(id), ...patch });
    townSet(id, patch);
  };
  /** Bring a light up or down over `seconds` (lamp after lamp, torch after torch). */
  const ramp = (id: string, to: number, seconds: number, delay = 0): void => {
    if (!tw.has(id)) return;
    const from = tw.get(id).lit;
    cueTown.set(id, { lit: to });
    if (reduced || sp() > 4 || seconds <= 0) {
      ramps.delete(id);
      townSet(id, { lit: to });
    } else ramps.set(id, { from, to, t: 0, dur: seconds, delay });
  };
  const applyCueTown = (): void => {
    for (const [id, patch] of cueTown) {
      const r = ramps.get(id);
      if (r) townSet(id, { lit: r.from });
      else townSet(id, patch);
    }
  };

  const applyTown = (t: TownView): void => {
    const set = (id: string, patch: Parameters<typeof tw.set>[1]): void => {
      if (tw.has(id)) tw.set(id, patch);
    };
    const dawn = phase === 'dawn' || phase === 'lastbeat';
    const keep = new Set<string>(NIGHT_LIGHTS);
    tw.reset();
    // town_* (story/state.ink section 5) -> the switches of src/world/town.ts.
    if (t.shop === 1) set('mama-risi', { state: 'burned' });
    if (t.wedding === 1) set('wedding-hall', { state: 'wedding' });
    // Postponed: the hall is there and nobody is in it. One bulb over the door.
    else if (t.wedding === 2) set('wedding-hall', { lit: 0.4 });
    else if (t.wedding === 3) set('wedding-hall', { state: 'dark' });
    // The stranger reads the news from a studio with half its lights off; the hidden transmitter is not there at all.
    if (t.radio === 1) set('radio-station', { lit: 0.5 });
    else if (t.radio === 2) set('radio-station', { state: 'dark' });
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
    // Nobody on the jetty at all: the booth is shut and its bulb is low.
    if (t.crowd === 0) set('ticket-booth', { lit: 0.3 });
    // Somebody is in the clinic overnight (Nengi, nights 5 to 7; Blessing, from night 10): its window is lit till morning.
    const ward = t.nengi === 1 || t.clinic;
    if (ward) keep.add('clinic');
    // Blessing is at home, in the room by the water, her lamp on (the last nights, when she is not at the clinic).
    if (night >= 10 && night <= 12 && !t.clinic && !past) set('x-room', { lit: 1 });
    if (t.boats && dawn) {
      keep.add('boats');
      keep.add('jetty-crowd');
    }
    if (t.school) keep.add('school');
    if (night === 12 && (phase === 'jetty' || phase === 'boarding' || phase === 'recap')) {
      // The town is asleep until somebody knocks (`# show:windows_*`).
      for (const id of ['homes-west', 'homes-centre', 'homes-east']) set(id, { lit: 0.1 });
    }
    if (dawn) {
      for (const id of DAWN_LIT[night] ?? []) keep.add(id);
      for (const id of tw.ids) {
        if (id.includes(':') || keep.has(id) || cueTown.has(id)) continue;
        if (tw.get(id).lit > 0 && tw.get(id).state !== 'burned') tw.set(id, { lit: 0 });
      }
    }
    applyCueTown();
  };

  /** The weather of this moment: the night's, except where the story says it has gone. */
  const weatherNow = (): Weather => {
    if (weatherOverride) return weatherOverride;
    // Night 9: "The storm has blown itself out."
    if (night === 9 && (phase === 'dawn' || phase === 'lastbeat')) return 'calm';
    return weatherForNight(night);
  };
  let weatherK = -1;
  const applyLight = (): void => {
    const water = env.waterLevel;
    resetEnv();
    setEnv({ weather: weatherNow(), waterLevel: water });
    // Night 12's morning is a morning.
    if (phase === 'lastbeat' || (phase === 'dawn' && night === 12)) setEnv(FIRST_LIGHT);
    else if (phase === 'dawn') setEnv(SMALL_HOURS);
    weatherK = -1;
  };
  /**
   * Inside the fog bank there is no weather (night 9: "Where did the weather go?"), and a boat tied up in a blow
   * lies in the lee of the pier: the swell does not come over the deck where people stand.
   */
  const easeWeather = (): void => {
    const w = weatherNow();
    const preset = WEATHER_PRESETS[w];
    const rain = preset.rain ?? 0;
    const wave = preset.waveScale ?? 1;
    if (rain <= 0 && wave <= 1.2) return;
    const inFog = smooth(clamp(world.crossing.fogDepth * 1.6, 0, 1));
    const lee = world.crossing.mooredAt !== null ? 1 : 0;
    const k = Math.round(Math.max(inFog, lee * 0.5) * 40) / 40;
    if (k === weatherK) return;
    weatherK = k;
    const wind = preset.wind ?? 0.2;
    setEnv({
      rain: rain * (1 - inFog),
      wind: wind * (1 - 0.85 * inFog),
      waveScale: Math.min(wave, wave + (0.55 - wave) * inFog + (lee > 0 ? Math.min(0, 1.15 - wave) * (1 - inFog) : 0)),
    });
  };

  // ------------------------------------------------------------ the camera

  /** A camera somewhere in the world: it stays there while the boat sails on. */
  const worldShot = (cx: number, cy: number, cz: number, lx: number, ly: number, lz: number, fov: number): CameraCue => {
    return { offset: [cx, cy - env.waterLevel, cz], look: [lx, ly - env.waterLevel, lz], fov, fixed: true, world: true };
  };
  const eye = (c: V3, l: V3, fov: number): CameraCue => worldShot(c[0], c[1], c[2], l[0], l[1], l[2], fov);
  /** A shot given relative to the pier the boat lies at: the far pier is the old one turned round. */
  const pierShot = (c: readonly [number, number, number], l: readonly [number, number, number], fov: number): CameraCue => {
    const far = stage.side === 'far';
    const z0 = far ? FAR_JETTY.z : OLD_JETTY.z;
    const k = far ? -1 : 1;
    return worldShot(c[0], c[1], z0 + k * c[2], l[0], l[1], z0 + k * l[2], fov);
  };
  /** From the boat, a long lens on something far off: `width` metres of it fill the frame. */
  const tele = (target: V3, width: number, lo = 7, hi = 40): CameraCue => {
    world.boat.group.localToWorld(v.set(0.9, 2.7, 1.5));
    const dist = Math.hypot(target[0] - v.x, target[2] - v.z);
    const fov = clamp((2 * Math.atan(width / 2 / Math.max(1, dist)) * 180) / Math.PI, lo, hi);
    return worldShot(v.x, v.y, v.z, target[0], target[1], target[2], fov);
  };

  /** A phone held upright: shots that spread people across the picture need another place to stand. */
  const narrow = (): boolean => canvas.clientWidth < canvas.clientHeight;
  const moored = (): boolean => world.crossing.mooredAt !== null;
  const steering = (): boolean => phase === 'crossing' || phase === 'fog';

  // The crossing's own view: off the port quarter at head height, so the open side shows Tari at the wheel, the
  // passengers under the awning and the water ahead. (A view from above only shows the roof.)
  const HELM: CameraCue = { offset: [3.4, 2.3, -4.6], look: [-0.2, 1.0, 2.2], fov: 50, inside: true };
  /** With somebody on the engine box: a step further aft and out, so the box and who sits on it are in the picture. */
  const HELM_BOX: CameraCue = { offset: [3.7, 2.35, -6.6], look: [-0.3, 1.0, 0.6], fov: 52, inside: true };
  /** The benches, from over the port rail. */
  const SEATS: CameraCue = { offset: [4.2, 2.6, -2.5], look: [-0.4, 0.9, 2.6], fov: 48, inside: true };
  /** Tied up: from the port quarter. People in their seats face the wheel, so this shows their faces, with the steps and the pier behind them. */
  const SEATED: CameraCue = { offset: [3.9, 2.3, -3.2], look: [-0.8, 1.0, 0.3], fov: 48, inside: true };
  // With somebody on the engine box, the view that has the box in it as well as the benches.
  const seats = (): CameraCue => (stage.engineTaken ? HELM_BOX : moored() ? SEATED : SEATS);
  const helm = (): CameraCue => (stage.engineTaken ? HELM_BOX : HELM);
  /** The book in the pilot's hands: close on Tari from the bow side of the wheel. */
  const LEDGER_CLOSE: CameraCue = { offset: [0.7, 1.55, 0.4], look: [0, 1.3, -3.2], fov: 34, inside: true };
  /** The thwart by the wheel, where small things are laid: from above the benches, looking aft and down. */
  const SHELF: CameraCue = { offset: [0.25, 1.62, -1.25], look: [0.15, 0.84, -2.6], fov: 46, inside: true };
  /** The jetty hub: from the lamp end, the people who wait spread across the planks, the booth behind them. */
  const hub = (): CameraCue => {
    if (narrow()) return pierShot([-3.9, 4.5, 3.6], [-6.5, 2.75, -11.5], 36);
    // Somebody is already aboard and can be chosen too: stand further out, the boat in the foreground.
    if (stage.seats.some((id) => id !== null && stage.whereIs(id) === 'boat')) return pierShot([4.9, 4.4, 10.5], [-5.4, 2.3, -9], 46);
    return pierShot([-1.9, 4.2, 4.4], [-6.9, 2.75, -11.5], 46);
  };
  /** Night 12, "the Far Shore, without Tari": Patience has gone back into the fog and the picture stays with the people on the landing. */
  const ashore12 = (): boolean => night === 12 && phase === 'shore' && !moored() && !shoreDock;
  const landing = (): CameraCue => {
    // Nobody alongside (the epilogue's dawn): the landing itself, the post and the lamp.
    if (!moored() && (phase === 'dawn' || phase === 'lastbeat')) return eye([JX + 6.5, DECK + 2.3, FZ - 13], [JX + 1.2, DECK + 1.3, FZ - 5], 40);
    // The people Patience carried, on the landing by the steps, seen from the water.
    if (ashore12()) return narrow() ? eye([JX + 7.4, DECK + 2.6, FZ - 9.5], [JX + 0.6, DECK + 1.2, FZ + 3.2], 40) : eye([JX + 8.2, DECK + 2.2, FZ - 6.5], [JX + 0.4, DECK + 1.25, FZ + 3.4], 40);
    return CAMERA_CUES.arrival;
  };
  /** Out over the lagoon from the landing: the fog, and whatever lamp is in it. */
  const lampIntoFog = (): CameraCue => eye([JX + 3.2, DECK + 2.4, FZ - 2], [14, 2.5, FZ - 320], 30);
  /** The town across the water. From the boat it is the view astern; with the boat gone, from behind the people on the landing, out over the lagoon. */
  const townFar = (): CameraCue => (ashore12() ? eye([JX - 0.6, DECK + 2.9, FZ + 10.5], [JX + 1.5, DECK + 1.0, FZ - 30], 44) : CAMERA_CUES.astern);

  /**
   * Two people in one picture: `near` large to one side, `far` beyond them. The lens stands past the near one, on the line
   * from the far one, a step to the side so neither hides the other; upright on a phone it stands closer to that line.
   */
  const twoShot = (near: string, far: string): CameraCue | null => {
    if (!stage.pointOf(near, v)) return null;
    const a = v.clone();
    if (!stage.pointOf(far, v)) return null;
    const b = v.clone();
    const dir = new Vector3(a.x - b.x, 0, a.z - b.z);
    const gap = dir.length();
    if (gap < 1) return null;
    dir.multiplyScalar(1 / gap);
    const tall = narrow();
    const back = tall ? 3.6 : 3.1;
    const aside = tall ? 0.34 : 0.8;
    const c = a.clone().addScaledVector(dir, back);
    c.x += dir.z * aside;
    c.z -= dir.x * aside;
    const look = a.clone().lerp(b, tall ? 0.1 : 0.16);
    return worldShot(c.x, a.y + 0.3, c.z, look.x, a.y - (tall ? 0.45 : 0.2), look.z, tall ? 26 : 34);
  };

  /**
   * The gate road at the head of the Far Shore pier. The road itself has no lamps ("No lamps on it"), so the lens stands on it
   * west of whoever is there and looks back at them: faces toward it, and the lit landing and its lamp behind them.
   */
  const gateRoad = (): CameraCue => {
    const z = A.gate_road[2];
    const y = GROUND.far;
    // Somebody is walking away up it: from behind them, the dark road ahead.
    if (phase === 'lastbeat' || (stage.moving && stage.goalOf('nengi', v2))) return eye([-10.6, y + 1.9, z + 2.6], [-24, y + 0.9, z - 0.3], 40);
    return narrow() ? eye([-19.6, y + 1.3, z - 0.6], [-12.6, y + 1.05, z + 0.5], 30) : eye([-18.4, y + 1.35, z - 1.5], [-12.4, y + 1.1, z + 0.5], 36);
  };
  /**
   * The road out of the Far Shore. In the epilogue it is what lies behind the child on the mooring post: over her, from
   * the water's end of the landing, the road climbing behind.
   */
  const roadOut = (): CameraCue => eye(A.road_cam, A.road_look, 44);

  const weddingWho = (): Record<string, SpotName> => {
    const t = town?.wedding ?? 0;
    if (night !== 3) return {};
    // Postponed: "two people sit on the hall steps". Otherwise Kunle is on the ladder with the last bulbs.
    return t === 2 ? { kunle2: 'hall.steps.a', ifeoma: 'hall.steps.b' } : { kunle2: 'hall.ladder' };
  };

  const SHOTS: Readonly<Record<string, Shot>> = {
    // --- the jetty
    jetty_wide: { cue: () => pierShot([5.2, 4.4, 18.5], [-6.2, 2.2, -9], 44) },
    // Night 1's hub: from over the water by the booth, down the jetty to the lamp and the boat at its end.
    over_tari: { cue: () => (narrow() ? pierShot([-1.5, 9, 15], [-6.6, 1.9, -5], 36) : pierShot([4.2, 3.9, -27.5], [-6.6, 2.9, -16], 44)) },
    hub: { cue: hub },
    jetty_dawn: { cue: () => pierShot([5.2, 4.4, 18.5], [-6.2, 2.2, -9], 44) },
    // Looking back from the boat as she leaves: the end of the jetty and whoever stands under its lamp.
    jetty_far: { cue: () => (moored() ? pierShot([9, 5, 30], [-6.2, 2.2, -9], 40) : tele(up(A.old_lamp, -2.4), 30, 5, 40)), glance: true },
    jetty_steps: { cue: () => CAMERA_CUES.steps },
    // With the boat away (night 12's shore) the same view of the landing steps, from where she would lie.
    steps: { cue: () => (ashore12() ? { offset: [-1.6, 2.4, FZ + 13.6], look: [-3.3, 0.55, FZ], fov: 34, fixed: true, world: true } : CAMERA_CUES.steps) },
    // "Wariso at the top of the jetty steps, looking down at the water."
    steps_dawn: { cue: () => pierShot([3.6, 3.3, 8.5], [-4.7, 2.7, 0.4], 36), who: () => (night === 8 ? { wariso: 'steps' } : {}) },
    'close:steps': { cue: () => pierShot([-0.6, 2.2, 7.4], [-3.1, env.waterLevel + 0.45, 0.6], 30), region: 'same' },
    // Upright on a phone: from further down the pier, so the bench and the booth window are both in the narrow frame.
    // Low enough that the edge of the booth's roof slab does not cross its lamp.
    booth: { cue: () => (narrow() ? pierShot([-3.4, 3.3, -14.8], [-6.5, 2.75, -22.6], 34) : pierShot([-1.4, 3.05, -17.6], [-6.0, 3.3, -23.6], 36)) },
    'close:booth': { cue: () => pierShot([-4.4, 3.45, -19.6], [-7.2, 3.3, -23.7], 34) },
    bench: { cue: () => pierShot([-1.7, 3.5, -17.6], [-7.2, 2.75, -21.9], 34) },
    'close:bench': { cue: () => pierShot([-3.6, 3.2, -19.2], [-7.2, 2.55, -21.5], 32) },
    queue: { cue: () => pierShot([-1.0, 4.2, -2], [-6.2, 3.0, -14], 46) },
    // The planks from the boat's end: somebody running down them.
    jetty_run: { cue: () => pierShot([-3.2, 3.2, 3.4], [-6.5, 2.7, -18], 42) },
    // The nine boats along the piles, a lamp on a pole in each.
    boats: { cue: () => pierShot([13, 6.5, 22], [-2, 1.2, -10], 46) },
    lamp: { cue: () => pierShot([-1.2, 4.6, 0.6], [JX + 1.5, DECK + 3.9, 5.6], 30) },
    mooring_post: { cue: () => pierShot([-7.4, 3.5, 1.4], [JX + 1.65, DECK + 1.05, 6.4], 38) },
    // Both of them: the one at the wheel and the one on the post.
    two_faces: { cue: () => (stage.whereIs('tari2') === 'pier' ? (twoShot('tari2', 'tari') ?? pierShot([-1.3, 3.15, 11.8], [-2.7, 2.6, 0.5], narrow() ? 40 : 38)) : SEATS) },
    up_bank: { cue: () => eye([JX + 4, DECK + 3.4, 6], [-14, 6.5, -62], 48) },
    town_morning: { cue: () => eye([16, 7.5, 34], [-12, 6, -52], 50) },
    // --- aboard
    seats: { cue: seats, region: 'same' },
    third_seat: { cue: seats, region: 'same' },
    helm: { cue: helm },
    helm_storm: { cue: () => ({ offset: [2.9, 2.05, -5.6], look: [-0.25, 1.15, 1.4], fov: 54, inside: true }) },
    // First light: the pilot alone at the wheel, seen from the port side, the pier and the booth behind.
    helm_dawn: { cue: () => ({ offset: [2.6, 1.9, -1.2], look: [0, 1.25, -3.3], fov: 40, inside: true }) },
    bow: { cue: () => ({ offset: [1.3, 3.5, -9.6], look: [0, 2.2, 30], fov: 40 }) },
    bow_to_town: { cue: () => ({ offset: [1.3, 3.5, -9.6], look: [0, 2.2, 30], fov: 40 }) },
    bow_storm: { cue: () => ({ offset: [1.5, 2.9, -8.2], look: [0, 1.9, 24], fov: 46 }) },
    stern_to_bow: { cue: () => CAMERA_CUES.stern },
    // From the bow, back along the boat: the engine box between them.
    bow_to_stern: { cue: () => ({ offset: [0.75, 1.8, 4.9], look: [-0.15, 1.0, -4.4], fov: 48, inside: true }) },
    // From by the wheel, forward to the bow seat.
    rack_to_bow: { cue: () => ({ offset: [0.55, 1.78, -2.0], look: [0, 0.95, 2.6], fov: 42, inside: true }) },
    // The two by the engine box, from amidships.
    stern_pair: { cue: () => ({ offset: [1.9, 1.75, 1.3], look: [-0.35, 1.0, -4.2], fov: 46, inside: true }) },
    // Mama Risi from ahead, the shore she left small behind her head.
    risi_and_shore: { cue: () => ({ offset: [0.95, 1.55, 3.9], look: [0.2, 1.15, -8], fov: 40, inside: true }) },
    risi_and_far_town: { cue: () => ({ offset: [0.95, 1.6, 4.4], look: [0.1, 1.25, -30], fov: 36, inside: true }) },
    // "She talks to the water ahead. Behind her, one boot sticks out of the blanket."
    ese_to_boot: { cue: () => ({ offset: [1.25, 1.55, 2.5], look: [-0.55, 0.75, -4.4], fov: 40, inside: true }) },
    ledger: { cue: () => ({ offset: [0.5, 1.72, -3.15], look: [0, 0.85, 0.9], fov: 58, inside: true }), region: 'same' },
    ledger_close: { cue: () => LEDGER_CLOSE, region: 'same' },
    note_times: { cue: () => LEDGER_CLOSE, region: 'same' },
    note_year: { cue: () => LEDGER_CLOSE, region: 'same' },
    shelf: { cue: () => SHELF, region: 'same' },
    clock: { cue: helm },
    fuel_gauge: { cue: () => ({ offset: [0.9, 1.55, -1.55], look: [0.46, 0.85, -2.9], fov: 36, inside: true }) },
    fuel_can: { cue: () => ({ offset: [1.6, 1.75, -2.4], look: [-0.55, 0.55, -4.5], fov: 40, inside: true }) },
    wide_fog: { cue: () => (ashore12() ? lampIntoFog() : { offset: [15, 5.2, -11], look: [0, 1.3, 0.5], fov: 36 }), glance: true },
    // "A log slides past": the water to starboard, from over the pilot's shoulder.
    log: { cue: () => ({ offset: [1.4, 2.5, -4.4], look: [-8, 0, 3.5], fov: 46 }), glance: true },
    // Tari holding a thing up against the bank: the hand, and what is behind it.
    key_and_shop: { cue: () => ({ offset: [2.3, 1.45, -3.9], look: [-1.6, 1.75, -3.1], fov: 38, inside: true }) },
    // --- the shores
    landing: { cue: landing },
    landing_storm: { cue: landing },
    landing_road: { cue: landing },
    shore_back: { cue: () => CAMERA_CUES.astern },
    town_lights: { cue: () => CAMERA_CUES.astern },
    town_far: { cue: townFar },
    lamp_into_fog: { cue: lampIntoFog },
    upstream: { cue: () => (moored() ? { offset: [6, 3.4, -9], look: [-30, 3, 6], fov: 40 } : tele(A.gate_lamp, 260, 9, 40)), glance: true },
    // --- the old shore
    shop_long: { cue: () => eye(near('mama-risi', 9, 2.3, 23), up(A.shop, 0.2), 30), region: 'shop' },
    shop_front: { cue: () => eye(near('mama-risi', 4.9, 1.8, 6.6), near('mama-risi', 0.9, 1.2, 0.5), 40), region: 'shop', tari: 'shop.front.tari', free: ['shop.front.risi', 'shop.front.b'] },
    'close:shop': { cue: () => eye(near('mama-risi', 4.9, 1.8, 6.6), near('mama-risi', 0.9, 1.2, 0.5), 40), region: 'shop', free: ['shop.front.risi', 'shop.front.b'] },
    shop_back: {
      cue: () => eye(near('mama-risi', 6.4, 1.9, -9.6, false), up(A.shop_back, -0.2), 40),
      region: 'shop',
      tari: 'shop.back.tari',
      who: () => ({ risi: 'shop.back.chair' }),
    },
    'close:stove': { cue: () => eye(near('mama-risi', 4.5, 1.55, -7.0, false), A.stove, 30), region: 'shop' },
    risi_hill: { cue: () => eye([A.risi_hill[0] + 7, A.risi_hill[1] + 0.6, A.risi_hill[2] + 13], A.risi_hill, 34), region: 'hill' },
    hall_long: { cue: () => eye(near('wedding-hall', 7.5, 2.1, 17), up(A.hall_steps, 1.1), 34), region: 'hall', who: weddingWho },
    clinic_window: { cue: () => eye(near('clinic', 9, 2.0, 31), up(A.clinic, 1.6), 36), region: 'clinic', town: { clinic: 1 } },
    clinic_far: { cue: () => eye(near('clinic', 16, 2.6, 52), up(A.clinic, 1.6), 34), region: 'clinic', town: { clinic: 1 } },
    clinic: { cue: () => eye(near('clinic', 3.9, 1.85, 7.6), A.clinic_steps, 40), region: 'clinic', free: ['clinic.a', 'clinic.b'], town: { clinic: 1 } },
    clinic_steps: { cue: () => eye(near('clinic', 5.6, 2.0, 11.5), up(A.clinic_steps, 0.5), 34), region: 'clinic', free: ['clinic.a', 'clinic.b'], town: { clinic: 1 } },
    blessing_room: {
      cue: () => eye([A.room[0] + 3.0, A.room[1] + 0.6, A.room[2] + 6.4], A.room, 40),
      region: 'room',
      free: ['room.door', 'room.a'],
      who: () => ({ blessing: 'room.bed' }),
      town: { 'x-room': 1 },
    },
    blessing_window: { cue: () => eye([A.room_window[0] - 2.4, A.room_window[1] + 0.3, A.room_window[2] + 6.2], A.room_window, 38), region: 'room', free: ['room.door', 'room.a'], town: { 'x-room': 1 } },
    roof: { cue: () => eye([A.room[0] + 7.5, A.room[1] + 3.4, A.room[2] + 9], up(A.room, 1.3), 34), region: 'room' },
    station_window: {
      cue: () => eye(near('radio-station', 7, 1.9, 19), near('radio-station', -0.5, 3.6, 0), 34),
      region: 'station',
      free: ['station.door'],
      town: { 'radio-station': 1 },
    },
    low_street: { cue: () => eye([-33, 3.9, SHORE.oldZ + 9.5], [-52, 3.1, SHORE.oldZ - 9], 46), region: 'room' },
    hill: { cue: () => eye([JX + 2, DECK + 4, -24], up(A.school, -1), 13), region: 'hill' },
    hill_morning: { cue: () => eye(A.hill_cam, A.hill_yard, 44), region: 'hill', free: ['hill.a', 'hill.b', 'hill.c', 'hill.d'], town: { 'x-hill': 1 } },
    // --- the Far Shore
    road: { cue: () => eye([JX + 3.4, DECK + 2.7, FZ - 2.5], A.staff_gate, 38) },
    staff_gate: { cue: () => eye([A.staff_gate[0] + 4.2, A.staff_gate[1] + 0.7, A.staff_gate[2] - 7], A.staff_gate, 40), region: 'staff', free: ['staff.guard', 'staff.a'] },
    gate_road: {
      cue: gateRoad,
      region: 'staff',
      free: ['gateroad.b'],
      tari: 'gateroad.tari',
      who: () => (night === 4 ? { nengi: 'gateroad.start' } : {}),
    },
    lobby_doors: { cue: () => eye([JX + 2.6, DECK + 2.2, FZ + 3], A.lobby_doors, 34) },
    launches: { cue: () => eye([JX + 2, DECK + 4.5, FZ + 4], [32, 0.8, FZ - 34], 44) },
    far_shore_balcony: { cue: () => (moored() ? eye([JX + 2.6, DECK + 2.0, FZ - 1], A.balcony, 24) : tele(A.balcony, 46, 5, 34)), glance: true },
    balcony: {
      cue: () => eye(near('resort-lobby', 4.8, 17.0, 7.6), near('resort-lobby', -0.4, 16.5, 2.9), 44),
      region: 'balcony',
      tari: 'balcony.b',
      who: () => (night === 8 ? { wariso_tonight: 'balcony.rail' } : {}),
      town: { 'x-flood': 0 },
    },
    road_out: { cue: roadOut, region: 'road', free: ['roadout.step', 'roadout.a', 'roadout.b', 'roadout.c'] },
    road_morning: { cue: () => eye(A.road_cam, A.road_look, 44), region: 'road', free: ['roadout.a', 'roadout.b', 'roadout.c', 'roadout.step'], town: { 'x-buses': 1 } },
    'close:landing_lamp': { cue: () => pierShot([2.6, 3.5, -4.5], [JX + 1.5, DECK + 2.5, 5.6], 40), region: 'same' },
    // --- Gate Nine
    walkway: { cue: () => eye([GATE.x + 1.3, GATE.deck + 1.9, 874.6], [GATE.x - 0.5, GATE.deck + 1.0, 852], 46), region: 'gate', free: ['gate.walk.start'] },
    gatehouse_door: { cue: () => eye([-1050.1, GATE.deck + 1.7, 849.8], up(A.gate_door, -0.1), 42), region: 'gate' },
    bank: { cue: () => eye([-1047.4, GATE.deck + 1.8, 884.2], A.gate_bank, 42), region: 'gate', free: ['gate.bank.b', 'gate.bank.c'] },
    gate_nine: { cue: () => eye([-1044.2, GATE.deck + 2.7, 887], [-1052.2, GATE.deck + 1.2, 868], 48), region: 'gate', free: ['gate.bank.b', 'gate.bank.c'] },
    gate_wide: { cue: () => eye([-938, 7, 792], [-1060, 24, 716], 50), region: 'gate', free: ['gate.bank.felix', 'gate.bank.b', 'gate.bank.c'], town: { 'gate-lamp': 1 } },
    gate_wheel: { cue: () => eye([-1050.2, GATE.deck + 1.85, GATE.wheelZ + 3.3], A.gate_wheel, 40), region: 'gate' },
    gatehouse: {
      cue: () => eye([-1050.95, GATE.deck + 1.72, 842.0], [-1055.7, GATE.deck + 1.0, 837.5], 60),
      region: 'gate',
      tari: 'gate.in.tari',
      who: () => (night === 5 ? { boma: 'gate.in.desk' } : {}),
      free: ['gate.in.b'],
      town: { 'gate-cabin': 1 },
    },
    'close:locker': { cue: () => eye([-1052.9, GATE.deck + 1.6, 841.3], A.gate_locker, 40), region: 'gate' },
  };

  /** Shots that stand in for others on particular nights or in particular places. */
  const shotFor = (name: string): Shot | null => {
    if (name === 'close:wheel' && region === 'gate') return SHOTS['gate_wheel'] as Shot;
    if (name === 'close:boma' && stage.pointOf('boma', v2) && Math.hypot(v2.x - A.gate_wheel[0], v2.z - A.gate_wheel[2]) < 2.5) return SHOTS['gate_wheel'] as Shot;
    if (name.startsWith('@')) {
      // A camera position for the development tools: '@cx,cy,cz,lx,ly,lz,fov'. No story file uses it.
      const v = name.slice(1).split(',').map(Number);
      if (v.length === 7 && v.every((n) => Number.isFinite(n))) return { cue: () => worldShot(v[0]!, v[1]!, v[2]!, v[3]!, v[4]!, v[5]!, v[6]!), region: 'same' };
    }
    if (name === 'over_tari' && night !== 1 && night !== 13 && phase === 'jetty') return SHOTS['hub'] as Shot;
    if (name === 'ledger' && phase === 'dawn' && region === 'pier' && moored()) {
      // Before dawn the book is opened for the one choice of the night: the picture is of whoever that choice is about
      // (the boat's benches are empty at that hour), or of the pilot with the book.
      const who = dawnWho && stage.whereIs(dawnWho) !== 'none' ? dawnWho : dawnDauda && stage.whereIs('dauda') !== 'none' ? 'dauda' : null;
      return { cue: () => (who ? standBack(closeOn(who), 1.55) : null) ?? LEDGER_CLOSE, region: 'same' };
    }
    return SHOTS[name] ?? null;
  };

  /** Is this point on or just beside the boat? */
  const byBoat = (p: Vector3): boolean => Math.hypot(p.x - world.boat.state.x, p.z - world.boat.state.z) < 7.5 && p.y < env.waterLevel + 3.2;

  const closeOn = (name: string): CameraCue | null => {
    let target = name;
    if (name === 'note' || name === 'banknote') {
      const holder = stage.holder();
      if (holder) target = `${holder}.hands`;
    }
    target = stage.aliasOf(target);
    if (!stage.pointOf(target, v)) return null;
    const [head, part] = target.split('.');
    const boat = world.boat;
    const p = v.clone();
    const person = head ? stage.people.get(head) : null;
    const where = person && person.root.parent ? stage.whereIs(person.id) : 'none';
    // What the pilot holds, and the book at the wheel: the one view that shows hands, wheel and face.
    if ((person?.id === 'tari' && part && where === 'boat') || (!person && ['ledger', 'book', 'wheel', 'banknote', 'tari_hands'].includes(head ?? ''))) return LEDGER_CLOSE;
    const aboard = person && where !== 'none' ? where === 'boat' : byBoat(p);
    if (aboard) {
      // A three-quarter view: from in front of the face, a little round toward the wheel (the pilot's side).
      const local = boat.group.worldToLocal(p.clone());
      const dir = new Vector3(0.15, 1.72, -3.2).sub(local).setY(0);
      const far = dir.length();
      if (far > 0.01) dir.multiplyScalar(1 / far);
      if (person && person.id !== 'tari') {
        const front = person.model.localToWorld(new Vector3(0, 0, 1)).sub(person.model.getWorldPosition(new Vector3()));
        const f = boat.group.worldToLocal(p.clone().add(front)).sub(local).setY(0);
        if (f.lengthSq() > 0.0001) dir.multiplyScalar(0.5).addScaledVector(f.normalize(), 0.8).normalize();
      } else if (person) dir.set(0.75, 0, 0.66); // the pilot: from the port bow quarter, the wheel between
      if (person && where === 'boat' && local.z < -3.9) dir.set(0.82, 0, 0.57); // on the engine box: from the port side, forward of her
      else if (local.z < -3.9) dir.set(0.8, 0, 0.6); // things on the after deck: from the port side, forward of them
      // A seat and what lies on it: from above, a step inboard and aft, looking down at the boards (level with it the lens would be inside the bench).
      if (!person && (head === 'seat' || head === 'seats' || head === 'third_seat')) {
        const inboard = local.x >= 0 ? -1 : 1;
        return { offset: [local.x + inboard * 1.0, local.y + 0.95, local.z - 0.8], look: [local.x, local.y + 0.02, local.z], fov: 42, inside: true };
      }
      const pilot = person?.id === 'tari' && !part;
      const dist = part ? 0.95 : pilot ? 1.7 : Math.min(1.5, Math.max(1.15, far * 0.62));
      // Nobody else between the lens and the face (the pilot at the wheel above all): step round until the line is clear.
      const others: Vector3[] = [];
      for (const o of stage.people.all()) {
        if (o === person || !o.root.parent || stage.whereIs(o.id) !== 'boat') continue;
        others.push(boat.group.worldToLocal(o.root.getWorldPosition(new Vector3())));
      }
      const blocked = (d: Vector3): boolean =>
        others.some((o) => {
          const ox = o.x - local.x;
          const oz = o.z - local.z;
          const along = clamp(ox * d.x + oz * d.z, 0, dist + 0.35);
          return Math.hypot(ox - d.x * along, oz - d.z * along) < 0.46;
        });
      let over = 0;
      if (blocked(dir)) {
        const base = dir.clone();
        over = 0.5;
        // Never round to the back of the head: if no side is clear, the lens rises and looks over the one in the way.
        for (const turn of [0.5, -0.5, 0.95, -0.95]) {
          const d = base.clone().applyAxisAngle(new Vector3(0, 1, 0), turn);
          const cx = local.x + d.x * dist;
          // Stay over the boat: not out past the rail on the pier side.
          if (!blocked(d) && Math.abs(cx) < 2.6) {
            dir.copy(d);
            over = 0;
            break;
          }
        }
      }
      const c = local.clone().addScaledVector(dir, dist);
      c.y = local.y + (part === 'boots' ? 0.5 : part ? 0.3 : 0.06) + over;
      // Upright on a phone the frame is narrow and tall: stand back a little and aim lower, so the face is clear of the top.
      const tall = narrow();
      if (tall && !part) c.addScaledVector(dir, 0.25);
      // The pilot stands: the lens comes up to the face.
      if (pilot) return { offset: [c.x, c.y + 0.5, c.z], look: [local.x, local.y + (tall ? 0.22 : 0.34), local.z], fov: 38, inside: true };
      return { offset: [c.x, c.y, c.z], look: [local.x, local.y - (part ? 0 : tall ? 0.3 : 0.2), local.z], fov: part ? 36 : 38, inside: true };
    }
    const far = stage.side === 'far' ? -1 : 1;
    if (!person) {
      // A thing ashore: from the side the boat is on, a few steps back.
      const toBoat = v2.set(boat.state.x - p.x, 0, boat.state.z - p.z);
      const d = toBoat.length();
      if (d > 60) return worldShot(p.x + 3.2, p.y + 1.1, p.z + 3.2, p.x, p.y, p.z, 36);
      toBoat.multiplyScalar(1 / Math.max(0.01, d));
      const back = Math.min(3.4, Math.max(1.6, d * 0.6));
      return worldShot(p.x + toBoat.x * back + 0.6, p.y + 0.9, p.z + toBoat.z * back, p.x, p.y, p.z, 34);
    }
    // From in front of the face.
    // The model, not the root: somebody who has walked somewhere keeps the turn they walked with.
    const front = person.model.localToWorld(new Vector3(0, 0, 1)).sub(person.model.getWorldPosition(new Vector3())).setY(0);
    if (front.lengthSq() > 0.0001) front.normalize();
    let d: Vector3;
    if (where === 'pier') {
      // On the pier: a little round toward the boat (where the pilot stands), and never from the land side of the rail.
      const toBoat = new Vector3(boat.state.x - p.x, 0, boat.state.z - 2.5 * far - p.z);
      if (toBoat.lengthSq() > 0.01) toBoat.normalize();
      d = front.lengthSq() > 0.0001 ? front.multiplyScalar(0.8).addScaledVector(toBoat, 0.5).normalize() : toBoat;
      if (d.x < 0.15) d.setX(0.15).normalize();
    } else {
      // Somewhere ashore: square on, a touch to one side (people there face the open ground).
      d = front.lengthSq() > 0.0001 ? front.clone().applyAxisAngle(new Vector3(0, 1, 0), 0.32) : new Vector3(0, 0, 1);
    }
    if (part === 'boots') {
      // The boots, and whose they are: the whole figure from low down, boots nearest the lens, the face above them.
      const top = stage.pointOf(person.id, v2) ? v2.y + 0.22 : p.y + 1.3;
      const span = Math.max(1.1, top - p.y + 0.25);
      const fov = 34;
      const back = Math.min(4.6, (span / 2 / Math.tan((fov * Math.PI) / 360)) * (narrow() ? 0.86 : 1.04));
      const mid = p.y - 0.12 + span / 2;
      return worldShot(p.x + d.x * back, p.y + 0.42, p.z + d.z * back, p.x, mid, p.z, fov);
    }
    if (part) return worldShot(p.x + d.x * 1.5, p.y + 0.35, p.z + d.z * 1.5, p.x, p.y, p.z, 34);
    const tall = narrow();
    const back = tall ? 2.5 : 2.8;
    return worldShot(p.x + d.x * back, p.y + 0.12, p.z + d.z * back, p.x, p.y - (tall ? 0.36 : 0.24), p.z, 32);
  };

  /** The same shot from further off (a close-up becomes head and shoulders with room over the head). */
  const standBack = (cue: CameraCue | null, k: number): CameraCue | null => {
    if (!cue) return null;
    const o = cue.offset;
    const l = cue.look;
    return { ...cue, offset: [l[0] + (o[0] - l[0]) * k, l[1] + (o[1] - l[1]) * k + 0.1, l[2] + (o[2] - l[2]) * k], look: [l[0], l[1] + 0.12, l[2]] };
  };

  /** Dauda at the edge of the pier and the boots on the engine box, in one picture. */
  const daudaToBoots = (): CameraCue | null => {
    const who = stage.pointOf('nengi.boots', v) ? 'nengi' : stage.pointOf('girl.boots', v) ? 'girl' : null;
    if (!who) return null;
    const boots = v.clone();
    if (!stage.pointOf('dauda', v2) || stage.whereIs('dauda') !== 'pier' || stage.whereIs(who) !== 'boat') return closeOn(`${who}.boots`);
    // "Dauda comes to the edge": the cut finds him there, abeam of her.
    // From off the boat's open side, looking across her: the yellow boots on the deck, the child above them, and beyond
    // and above her the man at the edge of the pier. (Over his shoulder from the pier the gunwale hides the boots.)
    if (moored()) stage.standAtEdge('dauda', boots.z);
    const bl = world.boat.group.worldToLocal(boots.clone());
    return { offset: [bl.x + 3.4, bl.y + 1.75, bl.z - 0.75], look: [bl.x - 1.2, bl.y + 1.25, bl.z + (narrow() ? 0.2 : -0.1)], fov: 50, inside: true };
  };

  /** Somebody in close-up has got up and is walking ashore: stand where they are going and let them walk into the picture. */
  let goalFor = '';
  const goalShot = (name: string): CameraCue | null => {
    const who = name.startsWith('close:') ? personOf(name) : null;
    if (!who || !stage.goalOf(who, v2)) return null;
    const g = v2.clone();
    const toBoat = new Vector3(world.boat.state.x - g.x, 0, world.boat.state.z - g.z);
    if (toBoat.lengthSq() > 0.01) toBoat.normalize();
    else toBoat.set(1, 0, 0);
    const k = stage.side === 'far' ? -1 : 1;
    const tall = narrow();
    return worldShot(g.x + toBoat.x * 3.3, g.y + 1.25, g.z + toBoat.z * 3.3 + 0.9 * k, g.x, g.y + (tall ? 0.55 : 0.7), g.z, tall ? 36 : 40);
  };

  const cueFor = (name: string): CameraCue | null => {
    const s = shotFor(name);
    if (s) return s.cue();
    if (name.startsWith('close:')) return closeOn(name.slice(6));
    if (name === 'dauda_to_boots') return daudaToBoots();
    return null;
  };

  const syncSteer = (): void => {
    // While the picture is somewhere else (night 12's errands ashore), the pilot has the wheel.
    world.steeringEnabled = wantSteer && region === 'pier';
  };

  const enterRegion = (next: Region): void => {
    if (next === region) return;
    stage.leaveAway();
    region = next;
    if (next === 'pier' && (phase === 'dawn' || phase === 'lastbeat')) stage.dawnAtJetty();
    syncSteer();
  };

  const noteSubject = (id: string | null): void => {
    if (!id || phase !== 'dawn' || id === 'tari' || !hasModel(id)) return;
    if (id === 'dauda') dawnDauda = true;
    else dawnWho = id;
  };

  /** Who a close-up is of, if it is of somebody. */
  const personOf = (name: string): string | null => {
    if (!name.startsWith('close:')) return null;
    const head = name.slice(6).split('.')[0] ?? '';
    return hasModel(head) ? head : null;
  };

  // A close-up of somebody who is still loading or walking: aim again once they are there, and whenever they move.
  let reaim = 0;
  const aimed = new Vector3();
  let aimedOk = false;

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
    showing = name;
    noteSubject(personOf(name));
    const def = shotFor(name);
    if (def) {
      // The place first (who is there, what is lit), then the camera.
      const next = def.region ?? 'pier';
      if (next !== 'same') enterRegion(next);
      if (next !== 'same') stage.setFree(def.free ?? null);
      for (const [id, val] of Object.entries(def.town ?? {})) cueSet(id, typeof val === 'number' ? { lit: val } : { state: val });
      for (const [id, where] of Object.entries(def.who?.() ?? {})) if (where) stage.placeAt(id, where);
      if (def.tari) stage.placeAt('tari', def.tari);
      // Night 12: at the Far Shore landing everybody in a seat climbs out (the child on the engine box does not).
      if (night === 12 && phase === 'crossing' && name === 'landing') stage.landSeats();
    } else {
      const who = personOf(name);
      if (who && !steering()) stage.present(who);
    }
    // Somebody is still stepping down or walking off: hold the shot we have, and cut to them when they are there.
    if (name.startsWith('close:') && !def && stage.moving && !steering() && personOf(name) !== null && stage.whereIs(personOf(name) ?? '') !== 'boat') {
      const walk = goalShot(name);
      if (walk) {
        goalFor = name;
        world.setCameraCue(walk, 0);
        world.snapCamera();
      }
      reaim = now + 0.3;
      closeUntil = 0;
      aimedOk = false;
      return;
    }
    let cue = cueFor(name);
    aimedOk = false;
    if (cue && !def && name.startsWith('close:') && stage.pointOf(name.slice(6), aimed)) aimedOk = true;
    if (!cue) {
      const known = name.startsWith('close:') ? stage.knows(name.slice(6)) : false;
      if (!known && !unknownCams.includes(name)) {
        unknownCams.push(name);
        if (debug) console.info(`[cam] no shot yet for "${name}"`);
      }
      if (known) {
        // They are on their way into the picture: keep the shot we have until they are.
        reaim = now + 0.3;
        return;
      }
      // A sensible stand-in: the wide view of the pier when tied up, the helm under way.
      cue = moored() ? (stage.side === 'far' ? CAMERA_CUES.arrival : hub()) : steering() ? helm() : SEATS;
    }
    const before = world.cameraCue;
    const soft = !reduced && sp() <= 4 && !cue.fixed && !before.fixed && steering();
    world.setCameraCue(cue, soft ? 1.5 : 0);
    // Off the wheel a new shot is a cut, as in a film; under way the view swings round.
    if (!soft) world.snapCamera();
    // While the player steers, a close-up or a look across the water is a glance: the view comes back to the helm.
    const glance = name.startsWith('close:') || name === 'dauda_to_boots' || def?.glance === true;
    closeUntil = steering() && region === 'pier' && glance ? now + 7 : 0;
    if (name.startsWith('close:') || name === 'dauda_to_boots') reaim = now + 0.5;
  };

  // ------------------------------------------------------------ things the story shows

  const hillOrFar = (): string | null => (stage.side === 'old' && !steering() ? 'hill' : null);
  /** Where to look when a thing is shown and the shot in use would not show it. null or absent: stay. */
  const SHOW_SHOT: Readonly<Record<string, () => string | null>> = {
    risi_hill_open: () => 'risi_hill',
    risi_hill_shut: () => 'risi_hill',
    buses: () => (showing === 'road_out' || showing === 'road_morning' ? null : 'road_out'),
    ministry_truck: () => (region === 'gate' ? 'gate_nine' : 'road_out'),
    resort_floodlights: () => 'lobby_doors',
    resort_chained: () => 'lobby_doors',
    launches_out: () => 'launches',
    wariso_balcony: () => 'far_shore_balcony',
    torches_hill: hillOrFar,
    torches_hill_few: hillOrFar,
    hill_path_many: hillOrFar,
    boats_gathered: () => 'boats',
    boats_moored: () => 'boats',
    boats_lit: () => 'boats',
    boats_loading: () => 'boats',
    tonye_boat: () => 'boats',
    tonye_arrives: () => 'shore_back',
    roof_goats: () => 'roof',
    windows_many: () => 'up_bank',
    windows_few: () => 'up_bank',
    windows_one: () => 'up_bank',
    seat_three_wet: () => 'close:third_seat',
    cap_on_hook: () => 'close:cap_on_hook',
    old_ledger_open: () => 'shelf',
    proof_photos: () => 'shelf',
    proof_log: () => 'shelf',
    proof_report: () => 'shelf',
    proof_wariso: () => 'shelf',
    proof_old_ledger: () => 'shelf',
    recorder: () => 'shelf',
    risi_bundle: () => (steering() ? null : 'shelf'),
    fish_parcel: () => (night === 12 ? 'close:bench' : 'shelf'),
    gate_lamp_blink: () => (world.crossing.fogDepth > 0.05 ? null : 'upstream'),
    gate_lamp_blink_once: () => (world.crossing.fogDepth > 0.05 ? null : 'upstream'),
    one_boot: () => 'close:one_boot',
    boot_out: () => 'ese_to_boot',
    torches_gate_road: () => null,
    jetty_lamp: () => (steering() || showing === 'lamp' || showing === 'jetty_far' ? null : 'lamp'),
  };

  let blinkFrom = -1;
  let blinkFor = 0;
  /** `# show:<id>` / `# hide:<id>`: switches of the town. A stage prop of the same name is shown as well. */
  const SHOWS: Readonly<Record<string, (on: boolean) => void>> = {
    // The gate lamp signals: two flashes, a wait, and again; or just the once.
    gate_lamp_blink: (on) => {
      blinkFrom = on ? now : -1;
      blinkFor = 7.5;
    },
    gate_lamp_blink_once: (on) => {
      blinkFrom = on ? now : -1;
      blinkFor = 2.2;
    },
    nengi_asleep: (on) => {
      if (!on) return;
      stage.placeAt('nengi', 'gate.in.bench');
      stage.play('nengi', 'sleep');
    },
    dauda_asleep: (on) => {
      if (!on) return;
      if (stage.whereIs('dauda') !== 'boat') {
        const free = stage.seats.includes('dauda') ? stage.seats.indexOf('dauda') : stage.seats.lastIndexOf(null);
        if (free >= 0) {
          stage.setSeat(free, 'dauda');
          stage.seatAll();
        }
      }
      stage.play('dauda', 'sleep');
    },
    boats_gathered: (on) => (on ? ramp('boats', 1, 3) : cueSet('boats', { lit: 0 })),
    boats_moored: (on) => cueSet('boats', { lit: on ? 1 : 0 }),
    boats_lit: (on) => {
      if (!on) return;
      cueSet('boats', { lit: 0.12 });
      ramp('boats', 1, 4);
    },
    boats_loading: (on) => {
      cueSet('boats', { lit: on ? 1 : 0 });
      cueSet('jetty-crowd', { lit: on ? 1 : 0 });
    },
    boats_follow: (on) => cueSet('boats', { lit: on ? 1 : 0 }),
    boats_arrive: (on) => (on ? ramp('x-farboats', 1, 6) : cueSet('x-farboats', { lit: 0 })),
    tonye_boat: (on) => cueSet('x-tonye', { lit: on ? 1 : 0 }),
    tonye_follows: (on) => cueSet('x-tonye', { lit: on ? 1 : 0 }),
    tonye_arrives: (on) => cueSet('x-tonye', { lit: on ? 1 : 0 }),
    jetty_few: (on) => cueSet('jetty-crowd', { lit: on ? 0.5 : 0 }),
    school_lit: (on) => cueSet('school', { state: on ? 'open' : 'dark' }),
    clinic_lit: (on) => cueSet('clinic', { lit: on ? 1 : 0 }),
    // Night 12, alone: the lights of Kelewe go out one by one.
    light_school: (on) => (on ? cueSet('school', { state: 'lit' }) : ramp('school', 0, 1.2)),
    light_clinic: (on) => (on ? cueSet('clinic', { lit: 1 }) : ramp('clinic', 0, 1.2)),
    light_hall: (on) => (on ? cueSet('wedding-hall', { lit: 1 }) : ramp('wedding-hall', 0, 1.2)),
    light_shop: (on) => (on ? cueSet('mama-risi', { lit: 1 }) : ramp('mama-risi', 0, 1.2)),
    light_mast: (on) => (on ? cueSet('radio-station', { lit: 1 }) : ramp('radio-station', 0, 1.2)),
    jetty_lamp: (on) => {
      if (on) cueSet('old-jetty-lamp', { lit: 1 });
      else {
        // "The jetty lamp dips, steadies, dips. Then it is out."
        cueSet('old-jetty-lamp', { lit: 0.45 });
        ramp('old-jetty-lamp', 0, 1.6, 0.9);
        ramp('ticket-booth', 0, 1.6, 0.9);
      }
    },
    town_lights: (on) => {
      if (on) {
        for (const id of TOWN_ROW) {
          ramps.delete(id);
          cueTown.delete(id);
        }
        drawTown();
        return;
      }
      // "Out from the left, in a row." The school on the hill stays, if it was opened.
      let k = 0;
      for (const id of TOWN_ROW) {
        if (!tw.has(id) || (id === 'school' && town?.school)) continue;
        if (tw.get(id).lit <= 0) {
          cueTown.set(id, { lit: 0 });
          continue;
        }
        ramp(id, 0, 0.5, k * 0.28);
        k++;
      }
    },
    windows_many: (on) => {
      if (!on) return;
      ramp('homes-centre', 1, 1.2, 0.6);
      ramp('homes-west', 1, 1.6, 1.6);
      ramp('homes-east', 1, 1.6, 2.2);
    },
    windows_few: (on) => {
      if (!on) return;
      ramp('homes-centre', 0.42, 1.2, 0.6);
      ramp('homes-east', 0.3, 1.2, 1.8);
    },
    windows_one: (on) => {
      if (!on) return;
      // One window opens, and closes.
      cueSet('homes-centre', { lit: 0.34 });
      ramp('homes-centre', 0.1, 0.6, 2.4);
    },
    torches_hill: (on) => (on ? ramp('x-hill', 1, 5) : cueSet('x-hill', { lit: 0 })),
    torches_hill_few: (on) => (on ? ramp('x-hill', 0.3, 3) : cueSet('x-hill', { lit: 0 })),
    hill_path_many: (on) => (on ? ramp('x-hill', 1, 4) : cueSet('x-hill', { lit: 0 })),
    // The people the bell woke, hands on the wheel: the shutters of Gate Nine go up.
    torches_gate_road: (on) => {
      if (on) ramp('x-gateroad', 1, 4);
      else cueSet('x-gateroad', { lit: 0 });
      cueSet('gate-nine', { state: on ? 'open' : 'lit' });
    },
    buses: (on) => cueSet('x-buses', { lit: on ? 1 : 0 }),
    ministry_truck: (on) => cueSet('x-truck', { lit: on ? 1 : 0 }),
    resort_floodlights: (on) => cueSet('x-flood', { lit: on ? 1 : 0 }),
    launches_out: (on) => (on ? ramp('x-launch', 1, 4) : cueSet('x-launch', { lit: 0 })),
    // "The resort gate is chained. No car behind it. No lights."
    resort_chained: (on) => {
      if (!on) return;
      cueSet('resort-lobby', { state: 'dark' });
      for (const id of ['resort-west', 'resort-east', 'resort-pool', 'promenade']) cueSet(id, { lit: 0 });
    },
    // One man with a torch on a dark balcony.
    wariso_balcony: (on) => {
      if (!on) return;
      cueSet('resort-lobby', { state: 'candle' });
      stage.placeAt('wariso', 'balcony.rail');
    },
    risi_hill_open: (on) => cueSet('x-risi', { lit: on ? 1 : 0 }),
    risi_hill_shut: (on) => {
      if (on) cueSet('x-risi', { lit: 0 });
    },
  };
  /** Stage props that go by another name on particular nights. */
  const propName = (thing: string): string => (thing === 'fish_parcel' && night === 12 ? 'fish_parcel_bench' : thing);

  // A cut to a thing the story has just shown lasts until somebody does something else; then the scene's own shot is back.
  let showCut = '';
  let showCutAt = 0;
  const showThing = (thing: string, visible: boolean, look: boolean): void => {
    const sw = SHOWS[thing];
    sw?.(visible);
    const prop = stage.show(propName(thing), visible);
    if (!sw && !prop && !unknownShows.includes(thing)) {
      unknownShows.push(thing);
      if (debug) console.info(`[show] nothing in the picture for "${thing}"`);
    }
    if (!visible || !look) return;
    const to = SHOW_SHOT[thing]?.();
    if (!to || to === showing) return;
    // Under way the player keeps the helm unless the story has already taken the picture ashore.
    if (steering() && !moored() && region === 'pier' && !(SHOTS[to]?.glance ?? to.startsWith('close:'))) return;
    applyShot(to, false);
    showCut = to;
    showCutAt = now;
  };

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

  const placeBoat = (place: SceneState['place'], r: number, toward?: 'old' | 'far'): void => {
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
      world.teleport(p, 2.6, toward);
      world.drive.mode = 'cruise';
    }
  };
  /** Tie up at a jetty unless she already lies there. */
  const moorAt = (at: 'old' | 'far'): void => {
    if (world.crossing.mooredAt !== at) placeBoat(at === 'old' ? 'old_jetty' : 'far_shore', at === 'old' ? 0 : 100);
    world.drive.mode = 'hold';
  };
  /** Bring her in from a little way off: a real approach, not a cut to the steps. */
  const approach = (at: 'old' | 'far', metres: number): void => {
    const p = metres / CROSSING.length;
    world.teleport(at === 'far' ? 1 - p : p, 3.4, at);
  };
  /** She has just been put somewhere else: a look across the water from where she was is over. */
  const afterJump = (): void => {
    if (!steering() || region !== 'pier') return;
    if (!world.cameraCue.fixed) return;
    closeUntil = 0;
    showing = 'helm';
    world.setCameraCue(helm(), 0);
    world.snapCamera();
  };
  /**
   * Once she is clear of the bank on the way in, she keeps coming to within sight of the steps while the last lines of the
   * crossing are read: the story's marks stop a long way short of the jetty, and the docking would otherwise begin with a cut.
   */
  const runIn = (): void => {
    if (night === 12 || !steering() || world.crossing.mooredAt !== null || world.crossing.inFog || world.drive.mode !== 'cruise') return;
    const short = 280 / CROSSING.length;
    const p = world.crossing.progress;
    if (world.crossing.destination === 'far') {
      if (p > FOG_PROGRESS.exit) world.drive.target = Math.max(world.drive.target, 1 - short);
    } else if (p < FOG_PROGRESS.enter) world.drive.target = Math.min(world.drive.target, short);
  };
  /** When she came to be deep in the bank (-1: she is not). While the fares are marked she sails slowly on through it. */
  let fogSince = -1;
  let seatsAgain = 0;
  /** The epilogue's dawn: the Far Shore landing, a child on the mooring post, and the boat still somewhere in the fog. */
  const epilogueDawn = (): void => {
    stage.clearBoat();
    world.teleport(FOG_PROGRESS.exit + 0.015, 0, 'far');
    world.drive.target = world.crossing.progress;
    world.drive.mode = 'hold';
    stage.placeAt('girl', 'post');
  };
  /**
   * The epilogue is told through the child, so the story never lists her among those who wait; but she is on the jetty
   * ("She is standing at the very end of it"), and the picture needs her there.
   */
  const withChild = (people: readonly string[]): readonly string[] => (night === 13 && phase === 'jetty' && !people.includes('girl') ? [...people, 'girl'] : people);
  const timeless = (): boolean => phase === 'dawn' || phase === 'lastbeat' || phase === 'jetty' || phase === 'recap';

  /**
   * Night 12 goes back and forth across the lagoon with the story saying only where she is next
   * (`# route:5`, `# route:100`...). Those are cuts in the script: she is put there. On every other night the
   * boat sails to the story's mark.
   */
  const scriptJump = (r: number): boolean => {
    if (night !== 12) return false;
    const at = world.crossing.mooredAt;
    if ((at === 'far' && r >= 99) || (at === 'old' && r <= 1)) return true;
    const cur = progressToRoute(world.crossing.progress);
    const ahead = world.crossing.destination === 'far' ? r - cur : cur - r;
    if (at === null && ahead >= -15 && ahead <= 45) return false;
    if (at !== null && ((at === 'old' && r <= 45) || (at === 'far' && r >= 55))) return false; // a cast-off follows
    void cut(() => {
      if (r >= 99) {
        approach('far', 70);
        world.drive.mode = 'dock';
        world.drive.target = 1;
        void until(() => world.crossing.mooredAt !== null, 30).then(() => {
          if (world.drive.mode === 'dock') world.drive.mode = 'hold';
        });
      } else if (r <= 1) moorAt('old');
      else placeBoat('crossing', r, r < cur ? 'old' : 'far');
    });
    return true;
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
      shows: unknownShows,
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
      shoreDock = false;
      dawnWho = null;
      dawnDauda = false;
      cueTown.clear();
      ramps.clear();
      blinkFrom = -1;
      region = 'pier';
      for (const w of waiters.splice(0)) w.resolve();
      stage.clear();
      stage.night = night;
      stage.phase = 'none';
      stage.setPhase(phase);
      scene.seats.forEach((id, i) => (stage.seats[i] = id));
      waterSteps = scene.town.water;
      setEnv({ waterLevel: waterLevelForStep(past ? 1 : clamp(waterSteps, 1, 8)) });
      applyLight();
      drawTown();
      // Before dawn and at first light the story says which shore by the route alone.
      const late = phase === 'dawn' || phase === 'lastbeat';
      placeBoat(late ? (scene.route >= 99 ? 'far_shore' : scene.route <= 1 ? 'old_jetty' : 'crossing') : scene.place, scene.route);
      if (night === 13 && phase === 'dawn') epilogueDawn();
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
      } else if (phase === 'jetty' || phase === 'recap') stage.setWaiting(withChild(scene.waiting));
      else stage.dawnAtJetty();
      for (const thing of scene.shown) showThing(thing, true, false);
      wantSteer = false;
      world.steeringEnabled = false;
      const fallback = phase === 'crossing' || phase === 'fog' ? 'helm' : scene.place === 'far_shore' ? 'landing' : 'jetty_wide';
      applyShot(fallback, false);
      if (scene.cam && scene.cam !== 'black') applyShot(scene.cam, false);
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
      if (next !== before) {
        shoreDock = false;
        dawnWho = null;
        dawnDauda = false;
      }
      stage.setPhase(next);
      if (night === 12 && next === 'shore' && before !== 'shore' && stage.engineTaken) {
        // "Everybody Patience carried, standing on the steps": the child she carried all night is among them.
        stage.landSeats();
        stage.placeAt('nengi', 'landing');
      }
      if (night === 12 && next === 'shore' && before === 'fog') {
        // The last scene is on the Far Shore landing, and Patience is out on the lagoon: one lamp at the edge of the bank.
        // (Wherever the crossing left her. Left inside the bank, the whole picture would be drained as it is for those aboard.)
        world.teleport(FOG_PROGRESS.exit + 0.035, 0, world.crossing.destination);
        world.drive.target = world.crossing.progress;
        world.drive.mode = 'hold';
      }
      if (night === 13 && (next === 'crossing' || next === 'fog') && stage.seats.every((id) => id === null)) {
        // Opened in the middle of the last crossing: the three are in their seats.
        EPILOGUE_SEATS.forEach((id, i) => stage.setSeat(i, id));
      }
      if (next === 'jetty' || next === 'recap') {
        // A new evening: what last night's cues lit is over.
        if (before !== 'jetty' && before !== 'recap') {
          cueTown.clear();
          ramps.clear();
        }
        blinkFrom = -1;
      }
      const cutTime = next === 'jetty' || next === 'dawn' || next === 'lastbeat';
      if (cutTime && !(next === 'lastbeat' && before === 'dawn')) {
        region = 'pier';
        syncSteer();
      }
      if (next === 'dawn' || next === 'lastbeat' || before === 'dawn' || before === 'lastbeat' || next === 'jetty') {
        applyLight();
        drawTown();
      }
      if (next === 'dawn' && night === 13) epilogueDawn();
      else if (next === 'jetty' || next === 'dawn') moorAt('old');
      else if (next === 'lastbeat') {
        // First light finds her wherever the small hours left her (night 4: the Far Shore), tied up.
        if (before !== 'dawn' || world.crossing.mooredAt === null) moorAt(before === 'dawn' && stage.side === 'far' ? 'far' : 'old');
        world.drive.mode = 'hold';
      }
      if ((next === 'dawn' && night !== 13) || (next === 'lastbeat' && before !== 'dawn')) stage.dawnAtJetty();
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
      stage.setWaiting(withChild(people));
    },
    setHotspots(list) {
      const had = hotspots.length > 0;
      hotspots = list.slice();
      for (const h of list) {
        if (!stage.knows(h.id) && !unknownHotspots.includes(h.id)) {
          unknownHotspots.push(h.id);
          if (debug) console.info(`[hotspot] nowhere in the picture for "${h.id}" (the UI lists it instead)`);
        }
      }
      // The hub: the player chooses among the people who wait, so the picture shows all of them.
      if (list.length > 0 && phase === 'jetty' && night !== 1 && night !== 13 && moored() && (!had || showing !== 'hub')) applyShot('hub', false);
      // The epilogue's jetty is night 1's, seen by the child: the choice among the bench, the booth, the boat and the pilot is
      // made over the whole jetty, not over the close-up the last line left.
      if (list.length > 0 && phase === 'jetty' && night === 13 && moored() && showing.startsWith('close:')) applyShot('over_tari', false);
      // The epilogue's last wait: after a look at the boots or the road, the landing and the child on the post again.
      if (list.length > 0 && phase === 'dawn' && night === 13 && showing !== 'landing') applyShot('landing', true);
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
      const key = `${cue.who}:${cue.action}`;
      if (night === 4 && key === 'nengi:count_coins') {
        // "Wait. I didn't pay." She comes back to wherever Tari is: the bank at the gate, or the landing by the boat.
        if (region === 'gate') {
          stage.placeAt('nengi', 'gate.bank.nengi');
          stage.placeAt('tari', 'gate.bank.tari');
        } else stage.placeAt('nengi', 'landing');
      }
      if (showCut !== '' && showing === showCut && now - showCutAt > 0.4 && shot !== '' && shot !== 'black' && shot !== showCut) {
        showCut = '';
        applyShot(shot, false);
      }
      if (night === 12 && cue.action === 'board' && cue.who !== 'tari' && hasModel(cue.who) && !stage.seats.includes(cue.who)) {
        // Night 12 carries load after load and keeps no seat list: whoever comes aboard takes the next free seat.
        const free = stage.seats.indexOf(null);
        if (free >= 0) stage.setSeat(free, cue.who);
      }
      if (night === 12 && (key === 'nengi:let_go' || key === 'ese:lift_nengi' || key === 'ese:hold_nengi')) {
        // The last landing: the child is put ashore, and stays there when Patience turns back.
        stage.placeAt('nengi', 'landing');
      }
      if (night === 13 && cue.action === 'board' && EPILOGUE_SEATS.includes(cue.who) && !stage.seats.includes(cue.who)) {
        // The epilogue keeps no seat list of its own: the same three seats as the first night.
        stage.setSeat(EPILOGUE_SEATS.indexOf(cue.who), cue.who);
      }
      stage.act(cue.who, cue.action);
      if (showing.startsWith('close:')) reaim = now + 0.35;
      // Somebody takes the engine box while the picture is of the seats: the view that has the box in it.
      if (cue.action === 'sit_engine_box' && (showing === 'seats' || showing === 'third_seat')) seatsAgain = now + 0.5;
    },
    look(cue: LookCue) {
      if (cue.who !== 'tari') {
        stage.look(cue.who, cue.target);
        // The epilogue is seen through the child's eyes: her look at her own boots is the picture's too.
        if (night === 13 && phase === 'dawn' && cue.who === 'girl' && cue.target === 'girl.boots') {
          applyShot('close:girl.boots', false);
          showCut = showing;
          showCutAt = now;
        }
        return;
      }
      // The player's own eye: the pilot's head turns, and so does the picture, unless a shot already shows it.
      stage.noteTarget(cue.target);
      void stage.people.load('tari').then((p) => p?.lookAt(cue.target, 6));
      if (steering() || region !== 'pier') return;
      const head = cue.target.split('.')[0] ?? '';
      if (shot === `close:${cue.target}` || shot === `close:${head}`) {
        if (cue.target.includes('.')) {
          applyShot(`close:${cue.target}`, false);
          showCut = showing;
          showCutAt = now;
        }
        return;
      }
      // A place of its own (the shop up the bank, the clinic window) is the story's to cut to with `# cam:`.
      if (head in ANCHORS && !stage.people.get(head)) return;
      if (hasModel(head)) stage.present(head);
      if (stage.pointOf(cue.target, v) || hasModel(head)) {
        applyShot(`close:${cue.target}`, false);
        if (cue.target.includes('.')) {
          showCut = showing;
          showCutAt = now;
        }
      }
    },
    cam(name) {
      applyShot(name, true);
    },
    show(thing, visible) {
      showThing(thing, visible, true);
    },

    // ---------------------------------------------------------- the boat
    setRoute(progress, isCut) {
      const r = progress;
      if (isCut || timeless()) {
        // A time cut, or the small hours: the story says which shore, and she is there.
        route = r;
        world.drive.target = routeToProgress(r);
        if (night === 13 && phase === 'dawn' && r > 50) {
          // "Patience comes out of the fog": she sails in to the landing while they look at each other.
          world.teleport(Math.max(FOG_PROGRESS.exit + 0.01, routeToProgress(Math.min(r, 92))), 3.4, 'far');
          world.drive.target = 1;
          world.drive.mode = 'dock';
          void until(() => world.crossing.mooredAt !== null, 90).then(() => {
            if (world.drive.mode === 'dock') world.drive.mode = 'hold';
          });
          return;
        }
        if (r <= 1) moorAt('old');
        else if (r >= 99) moorAt('far');
        else placeBoat('crossing', r);
        if (phase === 'dawn' || phase === 'lastbeat') stage.dawnAtJetty();
        return;
      }
      route = r;
      // Night 12's last scene is on the landing, without the boat: she stays out in the fog unless Tari docks there (alone).
      if (night === 12 && phase === 'shore' && !shoreDock && world.crossing.mooredAt === null) return;
      if (scriptJump(r)) {
        world.drive.target = routeToProgress(r);
        return;
      }
      world.drive.target = routeToProgress(r);
      runIn();
    },
    async castOff() {
      // Before dawn the story only says where she is next; there is no leaving to watch.
      if (timeless()) return;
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
      if (timeless()) return;
      if (phase === 'shore') shoreDock = true;
      const outbound = world.crossing.destination === 'far';
      const jetty = outbound ? FAR_JETTY : OLD_JETTY;
      if (world.crossing.mooredAt !== null) return;
      // Too far off to watch her come in: pick her up as she rounds in toward the steps.
      if (distTo(jetty) > 330) {
        await cut(() => approach(outbound ? 'far' : 'old', 270));
        afterJump();
      }
      world.drive.mode = 'dock';
      await until(() => world.crossing.mooredAt !== null, 34);
      world.drive.mode = 'hold';
      if (world.crossing.mooredAt === null) world.moor(outbound ? 'far' : 'old');
    },
    async enterFog() {
      if (world.drive.mode !== 'cruise') world.drive.mode = 'cruise';
      const outbound = world.crossing.destination === 'far';
      const edge = outbound ? FOG_PROGRESS.enter : FOG_PROGRESS.exit;
      // Properly inside: the marking happens deep in the bank, where the colour has drained and the radio is dead.
      const deep = FOG_PROGRESS.enter + (FOG_PROGRESS.exit - FOG_PROGRESS.enter) * (outbound ? 0.42 : 0.58);
      world.drive.target = outbound ? Math.max(world.drive.target, deep) : Math.min(world.drive.target, deep);
      if (!world.crossing.inFog) {
        // She sails into the bank. A boat that is behind the story (a quick reader) is put inside it, behind a dip to black:
        // the lines of the fog are never read under a clear sky.
        const gap = Math.abs(world.crossing.progress - edge) * CROSSING.length;
        if (gap > 70) {
          const inside = edge + (deep - edge) * 0.45;
          const jump = (): void => {
            world.teleport(inside, 4, outbound ? 'far' : 'old');
            afterJump();
          };
          // A tap can end the wait for this action at once: the boat must be in the bank now, not after the dip.
          if (gap > 240 && !reduced && sp() <= 4) {
            cutting++;
            showCurtain();
            jump();
            void sleep(260).then(() => {
              cutting--;
              showCurtain();
            });
          } else await cut(jump);
        }
      }
      await until(() => world.crossing.inFog, 14);
      await until(() => world.crossing.fogDepth > 0.8, 12);
      fogSince = now;
    },
    async leaveFog() {
      if (world.drive.mode !== 'cruise') world.drive.mode = 'cruise';
      const outbound = world.crossing.destination === 'far';
      const edge = outbound ? FOG_PROGRESS.exit : FOG_PROGRESS.enter;
      world.drive.target = outbound ? Math.max(world.drive.target, edge + 0.03) : Math.min(world.drive.target, edge - 0.03);
      if (world.crossing.inFog) {
        const gap = Math.abs(world.crossing.progress - edge) * CROSSING.length;
        const room = 220 / CROSSING.length;
        if (gap > 330) {
          await cut(() => world.teleport(edge + (outbound ? -room : room), 4, outbound ? 'far' : 'old'));
          afterJump();
        }
      }
      await until(() => !world.crossing.inFog, 14);
      fogSince = -1;
      runIn();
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
      wantSteer = enabled;
      syncSteer();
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
      // Lights on their way up or down.
      for (const [id, r] of ramps) {
        r.t += dt;
        const k = clamp((r.t - r.delay) / Math.max(0.01, r.dur), 0, 1);
        if (r.t >= r.delay) townSet(id, { lit: r.from + (r.to - r.from) * smooth(k) });
        if (k >= 1) ramps.delete(id);
      }
      // The gate lamp's signal.
      if (blinkFrom >= 0) {
        const t = now - blinkFrom;
        if (t > blinkFor) {
          blinkFrom = -1;
          townSet('gate-lamp', { lit: 1 });
        } else townSet('gate-lamp', { lit: gateSignalAt(t % 2.6) });
      }
      easeWeather();
      if (fogSince >= 0) {
        // Deep in the bank she goes on at a walk toward its far side (never nearer than 300 m to the edge, where it thins),
        // so that leaving it is sailed and not a cut.
        const c = world.crossing;
        if (phase !== 'fog' || night === 12 || night === 13 || !c.inFog || world.drive.mode !== 'cruise') fogSince = -1;
        else {
          const out = c.destination === 'far';
          const stop = (out ? FOG_PROGRESS.exit : FOG_PROGRESS.enter) + ((out ? -300 : 300) / CROSSING.length);
          const step = (3.2 * dt) / CROSSING.length;
          if (out && world.drive.target < stop) world.drive.target = Math.min(stop, world.drive.target + step);
          else if (!out && world.drive.target > stop) world.drive.target = Math.max(stop, world.drive.target - step);
        }
      }
      if (seatsAgain > 0 && now > seatsAgain) {
        seatsAgain = stage.engineTaken || now > seatsAgain + 4 ? 0 : seatsAgain;
        if (seatsAgain === 0 && stage.engineTaken && (showing === 'seats' || showing === 'third_seat')) applyShot(showing, false);
      }
      if (closeUntil > 0 && now > closeUntil && steering()) {
        closeUntil = 0;
        showing = 'helm';
        world.setCameraCue(helm(), reduced ? 0 : 1.8);
      }
      if (reaim > 0 && now > reaim) {
        reaim = now + 0.4;
        const pair = showing === 'dauda_to_boots';
        const close = (showing.startsWith('close:') && !shotFor(showing)) || pair;
        if (!close || (closeUntil === 0 && steering() && region === 'pier')) reaim = 0;
        else if (stage.moving && goalFor !== showing && !steering() && stage.whereIs(personOf(showing) ?? '') !== 'boat') {
          // The one in the picture has got up and gone: be where they are going.
          const walk = goalShot(showing);
          if (walk) {
            goalFor = showing;
            aimedOk = false;
            world.setCameraCue(walk, 0);
            world.snapCamera();
          }
        } else if (!stage.moving || stage.whereIs(personOf(showing) ?? '') === 'boat') {
          goalFor = '';
          // Aim once they are there, and again if they have moved since.
          const there = pair ? stage.pointOf('nengi.boots', v) || stage.pointOf('girl.boots', v) : stage.pointOf(showing.slice(6), v);
          const at = there ? v.clone() : null;
          const cue = there && !(steering() && closeUntil === 0) ? cueFor(showing) : null;
          // They have moved, or turned round (the camera would be looking at a back).
          const was = world.cameraCue;
          const turned = cue !== null && cue.world === true && was.world === true && Math.hypot(cue.offset[0] - was.offset[0], cue.offset[2] - was.offset[2]) > 0.9;
          const moved = at !== null && (!aimedOk || aimed.distanceTo(at) > 0.28 || turned);
          if (moved) {
            if (cue && at) {
              aimed.copy(at);
              aimedOk = true;
              world.setCameraCue(cue, 0);
              world.snapCamera();
            }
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
      cueTown.clear();
      ramps.clear();
      blinkFrom = -1;
      region = 'pier';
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
      showing = '';
      wantSteer = false;
      world.steeringEnabled = false;
      world.setCameraCue(CAMERA_CUES.jetty, 0);
    },
    speak(id, radio = false) {
      // A look at a thing (the boots, the parcel) ends when somebody speaks: the scene's own shot is back.
      if (id && !radio && showCut !== '' && showing === showCut && now - showCutAt > 0.4 && shot !== '' && shot !== 'black' && shot !== showCut) {
        showCut = '';
        applyShot(shot, false);
      }
      stage.speak(id, radio);
      if (id && !radio) noteSubject(id);
      if (id && !radio && steering() && region === 'pier' && shot === `close:${id}`) {
        // Under way a close-up is a glance that goes back to the helm. If its subject then speaks, the glance is theirs again
        // for the length of the line (a phone's helm view is too far off to show who is talking).
        if (showing === shot && closeUntil > 0) closeUntil = Math.max(closeUntil, now + 7);
        else if (showing === 'helm' && stage.whereIs(id) === 'boat') applyShot(shot, false);
      }
      if (id && !radio && ashore12() && id !== 'tari' && !showing.startsWith('close:') && showing !== 'steps' && showing !== 'landing') {
        // Night 12, the people on the landing: a line said over a look across the water is a cut to whoever says it.
        applyShot(`close:${id}`, false);
      }
      // Somebody speaks in a close-up of somebody else who has just moved: the picture catches up.
      if (id && showing.startsWith('close:')) reaim = now + 0.3;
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
