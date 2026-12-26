/**
 * A world with no picture: headless, deterministic, and it writes down every
 * call. The whole game runs against it in tests and on the UI dev page.
 */
import type { ActCue, LookCue, Phase } from '../story';
import type { Hotspot, ObjectRenderer, RideReading, SceneState, Scheduler, ScreenPoint, TownView, WorldPort } from './ports';

/** Where the mock puts things on screen, as shares of the window (x, y). */
const SPOTS: Readonly<Record<string, readonly [number, number]>> = {
  dauda: [0.2, 0.42],
  risi: [0.44, 0.5],
  girl: [0.74, 0.4],
  bell: [0.88, 0.2],
  ebi: [0.3, 0.52],
  zainab: [0.56, 0.4],
  felix: [0.64, 0.52],
  tonye: [0.36, 0.38],
};

export interface MockWorldOptions {
  /** How long cast off, dock and the fog take, in ms. 0 = at once. */
  actionMs?: number;
  scheduler?: Scheduler;
  /** The size of the window, for hotspot positions. */
  viewport?: () => { width: number; height: number };
}

export class MockWorld implements WorldPort {
  /** Every call, in order: "act girl palm_on_wood". */
  readonly calls: string[] = [];
  /** Set this to make the ride rough: 0..1. */
  smoothness = 1;
  fogDepth = 0;
  scene: SceneState | null = null;
  hotspots: Hotspot[] = [];
  paused = false;
  steering = false;
  autopilot = false;
  reducedMotion = false;
  slow = false;
  route = 0;
  /** A data URL to hand back as the thumbnail, or null. */
  thumbnail: string | null = null;
  private readonly picks = new Set<(id: string) => void>();
  private readonly bumps = new Set<(severity: number) => void>();
  private readonly o: MockWorldOptions;

  constructor(options: MockWorldOptions = {}) {
    this.o = options;
  }

  private log(text: string): void {
    this.calls.push(text);
    if (this.calls.length > 4000) this.calls.splice(0, 1000);
  }

  private later(name: string): Promise<void> {
    this.log(name);
    const ms = this.o.actionMs ?? 0;
    const s = this.o.scheduler;
    if (ms <= 0 || !s) return Promise.resolve();
    return new Promise((resolve) => void s.setTimeout(resolve, ms));
  }

  /** Test helper: as if the player tapped a hotspot in the picture. */
  pick(id: string): void {
    for (const fn of [...this.picks]) fn(id);
  }
  /** Test helper: the hull touches something. */
  bump(severity: number): void {
    for (const fn of [...this.bumps]) fn(severity);
  }

  restoreScene(scene: SceneState): void {
    this.scene = scene;
    this.route = scene.route;
    this.fogDepth = scene.place === 'fog' ? 1 : 0;
    this.log(`restoreScene night=${scene.night} phase=${scene.phase} route=${scene.route} place=${scene.place} seats=${scene.seats.map((s) => s ?? '-').join(',')}`);
  }
  setWeather(weather: string): void {
    this.log(`setWeather ${weather}`);
  }
  setWaterLevel(steps: number): void {
    this.log(`setWaterLevel ${steps}`);
  }
  setTown(town: TownView): void {
    this.log(`setTown ${JSON.stringify(town)}`);
  }
  setPhase(phase: Phase): void {
    this.log(`setPhase ${phase}`);
  }
  setClock(clock: string): void {
    this.log(`setClock ${clock}`);
  }
  setWaiting(people: readonly string[]): void {
    this.log(`setWaiting ${people.join(',')}`);
  }
  setHotspots(hotspots: readonly Hotspot[]): void {
    this.hotspots = hotspots.slice();
    this.log(`setHotspots ${hotspots.map((h) => h.id).join(',')}`);
  }
  hotspotScreenPosition(id: string): ScreenPoint | null {
    const spot = SPOTS[id];
    if (!spot) return null;
    const v = this.o.viewport?.() ?? { width: 1280, height: 720 };
    return { x: spot[0] * v.width, y: spot[1] * v.height, visible: true };
  }
  onHotspotPick(listener: (id: string) => void): () => void {
    this.picks.add(listener);
    return () => void this.picks.delete(listener);
  }
  setSeat(index: number, person: string | null): void {
    this.log(`setSeat ${index} ${person ?? '-'}`);
  }
  act(cue: ActCue): void {
    this.log(`act ${cue.who} ${cue.action}`);
  }
  look(cue: LookCue): void {
    this.log(`look ${cue.who} ${cue.target}`);
  }
  cam(shot: string): void {
    this.log(`cam ${shot}`);
  }
  show(thing: string, visible: boolean): void {
    this.log(`${visible ? 'show' : 'hide'} ${thing}`);
  }
  setRoute(progress: number, cut: boolean): void {
    this.route = progress;
    this.log(`setRoute ${progress}${cut ? ' cut' : ''}`);
  }
  castOff(): Promise<void> {
    return this.later('castOff');
  }
  dock(): Promise<void> {
    return this.later('dock');
  }
  enterFog(): Promise<void> {
    this.fogDepth = 1;
    return this.later('enterFog');
  }
  leaveFog(): Promise<void> {
    this.fogDepth = 0;
    return this.later('leaveFog');
  }
  ringBell(): void {
    this.log('ringBell');
  }
  setSlow(slow: boolean): void {
    this.slow = slow;
    this.log(`setSlow ${slow}`);
  }
  ride(): RideReading {
    return { smoothness: this.smoothness, fogDepth: this.fogDepth };
  }
  onBump(listener: (severity: number) => void): () => void {
    this.bumps.add(listener);
    return () => void this.bumps.delete(listener);
  }
  setAutopilot(on: boolean): void {
    if (this.autopilot !== on) this.log(`setAutopilot ${on}`);
    this.autopilot = on;
  }
  setReducedMotion(on: boolean): void {
    if (this.reducedMotion !== on) this.log(`setReducedMotion ${on}`);
    this.reducedMotion = on;
  }
  setPaused(paused: boolean): void {
    if (this.paused !== paused) this.log(`setPaused ${paused}`);
    this.paused = paused;
  }
  setSteeringEnabled(enabled: boolean): void {
    if (this.steering !== enabled) this.log(`setSteeringEnabled ${enabled}`);
    this.steering = enabled;
  }
  captureThumbnail(): string | null {
    return this.thumbnail;
  }
  objectRenderer(_itemId: string): ObjectRenderer | null {
    return null;
  }
}
