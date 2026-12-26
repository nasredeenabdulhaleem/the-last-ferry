/**
 * Rain: thin streaks in a box that travels with the camera. Each streak falls,
 * slants with the wind and wraps round. They are faint in the dark and bright
 * where the lantern catches them, which is where rain is really seen at night.
 * One draw call; the number drawn follows `env.rain`.
 */
import { AdditiveBlending, BufferAttribute, BufferGeometry, Mesh, ShaderMaterial } from 'three';
import { ENV_GLSL, RAIN_FLOOR, envUniforms } from './env';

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
  // A blow lays the rain over; drizzle falls almost straight.
  float blow = uWind * (4.0 + 9.0 * uGust) * (0.5 + 0.5 * uRain);
  // Fine short threads in drizzle, long heavy streaks in a storm.
  float heavy = smoothstep(0.45, 1.0, uRain);
  // In a storm about one streak in six is not rain but spray: torn off the crests and flying
  // nearly flat in the two or three metres over the sea. It is what a blow looks like between
  // the flashes, when the rain itself is hard to see.
  float spray = step(0.84, aSeed.y) * step(0.5, heavy) * smoothstep(0.5, 1.0, uWind);
  vec3 fall = vec3((0.8 + 0.6 * aSeed.w) * blow, -speed, 0.6 * blow);
  if (spray > 0.0) fall = vec3(1.5 * blow + 4.0, -1.1 - aSeed.w, 0.8 * blow + 2.0);
  vec3 p = aSeed.xyz * uBoxSize + fall * uTime;
  vec3 rel = mod(p - cameraPosition, uBoxSize) - uBoxSize * 0.5;
  vec3 centre = cameraPosition + rel;
  if (spray > 0.0) {
    centre.y = uWaterLevel + 0.1 + (rel.y / uBoxSize.y + 0.5) * (1.6 + 1.4 * aSeed.w);
    rel = centre - cameraPosition;
  }
  vec3 dir = normalize(fall);
  vec3 toCam = normalize(cameraPosition - centre);
  vec3 side = normalize(cross(dir, toCam));
  float len = (0.13 + 0.16 * aSeed.w) * (1.0 + 0.9 * heavy);
  float wide = (0.0026 + 0.00045 * length(rel)) * (0.75 + 0.25 * heavy);
  if (spray > 0.0) {
    len = 0.22 + 0.3 * aSeed.w;
    wide *= 2.6;
  }
  vec3 wp = centre + dir * (aCorner.y * len) + side * (aCorner.x * wide);
  vAlong = aCorner.y;
  vec3 toL = uLanternPos - centre;
  float lan = 1.0 / (1.0 + dot(toL, toL) * 0.05);
  float dist = length(rel);
  float fade = smoothstep(uBoxSize.x * 0.5, uBoxSize.x * 0.3, dist) * smoothstep(3.5, 9.0, dist);
  vLight = (uAmbient * 1.4 + uMoonColor * 0.12 + uLanternColor * lan * (1.1 - 0.6 * heavy) + vec3(0.5, 0.56, 0.8) * uLightning * 0.15) * fade * (1.25 - 0.25 * heavy);
  // Spray is white water: it shows by the sky's own grey even with no lamp near.
  vLight += (uFogColor * 1.3 + uAmbient * 1.1 + uLanternColor * lan * 0.5) * fade * spray * 0.6;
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
      // Drizzle is many fine drops, not a few: more than its share of the streaks.
      const a = amount < RAIN_FLOOR ? 0 : Math.min(1, amount);
      const n = Math.round(count * Math.min(1, a * (1.7 - 0.7 * a)));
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
