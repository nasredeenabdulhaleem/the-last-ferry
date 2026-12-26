/**
 * Rain: thin streaks in a box that travels with the camera. Each streak falls,
 * slants with the wind and wraps round. They are faint in the dark and bright
 * where the lantern catches them, which is where rain is really seen at night.
 * One draw call; the number drawn follows `env.rain`.
 */
import { AdditiveBlending, BufferAttribute, BufferGeometry, Mesh, ShaderMaterial } from 'three';
import { ENV_GLSL, envUniforms } from './env';

const vertexShader = /* glsl */ `
${ENV_GLSL}
attribute vec2 aCorner;
attribute vec4 aSeed;
uniform vec3 uBoxSize;
uniform float uGust;
varying float vAlong;
varying vec3 vLight;
void main() {
  float speed = 13.0 + 6.0 * aSeed.w;
  vec3 fall = vec3((0.8 + 0.6 * aSeed.w) * uWind * (3.0 + 5.0 * uGust), -speed, 0.6 * uWind * (3.0 + 5.0 * uGust));
  vec3 p = aSeed.xyz * uBoxSize + fall * uTime;
  vec3 rel = mod(p - cameraPosition, uBoxSize) - uBoxSize * 0.5;
  vec3 centre = cameraPosition + rel;
  vec3 dir = normalize(fall);
  vec3 toCam = normalize(cameraPosition - centre);
  vec3 side = normalize(cross(dir, toCam));
  float len = 0.16 + 0.2 * aSeed.w;
  vec3 wp = centre + dir * (aCorner.y * len) + side * (aCorner.x * (0.0035 + 0.0006 * length(rel)));
  vAlong = aCorner.y;
  vec3 toL = uLanternPos - centre;
  float lan = 1.0 / (1.0 + dot(toL, toL) * 0.05);
  float dist = length(rel);
  float fade = smoothstep(uBoxSize.x * 0.5, uBoxSize.x * 0.3, dist) * smoothstep(3.5, 9.0, dist);
  vLight = (uAmbient * 1.4 + uMoonColor * 0.12 + uLanternColor * lan * 1.1 + vec3(0.5, 0.56, 0.8) * uLightning * 0.15) * fade;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;

const fragmentShader = /* glsl */ `
varying float vAlong;
varying vec3 vLight;
void main() {
  float a = 1.0 - abs(vAlong);
  gl_FragColor = vec4(vLight * a * 0.55, 1.0);
}
`;

export interface Rain {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  /** Show the share of streaks that `amount` (0..1) calls for. */
  update(amount: number, gust: number): void;
  dispose(): void;
}

export function createRain(count: number): Rain {
  const corners = [-1, -1, 1, -1, 1, 1, -1, 1];
  const corner = new Float32Array(count * 8);
  const seed = new Float32Array(count * 16);
  const position = new Float32Array(count * 12);
  const index = new Uint32Array(count * 6);
  let s = 12345;
  const rand = (): number => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < count; i++) {
    const a = [rand(), rand(), rand(), rand()];
    for (let k = 0; k < 4; k++) {
      corner.set([corners[k * 2] as number, corners[k * 2 + 1] as number], (i * 4 + k) * 2);
      seed.set(a, (i * 4 + k) * 4);
    }
    index.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('aCorner', new BufferAttribute(corner, 2));
  geometry.setAttribute('aSeed', new BufferAttribute(seed, 4));
  geometry.setIndex(new BufferAttribute(index, 1));

  const own = { uBoxSize: { value: [44, 26, 44] }, uGust: { value: 0 } };
  const material = new ShaderMaterial({
    name: 'rain',
    uniforms: { ...envUniforms, ...own },
    vertexShader,
    fragmentShader,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    depthTest: true,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = 'rain';
  mesh.frustumCulled = false;
  mesh.renderOrder = 30;
  mesh.visible = false;
  return {
    mesh,
    update(amount, gust) {
      const n = Math.round(count * Math.min(1, Math.max(0, amount)));
      mesh.visible = n > 0;
      geometry.setDrawRange(0, n * 6);
      own.uGust.value = gust;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
