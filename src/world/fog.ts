/**
 * Mist you can see into: soft sheets low over the water that drift slowly and
 * are lit from inside by the lantern. They travel with the camera (wrapping
 * round), so there is always some near the ferry, and they thicken inside the
 * fog bank. One draw call; the first thing a slow device gives up.
 *
 * The distance fog itself, the bank and the lantern's glow are analytic and
 * live in ENV_GLSL: every material gets them whether or not these sheets are on.
 */
import { BufferAttribute, BufferGeometry, Mesh, NormalBlending, ShaderMaterial } from 'three';
import { ENV_GLSL, envUniforms } from './env';

const vertexShader = /* glsl */ `
${ENV_GLSL}
attribute vec2 aCorner;
attribute vec4 aSeed;   // x, z in the wrap box (0..1), height, random
uniform float uBox;
varying vec2 vUv;
varying vec3 vWorld;
varying float vFade;
varying float vSeed;
void main() {
  // Drift with the wind, wrap around the camera.
  vec2 drift = vec2(0.8, 0.6) * uTime * (0.25 + 1.6 * uWind) * (0.5 + aSeed.w);
  vec2 cell = fract(aSeed.xy + (drift - cameraPosition.xz) / uBox) - 0.5;
  vec3 centre = vec3(cameraPosition.x + cell.x * uBox, uWaterLevel + aSeed.z, cameraPosition.z + cell.y * uBox);

  // Face the camera, upright.
  vec3 toCam = cameraPosition - centre;
  float dist = length(toCam.xz);
  vec3 right = normalize(vec3(toCam.z, 0.0, -toCam.x) + vec3(1e-4, 0.0, 0.0));
  float w = 70.0 + 80.0 * aSeed.w;
  float h = 5.0 + 9.0 * fract(aSeed.w * 7.3);
  vec3 wp = centre + right * (aCorner.x * w) + vec3(0.0, (aCorner.y * 0.5 + 0.5) * h, 0.0);

  vUv = aCorner;
  vWorld = wp;
  vSeed = aSeed.w;
  // Never a wall in your face, never popping at the edge of the box.
  float edge = 1.0 - smoothstep(0.32, 0.5, max(abs(cell.x), abs(cell.y)));
  vFade = smoothstep(18.0, 70.0, dist) * edge;
  // Inside the bank only the near sheets can be seen at all.
  vFade *= mix(1.0, 1.0 - smoothstep(50.0, 150.0, dist), uFogDepth);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;

const fragmentShader = /* glsl */ `
${ENV_GLSL}
uniform float uStrength;
varying vec2 vUv;
varying vec3 vWorld;
varying float vFade;
varying float vSeed;
void main() {
  // A soft lens shape, eaten into by slow noise.
  float body = (1.0 - vUv.x * vUv.x) * (1.0 - abs(vUv.y)) * smoothstep(-1.0, -0.5, vUv.y);
  vec2 q = vec2(vUv.x * 1.3 + vSeed * 9.0, vUv.y * 0.35 + vSeed * 3.0);
  float n = texture2D(uNoise, q * 0.35 + vec2(uTime * 0.004, 0.0)).r * 0.65 + texture2D(uNoise, q * 1.1 - vec2(uTime * 0.007, 0.0)).g * 0.35;
  float a = body * smoothstep(0.3, 0.75, n + body * 0.35);
  float inBank = uFogDepth;
  a *= vFade * uStrength * (0.16 + 0.3 * inBank) * (0.35 + uFogLayers);
  if (a < 0.002) discard;

  vec3 rd = vWorld - cameraPosition;
  float dist = length(rd);
  rd /= dist;
  // Mist is the horizon colour, lifted where the moon is behind it and warmed by the lantern.
  vec3 color = mix(envHorizon(rd), uBankColor * (1.0 - 0.5 * inBank), 0.35 + 0.5 * inBank) * 1.15;
  color += uMoonColor * 0.02;
  color += envLanternGlow(cameraPosition, rd, dist) * 2.2;
  gl_FragColor = vec4(color + envDither(gl_FragCoord.xy), a);
}
`;

export interface Mist {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  /** 0 hides the sheets (quality), 1 is full strength. */
  setStrength(v: number): void;
  dispose(): void;
}

export function createMist(count: number): Mist {
  const corners = [-1, -1, 1, -1, 1, 1, -1, 1];
  const corner = new Float32Array(count * 8);
  const seed = new Float32Array(count * 16);
  const position = new Float32Array(count * 12);
  const index = new Uint16Array(count * 6);
  // A fixed, even-ish scatter.
  for (let i = 0; i < count; i++) {
    const u = (i * 0.61803398875) % 1;
    const v = (i * 0.75487766625) % 1;
    const r = (i * 0.41421356237 + 0.13) % 1;
    for (let k = 0; k < 4; k++) {
      corner.set([corners[k * 2] as number, corners[k * 2 + 1] as number], (i * 4 + k) * 2);
      seed.set([u, v, -0.4 + r * 1.6, r], (i * 4 + k) * 4);
    }
    index.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('aCorner', new BufferAttribute(corner, 2));
  geometry.setAttribute('aSeed', new BufferAttribute(seed, 4));
  geometry.setIndex(new BufferAttribute(index, 1));

  const own = { uBox: { value: 520 }, uStrength: { value: 1 } };
  const material = new ShaderMaterial({
    name: 'mist',
    uniforms: { ...envUniforms, ...own },
    vertexShader,
    fragmentShader,
    transparent: true,
    blending: NormalBlending,
    depthWrite: false,
    depthTest: true,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = 'mist';
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  return {
    mesh,
    setStrength(v) {
      own.uStrength.value = v;
      mesh.visible = v > 0.001 && count > 0;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
