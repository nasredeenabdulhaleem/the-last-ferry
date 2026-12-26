/**
 * The one shared description of the night.
 *
 * Everything that draws (water, sky, fog, the boat's lights, later the town
 * and the finishing pass) reads the same values from here, so light, sky, fog
 * and water always agree. Nothing else in the project should keep its own copy
 * of a fog colour or a moon direction.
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
 * (0xrrggbb); in uniforms they are linear working-space colours.
 */
import { Color, Vector3, type IUniform } from 'three';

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

  /** Colour the world fades to with distance. The sky's horizon uses it too. */
  fogColor: number;
  /** Exponential-squared fog density per metre: fog = 1 - exp(-(density * distance)^2). */
  fogDensity: number;
  /** 0..1. Drains colour from the picture (used inside the fog bank). */
  desaturate: number;

  /** Sky colour straight up. */
  skyZenith: number;
  /** Sky colour just above the horizon haze. */
  skyHorizon: number;
  /** 0..1 brightness of the stars. */
  starIntensity: number;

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

  /** 0..1 amount of rain (rain rings and streaks arrive in phase 2). */
  rain: number;
  /** 0..1 current flash of lightning; the weather system pulses it. */
  lightning: number;
}

/** Deep blue-green night and warm lantern gold: the base palette. */
export const PALETTE = {
  nightDeep: 0x04161c,
  nightTeal: 0x0b3138,
  nightHaze: 0x16434a,
  moonSilver: 0xa9c8cf,
  lanternGold: 0xffb65c,
} as const;

export const ENV_DEFAULTS: Readonly<Env> = Object.freeze({
  weather: 'clear',
  timeOfNight: 0,
  waterLevel: 0,
  waveScale: 1,
  fogColor: PALETTE.nightHaze,
  fogDensity: 0.0075,
  desaturate: 0,
  skyZenith: 0x020a10,
  skyHorizon: 0x0f3b44,
  starIntensity: 1,
  moonDir: [-0.36, 0.23, 0.9],
  moonColor: PALETTE.moonSilver,
  moonIntensity: 1,
  ambientColor: 0x2c5a66,
  ambientIntensity: 0.55,
  waterDeep: 0x031116,
  waterScatter: 0x0e4a4c,
  lanternColor: PALETTE.lanternGold,
  lanternIntensity: 1,
  rain: 0,
  lightning: 0,
}) as Readonly<Env>;

/** What each weather changes, on top of the defaults. */
export const WEATHER_PRESETS: Readonly<Record<Weather, Partial<Env>>> = {
  clear: {},
  mist: {
    fogDensity: 0.022,
    fogColor: 0x24525a,
    starIntensity: 0.15,
    moonIntensity: 0.6,
    waveScale: 0.6,
  },
  'heat-lightning': {
    fogDensity: 0.009,
    skyHorizon: 0x1a3a48,
    starIntensity: 0.5,
    waveScale: 0.8,
  },
  drizzle: {
    fogDensity: 0.014,
    fogColor: 0x1b3f47,
    starIntensity: 0,
    moonIntensity: 0.35,
    rain: 0.4,
    waveScale: 1.1,
  },
  storm: {
    fogDensity: 0.018,
    fogColor: 0x142f36,
    skyHorizon: 0x0c2a31,
    starIntensity: 0,
    moonIntensity: 0.12,
    ambientIntensity: 0.4,
    rain: 1,
    waveScale: 2.4,
  },
  calm: {
    fogDensity: 0.006,
    waveScale: 0.12,
    starIntensity: 1,
  },
};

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
  uFogColor: { value: new Color() },
  uFogDensity: { value: 0 },
  uDesaturate: { value: 0 },
  uSkyZenith: { value: new Color() },
  uSkyHorizon: { value: new Color() },
  uStarIntensity: { value: 1 },
  uMoonDir: { value: new Vector3(0, 1, 0) },
  /** Moon colour already multiplied by its intensity. */
  uMoonColor: { value: new Color() },
  /** Ambient colour already multiplied by its intensity. */
  uAmbient: { value: new Color() },
  uWaterDeep: { value: new Color() },
  uWaterScatter: { value: new Color() },
  /** World position of the lantern. The boat writes it every frame. */
  uLanternPos: { value: new Vector3(0, 3, 0) },
  /** Lantern colour already multiplied by its intensity. */
  uLanternColor: { value: new Color() },
  uRain: { value: 0 },
  uLightning: { value: 0 },
} satisfies Record<string, IUniform>;

const listeners = new Set<(e: Readonly<Env>) => void>();

/** Called after every `setEnv`. Returns a function that removes the listener. */
export function onEnvChange(fn: (e: Readonly<Env>) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Copy `env` into `envUniforms`. `setEnv` does this for you. */
export function syncEnvUniforms(): void {
  const u = envUniforms;
  u.uWaterLevel.value = env.waterLevel;
  u.uWaveScale.value = env.waveScale;
  u.uFogColor.value.setHex(env.fogColor);
  u.uFogDensity.value = env.fogDensity;
  u.uDesaturate.value = env.desaturate;
  u.uSkyZenith.value.setHex(env.skyZenith);
  u.uSkyHorizon.value.setHex(env.skyHorizon);
  u.uStarIntensity.value = env.starIntensity;
  u.uMoonDir.value.set(...env.moonDir).normalize();
  u.uMoonColor.value.setHex(env.moonColor).multiplyScalar(env.moonIntensity);
  u.uAmbient.value.setHex(env.ambientColor).multiplyScalar(env.ambientIntensity);
  u.uWaterDeep.value.setHex(env.waterDeep);
  u.uWaterScatter.value.setHex(env.waterScatter);
  u.uLanternColor.value.setHex(env.lanternColor).multiplyScalar(env.lanternIntensity);
  u.uRain.value = env.rain;
  u.uLightning.value = env.lightning;
}

/**
 * Change part of the night. If `weather` is in the patch, the defaults and
 * that weather's preset are applied first (keeping the current water level and
 * time of night), then the rest of the patch on top.
 */
export function setEnv(patch: Partial<Env>): Readonly<Env> {
  if (patch.weather !== undefined) {
    if (!WEATHERS.includes(patch.weather)) throw new Error(`Unknown weather: ${String(patch.weather)}`);
    const keep = { waterLevel: env.waterLevel, timeOfNight: env.timeOfNight };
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
 * GLSL shared by every env-aware shader: uniform declarations plus the three
 * functions that keep sky, fog and water consistent.
 *
 *  - `envSky(dir)`: sky colour in a world direction (also used for water reflections)
 *  - `envFog(color, distance, viewDir)`: fade to the horizon colour in the view
 *    direction (viewDir points from the camera to the surface); same curve as scene.fog
 *  - `envFinish(color)`: last step before output (colour drain in the fog bank)
 */
export const ENV_GLSL = /* glsl */ `
uniform float uTime;
uniform float uWaterLevel;
uniform float uWaveScale;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uDesaturate;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform float uStarIntensity;
uniform vec3 uMoonDir;
uniform vec3 uMoonColor;
uniform vec3 uAmbient;
uniform vec3 uWaterDeep;
uniform vec3 uWaterScatter;
uniform vec3 uLanternPos;
uniform vec3 uLanternColor;
uniform float uRain;
uniform float uLightning;

float envFogAmount(float dist) {
  float f = uFogDensity * dist;
  return 1.0 - exp(-f * f);
}

vec3 envSky(vec3 dir) {
  float y = max(dir.y, 0.0);
  vec3 sky = mix(uSkyHorizon, uSkyZenith, pow(y, 0.45));
  // Haze band: the horizon is exactly the fog colour, and thicker fog climbs higher.
  float hazeTop = clamp(0.05 + uFogDensity * 9.0, 0.05, 0.9);
  float haze = 1.0 - smoothstep(0.0, hazeTop, y);
  // Soft moon glow, scattered wider when the air is thick.
  float m = max(dot(dir, uMoonDir), 0.0);
  vec3 glow = uMoonColor * (pow(m, 48.0) * 0.22 + pow(m, 6.0) * 0.05);
  sky += glow;
  sky = mix(sky, uFogColor + glow * 0.6, haze);
  sky += uLightning * vec3(0.35, 0.4, 0.55) * (0.3 + 0.7 * (1.0 - y));
  return sky;
}

vec3 envFog(vec3 color, float dist, vec3 viewDir) {
  // Fade to the sky at the horizon in the direction we are looking, so distant
  // water meets the sky without a seam (moon glow and lightning included).
  vec3 level = normalize(vec3(viewDir.x, 0.0, viewDir.z) + vec3(0.0, 1e-4, 0.0));
  return mix(color, envSky(level), envFogAmount(dist));
}

vec3 envFinish(vec3 color) {
  float l = dot(color, vec3(0.2126, 0.7152, 0.0722));
  return mix(color, vec3(l), uDesaturate);
}
`;
