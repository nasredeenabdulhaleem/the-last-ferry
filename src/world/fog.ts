/**
 * The air: everything between the eye and a surface, and the sky behind it.
 *
 * `AIR_GLSL` goes after `ENV_GLSL` in every shader that draws the world. It
 * reads the shared env uniforms and gives:
 *
 *  - `airSky(dir)`       the night sky in a direction: gradient, haze, moon glow,
 *                        clouds and lightning inside them. The water reflects exactly this.
 *  - `airHorizon(dir)`   the colour far things fade to
 *  - `airBank(ro, rd, dist, col)`  how much of the fog bank lies along a ray, and its colour there
 *  - `airFog(color, worldPos)`     distance haze, the bank and the lantern's glow in the air
 *  - `airLightFog(worldPos)`       how much of a lamp survives the same air
 *  - `airBankAt(xz)`     0 well outside the bank .. 1 inside it, for things that care where they are
 *
 * The fog bank is a place in the middle of the lagoon (FOG_BANK in env.ts): an
 * ellipse on the map. From outside it is a soft wall with lumps at several
 * depths, a dark foot on the water and a top edge that catches the moon. From
 * inside it is the dark closing in around the lantern.
 *
 * This file also makes the mist sheets: soft cards low over the water that
 * drift, plus long thin wisps that reach out from the bank over the water and
 * cross the ferry as she goes in. One draw call; the first thing a slow device
 * gives up.
 */
import { BufferAttribute, BufferGeometry, Mesh, NormalBlending, ShaderMaterial } from 'three';
import { ENV_GLSL, envUniforms } from './env';

export const AIR_GLSL = /* glsl */ `
float airLuma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

vec3 airMoonGlow(float m) {
  // Soft glow round the moon, scattered wider when the air is thick.
  float wide = clamp(uFogDensity * 260.0, 0.0, 1.0);
  return uMoonColor * (pow(m, 220.0) * 0.1 + pow(m, 14.0) * (0.03 + 0.07 * wide) + pow(m, 3.0) * 0.011);
}

/* Clouds: x = how much cloud, y = how thick. Flattened towards the horizon. */
vec2 airCloud(vec3 dir) {
  float y = max(dir.y, 0.0);
  vec2 uv = dir.xz / (y + 0.24);
  vec2 drift = vec2(0.006, 0.0025) * uTime * (0.25 + uWind);
  float a = texture2D(uNoise, uv * 0.1 + drift).r;
  float b = texture2D(uNoise, uv * 0.29 - drift * 1.7 + 0.37).g;
  float n = a * 0.66 + b * 0.34;
  float edge = 1.02 - uCloud * 0.92;
  float c = smoothstep(edge, edge + 0.38, n + uCloud * 0.12);
  // On a clear night what cloud there is rides high: nothing sits on the horizon as a shelf.
  float low = smoothstep(-0.02, 0.1, dir.y);
  float high = smoothstep(0.1, 0.42, dir.y);
  c *= mix(high, low, smoothstep(0.35, 0.8, uCloud));
  return vec2(c, n);
}

/* Lightning lives inside distant cloud: a patch low in the sky on one bearing, never the whole sky. */
vec3 airFlash(vec3 dir) {
  if (uLightning <= 0.001) return vec3(0.0);
  vec2 h = normalize(dir.xz + vec2(1e-5));
  float toward = max(dot(h, uLightningDir), 0.0);
  float lobe = pow(toward, 70.0);
  float y = max(dir.y, 0.0);
  float band = smoothstep(0.0, 0.05, dir.y) * exp(-y * 6.5);
  float side = h.x * uLightningDir.y - h.y * uLightningDir.x;
  float cells = texture2D(uNoise, vec2(side * 1.6 + 0.3, y * 2.2 + 0.1)).r * 0.65 + texture2D(uNoise, vec2(side * 4.3, y * 6.0) + 0.7).g * 0.35;
  float head = smoothstep(0.32, 0.72, cells);
  return vec3(0.5, 0.58, 0.9) * uLightning * (lobe * band * (0.06 + 0.8 * head) + 0.003);
}

vec3 airSky(vec3 dir) {
  float y = max(dir.y, 0.0);
  vec3 sky = mix(uSkyHorizon, uSkyZenith, pow(y, 0.45));
  float m = max(dot(dir, uMoonDir), 0.0);
  vec3 glow = airMoonGlow(m);
  sky += glow;

  vec2 cl = airCloud(dir);
  // Night cloud is a little darker than the sky behind it, never a black slab,
  // and silvered where it thins out near the moon.
  vec3 cloudCol = sky * (0.5 + 0.22 * cl.y) + uAmbient * 0.03;
  cloudCol += uMoonColor * (0.01 + pow(m, 4.0) * 0.07 + pow(m, 10.0) * 0.22 * (1.0 - cl.x));
  sky = mix(sky, cloudCol, cl.x * 0.9);
  vec3 flash = airFlash(dir);
  sky += flash * (0.35 + 0.65 * max(cl.x, smoothstep(0.25, 0.0, y)));

  // Haze: the horizon is exactly the fog colour, and thicker fog climbs higher.
  float hazeTop = clamp(0.2 + uFogDensity * 70.0, 0.2, 0.9);
  float haze = 1.0 - smoothstep(0.0, hazeTop, y);
  haze *= haze;
  haze *= haze;
  vec3 hazeCol = uFogColor + glow * 0.55 + flash * 0.5;
  return mix(sky, hazeCol, haze);
}

/* The horizon colour in a compass direction: what distant things fade to. */
vec3 airHorizon(vec3 dir) {
  vec3 level = normalize(vec3(dir.x, 0.0, dir.z) + vec3(0.0, 1e-4, 0.0));
  float m = max(dot(level, uMoonDir), 0.0);
  return uFogColor + airMoonGlow(m) * 0.55 + airFlash(level) * 0.5;
}

/* 0 at the bank's edge and just inside, 1 deep in it: the fog closes in gradually. */
float airDeep() { return smoothstep(0.3, 0.95, uFogDepth); }

/* 0 well outside the fog bank, 1 on its edge and inside. Reaches about a third of its depth out over the water. */
float airBankAt(vec2 xz) {
  if (uBankDensity <= 0.0) return 0.0;
  vec2 d = (xz - uBankCenter) / uBankRadii;
  return 1.0 - smoothstep(1.0, 1.75, dot(d, d));
}

float airBankTop(vec2 xz, float fine) {
  float n = texture2D(uNoise, xz * 0.0009 + vec2(uTime * 0.0005, 0.0)).r;
  n = mix(n, texture2D(uNoise, xz * 0.0043 - vec2(0.0, uTime * 0.0013)).g, 0.3 * fine);
  vec2 d = (xz - uBankCenter) / uBankRadii;
  // The wall climbs out of the water over the first stretch instead of standing on it.
  float rise = smoothstep(1.0, 0.72, dot(d, d));
  return uBankTop * (0.55 + 1.25 * n) * (0.12 + 0.88 * rise);
}

/*
 * The bank along a ray. Its thickness on the map is density * (1 - r^2), r = 0
 * at the centre and 1 on the edge, which integrates exactly along a straight
 * line; the uneven top is judged at three depths, so nearer lumps slide across
 * further ones as the ferry moves. Returns the optical depth; col is the
 * bank's colour as seen along this ray.
 */
float airBank(vec3 ro, vec3 rd, float dist, out vec3 col) {
  col = uFogColor;
  vec2 o = (ro.xz - uBankCenter) / uBankRadii;
  vec2 d = rd.xz / uBankRadii;
  float a = dot(d, d);
  if (a < 1e-12 || uBankDensity <= 0.0) return 0.0;
  float tm = -dot(o, d) / a;
  float rmin2 = dot(o, o) - tm * tm * a;
  if (rmin2 >= 1.0) return 0.0;
  float halfChord = sqrt((1.0 - rmin2) / a);
  float t0 = max(tm - halfChord, 0.0);
  float t1 = min(tm + halfChord, dist);
  float ceiling = uBankTop * 1.9 + uWaterLevel;
  if (rd.y > 1e-4) t1 = min(t1, (ceiling - ro.y) / rd.y);
  else if (ro.y > ceiling) {
    if (rd.y > -1e-4) return 0.0;
    t0 = max(t0, (ceiling - ro.y) / rd.y);
  }
  if (t1 <= t0) return 0.0;

  float span = t1 - t0;
  float k = 1.0 - rmin2;
  // Antiderivative of (1 - r^2) along the ray, measured from the chord's middle.
  #define AIR_F(u) (k * (u) - a * (u) * (u) * (u) / 3.0)
  float ua = t0 - tm;
  float ub = ua + span * 0.2;
  float uc = ua + span * 0.55;
  float ud = t1 - tm;
  float s1 = max(AIR_F(ub) - AIR_F(ua), 0.0);
  float s2 = max(AIR_F(uc) - AIR_F(ub), 0.0);
  float s3 = max(AIR_F(ud) - AIR_F(uc), 0.0);

  float ta = t0 + span * 0.1;
  float tb = t0 + span * 0.36;
  float tc = t0 + span * 0.76;
  float deep = airDeep();
  float inside = deep * 0.92;
  float topA = airBankTop(ro.xz + rd.xz * ta, 1.0);
  float topB = airBankTop(ro.xz + rd.xz * tb, 1.0);
  float topC = airBankTop(ro.xz + rd.xz * tc, 0.0);
  float hA = ro.y + rd.y * ta - uWaterLevel;
  float hB = ro.y + rd.y * tb - uWaterLevel;
  float hC = ro.y + rd.y * tc - uWaterLevel;
  // Soft top: full below a third of the height, gone at the top.
  float wA = 1.0 - smoothstep(topA * 0.3, topA, hA);
  float wB = 1.0 - smoothstep(topB * 0.3, topB, hB);
  float wC = 1.0 - smoothstep(topC * 0.3, topC, hC);
  // Deep inside there is no way out upwards either: the sky closes too.
  wA = mix(wA, 1.0, inside);
  wB = mix(wB, 1.0, inside);
  wC = mix(wC, 1.0, inside);
  // Thicker for whoever is in it: the world shrinks to a few boat lengths.
  float tau = uBankDensity * (s1 * wA + s2 * wB + s3 * wC) * (1.0 + 2.4 * deep);

  // --- colour -----------------------------------------------------------------
  float grey = airLuma(uFogColor);
  vec3 base = mix(uFogColor, vec3(grey), 0.45);
  float sw = s1 * wA + s2 * wB + s3 * wC + 1e-5;
  // How high up the wall this ray meets it (0 at the water, 1 at the top).
  float hf = clamp((s1 * wA * hA / max(topA, 1.0) + s2 * wB * hB / max(topB, 1.0) + s3 * wC * hC / max(topC, 1.0)) / sw, 0.0, 1.0);
  // The thinning top edge is where the moon catches it.
  float rim = (s1 * wA * (1.0 - wA) + s2 * wB * (1.0 - wB) + s3 * wC * (1.0 - wC)) * 4.0 / sw;
  // Lumps: slow, large, lit from the moon's side.
  vec2 at = ro.xz + rd.xz * tb;
  float lump = texture2D(uNoise, vec2(at.x * 0.0031 + uTime * 0.0009, hB * 0.012 + at.y * 0.0027)).g;
  vec2 mh = normalize(uMoonDir.xz + vec2(1e-5));
  float toMoon = max(dot(normalize(rd.xz + vec2(1e-5)), mh), 0.0);
  // Night fog is only a little paler than the night: a dim foot the colour of far water, a body that holds some moon.
  vec3 foot = base * 1.45 + uMoonColor * 0.008;
  vec3 body = base * 1.85 + uMoonColor * (0.016 + 0.024 * toMoon * toMoon);
  vec3 outside = mix(foot, body, smoothstep(0.0, 0.8, hf)) * (0.86 + 0.28 * lump);
  outside += uMoonColor * rim * (0.012 + 0.045 * toMoon * toMoon);
  outside += vec3(0.5, 0.58, 0.9) * uLightning * 0.05 * pow(max(dot(normalize(rd.xz + vec2(1e-5)), uLightningDir), 0.0), 8.0);
  // From inside it is not a pale wall but the dark closing in.
  vec3 within = base * (0.42 + 0.1 * lump);
  col = mix(outside, within, deep);
  return tau;
}

vec3 airLanternGlow(vec3 ro, vec3 rd, float dist) {
  vec3 q = ro - uLanternPos;
  float b = dot(q, rd);
  float h = sqrt(max(dot(q, q) - b * b, 0.0) + 0.04);
  float integral = (atan((dist + b) / h) - atan(b / h)) / h;
  // Thick air holds the light close: a tight sphere instead of a wide wash.
  float deep = airDeep();
  float tight = 1.0 / (1.0 + h * h * (0.004 + 0.05 * deep));
  return uLanternColor * (integral * uLanternScatter * (0.7 + 1.9 * deep) * tight);
}

vec3 airAir(vec3 color, vec3 rd, float dist) {
  float f = uFogDensity * dist;
  float clear = exp(-f * f);
  color = mix(airHorizon(rd), color, clear);
  vec3 bankCol;
  float bank = airBank(cameraPosition, rd, dist, bankCol);
  color = mix(bankCol, color, exp(-bank));
  return color + airLanternGlow(cameraPosition, rd, dist);
}

vec3 airFog(vec3 color, vec3 worldPos) {
  vec3 rd = worldPos - cameraPosition;
  float dist = length(rd);
  return airAir(color, rd / max(dist, 1e-4), dist);
}

/* Lamps carry further through haze than surfaces do, or a town across a lagoon would not exist. */
float airLightFog(vec3 worldPos) {
  vec3 rd = worldPos - cameraPosition;
  float dist = length(rd);
  float f = uFogDensity * dist * 0.62;
  vec3 unused;
  float bank = airBank(cameraPosition, rd / max(dist, 1e-4), dist, unused);
  return exp(-f * f) * exp(-bank * 0.8);
}
`;

const vertexShader = /* glsl */ `
${ENV_GLSL}
${AIR_GLSL}
attribute vec2 aCorner;
attribute vec4 aSeed;   // x, z in the wrap box (0..1), height, random
attribute float aKind;  // 0 = sheet, 1 = wisp
uniform float uBox;
varying vec2 vUv;
varying vec3 vWorld;
varying float vFade;
varying float vSeed;
varying float vKind;
void main() {
  float box = mix(uBox, uBox * 0.42, aKind);
  // Drift with the wind, wrap around the camera.
  vec2 drift = vec2(0.8, 0.6) * uTime * (0.25 + 1.6 * uWind) * (0.5 + aSeed.w);
  vec2 cell = fract(aSeed.xy + (drift - cameraPosition.xz) / box) - 0.5;
  vec3 centre = vec3(cameraPosition.x + cell.x * box, uWaterLevel + aSeed.z, cameraPosition.z + cell.y * box);

  // Face the camera, upright.
  vec3 toCam = cameraPosition - centre;
  float dist = length(toCam.xz);
  vec3 right = normalize(vec3(toCam.z, 0.0, -toCam.x) + vec3(1e-4, 0.0, 0.0));
  float w = mix(70.0 + 80.0 * aSeed.w, 26.0 + 34.0 * aSeed.w, aKind);
  float h = mix(5.0 + 9.0 * fract(aSeed.w * 7.3), 1.1 + 1.7 * fract(aSeed.w * 7.3), aKind);
  float base = mix(0.0, -0.25, aKind);
  vec3 wp = centre + right * (aCorner.x * w) + vec3(0.0, base + (aCorner.y * 0.5 + 0.5) * h, 0.0);

  vUv = aCorner;
  vWorld = wp;
  vSeed = aSeed.w;
  vKind = aKind;
  // Never a wall in your face, never popping at the edge of the box.
  float edge = 1.0 - smoothstep(0.3, 0.5, max(abs(cell.x), abs(cell.y)));
  float nearFade = mix(smoothstep(18.0, 70.0, dist), smoothstep(5.0, 16.0, dist), aKind);
  vFade = nearFade * edge;
  // Inside the bank only the near ones can be seen at all.
  vFade *= mix(1.0, 1.0 - smoothstep(40.0, 130.0, dist), uFogDepth);
  // Near the bank the air is full of it; wisps exist only there.
  float fringe = airBankAt(centre.xz);
  vFade *= mix(1.0 + 1.6 * fringe, fringe * (1.0 - 0.45 * uFogDepth), aKind);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  if (vFade < 0.003) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;

const fragmentShader = /* glsl */ `
${ENV_GLSL}
${AIR_GLSL}
uniform float uStrength;
varying vec2 vUv;
varying vec3 vWorld;
varying float vFade;
varying float vSeed;
varying float vKind;
void main() {
  // A soft lens shape, eaten into by slow noise. Wisps are long streaks of the same.
  float ends = 1.0 - vUv.x * vUv.x;
  float body = ends * ends * (1.0 - abs(vUv.y)) * smoothstep(-1.0, mix(-0.5, 0.1, vKind), vUv.y);
  vec2 q = vec2(vUv.x * mix(1.3, 2.6, vKind) + vSeed * 9.0, vUv.y * mix(0.35, 0.16, vKind) + vSeed * 3.0);
  float n = texture2D(uNoise, q * 0.35 + vec2(uTime * 0.004, 0.0)).r * 0.65 + texture2D(uNoise, q * 1.1 - vec2(uTime * 0.007, 0.0)).g * 0.35;
  float a = body * smoothstep(0.3, 0.75, n + body * 0.35);
  float inBank = uFogDepth;
  a *= vFade * uStrength * mix((0.16 + 0.26 * inBank) * (0.35 + uFogLayers), 0.5, vKind);
  if (a < 0.002) discard;

  vec3 rd = vWorld - cameraPosition;
  float dist = length(rd);
  rd /= dist;
  // Mist is the horizon colour, paler near the bank, lifted where the moon is behind it and warmed by the lantern.
  float grey = airLuma(uFogColor);
  vec3 pale = mix(uFogColor, vec3(grey), 0.45) * mix(1.25, 0.6, airDeep());
  vec3 color = mix(airHorizon(rd) * 1.15, pale, max(0.35 + 0.5 * inBank, vKind * 0.85));
  color += uMoonColor * 0.02 * (1.0 - inBank);
  color += airLanternGlow(cameraPosition, rd, dist) * 2.4;
  gl_FragColor = vec4(color + envDither(gl_FragCoord.xy), a);
}
`;

export interface Mist {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  /** 0 hides the sheets (quality), 1 is full strength. */
  setStrength(v: number): void;
  dispose(): void;
}

/** `count` drifting sheets and as many wisps round the fog bank. */
export function createMist(count: number): Mist {
  const total = count * 2;
  const corners = [-1, -1, 1, -1, 1, 1, -1, 1];
  const corner = new Float32Array(total * 8);
  const seed = new Float32Array(total * 16);
  const kind = new Float32Array(total * 4);
  const position = new Float32Array(total * 12);
  const index = new Uint16Array(total * 6);
  // A fixed, even-ish scatter.
  for (let i = 0; i < total; i++) {
    const wisp = i >= count;
    const u = (i * 0.61803398875) % 1;
    const v = (i * 0.75487766625) % 1;
    const r = (i * 0.41421356237 + 0.13) % 1;
    for (let k = 0; k < 4; k++) {
      corner.set([corners[k * 2] as number, corners[k * 2 + 1] as number], (i * 4 + k) * 2);
      seed.set([u, v, wisp ? 0 : -0.4 + r * 1.6, r], (i * 4 + k) * 4);
      kind[i * 4 + k] = wisp ? 1 : 0;
    }
    index.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('aCorner', new BufferAttribute(corner, 2));
  geometry.setAttribute('aSeed', new BufferAttribute(seed, 4));
  geometry.setAttribute('aKind', new BufferAttribute(kind, 1));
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
