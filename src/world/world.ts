/**
 * Puts the crossing together: sky, water, mist, rain, the town and its lamps,
 * the floating things, the ferry and her wake, the camera, and the rules of
 * the crossing. One `update` per frame; `setScene` jumps to a named set-up.
 *
 * This is the surface the rest of the game talks to. Phase 3 needs:
 *   world.events          bump / fogEnter / fogExit / depart / arrive / bell
 *   world.crossing        progress, clock, clockText, fogDepth, mooredAt, ride (smoothness)
 *   world.town            set(id, { lit, state }) to switch buildings
 *   world.boat            anchor('seat_1').add(person), adopt(person), setRadio, setCanopy
 *   world.setCameraCue    'chase' | 'talk' | ... or a custom framing
 *   world.setStoryMode    the ferry steers itself
 *   world.setReducedMotion
 */
import { Mesh, PerspectiveCamera, Scene, type BufferGeometry, type Object3D, type ShaderMaterial } from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Quality } from '../engine/quality';
import { BOAT, createBoat, type Boat, type BoatInput } from './boat';
import { createChaseCamera, type CameraCue, type ChaseCamera } from './camera';
import { Crossing, type JettyName } from './crossing';
import { StoryDrive } from './drive';
import { env, envUniforms, resetEnv, setEnv, syncEnvDynamics } from './env';
import type { Emitter, WorldEvents } from './events';
import { createMist, type Mist } from './fog';
import { FAR_JETTY, OLD_JETTY } from './layout';
import { createLights, type Lights } from './lights';
import { createLitMaterial, groupUniforms } from './lit';
import { createNoiseTexture } from './noise';
import { CROSSING } from './path';
import { buildPlaces, PlacesTown } from './places';
import { createProps, type Props } from './props';
import { createRain, type Rain } from './rain';
import { CAMERA_CUES, DEFAULT_SCENE, SCENES, type CameraCueName, type SceneDef, type SceneName } from './scenes';
import { createSky } from './sky';
import type { TownState } from './town';
import { buildTown } from './townMesh';
import { createWake, type Wake } from './wake';
import { createWater } from './water';
import { gustAt, lightningAt, setMotionCalm } from './weather';

/** What the world needs from the player's controls each frame. */
export interface WorldInput extends BoatInput {
  readonly lookYaw?: number;
  readonly lookPitch?: number;
  readonly looking?: boolean;
  consumeBell?(): boolean;
}

export interface World {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly boat: Boat;
  readonly town: TownState;
  readonly crossing: Crossing;
  readonly events: Emitter<WorldEvents>;
  /** The lit material of the town and everything else made in code, for small things added later (story props). */
  readonly sceneryMaterial: ShaderMaterial;
  readonly sceneName: SceneName;
  /** Resolves when the ferry model is in place. */
  readonly loaded: Promise<void>;
  /** Height of the drawing buffer in real pixels; the main loop keeps it up to date. */
  viewportHeight: number;
  readonly storyMode: boolean;
  readonly reducedMotion: boolean;
  /** 0 = everything the tier allows, 1 = fewer reflections, 2 = also no mist sheets. */
  readonly degrade: number;
  /** The framing in use (or being moved to). */
  readonly cameraCue: CameraCue;
  /** Advance by dt seconds (0 while time is frozen) and pose everything for `time`. */
  update(dt: number, time: number, input: WorldInput): void;
  setScene(name: SceneName): void;
  /** The ferry steers itself along the safe line. */
  setStoryMode(on: boolean): void;
  /** Calmer camera and rocking. */
  setReducedMotion(on: boolean): void;
  /** The next frame's camera is exactly where its cue says (a cut), with no easing from where it was. */
  snapCamera(): void;
  /** Reframe: a named cue or a custom one, over `seconds` (0 = cut). */
  setCameraCue(cue: CameraCueName | CameraCue, seconds?: number): void;
  /** Put the ferry on the safe line at a share of the crossing (0..1), under way. `toward` 'old' faces her home. */
  teleport(progress: number, speed?: number, toward?: JettyName): void;
  /** The story's hand on the engine (src/world/drive.ts). `drive.mode = 'off'` gives the engine back to the player. */
  readonly drive: StoryDrive;
  /** While false the wheel ignores the player (jetty, menus). Only matters while the story drive is on. */
  steeringEnabled: boolean;
  /** Called every frame after the hull has settled and before the camera moves: people, props. Returns a function that removes it. */
  addUpdater(fn: (dt: number, time: number) => void): () => void;
  /** The last frame's world time. */
  readonly time: number;
  /** Put the ferry alongside a jetty, stopped. */
  moor(at: JettyName): void;
  ringBell(): void;
  /** Give up detail in the agreed order (after resolution): reflections, then mist. */
  setDegrade(level: number): void;
  /** Resolves when nothing is still loading (the model, a test passenger). */
  whenIdle(): Promise<void>;
  dispose(): void;
}

export function createWorld(quality: Quality, baseUrl: string): World {
  const scene = new Scene();
  const camera = new PerspectiveCamera(44, 1, 0.4, 14000);
  const rig: ChaseCamera = createChaseCamera(camera);

  const noise = createNoiseTexture();
  (noise.userData as { shared?: boolean }).shared = true;
  envUniforms.uNoise.value = noise;

  const town: TownState = new PlacesTown();
  const crossing = new Crossing();

  const sky = createSky(quality);
  const water = createWater(quality.waterRings, quality.waterSpokes, 9000, quality);
  const mist: Mist = createMist(quality.mistSheets);
  const rain: Rain = createRain(quality.rainStreaks);
  const wake: Wake = createWake();
  const boat = createBoat(baseUrl);

  const sceneryMaterial: ShaderMaterial = createLitMaterial({ doubleSided: true, name: 'scenery' });
  const built = buildTown(town, quality);
  const townMesh: Mesh<BufferGeometry, ShaderMaterial> = new Mesh(built.geometry, sceneryMaterial);
  townMesh.name = 'kelewe';
  townMesh.frustumCulled = false;
  const props: Props = createProps(sceneryMaterial, town);
  // The places the story steps ashore at (src/world/places.ts): one more mesh of the same material.
  const places = buildPlaces(town);
  const placesMesh: Mesh<BufferGeometry, ShaderMaterial> = new Mesh(places.geometry, sceneryMaterial);
  placesMesh.name = 'places';
  placesMesh.frustumCulled = false;
  const lights: Lights = createLights([...built.lights, ...props.lights, ...places.lights]);

  scene.add(sky.mesh, water.mesh, townMesh, placesMesh, props.mesh, boat.group, wake.mesh, mist.mesh, lights.mesh, rain.mesh);

  // Building switches drive the shader arrays.
  const applyTown = (): void => {
    town.ids.forEach((id, i) => {
      const s = town.get(id);
      groupUniforms.uGroupLit.value[i] = s.lit;
      groupUniforms.uGroupChar.value[i] = s.state === 'burned' ? 1 : 0;
    });
  };
  applyTown();
  const offTown = town.onChange(applyTown);

  let sceneName: SceneName = DEFAULT_SCENE;
  let storyMode = false;
  let reducedMotion = false;
  let degrade = 0;
  let needPrefill = true;
  let lastTime = 0;
  let disposed = false;
  let wakeTime = 0;
  let passenger: Object3D | null = null;
  let passengerWanted = false;
  const drive = new StoryDrive();
  const updaters = new Set<(dt: number, time: number) => void>();
  const pending = new Set<Promise<unknown>>();
  const track = <T>(p: Promise<T>): Promise<T> => {
    pending.add(p);
    void p.finally(() => pending.delete(p)).catch(() => {});
    return p;
  };
  const loaded = track(boat.loaded);

  const heaveOf = (): number => boat.group.position.y - env.waterLevel;

  /** The test passenger: checks that people sit, scale and light correctly. Phase 3 replaces this. */
  const seatPassenger = (want: boolean): void => {
    passengerWanted = want;
    if (!want) {
      if (passenger) passenger.visible = false;
      return;
    }
    if (passenger) {
      passenger.visible = true;
      return;
    }
    const draco = new DRACOLoader();
    draco.setDecoderPath(`${baseUrl}draco/`);
    const loader = new GLTFLoader().setDRACOLoader(draco);
    void track(
      Promise.all([loader.loadAsync(`${baseUrl}models/people/risi.glb`), boat.loaded])
        .then(([gltf]) => {
          if (disposed) return;
          passenger = gltf.scene;
          boat.adopt(passenger);
          passenger.visible = passengerWanted;
          boat.anchor('seat_1').add(passenger);
        })
        .catch((err: unknown) => console.warn('Test passenger could not be loaded.', err))
        .finally(() => draco.dispose()),
    );
  };

  const placeBoat = (p: SceneDef['boat']): void => {
    boat.place({ ...p, throttle: p.speed / BOAT.maxSpeed });
    crossing.sync(boat.state);
    crossing.resetRide();
    rig.snap();
    needPrefill = true;
  };

  const world: World = {
    scene,
    camera,
    boat,
    town,
    crossing,
    events: crossing.events,
    sceneryMaterial,
    loaded,
    viewportHeight: 900,
    get sceneName() {
      return sceneName;
    },
    get storyMode() {
      return storyMode;
    },
    get reducedMotion() {
      return reducedMotion;
    },
    get degrade() {
      return degrade;
    },
    get cameraCue() {
      return rig.cue;
    },
    drive,
    steeringEnabled: true,
    get time() {
      return lastTime;
    },
    addUpdater(fn) {
      updaters.add(fn);
      return () => void updaters.delete(fn);
    },

    update(dt, time, input) {
      lastTime = time;
      if (dt > 0) {
        if (drive.mode !== 'off') {
          boat.step(
            dt,
            drive.input(boat.state, input, {
              path: crossing.path,
              outbound: crossing.destination === 'far',
              steering: world.steeringEnabled,
              autopilot: storyMode,
              fogDepth: crossing.fogDepth,
            }),
          );
          // A long way behind the story: carried along as well (drive.ts `surge`).
          if (drive.surge > 0 && crossing.mooredAt === null) {
            boat.state.x += Math.sin(boat.state.heading) * drive.surge * dt;
            boat.state.z += Math.cos(boat.state.heading) * drive.surge * dt;
          }
        } else if (storyMode) {
          const auto = crossing.pilot(boat.state);
          // The player may still nudge the wheel; hands off, the pilot has it.
          const steer = Math.abs(input.steer) > 0.05 ? input.steer : auto.steer;
          boat.step(dt, { steer, power: 0, throttleTarget: auto.throttleTarget });
        } else {
          boat.step(dt, input);
        }
        // Wind leans on the hull in a blow: a little drift to correct for.
        if (env.wind > 0.5 && crossing.mooredAt === null) {
          const push = (env.wind - 0.5) * gustAt(time) * 0.5;
          boat.state.vx += push * dt * 0.8;
          boat.state.vz += push * dt * 0.25;
        }
      }
      crossing.storyMode = storyMode;
      crossing.update(dt, boat, time);

      const flash = lightningAt(env.weather, time);
      syncEnvDynamics(flash.value, flash.dir);

      if (input.consumeBell?.()) world.ringBell();

      boat.settle(time, dt);
      for (const fn of updaters) fn(dt, time);
      props.update(time);
      // Time jumped (a tool froze or moved the clock): the old trail means nothing now.
      if (Math.abs(time - wakeTime) > 1.5) needPrefill = true;
      wakeTime = time;
      if (needPrefill) {
        wake.prefill(boat.state, boat.turnRate, time);
        needPrefill = false;
      } else {
        wake.update(boat.state, time);
      }

      rig.update(
        dt,
        { x: boat.state.x, z: boat.state.z, heading: boat.state.heading, waterLevel: env.waterLevel, heave: heaveOf() },
        { yaw: input.lookYaw ?? 0, pitch: input.lookPitch ?? 0, active: input.looking ?? false },
        time,
      );

      water.follow(camera.position);
      const s = boat.state;
      water.setHull(
        s.x + Math.sin(s.heading) * BOAT.hullCentre,
        s.z + Math.cos(s.heading) * BOAT.hullCentre,
        s.heading,
        BOAT.hullHalfLength,
        BOAT.hullHalfBeam,
        Math.min(1, Math.abs(s.speed) / BOAT.maxSpeed),
      );
      const reflections = degrade >= 1 ? Math.ceil(quality.reflections / 2) : quality.reflections;
      lights.update(camera, time, world.viewportHeight, reflections);
      rain.update(env.rain, gustAt(time));
      mist.setStrength(degrade >= 2 ? 0 : 1);
    },

    setScene(name) {
      const def: SceneDef = SCENES[name];
      sceneName = name;
      resetEnv();
      setEnv(def.env);
      town.reset();
      for (const [id, patch] of Object.entries(def.town ?? {})) town.set(id, patch);
      boat.setCanopy(def.canopy ?? 'furled');
      seatPassenger(def.passenger === true);
      placeBoat(def.boat);
      rig.setCue(def.camera, 0);
    },

    setStoryMode(on) {
      storyMode = on;
    },
    setReducedMotion(on) {
      reducedMotion = on;
      boat.setReducedMotion(on);
      rig.setReducedMotion(on);
      setMotionCalm(on);
    },
    snapCamera() {
      rig.snap();
    },
    setCameraCue(cue, seconds = 1.6) {
      rig.setCue(typeof cue === 'string' ? CAMERA_CUES[cue] : cue, seconds);
    },
    teleport(progress, speed = BOAT.maxSpeed * 0.85, toward = 'far') {
      const d = Math.max(0, Math.min(1, progress)) * CROSSING.length;
      const p = CROSSING.pointAt(d);
      placeBoat({ x: p.x, z: p.z, heading: CROSSING.headingAt(d) + (toward === 'old' ? Math.PI : 0), speed });
      crossing.destination = toward;
    },
    moor(at) {
      const m = at === 'old' ? OLD_JETTY : FAR_JETTY;
      placeBoat({ x: m.x, z: m.z, heading: m.heading, speed: 0 });
    },
    ringBell() {
      boat.ring(lastTime);
      crossing.events.emit('bell', { x: boat.state.x, z: boat.state.z });
    },
    setDegrade(level) {
      degrade = Math.max(0, Math.min(2, Math.round(level)));
    },
    async whenIdle() {
      while (pending.size > 0) await Promise.allSettled([...pending]);
    },

    dispose() {
      disposed = true;
      offTown();
      updaters.clear();
      crossing.events.clear();
      boat.dispose();
      sky.dispose();
      water.dispose();
      mist.dispose();
      rain.dispose();
      wake.dispose();
      props.dispose();
      lights.dispose();
      built.geometry.dispose();
      places.geometry.dispose();
      sceneryMaterial.dispose();
      noise.dispose();
      envUniforms.uNoise.value = null;
      scene.clear();
    },
  };

  // A knock shudders the camera too.
  crossing.events.on('bump', (b) => rig.shake(0.25 + b.severity));
  return world;
}
