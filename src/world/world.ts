/**
 * Puts the phase 1 world together: sky, water, fog and lights, the boat and a
 * chase camera. One `update` per frame; `setScene` jumps to a named set-up.
 */
import { PerspectiveCamera, Scene, Vector3 } from 'three';
import type { Quality } from '../engine/quality';
import { BOAT, createBoat, type Boat, type BoatInput } from './boat';
import { envUniforms, resetEnv, setEnv } from './env';
import { createAtmosphere } from './fog';
import { CHASE_LOOK, CHASE_OFFSET, DEFAULT_SCENE, SCENES, type SceneDef, type SceneName } from './scenes';
import { createSky } from './sky';
import { createWater } from './water';

export interface World {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly boat: Boat;
  readonly sceneName: SceneName;
  /** Advance by dt seconds (0 while time is frozen) and pose everything for `time`. */
  update(dt: number, time: number, input: BoatInput): void;
  setScene(name: SceneName): void;
  dispose(): void;
}

const ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);

export function createWorld(quality: Quality): World {
  const scene = new Scene();
  const camera = new PerspectiveCamera(46, 1, 0.3, 1500);
  const sky = createSky();
  const water = createWater(quality.waterSegments);
  const atmosphere = createAtmosphere(scene);
  const boat = createBoat();
  scene.add(sky.mesh, water.mesh, boat.group);

  let sceneName: SceneName = DEFAULT_SCENE;
  let offset: readonly [number, number, number] = CHASE_OFFSET;
  let look: readonly [number, number, number] = CHASE_LOOK;
  let snap = true;
  /** The camera follows a lazier copy of the heading so turns are felt, not cancelled out. */
  let camHeading = 0;
  const camPos = new Vector3();
  const camLook = new Vector3();
  const wantPos = new Vector3();
  const wantLook = new Vector3();

  /** `pull` > 1 moves the point further from the boat (used to step back on tall screens). */
  const boatFrame = (
    rel: readonly [number, number, number],
    heading: number,
    out: Vector3,
    pull = 1,
  ): Vector3 => {
    const s = Math.sin(heading);
    const c = Math.cos(heading);
    // Port is (cos h, -sin h), the bow is (sin h, cos h).
    return out.set(
      boat.state.x + (rel[0] * c + rel[2] * s) * pull,
      envUniforms.uWaterLevel.value + rel[1],
      boat.state.z + (-rel[0] * s + rel[2] * c) * pull,
    );
  };

  return {
    scene,
    camera,
    boat,
    get sceneName() {
      return sceneName;
    },

    update(dt, time, input) {
      if (dt > 0) boat.step(dt, input);
      boat.settle(time, snap || dt === 0 ? 1 : ease(4, dt));

      if (snap || dt === 0) camHeading = boat.state.heading;
      else camHeading += (boat.state.heading - camHeading) * ease(1.1, dt);
      // A tall phone screen sees less to each side, so the camera steps back.
      boatFrame(offset, camHeading, wantPos, camera.aspect < 1 ? 1.45 : 1);
      boatFrame(look, camHeading, wantLook);
      if (snap || dt === 0) {
        camPos.copy(wantPos);
        camLook.copy(wantLook);
      } else {
        camPos.lerp(wantPos, ease(2.2, dt));
        camLook.lerp(wantLook, ease(3.5, dt));
      }
      snap = false;
      camera.position.copy(camPos);
      camera.lookAt(camLook);
      water.follow(camera.position);
    },

    setScene(name) {
      const def: SceneDef = SCENES[name];
      sceneName = name;
      resetEnv();
      setEnv(def.env);
      boat.place({ ...def.boat, throttle: def.boat.speed / BOAT.maxSpeed });
      offset = def.cameraOffset;
      look = def.cameraLook;
      snap = true;
    },

    dispose() {
      atmosphere.dispose();
      boat.dispose();
      sky.dispose();
      water.dispose();
      scene.clear();
    },
  };
}
