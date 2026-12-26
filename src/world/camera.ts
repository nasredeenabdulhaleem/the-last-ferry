/**
 * The camera. It hangs behind and above the stern on a lazy tether: it follows
 * the ferry's position and a slow copy of its heading, and only a little of
 * its bobbing, so the horizon stays calm and the boat is seen to move.
 *
 * A "cue" is a framing in the boat's own frame. The story changes cues to look
 * at a passenger, the jetty or the lantern; the player can drag to look around
 * and the view springs back.
 */
import { PerspectiveCamera, Vector3 } from 'three';
import { motionScale } from './weather';

export interface CameraCue {
  /** Camera position relative to the boat: [to port, above the water, towards the bow], metres. */
  readonly offset: readonly [number, number, number];
  /** The point looked at, in the same frame. */
  readonly look: readonly [number, number, number];
  /** Vertical field of view in degrees on a wide screen. Tall screens get a wider one. */
  readonly fov?: number;
  /** 0 = ignore the boat's heading (a camera that stays put on the compass), 1 = turn with the boat. Default 1. */
  readonly turnWithBoat?: number;
  /** The camera sits inside the boat (the pilot's eyes): it rides with the hull and is not pulled back on tall screens. */
  readonly inside?: boolean;
  /** A set shot (a close-up of somebody on the jetty): no pull-back on tall screens and no bobbing with the hull. */
  readonly fixed?: boolean;
  /** `offset` and `look` are places in the world (x, height above the water, z), not in the boat's frame: the boat can sail on and the shot stays. */
  readonly world?: boolean;
}

export interface CameraTarget {
  x: number;
  z: number;
  heading: number;
  waterLevel: number;
  /** The hull's height above the mean water right now. */
  heave: number;
}

export interface ChaseCamera {
  readonly cue: CameraCue;
  /** Move to another framing over `seconds` (0 = cut). */
  setCue(cue: CameraCue, seconds?: number): void;
  /** Forget all lag: the next update lands exactly on the cue. */
  snap(): void;
  /** A knock, 0..1: the camera shudders once. */
  shake(amount: number): void;
  update(dt: number, target: CameraTarget, look: { yaw: number; pitch: number; active: boolean }, time: number): void;
  setReducedMotion(on: boolean): void;
}

const ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);
const smooth = (t: number): number => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export function createChaseCamera(camera: PerspectiveCamera): ChaseCamera {
  let from: CameraCue = { offset: [2, 4.9, -13], look: [0, 1.6, 5] };
  let to: CameraCue = from;
  let blend = 1;
  let blendTime = 0;
  let snapNext = true;
  let camHeading = 0;
  let yaw = 0;
  let pitch = 0;
  let shakeAmount = 0;
  let shakeAt = 0;
  let reduced = false;
  const pos = new Vector3();
  const aim = new Vector3();
  const wantPos = new Vector3();
  const wantAim = new Vector3();
  let lastX = 0;
  let lastZ = 0;
  let haveLast = false;

  const mix3 = (a: readonly [number, number, number], b: readonly [number, number, number], t: number): [number, number, number] => [
    lerp(a[0], b[0], t),
    lerp(a[1], b[1], t),
    lerp(a[2], b[2], t),
  ];

  return {
    get cue() {
      return to;
    },
    setCue(cue, seconds = 0) {
      if (seconds <= 0 || cue.world === true || to.world === true) {
        // A place in the world and a place on the boat cannot be blended: that is a cut.
        if (seconds > 0) snapNext = true;
        from = to = cue;
        blend = 1;
        return;
      }
      // Start from wherever the blend currently is.
      const t = smooth(blend);
      from = {
        offset: mix3(from.offset, to.offset, t),
        look: mix3(from.look, to.look, t),
        fov: lerp(from.fov ?? 44, to.fov ?? 44, t),
        turnWithBoat: lerp(from.turnWithBoat ?? 1, to.turnWithBoat ?? 1, t),
      };
      to = cue;
      blend = 0;
      blendTime = seconds;
    },
    snap() {
      snapNext = true;
    },
    shake(amount) {
      if (reduced) return;
      shakeAmount = Math.min(1, Math.max(shakeAmount, amount));
      shakeAt = 0;
    },
    setReducedMotion(on) {
      reduced = on;
    },

    update(dt, target, look, time) {
      const cut = snapNext || dt <= 0;
      if (blend < 1) blend = cut ? 1 : Math.min(1, blend + dt / Math.max(0.01, blendTime));
      const t = smooth(blend);
      const offset = mix3(from.offset, to.offset, t);
      const lookAt = mix3(from.look, to.look, t);
      const fov = lerp(from.fov ?? 44, to.fov ?? 44, t);
      const follow = lerp(from.turnWithBoat ?? 1, to.turnWithBoat ?? 1, t);

      const heading = target.heading * follow;
      // A camera in the boat (a face, the book) or stood somewhere in the world is rigid: no swing behind the turn.
      const rigid = (blend < 0.5 ? from.inside || from.fixed : to.inside || to.fixed) === true;
      if (cut || rigid) camHeading = heading;
      else camHeading += (heading - camHeading) * ease(reduced ? 0.8 : 1.15, dt);

      // The player's look: quick to follow the hand, slow to settle back.
      const rate = look.active ? 9 : 2.6;
      if (cut) {
        yaw = look.yaw;
        pitch = look.pitch;
      } else {
        yaw += (look.yaw - yaw) * ease(rate, dt);
        pitch += (look.pitch - pitch) * ease(rate, dt);
      }

      // Tall screens: step back, rise a little and widen, so the boat sits in the lower third.
      const narrow = camera.aspect < 1;
      const inside = (blend < 0.5 ? from.inside : to.inside) === true;
      const fixed = (blend < 0.5 ? from.fixed : to.fixed) === true;
      const tall = narrow && !inside && !fixed;
      const pull = tall ? 1.32 : 1;
      const wantFov = narrow ? Math.min(inside ? 82 : 74, fov + (fixed ? 12 : 20)) : fov;
      if (Math.abs(camera.fov - wantFov) > 0.01) {
        camera.fov = wantFov;
        camera.updateProjectionMatrix();
      }

      // Orbit the offset about the boat by the look angles.
      const ox = offset[0] * pull;
      const oz = offset[2] * pull;
      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      const rx = ox * cy + oz * sy;
      const rz = -ox * sy + oz * cy;
      const reach = Math.hypot(ox, oz);
      const height = offset[1] * (tall ? 1.18 : 1) + pitch * reach * 0.55;

      const s = Math.sin(camHeading);
      const c = Math.cos(camHeading);
      // Port is (cos h, -sin h), the bow is (sin h, cos h).
      const bob = fixed ? 0 : target.heave * (inside ? motionScale() : reduced ? 0.1 : 0.35);
      wantPos.set(target.x + rx * c + rz * s, target.waterLevel + Math.max(0.7, height) + bob, target.z - rx * s + rz * c);
      const lookUp = tall ? 1.5 : 0;
      wantAim.set(target.x + lookAt[0] * c + lookAt[2] * s, target.waterLevel + lookAt[1] + lookUp + bob * (inside ? 1 : 0.6), target.z - lookAt[0] * s + lookAt[2] * c);

      const inWorld = (blend < 0.5 ? from.world : to.world) === true;
      if (inWorld) {
        wantPos.set(offset[0], target.waterLevel + offset[1], offset[2]);
        wantAim.set(lookAt[0], target.waterLevel + lookAt[1], lookAt[2]);
        haveLast = false;
      }
      // The easing below is for the camera's own moves. The distance the boat has covered since the last frame is
      // simply carried, so a fast boat does not leave its camera metres behind (a close-up would miss the face).
      if (haveLast && !cut) {
        const dx = target.x - lastX;
        const dz = target.z - lastZ;
        if (Math.hypot(dx, dz) < 40) {
          pos.x += dx;
          pos.z += dz;
          aim.x += dx;
          aim.z += dz;
        }
      }
      lastX = target.x;
      lastZ = target.z;
      haveLast = true;
      if (cut || inWorld) {
        pos.copy(wantPos);
        aim.copy(wantAim);
      } else {
        pos.lerp(wantPos, ease(reduced ? 3.2 : 2.4, dt));
        aim.lerp(wantAim, ease(3.6, dt));
      }
      snapNext = false;

      camera.position.copy(pos);
      if (shakeAmount > 0.001 && dt > 0) {
        shakeAt += dt;
        const k = shakeAmount * Math.exp(-shakeAt * 5);
        camera.position.x += Math.sin(time * 37) * 0.05 * k;
        camera.position.y += Math.sin(time * 43 + 1) * 0.07 * k;
        if (shakeAt > 1.2) shakeAmount = 0;
      }
      camera.lookAt(aim);
    },
  };
}
