/**
 * The lagoon. One mesh, one draw call, and most of the picture.
 *
 *  - Swell moves the geometry (the same wave table the ferry floats on).
 *  - Ripples and a drifting noise field bend the shading normal; `chop` sets
 *    how much, from mirror calm to storm.
 *  - It reflects the sky function itself (moon glow, clouds, lightning, stars
 *    when calm), a glitter path under the moon, and a long broken streak
 *    under each of the brightest lamps (`reflectionUniforms`).
 *  - The lantern throws a warm pool around the ferry.
 *  - Rain rings, pale shallows over the sandbanks, and a dark, foamy contact
 *    line around the hull.
 */
import { BufferAttribute, BufferGeometry, Mesh, ShaderMaterial, Vector4, type Vector3 } from 'three';
import { ENV_GLSL, envUniforms } from './env';
import { SANDBANKS } from './layout';
import { MAX_REFLECTIONS, reflectionUniforms } from './lights';
import { WAVES_GLSL } from './waves';

const vertexShader = /* glsl */ `
${ENV_GLSL}
${WAVES_GLSL}
varying vec3 vWorld;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  wp.y = uWaterLevel + waveHeight(wp.xz, uTime) * uWaveScale;
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const fragmentShader = /* glsl */ `
${ENV_GLSL}
${WAVES_GLSL}
uniform vec4 uRefPos[${MAX_REFLECTIONS}];
uniform vec3 uRefCol[${MAX_REFLECTIONS}];
uniform vec4 uSand[${SANDBANKS.length}];
uniform vec4 uHull;     // x, z, sin(heading), cos(heading)
uniform vec4 uHullDim;  // half length, half beam, speed 0..1, unused
varying vec3 vWorld;

/* Expanding rings where drops land. xy = slope, z = brightness. */
vec3 rainRings(vec2 p, float t) {
  vec3 acc = vec3(0.0);
  for (int layer = 0; layer < 2; layer++) {
    float fl = float(layer);
    float scale = 1.5 + fl * 1.3;
    vec2 q = p / scale + fl * 17.3;
    vec2 cell = floor(q);
    vec2 f = fract(q);
    float h = envHash12(cell + fl * 7.0);
    float clock = t * (0.85 + fl * 0.2) + h * 13.0;
    float age = fract(clock);
    float turn = floor(clock);
    float live = step(1.0 - uRain * 0.92, envHash12(cell + turn * 3.7 + 2.0));
    vec2 centre = 0.3 + 0.4 * vec2(envHash12(cell + turn * 1.3), envHash12(cell.yx + turn * 2.1 + 5.0));
    vec2 d = f - centre;
    float r = length(d);
    float x = (r - age * 0.36) / 0.03;
    float band = exp(-x * x) * (1.0 - age) * (1.0 - age) * live;
    acc.xy += (d / max(r, 1e-3)) * band * x;
    acc.z += band;
  }
  return acc;
}

/*
 * How much of a lamp a patch of water reflects. R is the reflected view ray,
 * L the direction to the lamp. Narrow across, long towards the viewer: the
 * streak. width and length are in radians.
 */
float streak(vec3 R, vec3 L, float width, float len) {
  vec2 lh = normalize(L.xz + vec2(1e-5));
  float across = R.x * lh.y - R.z * lh.x;
  float along = R.y - L.y;
  float facing = step(0.0, dot(R.xz, lh));
  return exp(-(across * across) / (width * width) - (along * along) / (len * len)) * facing;
}

void main() {
  vec3 toCam = cameraPosition - vWorld;
  float dist = length(toCam);
  vec3 V = toCam / dist;
  vec2 p = vWorld.xz;

  // --- the surface's slope -------------------------------------------------
  vec2 slope = waveSlope(p, uTime) * uWaveScale;
  float near = exp(-dist * 0.02);
  float mid = exp(-dist * 0.004);
  slope += rippleSlope(p, uTime) * near * (0.2 + uChop * 1.2);
  vec2 wind = vec2(0.8, 0.6);
  vec2 n1 = texture2D(uNoise, p * 0.023 + wind * uTime * 0.011).ba - 0.5;
  vec2 n2 = texture2D(uNoise, p * 0.091 - wind.yx * uTime * 0.019 + 0.31).ba - 0.5;
  vec2 n3 = texture2D(uNoise, p * 0.0047 + wind * uTime * 0.0035 + 0.6).ba - 0.5;
  vec2 detail = n1 * 0.9 + n2 * 0.55 * mid + n3 * 0.7;
  slope += detail * (0.02 + uChop * 0.62);

  vec3 rings = vec3(0.0);
  if (uRain > 0.001) {
    float rainNear = exp(-dist * 0.028);
    rings = rainRings(p, uTime) * rainNear;
    slope += rings.xy * 0.5;
    // Beyond the rings the rain just roughens everything.
    slope += n2 * uRain * 0.25 * (1.0 - rainNear);
  }

  // --- the hull: where the ferry sits in the water ----------------------------
  vec2 hp = p - uHull.xy;
  vec2 hl = vec2(hp.x * uHull.w - hp.y * uHull.z, hp.x * uHull.z + hp.y * uHull.w); // x = to port, y = to the bow
  // Sharper at the bow than at the stern.
  float taper = 1.0 - 0.55 * smoothstep(0.2, 1.0, hl.y / uHullDim.x);
  float e = length(vec2(hl.x / (uHullDim.y * taper), hl.y / uHullDim.x));
  float contact = 1.0 - smoothstep(0.85, 1.5, e);
  float speed = uHullDim.z;

  vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
  float ndv = max(dot(N, V), 0.0);
  float fresnel = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
  // Rough water never becomes a perfect mirror at the horizon.
  fresnel *= 1.0 - 0.22 * uChop;

  vec3 R = reflect(-V, N);
  R.y = abs(R.y);
  vec3 reflection = envSky(R);
  float calm = 1.0 - smoothstep(0.04, 0.4, uChop);
  if (calm > 0.0) {
    float hazeTop = clamp(0.035 + uFogDensity * 70.0, 0.035, 0.9);
    reflection += envStars(R) * calm * smoothstep(0.0, hazeTop * 1.4, R.y) * (1.0 - envCloud(R).x);
  }

  // Moon glitter: a path of broken light towards the moon.
  float glitterLen = 0.05 + 0.3 * uChop;
  float glitter = streak(R, uMoonDir, 0.035 + 0.05 * uChop, glitterLen);
  float sparkle = 0.55 + 0.9 * smoothstep(0.1, 0.5, abs(n1.x + n2.y * mid));
  reflection += uMoonColor * glitter * sparkle * (1.5 / (1.0 + glitterLen * 3.0)) * (1.0 - envCloud(uMoonDir).x * 0.8);

  // --- the water's own colour ---------------------------------------------------
  float crest = clamp((vWorld.y - uWaterLevel) / (0.6 * max(uWaveScale, 0.2)) * 0.5 + 0.5, 0.0, 1.0);
  vec3 body = mix(uWaterDeep, uWaterScatter, 0.05 + 0.28 * crest);
  body += uAmbient * 0.02;

  // Shallows: paler, greener water over the sandbanks, with a broken line of foam at the edge.
  float sand = 0.0;
  for (int i = 0; i < ${SANDBANKS.length}; i++) {
    vec2 d = (p - uSand[i].xy) * uSand[i].zw;
    sand = max(sand, 1.0 - dot(d, d));
  }
  sand = clamp(sand, 0.0, 1.0);
  float shallow = smoothstep(0.0, 0.55, sand);
  vec3 sandCol = uWaterScatter * 1.9 + uMoonColor * 0.035 + uAmbient * 0.25;
  body = mix(body, sandCol, shallow * 0.62);
  fresnel *= 1.0 - shallow * 0.35;
  float lap = smoothstep(0.03, 0.1, sand) * (1.0 - smoothstep(0.1, 0.24, sand));
  float lapFoam = lap * smoothstep(0.42, 0.7, texture2D(uNoise, p * 0.06 + vec2(uTime * 0.02, 0.0)).r + 0.25 * sin(uTime * 0.7 + p.x * 0.3));

  // --- lamps --------------------------------------------------------------------
  vec3 lamps = vec3(0.0);
  float len = 0.045 + 0.3 * uChop;
  float gain = 1.0 / (1.0 + len * 5.0);
  for (int i = 0; i < ${MAX_REFLECTIONS}; i++) {
    vec3 toL = uRefPos[i].xyz - vWorld;
    float dl = length(toL);
    vec3 L = toL / dl;
    // A row of windows is wide: its streak is a band.
    float thin = 0.011 + 0.02 * uChop;
    float width = thin + uRefPos[i].w * 0.5 / dl;
    // A wide band shares the same light out over more water.
    float share = pow(thin / width, 0.75);
    lamps += uRefCol[i] * share * streak(R, L, width, len * (1.0 + 4.0 / (1.0 + dl * 0.05)));
  }
  // The streaks shimmer in segments rather than glowing evenly.
  float seg = 0.45 + 0.95 * smoothstep(0.32, 0.62, texture2D(uNoise, vec2(p.x * 0.19, p.y * 0.035) + vec2(0.0, uTime * 0.045)).r);
  lamps *= gain * mix(1.0, seg, clamp(uChop * 2.2, 0.0, 1.0));

  // The lantern: a warm pool in the water around the ferry, and its own streak.
  vec3 toLan = uLanternPos - vWorld;
  float lan2 = dot(toLan, toLan);
  vec3 Ln = toLan * inversesqrt(lan2);
  float pool = exp(-lan2 * 0.006) / (1.0 + lan2 * 0.07);
  vec3 lantern = uLanternColor * pool * (uWaterScatter * 1.3 + vec3(0.05, 0.032, 0.012)) * (0.5 + 0.5 * max(dot(N, Ln), 0.0));
  lantern += uLanternColor * streak(R, Ln, 0.028 + 0.03 * uChop, 0.2 + 0.25 * uChop) * 0.55;

  vec3 color = mix(body, reflection, fresnel) + lamps * (0.35 + 0.65 * fresnel) + lantern;

  // Lightning lights the wave tops for an instant.
  color += vec3(0.4, 0.46, 0.7) * uLightning * (0.03 + 0.1 * crest);

  // Dark under the hull, then a line of churned foam along it that grows with speed.
  color *= 1.0 - 0.6 * contact;
  float churn = texture2D(uNoise, p * 0.35 - uHull.zw * uTime * 0.25).r;
  float line = (1.0 - smoothstep(0.0, 0.07 + 0.13 * speed, abs(e - 1.03))) * (0.2 + 0.8 * speed);
  float foam = clamp(line * smoothstep(0.38, 0.72, churn + line * 0.25) + lapFoam * 0.55, 0.0, 1.0);
  foam += rings.z * 0.1;
  vec3 foamLight = uFogColor * 1.5 + uAmbient * 1.5 + uMoonColor * 0.3 + uLanternColor * pool * 0.7 + vec3(0.5, 0.56, 0.8) * uLightning;
  color = mix(color, foamLight * 0.62, clamp(foam, 0.0, 1.0) * 0.7);

  color = envFog(color, vWorld);
  gl_FragColor = vec4(color + envDither(gl_FragCoord.xy), 1.0);
}
`;

export interface Water {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  /** Keep the water under the viewer. */
  follow(target: Vector3): void;
  /** Tell the water where the hull is, so it can darken and foam around it. */
  setHull(x: number, z: number, heading: number, halfLength: number, halfBeam: number, speed01: number): void;
  dispose(): void;
}

/**
 * A disc of rings: small cells under the camera, growing with distance until
 * the last ring is at the horizon.
 */
function discGeometry(rings: number, spokes: number, radius: number): BufferGeometry {
  const positions = new Float32Array((rings * spokes + 1) * 3);
  const index: number[] = [];
  // Ring radii grow geometrically from `first`.
  const first = 1.2;
  const growth = Math.pow(radius / first, 1 / (rings - 1));
  let v = 3;
  for (let r = 0; r < rings; r++) {
    const rad = first * Math.pow(growth, r);
    for (let s = 0; s < spokes; s++) {
      // Offset every other ring by half a cell: fewer long thin triangles.
      const a = ((s + (r % 2) * 0.5) / spokes) * Math.PI * 2;
      positions[v++] = Math.cos(a) * rad;
      positions[v++] = 0;
      positions[v++] = Math.sin(a) * rad;
    }
  }
  for (let s = 0; s < spokes; s++) index.push(0, 1 + ((s + 1) % spokes), 1 + s);
  for (let r = 0; r < rings - 1; r++) {
    const a = 1 + r * spokes;
    const b = a + spokes;
    for (let s = 0; s < spokes; s++) {
      const s1 = (s + 1) % spokes;
      if (r % 2 === 0) {
        index.push(a + s, a + s1, b + s, a + s1, b + s1, b + s);
      } else {
        index.push(a + s, b + s1, b + s, a + s, a + s1, b + s1);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(positions, 3));
  g.setIndex(index);
  return g;
}

export function createWater(rings: number, spokes: number, radius = 9000): Water {
  const geometry = discGeometry(rings, spokes, radius);
  const own = {
    uSand: { value: SANDBANKS.map((s) => new Vector4(s.x, s.z, 1 / s.rx, 1 / s.rz)) },
    uHull: { value: new Vector4(0, 0, 0, 1) },
    uHullDim: { value: new Vector4(5, 1.4, 0, 0) },
  };
  const material = new ShaderMaterial({
    name: 'water',
    uniforms: { ...envUniforms, ...reflectionUniforms, ...own },
    vertexShader,
    fragmentShader,
  });

  const mesh = new Mesh(geometry, material);
  mesh.name = 'water';
  mesh.frustumCulled = false;

  return {
    mesh,
    follow(target) {
      // Snap to a coarse grid so the mesh does not creep under the swell.
      mesh.position.set(Math.round(target.x / 4) * 4, 0, Math.round(target.z / 4) * 4);
    },
    setHull(x, z, heading, halfLength, halfBeam, speed01) {
      own.uHull.value.set(x, z, Math.sin(heading), Math.cos(heading));
      own.uHullDim.value.set(halfLength, halfBeam, speed01, 0);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
