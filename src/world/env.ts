/**
 * The one shared description of the night.
 *
 * Everything that draws (water, sky, fog, the ferry, the town, the lights and
 * the finishing pass) reads the same values from here, so light, sky, fog and
 * water always agree. Nothing else in the project should keep its own copy of
 * a fog colour or a moon direction.
 *
 * Two views of the same data:
 *
 *  - `env`: a plain, JSON-friendly object. Game code, the debug overlay and the
 *    screenshot tool read and write this (through `setEnv`).
 *  - `envUniforms`: three.js uniforms that shaders read. `setEnv` and
 *    `syncEnvUniforms` copy `env` into them. Spread `envUniforms` into a
 *    ShaderMaterial's uniforms and include `ENV_GLSL` in the shader.
 *
 * Units: metres, seconds, radians. Colours in `env` are sRGB hex numbers
 * (0xrrggbb); in uniforms they are linear working-space colours. Shaders write
 * linear light; the finishing pass (engine/post.ts) does exposure, the tone
 * curve, the fog-bank colour drain and the display encoding.
 */
import { Color, Vector2, Vector3, type IUniform, type Texture } from 'three';

export const WEATHERS = ['clear', 'mist', 'heat-lightning', 'drizzle', 'storm', 'calm'] as const;
export type Weather = (typeof WEATHERS)[number];

export interface Env {
  /** Named weather. Setting it through `setEnv` first applies that weather's preset. */
  weather: Weather;
  /** 0 = 11:40 pm at the Old Jetty, 1 = first light before dawn. */
  timeOfNight: number;

  /** World Y of the mean water surface. Rises night by night against the jetty steps. */
  waterLevel: number;
  /** Multiplier on swell height. 0 = glass, 1 = normal night, 2+ = storm. */
  waveScale: number;
  /** 0..1 small ripples on top of the swell. 0 = mirror; reflections break up as it rises. */
  chop: number;
  /** 0..1 wind. Slants the rain, drifts the mist and pushes the clouds. */
  wind: number;

  /** Colour the world fades to with distance. The sky's horizon uses it too. */
  fogColor: number;
  /** Exponential-squared fog density per metre: fog = 1 - exp(-(density * distance)^2). */
  fogDensity: number;
  /** 0..1 strength of the drifting mist layers low over the water. */
  fogLayers: number;
  /** Thickness of the fog bank in the middle of the lagoon (per metre at its core). 0 removes it. */
  bankDensity: number;
  /** 0..1 how deep the ferry is inside the fog bank. The world writes it every frame. */
  fogDepth: number;
  /** 0..1. Drains colour from the picture, on top of what the fog bank drains by itself. */
  desaturate: number;

  /** Sky colour straight up. */
  skyZenith: number;
  /** Sky colour just above the horizon haze. */
  skyHorizon: number;
  /** 0..1 brightness of the stars. */
  starIntensity: number;
  /** 0..1 cloud cover. */
  cloud: number;

  /** Direction from the world towards the moon (normalised when synced). */
  moonDir: [number, number, number];
  moonColor: number;
  /** 0 hides the moon and its light. */
  moonIntensity: number;

  /** Soft fill light from the whole sky. */
  ambientColor: number;
  ambientIntensity: number;

  /** Colour of the water looking straight down. */
  waterDeep: number;
  /** Colour light picks up inside a wave crest. */
  waterScatter: number;

  /** The ferry's lantern: the one warm light on the water. */
  lanternColor: number;
  lanternIntensity: number;

  /** 0..1 amount of rain. */
  rain: number;
  /** 0..1 flash of lightning added by hand. Storm and heat lightning pulse on their own. */
  lightning: number;
  /** Overall brightness of the finished picture. */
  exposure: number;
  /** 0..1 low pale haze hugging the water (mist): the horizon goes, lamps grow halos, the sky above stays. */
  haze: number;
  /** 0..1 a low bank of cloud standing on the far horizon. Heat lightning lives inside it. */
  cloudBank: number;
}

/**
 * Deep blue-green night and warm lantern gold: the base palette.
 *
 * `nengiYellow` is reserved: the ONE yellow. It is the yellow of the boots of
 * Nengi and of the hooded girl, exactly as modelled (NENGI_YELLOW in
 * tools/blender/build_passenger_base.py), and of the small tick beside her
 * name in the dialogue (`--lf-nengi` in src/ui/ui.css). Nothing else may use
 * it or come near it: no lamp, window, hull, prop, banknote or piece of
 * interface (nengiYellow.test.ts reads every colour in the source and fails
 * if one does; town.test.ts guards the town's lamps).
 */
export const PALETTE = {
  nightDeep: 0x04161c,
  nightTeal: 0x0b3138,
  nightHaze: 0x16434a,
  moonSilver: 0xa9c8cf,
  lanternGold: 0xffb65c,
  nengiYellow: 0xf2c230,
} as const;

export const ENV_DEFAULTS: Readonly<Env> = Object.freeze({
  weather: 'clear',
  timeOfNight: 0,
  waterLevel: 0,
  waveScale: 1,
  chop: 0.5,
  wind: 0.2,
  fogColor: 0x123a43,
  fogDensity: 0.00042,
  fogLayers: 0.5,
  bankDensity: 0.02,
  fogDepth: 0,
  desaturate: 0,
  skyZenith: 0x020910,
  skyHorizon: 0x0e3640,
  starIntensity: 1,
  cloud: 0.3,
  moonDir: [-0.42, 0.26, 0.87],
  moonColor: PALETTE.moonSilver,
  moonIntensity: 1,
  ambientColor: 0x2c5a66,
  ambientIntensity: 0.55,
  waterDeep: 0x03141a,
  waterScatter: 0x0e4a4c,
  lanternColor: PALETTE.lanternGold,
  lanternIntensity: 1,
  rain: 0,
  lightning: 0,
  exposure: 1,
  haze: 0,
  cloudBank: 0,
}) as Readonly<Env>;

/** What each weather changes, on top of the defaults. */
export const WEATHER_PRESETS: Readonly<Record<Weather, Partial<Env>>> = {
  clear: {},
  // Low white haze on the water: the horizon gone, lamps in halos, a soft moon and a few stars above it.
  mist: {
    fogDensity: 0.0019,
    fogColor: 0x2d5a62,
    skyHorizon: 0x24525b,
    fogLayers: 1,
    haze: 1,
    starIntensity: 0.3,
    cloud: 0.3,
    moonIntensity: 0.75,
    waveScale: 0.5,
    chop: 0.22,
    wind: 0.06,
  },
  // A dark, close, dry night: the scene stays dark and the horizon's cloud bank flickers from inside.
  'heat-lightning': {
    fogDensity: 0.00055,
    fogColor: 0x10303a,
    skyHorizon: 0x0f3040,
    starIntensity: 0.6,
    cloud: 0.42,
    cloudBank: 1,
    moonIntensity: 0.22,
    ambientIntensity: 0.48,
    waveScale: 0.7,
    chop: 0.36,
    wind: 0.1,
  },
  // Fine rain: rings on the water, soft glows, no stars.
  drizzle: {
    fogDensity: 0.002,
    fogColor: 0x1d424c,
    skyHorizon: 0x183a44,
    fogLayers: 0.7,
    haze: 0.22,
    starIntensity: 0,
    cloud: 0.95,
    moonIntensity: 0.3,
    rain: 0.4,
    waveScale: 0.95,
    chop: 0.6,
    wind: 0.3,
  },
  // Heavy sea, whitecaps, slanting rain under a black deck of cloud; lightning lights the whole lagoon.
  storm: {
    fogDensity: 0.0026,
    fogColor: 0x0f262e,
    skyHorizon: 0x0a2028,
    skyZenith: 0x01060a,
    fogLayers: 0.35,
    cloudBank: 0.5,
    starIntensity: 0,
    cloud: 1,
    moonIntensity: 0.06,
    ambientIntensity: 0.4,
    rain: 1,
    waveScale: 2.3,
    chop: 1,
    wind: 1,
  },
  // A mirror: stars doubled, no wind.
  calm: {
    fogDensity: 0.0003,
    fogLayers: 0.3,
    waveScale: 0.08,
    chop: 0.03,
    wind: 0,
    starIntensity: 1.3,
    cloud: 0.08,
  },
};

/**
 * The fog bank: a fixed place in the middle of the lagoon. An ellipse on the
 * map with a soft top. Its thickness at a point is
 * `bankDensity * (1 - r^2)` where r is 0 at the centre and 1 on the edge, which
 * makes the edge soft and lets shaders and TypeScript integrate it exactly.
 */
export const FOG_BANK = {
  x: 0,
  z: 1080,
  radiusX: 1150,
  radiusZ: 350,
  top: 46,
} as const;

/** Below this `env.rain` counts as dry: no rings on the water, no streaks in the air. */
export const RAIN_FLOOR = 0.03;

/** 0 outside the bank, rising to 1 at its centre. */
export function bankProfile(x: number, z: number): number {
  const dx = (x - FOG_BANK.x) / FOG_BANK.radiusX;
  const dz = (z - FOG_BANK.z) / FOG_BANK.radiusZ;
  return Math.max(0, 1 - dx * dx - dz * dz);
}

/** 0..1 how deep a point is inside the bank, as the story means it (saturates well before the centre). */
export function fogDepthAt(x: number, z: number): number {
  const p = bankProfile(x, z);
  const t = Math.min(1, p / 0.42);
  return t * t * (3 - 2 * t);
}

/** The live values. Change them with `setEnv`, not by assignment, so uniforms stay in step. */
export const env: Env = { ...ENV_DEFAULTS, moonDir: [...ENV_DEFAULTS.moonDir] };

/**
 * Uniforms shared by every env-aware shader. The objects are created once and
 * never replaced, so a material can hold on to them.
 */
export const envUniforms = {
  /** Seconds of world time. The main loop writes it. */
  uTime: { value: 0 },
  uWaterLevel: { value: 0 },
  uWaveScale: { value: 1 },
  uChop: { value: 0.5 },
  uWind: { value: 0.2 },
  uFogColor: { value: new Color() },
  uFogDensity: { value: 0 },
  uFogLayers: { value: 0.5 },
  uBankCenter: { value: new Vector2(FOG_BANK.x, FOG_BANK.z) },
  uBankRadii: { value: new Vector2(FOG_BANK.radiusX, FOG_BANK.radiusZ) },
  uBankTop: { value: FOG_BANK.top },
  uBankDensity: { value: 0 },
  /** Colour of the bank seen from outside: paler than the horizon, catching the moon. */
  uBankColor: { value: new Color() },
  /** 0..1 how deep the ferry is in the bank. */
  uFogDepth: { value: 0 },
  /** Colour drain for the finishing pass: the larger of `desaturate` and what the bank asks for. */
  uDesaturate: { value: 0 },
  uSkyZenith: { value: new Color() },
  uSkyHorizon: { value: new Color() },
  uStarIntensity: { value: 1 },
  uCloud: { value: 0.3 },
  uMoonDir: { value: new Vector3(0, 1, 0) },
  /** Moon colour already multiplied by its intensity. */
  uMoonColor: { value: new Color() },
  /** Ambient colour already multiplied by its intensity. */
  uAmbient: { value: new Color() },
  uWaterDeep: { value: new Color() },
  uWaterScatter: { value: new Color() },
  /** World position of the lantern. The ferry writes it every frame. */
  uLanternPos: { value: new Vector3(0, 3, 0) },
  /** Lantern colour already multiplied by its intensity. */
  uLanternColor: { value: new Color() },
  /** How much the air around the lantern glows; grows as the fog thickens. */
  uLanternScatter: { value: 0.02 },
  uRain: { value: 0 },
  /** Current flash, manual plus weather. */
  uLightning: { value: 0 },
  /** Compass bearing (x, z) of the current flash. */
  uLightningDir: { value: new Vector2(0, 1) },
  uExposure: { value: 1 },
  /** 0 = deep night, 1 = first light (env.timeOfNight). */
  uDawn: { value: 0 },
  /** Low pale haze on the water (env.haze). */
  uHaze: { value: 0 },
  /** Low cloud bank on the horizon (env.cloudBank). */
  uCloudBank: { value: 0 },
  /** Tileable noise: r and g are two soft cloud fields, b and a a surface slope. See noise.ts. */
  uNoise: { value: null as Texture | null },
} satisfies Record<string, IUniform>;

const listeners = new Set<(e: Readonly<Env>) => void>();

/** Called after every `setEnv`. Returns a function that removes the listener. */
export function onEnvChange(fn: (e: Readonly<Env>) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const scratch = new Color();

/** The values that change every frame without anybody calling `setEnv`. */
export function syncEnvDynamics(flash: number, flashDir?: readonly [number, number]): void {
  const u = envUniforms;
  u.uFogDepth.value = env.fogDepth;
  u.uDesaturate.value = Math.min(1, Math.max(env.desaturate, env.fogDepth * 0.72));
  u.uLightning.value = Math.min(1.5, Math.max(env.lightning, flash));
  if (flashDir) u.uLightningDir.value.set(flashDir[0], flashDir[1]);
  // Thicker air scatters more of the lantern back at the eye.
  const local = env.fogDensity + env.bankDensity * env.fogDepth * 0.45;
  u.uLanternScatter.value = (0.012 + local * 10) * (0.4 + 0.6 * Math.min(env.lanternIntensity, 1.5));
}

/** Copy `env` into `envUniforms`. `setEnv` does this for you. */
export function syncEnvUniforms(): void {
  const u = envUniforms;
  u.uWaterLevel.value = env.waterLevel;
  u.uWaveScale.value = env.waveScale;
  u.uChop.value = env.chop;
  u.uWind.value = env.wind;
  u.uFogColor.value.setHex(env.fogColor);
  u.uFogDensity.value = env.fogDensity;
  u.uFogLayers.value = env.fogLayers;
  u.uBankDensity.value = env.bankDensity;
  u.uSkyZenith.value.setHex(env.skyZenith);
  u.uSkyHorizon.value.setHex(env.skyHorizon);
  u.uStarIntensity.value = env.starIntensity;
  u.uCloud.value = env.cloud;
  u.uMoonDir.value.set(...env.moonDir).normalize();
  u.uMoonColor.value.setHex(env.moonColor).multiplyScalar(env.moonIntensity);
  u.uAmbient.value.setHex(env.ambientColor).multiplyScalar(env.ambientIntensity);
  u.uWaterDeep.value.setHex(env.waterDeep);
  u.uWaterScatter.value.setHex(env.waterScatter);
  u.uLanternColor.value.setHex(env.lanternColor).multiplyScalar(env.lanternIntensity);
  // A trace of rain is no rain: the water still drew a fifth of its rings and the air a few streaks
  // at 0.002, which is what "still raining inside the fog" was (night 9).
  u.uRain.value = env.rain < RAIN_FLOOR ? 0 : env.rain;
  u.uExposure.value = env.exposure;
  u.uDawn.value = env.timeOfNight;
  u.uHaze.value = env.haze;
  u.uCloudBank.value = env.cloudBank;
  // The bank is the fog colour made paler and greyer, with a little moon on it.
  const fog = u.uFogColor.value;
  const grey = fog.r * 0.2126 + fog.g * 0.7152 + fog.b * 0.0722;
  scratch.setRGB(grey, grey, grey);
  u.uBankColor.value.copy(fog).lerp(scratch, 0.55).multiplyScalar(1.5);
  u.uBankColor.value.r += u.uMoonColor.value.r * 0.035;
  u.uBankColor.value.g += u.uMoonColor.value.g * 0.035;
  u.uBankColor.value.b += u.uMoonColor.value.b * 0.035;
  syncEnvDynamics(0);
}

/**
 * Change part of the night. If `weather` is in the patch, the defaults and
 * that weather's preset are applied first (keeping the current water level and
 * time of night), then the rest of the patch on top.
 */
export function setEnv(patch: Partial<Env>): Readonly<Env> {
  if (patch.weather !== undefined) {
    if (!WEATHERS.includes(patch.weather)) throw new Error(`Unknown weather: ${String(patch.weather)}`);
    const keep = { waterLevel: env.waterLevel, timeOfNight: env.timeOfNight, fogDepth: env.fogDepth };
    Object.assign(env, ENV_DEFAULTS, WEATHER_PRESETS[patch.weather], keep);
  }
  for (const [key, value] of Object.entries(patch)) {
    if (!(key in ENV_DEFAULTS)) throw new Error(`Unknown env value: ${key}`);
    if (value === undefined) continue;
    (env as unknown as Record<string, unknown>)[key] = Array.isArray(value) ? [...value] : value;
  }
  syncEnvUniforms();
  for (const fn of listeners) fn(env);
  return env;
}

/** Back to a clear first night. */
export function resetEnv(): Readonly<Env> {
  return setEnv({ ...ENV_DEFAULTS, moonDir: [...ENV_DEFAULTS.moonDir] });
}

/** A copy that is safe to store or send to tooling. */
export function snapshotEnv(): Env {
  return { ...env, moonDir: [...env.moonDir] };
}

syncEnvUniforms();

/**
 * GLSL shared by every env-aware shader: uniform declarations plus the
 * functions that keep sky, fog and water consistent.
 *
 *  - `envSky(dir)`: sky colour in a world direction: gradient, horizon haze,
 *    moon glow, clouds and lightning. The water reflects exactly this.
 *  - `envStars(dir)`: the stars alone (sky dome, and mirror-calm water)
 *  - `envBank(origin, dir, dist)`: how much fog bank lies along a ray
 *  - `envLanternGlow(origin, dir, dist)`: light the lantern scatters into the air along a ray
 *  - `envFog(color, worldPos)`: everything the air does between the camera and a surface
 *  - `envLightFog(worldPos)`: how much of a lamp survives the same air
 *  - `envDither(fragCoord)`: tiny noise that breaks up bands in dark gradients
 */
export const ENV_GLSL = /* glsl */ `
uniform float uTime;
uniform float uWaterLevel;
uniform float uWaveScale;
uniform float uChop;
uniform float uWind;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uFogLayers;
uniform vec2 uBankCenter;
uniform vec2 uBankRadii;
uniform float uBankTop;
uniform float uBankDensity;
uniform vec3 uBankColor;
uniform float uFogDepth;
uniform float uDesaturate;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform float uStarIntensity;
uniform float uCloud;
uniform vec3 uMoonDir;
uniform vec3 uMoonColor;
uniform vec3 uAmbient;
uniform vec3 uWaterDeep;
uniform vec3 uWaterScatter;
uniform vec3 uLanternPos;
uniform vec3 uLanternColor;
uniform float uLanternScatter;
uniform float uRain;
uniform float uLightning;
uniform vec2 uLightningDir;
uniform float uExposure;
uniform float uDawn;
uniform float uHaze;
uniform float uCloudBank;
uniform sampler2D uNoise;

float envHash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float envHash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

vec3 envDither(vec2 fragCoord) {
  // Two hashes subtracted: triangular noise, about one display step wide once encoded.
  float a = envHash12(fragCoord + 0.37);
  float b = envHash12(fragCoord * 1.31 + 19.19);
  return vec3((a - b) * 0.0012);
}

float envFogAmount(float dist) {
  float f = uFogDensity * dist;
  return 1.0 - exp(-f * f);
}

/* Clouds: x = how much cloud, y = how thick (for shading). Flattened towards the horizon. */
vec2 envCloud(vec3 dir) {
  float y = max(dir.y, 0.0);
  vec2 uv = dir.xz / (y + 0.22);
  vec2 drift = vec2(0.006, 0.0025) * uTime * (0.25 + uWind);
  float a = texture2D(uNoise, uv * 0.11 + drift).r;
  float b = texture2D(uNoise, uv * 0.31 - drift * 1.7 + 0.37).g;
  float n = a * 0.68 + b * 0.32;
  float edge = 1.02 - uCloud * 0.92;
  float c = smoothstep(edge, edge + 0.34, n + uCloud * 0.12);
  // Thin out straight overhead a little less than at the rim: a low ceiling of cloud.
  c *= smoothstep(-0.02, 0.1, dir.y);
  return vec2(c, n);
}

float envLightningAt(vec3 dir) {
  vec2 h = normalize(dir.xz + vec2(1e-5));
  float toward = max(dot(h, uLightningDir), 0.0);
  return uLightning * (0.16 + 0.84 * toward * toward * toward);
}

vec3 envSky(vec3 dir) {
  float y = max(dir.y, 0.0);
  vec3 sky = mix(uSkyHorizon, uSkyZenith, pow(y, 0.42));
  float m = max(dot(dir, uMoonDir), 0.0);
  // Soft moon glow, scattered wider when the air is thick.
  float wide = clamp(uFogDensity * 260.0, 0.0, 1.0);
  vec3 glow = uMoonColor * (pow(m, 90.0) * 0.16 + pow(m, 12.0) * (0.035 + 0.07 * wide) + pow(m, 3.0) * 0.012);
  sky += glow;

  vec2 cl = envCloud(dir);
  float flash = envLightningAt(dir);
  // Clouds are darker than the sky behind them, with a silver edge near the moon.
  vec3 cloudCol = mix(uSkyHorizon * 0.55, uSkyZenith, 0.35) + uAmbient * 0.035;
  cloudCol += uMoonColor * (pow(m, 5.0) * 0.16 * (1.0 - cl.x * 0.6) + 0.012);
  // Lightning lives inside the clouds: thick parts light up from within.
  cloudCol += vec3(0.5, 0.56, 0.8) * flash * (0.25 + 1.6 * smoothstep(0.35, 0.8, cl.y)) * (1.0 - 0.6 * y);
  // Low cloud is seen through a lot of air: it takes on the haze's colour, so no dark bar sits on the horizon.
  cloudCol = mix(cloudCol, uFogColor, pow(1.0 - y, 6.0) * 0.85);
  sky = mix(sky, cloudCol, cl.x * 0.9);

  // Haze band: the horizon is exactly the fog colour, and thicker fog climbs higher.
  float hazeTop = clamp(0.16 + uFogDensity * 70.0, 0.16, 0.9);
  float haze = 1.0 - smoothstep(0.0, hazeTop, y);
  haze = haze * haze * haze;
  vec3 hazeCol = uFogColor + glow * 0.55 + vec3(0.3, 0.34, 0.5) * flash * 0.35;
  return mix(sky, hazeCol, haze);
}

/* The horizon colour in a compass direction: what distant things fade to. */
vec3 envHorizon(vec3 dir) {
  vec3 level = normalize(vec3(dir.x, 0.0, dir.z) + vec3(0.0, 1e-4, 0.0));
  float m = max(dot(level, uMoonDir), 0.0);
  float wide = clamp(uFogDensity * 260.0, 0.0, 1.0);
  vec3 glow = uMoonColor * (pow(m, 90.0) * 0.16 + pow(m, 12.0) * (0.035 + 0.07 * wide) + pow(m, 3.0) * 0.012);
  return uFogColor + glow * 0.55 + vec3(0.3, 0.34, 0.5) * envLightningAt(level) * 0.35;
}

vec3 envStars(vec3 dir) {
  vec3 g = dir * 210.0;
  vec3 cell = floor(g);
  float h = envHash13(cell);
  float d = length(fract(g) - 0.5);
  float big = step(0.9965, h);
  float star = step(0.989, h) * smoothstep(0.26 + big * 0.14, 0.0, d);
  float twinkle = 0.75 + 0.25 * sin(uTime * (1.0 + 2.5 * envHash13(cell + 3.0)) + h * 80.0);
  vec3 tint = mix(vec3(0.72, 0.84, 1.0), vec3(1.0, 0.9, 0.78), envHash13(cell + 11.0));
  return tint * star * twinkle * (0.35 + 0.65 * envHash13(cell + 7.0) + big * 0.9) * uStarIntensity;
}

float envBank(vec3 ro, vec3 rd, float dist) {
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
  // A soft, uneven top.
  vec2 at = ro.xz + rd.xz * max(t0, 0.0);
  float billow = texture2D(uNoise, at * 0.0011 + vec2(uTime * 0.0006, 0.0)).r * 0.7
    + texture2D(uNoise, at * 0.0047 - vec2(0.0, uTime * 0.0011)).g * 0.3;
  float top = uBankTop * (0.5 + 1.0 * billow);
  if (rd.y > 1e-4) t1 = min(t1, (top - ro.y) / rd.y);
  else if (ro.y > top) {
    if (rd.y > -1e-4) return 0.0;
    t0 = max(t0, (top - ro.y) / rd.y);
  }
  if (t1 <= t0) return 0.0;
  float u0 = t0 - tm;
  float u1 = t1 - tm;
  float integral = (1.0 - rmin2) * (u1 - u0) - a * (u1 * u1 * u1 - u0 * u0 * u0) / 3.0;
  // The top thins out instead of ending: judged a little way into the bank along the ray.
  float h = ro.y + rd.y * (t0 + min(90.0, (t1 - t0) * 0.5));
  float thin = 1.0 - smoothstep(top * 0.25, top, h);
  thin *= thin;
  // Deep inside there is no way out upwards either: the sky closes too.
  thin = mix(thin, 1.0, uFogDepth * 0.85);
  return uBankDensity * max(integral, 0.0) * thin;
}

vec3 envLanternGlow(vec3 ro, vec3 rd, float dist) {
  vec3 q = ro - uLanternPos;
  float b = dot(q, rd);
  float h = sqrt(max(dot(q, q) - b * b, 0.0) + 0.05);
  float integral = (atan((dist + b) / h) - atan(b / h)) / h;
  return uLanternColor * (integral * uLanternScatter);
}

vec3 envAir(vec3 color, vec3 rd, float dist) {
  float f = uFogDensity * dist;
  float clear = exp(-f * f);
  color = mix(envHorizon(rd), color, clear);
  float bank = envBank(cameraPosition, rd, dist);
  // From inside, the bank is not a pale wall but the dark closing in.
  vec3 bankCol = uBankColor * (1.0 - 0.5 * uFogDepth) * (1.0 + 2.2 * envLightningAt(rd));
  color = mix(bankCol, color, exp(-bank));
  return color + envLanternGlow(cameraPosition, rd, dist);
}

vec3 envFog(vec3 color, vec3 worldPos) {
  vec3 rd = worldPos - cameraPosition;
  float dist = length(rd);
  return envAir(color, rd / max(dist, 1e-4), dist);
}

/* Lamps carry further through haze than surfaces do, or a town across a lagoon would not exist. */
float envLightFog(vec3 worldPos) {
  vec3 rd = worldPos - cameraPosition;
  float dist = length(rd);
  float f = uFogDensity * dist * 0.62;
  float bank = envBank(cameraPosition, rd / max(dist, 1e-4), dist);
  return exp(-f * f) * exp(-bank * 0.8);
}
`;
