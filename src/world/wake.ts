/**
 * The ferry's wake: a ribbon laid along the path the bow actually took.
 *
 * Its two edges spread apart with age (the V), carrying a crest of foam that
 * starts as the bow wash along the hull; down the middle runs the churned
 * water from the propeller. Every vertex is put on the swell with the same
 * wave function the water uses, so the ribbon never floats or sinks.
 * One draw call.
 */
import { BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Mesh, ShaderMaterial } from 'three';
import { BOAT, type BoatState } from './boat';
import { ENV_GLSL, env, envUniforms } from './env';
import { waveHeight } from './waves';

const ROWS = 150;
const ACROSS = [-1, -0.72, -0.3, 0, 0.3, 0.72, 1] as const;
const LIFE = 24;
/** Bow on the waterline and stern, measured from the boat's origin towards the bow. */
const BOW = 3.3;
const STERN = -5.5;

const vertexShader = /* glsl */ `
attribute vec4 aData; // age, half width, speed 0..1, across -1..1
varying vec4 vData;
varying vec3 vWorld;
void main() {
  vData = aData;
  vWorld = position;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}
`;

const fragmentShader = /* glsl */ `
${ENV_GLSL}
uniform float uWashDelay;
varying vec4 vData;
varying vec3 vWorld;
void main() {
  float age = vData.x;
  float halfWidth = vData.y;
  float speed = vData.z;
  float u = vData.w;
  float x = abs(u) * halfWidth;

  vec2 p = vWorld.xz;
  float n1 = texture2D(uNoise, p * 0.29 + vec2(uTime * 0.013, 0.0)).r * 0.6 + texture2D(uNoise, p * 1.7 - vec2(uTime * 0.03, 0.0)).g * 0.4;
  float n2 = texture2D(uNoise, p * 0.71 - vec2(0.0, uTime * 0.021)).g * 0.6 + texture2D(uNoise, p * 2.3 + vec2(0.0, uTime * 0.04)).r * 0.4;

  // The V: a crest of foam riding each edge, thinning as it travels out.
  float fromEdge = halfWidth - x;
  float crestWidth = 0.13 + 0.04 * age;
  float arm = exp(-(fromEdge * fromEdge) / (crestWidth * crestWidth));
  // Broken foam, not a painted line: only the noisiest patches stay white once the crest has travelled.
  float broken = n1 * 0.55 + n2 * 0.45;
  arm *= exp(-age / 6.0) * smoothstep(0.42, 0.62, broken + 0.3 * exp(-age / 2.0));
  // A second, fainter line inside the first.
  float innerAt = (fromEdge - 0.9 - 0.12 * age) / (0.3 + 0.05 * age);
  float inner = exp(-innerAt * innerAt) * exp(-age / 4.0) * 0.3 * smoothstep(0.45, 0.75, n2);

  // The propeller's churn: a mottled band behind the stern.
  float washAge = age - uWashDelay;
  float washWidth = 0.75 + 0.33 * sqrt(max(washAge, 0.0));
  float wash = (1.0 - smoothstep(washWidth * 0.05, washWidth, x)) * step(0.0, washAge) * exp(-washAge / 5.5);
  wash *= smoothstep(0.44, 0.64, n2 * 0.6 + n1 * 0.4 + 0.32 * exp(-washAge / 1.5));

  float a = clamp((arm * 0.5 + inner + wash * 0.55) * (0.2 + 0.8 * speed), 0.0, 1.0);
  // Nothing under the hull itself: the ribbon starts at the bow and the boat is open inside.
  if (age < uWashDelay + 0.05 && x < 1.3) a = 0.0;
  a *= 1.0 - smoothstep(${(LIFE * 0.7).toFixed(1)}, ${LIFE.toFixed(1)}, age);
  // Cut the faint tails off, or the whole ribbon shows as a plate.
  a = max(a - 0.035, 0.0) * 1.04;
  if (a < 0.004) discard;

  vec3 toL = uLanternPos - vWorld;
  float pool = 1.0 / (1.0 + dot(toL, toL) * 0.07);
  // Foam is white: it is never darker than the sky the water around it reflects.
  vec3 foam = uFogColor * 1.5 + uAmbient * 1.7 + uMoonColor * 0.36 + uLanternColor * pool * 0.8 + vec3(0.5, 0.56, 0.8) * uLightning;
  vec3 color = envFog(foam * 0.62, vWorld);
  gl_FragColor = vec4(color, a * 0.8);
}
`;

export interface Wake {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  /** Record where the bow is and rebuild the ribbon. Call every frame after the boat has moved. */
  update(state: Readonly<BoatState>, time: number): void;
  /** Lay down the wake the boat would have left getting here (for scenes that start mid-crossing). */
  prefill(state: Readonly<BoatState>, turnRate: number, time: number): void;
  dispose(): void;
}

interface Sample {
  x: number;
  z: number;
  /** Unit vector to port at the time. */
  px: number;
  pz: number;
  t: number;
  speed: number;
}

export function createWake(): Wake {
  const cols = ACROSS.length;
  const position = new Float32Array(ROWS * cols * 3);
  const data = new Float32Array(ROWS * cols * 4);
  const index: number[] = [];
  for (let r = 0; r < ROWS - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c;
      const b = a + cols;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geometry = new BufferGeometry();
  const posAttr = new BufferAttribute(position, 3).setUsage(DynamicDrawUsage);
  const dataAttr = new BufferAttribute(data, 4).setUsage(DynamicDrawUsage);
  geometry.setAttribute('position', posAttr);
  geometry.setAttribute('aData', dataAttr);
  geometry.setIndex(index);

  const own = { uWashDelay: { value: 2 } };
  const material = new ShaderMaterial({
    name: 'wake',
    uniforms: { ...envUniforms, ...own },
    vertexShader,
    fragmentShader,
    transparent: true,
    side: DoubleSide,
    depthWrite: false,
    depthTest: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = 'wake';
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;

  /** Newest first. */
  const samples: Sample[] = [];

  const bowOf = (s: Readonly<BoatState>): Sample => {
    const fx = Math.sin(s.heading);
    const fz = Math.cos(s.heading);
    return { x: s.x + fx * BOW, z: s.z + fz * BOW, px: fz, pz: -fx, t: 0, speed: Math.max(0, s.speed) / BOAT.maxSpeed };
  };

  const rebuild = (state: Readonly<BoatState>, time: number): void => {
    const head = bowOf(state);
    head.t = time;
    const speed = Math.max(0.4, Math.abs(state.speed));
    own.uWashDelay.value = (BOW - STERN) / speed;
    let row = 0;
    const write = (s: Sample): void => {
      const age = Math.max(0, time - s.t);
      const halfWidth = Math.min(11, 1.2 + 0.2 * s.speed * BOAT.maxSpeed * age);
      for (let c = 0; c < cols; c++) {
        const u = ACROSS[c] as number;
        const x = s.x + s.px * u * halfWidth;
        const z = s.z + s.pz * u * halfWidth;
        const i = row * cols + c;
        position[i * 3] = x;
        position[i * 3 + 1] = env.waterLevel + waveHeight(x, z, time, env.waveScale) + 0.03;
        position[i * 3 + 2] = z;
        data[i * 4] = age;
        data[i * 4 + 1] = halfWidth;
        data[i * 4 + 2] = s.speed;
        data[i * 4 + 3] = u;
      }
      row++;
    };
    write(head);
    for (const s of samples) {
      if (row >= ROWS) break;
      write(s);
    }
    posAttr.needsUpdate = true;
    dataAttr.needsUpdate = true;
    geometry.setDrawRange(0, Math.max(0, row - 1) * (cols - 1) * 6);
    mesh.visible = row > 1;
  };

  return {
    mesh,
    update(state, time) {
      const head = bowOf(state);
      const last = samples[0];
      const moved = last ? Math.hypot(head.x - last.x, head.z - last.z) : Infinity;
      if (state.speed > 0.15 && moved > 0.9) {
        head.t = time;
        samples.unshift(head);
      }
      while (samples.length > 0 && (time - (samples[samples.length - 1] as Sample).t > LIFE || samples.length > ROWS - 1)) samples.pop();
      // Time ran backwards (a tool jumped): drop anything from the future.
      while (samples.length > 0 && (samples[0] as Sample).t > time + 0.001) samples.shift();
      rebuild(state, time);
    },
    prefill(state, turnRate, time) {
      samples.length = 0;
      const speed = state.speed;
      if (speed > 0.3) {
        const ghost = { ...state };
        const step = 0.95 / speed;
        for (let k = 1; k < ROWS - 1 && k * step < LIFE; k++) {
          ghost.heading -= turnRate * step;
          ghost.x -= Math.sin(ghost.heading) * speed * step;
          ghost.z -= Math.cos(ghost.heading) * speed * step;
          const s = bowOf(ghost);
          s.t = time - k * step;
          samples.push(s);
        }
      }
      rebuild(state, time);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
