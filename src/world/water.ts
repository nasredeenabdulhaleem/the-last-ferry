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
import { AIR_GLSL, airDefines, type AirDetail } from './fog';
import { SANDBANKS } from './layout';
import { MAX_REFLECTIONS, reflectionUniforms } from './lights';
import { WAKE_GLSL, renderWakeTrail, wakeUniforms } from './wake';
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
${AIR_GLSL}
${WAVES_GLSL}
${WAKE_GLSL}
uniform vec4 uRefPos[${MAX_REFLECTIONS}];
uniform vec3 uRefCol[${MAX_REFLECTIONS}];
uniform vec4 uSand[${SANDBANKS.length}];
uniform vec4 uHull;     // x, z, sin(heading), cos(heading)
uniform vec4 uHullDim;  // half length, half beam, speed 0..1, unused
varying vec3 vWorld;

/* Expanding rings where drops land. xy = slope, z = brightness. p in metres. */
vec3 rainRings(vec2 p, float t) {
  vec3 acc = vec3(0.0);
  for (int layer = 0; layer < RAIN_LAYERS; layer++) {
    float fl = float(layer);
    float scale = 0.85 + fl * 0.47;
    vec2 q = p / scale + fl * 17.3;
    vec2 cell = floor(q);
    vec2 f = fract(q);
    float h = envHash12(cell + fl * 7.0);
    float clock = t * (1.05 + fl * 0.17) + h * 13.0;
    float age = fract(clock);
    float turn = floor(clock);
    float live = step(1.0 - (0.2 + 0.75 * uRain), envHash12(cell + turn * 3.7 + 2.0));
    vec2 centre = 0.32 + 0.36 * vec2(envHash12(cell + turn * 1.3), envHash12(cell.yx + turn * 2.1 + 5.0));
    vec2 d = (f - centre) * scale;
    float r = length(d);
    float fade = (1.0 - age) * (1.0 - age) * live;
    // The ring, and a second fainter one inside it.
    float width = 0.03 + 0.05 * age;
    float x = (r - age * 0.3 * scale) / width;
    float x2 = (r - age * 0.17 * scale) / width;
    float band = exp(-x * x) + 0.4 * exp(-x2 * x2);
    acc.xy += (d / max(r, 1e-3)) * (exp(-x * x) * x + 0.4 * exp(-x2 * x2) * x2) * fade;
    // The drop itself: a bright dot for an instant.
    float dot0 = exp(-r * r / 0.0035) * (1.0 - smoothstep(0.0, 0.16, age)) * live;
    acc.z += band * fade + dot0 * 1.6;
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

  // Near the fog bank's foot, and inside it, the water lies flat and dark.
  float glass = airBankAt(p);
  float chop = uChop * (1.0 - 0.82 * glass);

  // --- the hull: where the ferry sits in the water ----------------------------
  vec2 hp = p - uHull.xy;
  vec2 hl = vec2(hp.x * uHull.w - hp.y * uHull.z, hp.x * uHull.z + hp.y * uHull.w); // x = to port, y = to the bow
  // Sharper at the bow than at the stern.
  float taper = 1.0 - 0.55 * smoothstep(0.2, 1.0, hl.y / uHullDim.x);
  float e = length(vec2(hl.x / (uHullDim.y * taper), hl.y / uHullDim.x));
  float speed = uHullDim.z;
  float outsideHull = smoothstep(0.9, 1.08, e);

  // --- the wake ------------------------------------------------------------------
  vec4 wk = wakeAt(p);

  // --- the surface's slope -------------------------------------------------
  vec2 slope = waveSlope(p, uTime) * uWaveScale * (1.0 - 0.5 * glass);
  float near = exp(-dist * 0.02);
  float mid = exp(-dist * 0.0045);
  slope += rippleSlope(p, uTime) * near * (0.12 + chop * 1.25);
  vec2 wind = vec2(0.8, 0.6);
  vec2 n1 = texture2D(uNoise, p * 0.041 + wind * uTime * 0.016).ba - 0.5;
  vec2 n2 = texture2D(uNoise, p * 0.137 - wind.yx * uTime * 0.027 + 0.31).ba - 0.5;
  vec2 n3 = texture2D(uNoise, p * 0.0113 + wind * uTime * 0.006 + 0.6).ba - 0.5;
  vec2 n4 = texture2D(uNoise, p * 0.47 + wind.yx * uTime * 0.05 + 0.13).ba - 0.5;
  // Mostly fine ripples: light breaks into many small dashes, not a few big patches.
  vec2 detail = n1 * (0.42 - 0.24 * near) + n2 * 0.66 * mix(0.4, 1.0, exp(-dist * 0.009)) + n4 * 0.5 * mid + n3 * 0.2;
  slope += detail * (0.015 + chop * 1.0);

  vec3 rings = vec3(0.0);
  if (uRain > 0.001) {
    float rainNear = exp(-dist * 0.022);
    rings = rainRings(p, uTime) * rainNear;
    slope += rings.xy * 0.42;
    // Beyond the rings the rain just roughens everything.
    slope += n2 * uRain * 0.3 * (1.0 - rainNear);
  }

  vec2 wakeWave = vec2(0.0);
  if (wk.a > 0.0) {
    // The wake's own wavelets, and the fine boil of the propeller's wash.
    wakeWave = wakeSlope(p, wk.b, 0.085) * wk.a;
    slope += wakeWave;
    slope += n2 * wk.g * 0.5 + n1 * wk.g * 0.2;
  }
  // Moored: slow rings spread from the hull as she rocks.
  float rest = (1.0 - smoothstep(0.02, 0.25, speed)) * outsideHull;
  if (rest > 0.0) {
    float ringEnv = exp(-max(e - 1.0, 0.0) * 1.1) * rest;
    float ring = sin((e - 1.0) * 7.5 - uTime * 1.35);
    slope += normalize(hp + vec2(1e-4)) * ring * ringEnv * 0.05;
  }

  vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
  float ndv = max(dot(N, V), 0.0);
  float fresnel = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
  // Dead calm (and the glassy water at the bank) is a mirror even looking down into it.
  float calm = 1.0 - smoothstep(0.04, 0.4, chop);
  fresnel = mix(fresnel, 0.04 + 0.96 * pow(1.0 - ndv, 1.7), calm * 0.85);
  // Rough water never becomes a perfect mirror at the horizon.
  fresnel *= 1.0 - 0.22 * chop;

  vec3 R = reflect(-V, N);
  R.y = abs(R.y);
  vec3 reflection = airSky(R);
  float moonClear = (1.0 - airCloud(uMoonDir).x * 0.92) * airOpen();
  if (calm > 0.0) {
    float hazeTop = clamp(0.035 + uFogDensity * 70.0, 0.035, 0.9);
    reflection += envStars(R) * calm * 1.6 * smoothstep(0.0, hazeTop * 1.4, R.y) * (1.0 - airCloud(R).x) * airOpen() * (1.0 - 0.8 * uDawn);
    // The moon itself, when the water is still enough to hold it.
    float md = dot(R, uMoonDir);
    reflection += uMoonColor * smoothstep(0.99985, 0.99994, md) * calm * calm * 1.1 * moonClear;
  }

  // Moon glitter: a path of broken silver towards the moon.
  float glitterLen = 0.05 + 0.3 * chop;
  float glitter = streak(R, uMoonDir, 0.03 + 0.045 * chop, glitterLen);
  float sparkle = 0.12 + 1.2 * smoothstep(0.1, 0.34, abs(n2.x + n4.y * 0.7));
  vec3 silver = mix(uMoonColor, vec3(airLuma(uMoonColor)), 0.55);
  reflection += silver * glitter * sparkle * (2.3 / (1.0 + glitterLen * 3.0)) * moonClear;

  // The fog bank stands in the water's mirror too: it swallows stars and glitter under it.
  vec3 bankCol;
  // Even a mirror of water is never quite flat over a kilometre: the bank's top edge wavers in it instead of ruling a line.
  vec3 Rb = normalize(R + vec3(0.0, (n3.x + n1.y * 0.6) * 0.09 * calm, 0.0));
  Rb.y = abs(Rb.y);
  float bankR = airBank(vWorld, Rb, 60000.0, bankCol);
  reflection = mix(bankCol * (0.85 - 0.2 * calm), reflection, exp(-bankR * (1.0 - 0.45 * calm)));

  // --- the water's own colour ---------------------------------------------------
  float crest = clamp((vWorld.y - uWaterLevel) / (0.6 * max(uWaveScale, 0.2)) * 0.5 + 0.5, 0.0, 1.0);
  vec3 body = mix(uWaterDeep, uWaterScatter, 0.05 + 0.24 * crest);
  body += uAmbient * 0.02;
  body *= 1.0 - 0.45 * glass;
  // A storm's lightning shows the whole sea for an instant.
  float storm = airStorm();
  vec3 flashLight = vec3(0.5, 0.56, 0.8) * uLightning;
  body += flashLight * storm * (0.03 + 0.09 * crest);

  // Shallows: paler, greener water over the sandbanks, with a broken line of foam at the edge.
  float sand = 0.0;
  for (int i = 0; i < ${SANDBANKS.length}; i++) {
    vec2 d = (p - uSand[i].xy) * uSand[i].zw;
    sand = max(sand, 1.0 - dot(d, d));
  }
  sand = clamp(sand, 0.0, 1.0);
  float shallow = smoothstep(0.0, 0.55, sand);
  vec3 sandCol = uWaterScatter * 1.25 + uMoonColor * 0.03 + uAmbient * 0.2;
  body = mix(body, sandCol, shallow * 0.55);
  fresnel *= 1.0 - shallow * 0.35;
  float lap = smoothstep(0.03, 0.1, sand) * (1.0 - smoothstep(0.1, 0.24, sand));
  float lapFoam = lap * smoothstep(0.42, 0.7, texture2D(uNoise, p * 0.06 + vec2(uTime * 0.02, 0.0)).r + 0.25 * sin(uTime * 0.7 + p.x * 0.3));

  // --- lamps --------------------------------------------------------------------
  vec3 lamps = vec3(0.0);
  float len = 0.045 + 0.3 * chop;
  float gain = 1.0 / (1.0 + len * 5.0);
  for (int i = 0; i < STREAKS; i++) {
    vec3 toL = uRefPos[i].xyz - vWorld;
    float dl = length(toL);
    vec3 L = toL / dl;
    // A row of windows is wide: its streak is a band.
    float thin = 0.011 + 0.02 * chop;
    float width = thin + uRefPos[i].w * 0.5 / dl;
    // A wide band shares the same light out over more water.
    float wide = 1.0 - thin / width;
    float share = pow(thin / width, 0.92 + 0.3 * wide);
    // A whole lit front reflects as a band far off; close to the viewer it thins out to nothing.
    share *= mix(1.0, smoothstep(8.0, 110.0, dist), wide);
    lamps += uRefCol[i] * share * streak(R, L, width, len * (1.0 + 4.0 / (1.0 + dl * 0.05)));
  }
  // The streaks shimmer in short segments rather than glowing evenly.
  float seg = 0.4 + 1.0 * smoothstep(0.3, 0.62, texture2D(uNoise, vec2(p.x * 0.31, p.y * 0.083) + vec2(0.0, uTime * 0.06)).r);
  lamps *= gain * mix(1.0, seg, clamp(chop * 2.2, 0.0, 1.0)) / (1.0 + max(chop - 0.5, 0.0) * 1.2);
  // Colour thins out in the reflection: a green lamp leaves a pale green path, not a neon one.
  lamps = mix(lamps, vec3(airLuma(lamps)), 0.22);
  // Many lamps over the same water never add up to a white sheet.
  lamps /= 1.0 + airLuma(lamps) * 1.1;
  // Under the viewer's feet a streak is a few loose dashes, not a slab.
  lamps *= mix(0.4, 1.0, smoothstep(5.0, 60.0, dist));

  // The lantern: a warm pool in the water around the ferry, and its own streak.
  vec3 toLan = uLanternPos - vWorld;
  float lan2 = dot(toLan, toLan);
  vec3 Ln = toLan * inversesqrt(lan2);
  float pool = exp(-lan2 * 0.006) / (1.0 + lan2 * 0.07);
  vec3 lantern = uLanternColor * pool * (uWaterScatter * 0.3 + vec3(0.075, 0.044, 0.018)) * (0.5 + 0.5 * max(dot(N, Ln), 0.0));
  lantern += uLanternColor * streak(R, Ln, 0.028 + 0.03 * chop, 0.2 + 0.25 * chop) * 0.55;

  vec3 color = mix(body, reflection, fresnel) + lamps * (0.35 + 0.65 * fresnel) + lantern;

  // The hull stands between the water beside it and the sky: a soft shadow that
  // is deepest at the waterline, so the ferry sits in the water, not on it.
  float occl = exp(-max(e - 0.92, 0.0) * 2.6);
  color *= 1.0 - 0.62 * occl;
  // Light from inside the boat spills over the gunwale onto the water a little way out.
  float spill = exp(-(e - 1.55) * (e - 1.55) * 5.0) * (0.4 + 0.6 * max(dot(N, Ln), 0.0));
  color += uLanternColor * vec3(0.06, 0.04, 0.02) * spill / (1.0 + lan2 * 0.012);

  // --- foam -------------------------------------------------------------------------
  // What lights foam: the sky and the moon everywhere, the lantern close by.
  float lanternReach = 1.0 / (1.0 + lan2 * 0.03);
  vec3 foamLight = uFogColor * 0.9 + uAmbient * 1.5 + uMoonColor * 0.32 * moonClear + uLanternColor * lanternReach * 0.75 + flashLight * (0.06 + 1.1 * storm);
  // Lace: two slow noise fields; where they cross there are thin threads, where both are high, patches.
  float fa = texture2D(uNoise, p * 0.23 + vec2(uTime * 0.006, 0.0)).r;
  float fb = texture2D(uNoise, p * 0.61 - vec2(0.0, uTime * 0.009)).g;
  float fc = texture2D(uNoise, p * 1.7 + 0.4).r;
  float web = 1.0 - smoothstep(0.0, 0.3, abs(fa - fb));
  float blob = fa * 0.5 + fb * 0.32 + fc * 0.18;
  // Patches with brighter veins running through them: the veins never stand alone as outlines.
  float pattern = blob * (0.88 + 0.4 * web);
  // Dense foam is solid white; as it thins only the brightest patches and their veins are left.
  float density = clamp(wk.r, 0.0, 1.0) * outsideHull;
  float lace = smoothstep(0.78 - density * 0.85, 1.12 - density * 0.85, pattern);
  float wakeFoam = lace * (0.3 + 0.7 * density);
  // A thin broken line where the water meets the hull, and where it laps the sandbanks.
  float churn = texture2D(uNoise, p * 0.35 - uHull.zw * uTime * 0.25).r;
  float line = (1.0 - smoothstep(0.0, 0.06 + 0.08 * speed, abs(e - 1.02))) * (0.16 + 0.5 * speed);
  float edgeFoam = line * smoothstep(0.36, 0.7, churn + line * 0.3) + lapFoam * 0.5;
  // A blow: the crests break. Whitecaps on the swell near by, scattered white further off, and
  // long streaks of spindrift lying down the wind.
  float blow = smoothstep(1.35, 2.2, uWaveScale) * (0.4 + 0.6 * uWind);
  float capFoam = 0.0;
  if (blow > 0.0) {
    vec2 down = vec2(0.8, 0.6);
    vec2 pw = vec2(dot(p, down), dot(p, vec2(-down.y, down.x)));
    float run = texture2D(uNoise, p * 0.017 - down * uTime * 0.035).r;
    float farCrest = texture2D(uNoise, p * 0.006 - down * uTime * 0.012 + 0.2).g;
    float lift = mix(crest, farCrest, smoothstep(50.0, 220.0, dist));
    // Many small breaking crests, thickest along the tops of the swell.
    // Long across the wind, short along it: the shape of a crest going over.
    float scatter = texture2D(uNoise, vec2(pw.x * 0.085 - uTime * 0.09, pw.y * 0.026) + 0.6).g;
    float cap = smoothstep(0.66, 0.84, scatter * 0.6 + lift * 0.45 + (run - 0.5) * 0.25);
    // Broken water is lace, never a sheet.
    float capLace = smoothstep(0.4, 0.72, fc * 0.55 + fb * 0.45);
    float streaks = smoothstep(0.52, 0.8, texture2D(uNoise, vec2(pw.x * 0.012 - uTime * 0.05, pw.y * 0.16)).r);
    capFoam = blow * (cap * (0.3 + 0.7 * capLace) * 1.15 + streaks * 0.26 * smoothstep(0.3, 0.7, lift)) * outsideHull;
  }
  float foam = clamp(wakeFoam + edgeFoam + capFoam, 0.0, 1.0);
  // Broken water is seen even on a black night.
  foamLight += (uFogColor * 3.0 + uAmbient * 2.0) * blow;
  // The wake's wavelets catch the sky on the side that faces the viewer.
  color += foamLight * 0.16 * clamp(dot(wakeWave, -normalize(V.xz + vec2(1e-5))) * 3.0, 0.0, 1.0);
  color = mix(color, foamLight * (0.36 + 0.2 * density + 0.1 * fc), foam * 0.84);
  // Rain: each ring catches the light for a moment.
  color += (foamLight * 0.16 + reflection * 0.5 + lamps * 0.4) * rings.z * (1.0 - 0.45 * uRain);
  // First light: the water takes up the sky.
  color += uDawn * vec3(0.006, 0.014, 0.018);

  color = airFog(color, vWorld);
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

/** What the water may cost. `reflections`: lamp streaks the shader loops over (the tier's count). */
export interface WaterDetail extends AirDetail {
  readonly reflections?: number;
}

export function createWater(rings: number, spokes: number, radius = 9000, detail?: WaterDetail): Water {
  const streaks = Math.max(1, Math.min(MAX_REFLECTIONS, Math.round(detail?.reflections ?? MAX_REFLECTIONS)));
  const geometry = discGeometry(rings, spokes, radius);
  const own = {
    uSand: { value: SANDBANKS.map((s) => new Vector4(s.x, s.z, 1 / s.rx, 1 / s.rz)) },
    uHull: { value: new Vector4(0, 0, 0, 1) },
    uHullDim: { value: new Vector4(5, 1.4, 0, 0) },
  };
  const material = new ShaderMaterial({
    name: 'water',
    defines: { ...airDefines(detail), STREAKS: String(streaks), RAIN_LAYERS: detail?.fogDetail === false ? '2' : '3' },
    uniforms: { ...envUniforms, ...reflectionUniforms, ...wakeUniforms, ...own },
    vertexShader,
    fragmentShader,
  });

  const mesh = new Mesh(geometry, material);
  mesh.name = 'water';
  mesh.frustumCulled = false;
  // The wake is a texture the water reads: it has to be drawn first.
  mesh.onBeforeRender = (renderer) => renderWakeTrail(renderer);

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
