/**
 * Every lamp in the world, drawn as one batch of glows (one draw call), plus
 * the two small lists the other shaders need:
 *
 *  - the lamps whose streaks the water draws (the brightest few as seen from
 *    the camera; a lamp that is switched off leaves a gap in the water too)
 *  - the lamps near enough to light the jetty and the hull
 *
 * A glow's size has a floor in screen pixels, so a landmark across the lagoon
 * never shrinks to nothing; in thick air it grows a halo and dims.
 */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Mesh,
  ShaderMaterial,
  Vector2,
  Vector4,
  type IUniform,
  type PerspectiveCamera,
} from 'three';
import { ENV_GLSL, bankProfile, env, envUniforms } from './env';
import { AIR_GLSL } from './fog';
import { groupUniforms, lampUniforms, MAX_LAMPS } from './lit';
import { MAX_GROUPS, type LightRhythm, type LightShape } from './town';
import { WAVES_GLSL, waveHeight } from './waves';

/** A lamp in world space. */
export interface LightDef {
  x: number;
  y: number;
  z: number;
  /** sRGB hex. */
  color: number;
  /** Radius of the glow's core in metres. */
  size: number;
  power: number;
  shape: LightShape;
  rhythm: LightRhythm;
  period?: number;
  duty?: number;
  phase?: number;
  /** Index of its switch (TownState.index). */
  group: number;
  /** Lit only once its switch is at least this (0..1): the n-th boat of a gathering, the n-th lantern of a crowd. */
  after?: number;
  /** Never drawn smaller than this many pixels across its core: landmarks stay readable across the lagoon. */
  minPixels?: number;
  /** 0 = no streak on the water. */
  reflect?: number;
  spread?: number;
  /** Lights solid things near it. */
  casts?: boolean;
  /** y is measured from the moving water surface (floats, canoes). */
  floats?: boolean;
  /** Travels this far (dx, dy, dz) and starts again, every `movePeriod` seconds (headlights). */
  move?: readonly [number, number, number];
  movePeriod?: number;
}

const SHAPE_ID: Readonly<Record<LightShape, number>> = { point: 0, soft: 1, bar: 2, tall: 3, cross: 4, star: 5 };
const RHYTHM_ID: Readonly<Record<LightRhythm, number>> = { steady: 0, blink: 1, flicker: 2, pulse: 3, double: 4 };

/** The largest number of streaks the water shader can draw. Quality tiers use fewer. */
export const MAX_REFLECTIONS = 12;

export const reflectionUniforms = {
  /** xyz world position, w = width in metres of what the lamp stands for. */
  uRefPos: { value: Array.from({ length: MAX_REFLECTIONS }, () => new Vector4(0, -1000, 0, 0)) },
  /** Linear colour, already dimmed by distance, fog, switches and rhythm. */
  uRefCol: { value: Array.from({ length: MAX_REFLECTIONS }, () => new Color(0, 0, 0)) },
} satisfies Record<string, IUniform>;

/** Brightness 0..1 of a rhythm at time t. The shader below computes the same thing. */
export function rhythmAt(l: Pick<LightDef, 'rhythm' | 'period' | 'duty' | 'phase'>, t: number): number {
  const period = l.period ?? 1;
  const phase = l.phase ?? 0;
  switch (l.rhythm) {
    case 'steady':
      return 1;
    case 'blink': {
      const x = (((t / period + phase) % 1) + 1) % 1;
      const duty = l.duty ?? 0.5;
      const edge = 0.06;
      const on = Math.min(1, x / edge) * Math.min(1, Math.max(0, (duty - x) / edge));
      return Math.max(0, Math.min(1, on));
    }
    case 'flicker': {
      const a = t / period + phase * 6.283;
      return 0.8 + 0.12 * Math.sin(a * 6.283) + 0.08 * Math.sin(a * 17.3 + 1.3);
    }
    case 'pulse':
      return 0.5 + 0.5 * Math.sin((t / period + phase) * 6.283);
    case 'double': {
      // Two short flashes, then dark for the rest of the cycle.
      const x = ((((t + phase) % period) + period) % period);
      const flash = (from: number): number => Math.max(0, Math.min(1, (x - from) / 0.05)) * Math.max(0, Math.min(1, (from + 0.32 - x) / 0.05));
      return Math.max(flash(0), flash(0.62));
    }
  }
}

/** Fog bank along a straight line between two points (no ragged top: good enough for choosing lamps). */
export function bankBetween(ax: number, az: number, bx: number, bz: number): number {
  if (env.bankDensity <= 0) return 0;
  let sum = 0;
  const steps = 8;
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) / steps;
    sum += bankProfile(ax + (bx - ax) * t, az + (bz - az) * t);
  }
  return (sum / steps) * Math.hypot(bx - ax, bz - az) * env.bankDensity;
}

const vertexShader = /* glsl */ `
${ENV_GLSL}
${AIR_GLSL}
${WAVES_GLSL}
attribute vec2 aCorner;
attribute vec3 aColor;
attribute vec4 aShape;   // core radius (m), shape, group, floats
attribute vec4 aRhythm;  // type, period, duty, phase
attribute vec4 aMove;    // travel xyz, period
attribute vec2 aGate;    // lit only once the switch reaches x; y = smallest size in pixels (0 = the usual)
uniform float uGroupLit[${MAX_GROUPS}];
uniform vec2 uViewport;
uniform float uMinPixels;
varying vec2 vUv;
varying vec3 vColor;
varying float vShape;
varying float vHaze;

float rhythm(vec4 r) {
  float x = fract(uTime / max(r.y, 1e-3) + r.w);
  if (r.x < 0.5) return 1.0;
  if (r.x < 1.5) return clamp(x / 0.06, 0.0, 1.0) * clamp((r.z - x) / 0.06, 0.0, 1.0);
  if (r.x < 2.5) {
    float a = uTime / max(r.y, 1e-3) + r.w * 6.283;
    return 0.8 + 0.12 * sin(a * 6.283) + 0.08 * sin(a * 17.3 + 1.3);
  }
  if (r.x < 3.5) return 0.5 + 0.5 * sin((uTime / max(r.y, 1e-3) + r.w) * 6.283);
  float s = mod(uTime + r.w, max(r.y, 1e-3));
  float a = clamp(s / 0.05, 0.0, 1.0) * clamp((0.32 - s) / 0.05, 0.0, 1.0);
  float b = clamp((s - 0.62) / 0.05, 0.0, 1.0) * clamp((0.94 - s) / 0.05, 0.0, 1.0);
  return max(a, b);
}

void main() {
  vec3 c = position;
  float k = 1.0;
  float beat = rhythm(aRhythm);
  if (aMove.w > 0.0) {
    float ph = fract(uTime / aMove.w + aRhythm.w);
    c += aMove.xyz * ph;
    k = smoothstep(0.0, 0.04, ph) * smoothstep(1.0, 0.96, ph);
    beat = 1.0;
  }
  if (aShape.w > 0.5) c.y += uWaterLevel + waveHeight(c.xz, uTime) * uWaveScale;

  float sw = uGroupLit[int(aShape.z + 0.5)];
  float lit = (aGate.x > 0.0 ? step(aGate.x - 0.001, sw) : sw) * beat * k;
  vec4 mv = viewMatrix * vec4(c, 1.0);
  float dist = max(-mv.z, 0.01);

  // Thick air: the lamp dims and its halo swells.
  float air = airLightFog(c);
  float f = uFogDensity * dist;
  vHaze = clamp(1.0 - exp(-f * f * 0.9) + (1.0 - air) * 0.5 + uFogDepth * 0.6, 0.0, 1.0);

  // Authored sizes are the lamp's whole glow; the bright core is a good deal smaller.
  // Close to, a lamp is its glass and a little flare, not a ball of light.
  float close = smoothstep(12.0, 110.0, dist);
  float size = aShape.x * mix(0.2, 0.4, close);
  float pxPerMetre = uViewport.y * projectionMatrix[1][1] * 0.5 / dist;
  float minSize = max(uMinPixels, aGate.y) / pxPerMetre;
  float shrink = clamp(size / minSize, 0.0, 1.0);
  size = max(size, minSize);
  // A lamp held up to the minimum size gives away some brightness, but never all of it.
  float keep = mix(aGate.y > 0.0 ? 0.62 : 0.3, 1.0, shrink);

  vUv = aCorner;
  vShape = aShape.y;
  vColor = aColor * (lit * air * keep * mix(0.2, 0.6, close));
  float quad = size * (4.0 + 5.0 * vHaze);
  mv.xy += aCorner * quad;
  // Sit just in front of the wall or post the lamp hangs on.
  mv.z += min(dist * 0.012, 1.2);
  gl_Position = projectionMatrix * mv;
  if (lit <= 0.001 || mv.z > -0.3) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;

const fragmentShader = /* glsl */ `
varying vec2 vUv;
varying vec3 vColor;
varying float vShape;
varying float vHaze;
void main() {
  float reach = 4.0 + 5.0 * vHaze;
  vec2 p = vUv * reach;
  float r = length(p);
  float core;
  if (vShape < 0.5) {
    core = exp(-r * r * 1.5);
  } else if (vShape < 1.5) {
    core = exp(-r * r * 0.32) * 0.55;
  } else if (vShape < 2.5) {
    vec2 q = vec2(max(abs(p.x) - 1.7, 0.0), p.y * 2.4);
    core = exp(-dot(q, q) * 1.8);
  } else if (vShape < 3.5) {
    vec2 q = vec2(p.x * 2.4, max(abs(p.y) - 1.7, 0.0));
    core = exp(-dot(q, q) * 1.8);
  } else if (vShape < 4.5) {
    vec2 a = vec2(max(abs(p.x) - 1.25, 0.0), p.y * 2.6);
    vec2 b = vec2(p.x * 2.6, max(abs(p.y) - 1.25, 0.0));
    core = max(exp(-dot(a, a) * 2.2), exp(-dot(b, b) * 2.2));
  } else {
    core = exp(-r * r * 1.5);
    core += exp(-abs(p.y) * 7.0) * exp(-abs(p.x) * 0.75) * 0.3;
    core += exp(-abs(p.x) * 7.0) * exp(-abs(p.y) * 1.1) * 0.16;
  }
  // The halo: faint in clear air, wide and soft in fog.
  float halo = (0.025 + 0.3 * vHaze) / (1.0 + r * r * (0.9 - 0.75 * vHaze));
  float edge = smoothstep(reach, reach * 0.55, r);
  float a = (core * (1.0 - 0.45 * vHaze) + halo) * edge;
  gl_FragColor = vec4(vColor * a, 1.0);
}
`;

export interface Lights {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  readonly count: number;
  /** Choose the water's streaks and the lamps that light solid things. Call once per frame. */
  update(camera: PerspectiveCamera, time: number, viewportHeight: number, reflections: number): void;
  dispose(): void;
}

const lin = new Color();

export function createLights(defs: readonly LightDef[]): Lights {
  const n = defs.length;
  const position = new Float32Array(n * 12);
  const corner = new Float32Array(n * 8);
  const color = new Float32Array(n * 12);
  const shape = new Float32Array(n * 16);
  const rhythm = new Float32Array(n * 16);
  const move = new Float32Array(n * 16);
  const gate = new Float32Array(n * 8);
  const index = new Uint32Array(n * 6);
  const corners = [-1, -1, 1, -1, 1, 1, -1, 1];

  defs.forEach((l, i) => {
    lin.setHex(l.color);
    for (let v = 0; v < 4; v++) {
      const o = i * 4 + v;
      position.set([l.x, l.y, l.z], o * 3);
      corner.set([corners[v * 2] as number, corners[v * 2 + 1] as number], o * 2);
      color.set([lin.r * l.power, lin.g * l.power, lin.b * l.power], o * 3);
      shape.set([l.size, SHAPE_ID[l.shape], l.group, l.floats ? 1 : 0], o * 4);
      rhythm.set([RHYTHM_ID[l.rhythm], l.period ?? 1, l.duty ?? 0.5, l.phase ?? 0], o * 4);
      const m = l.move;
      move.set(m ? [m[0], m[1], m[2], l.movePeriod ?? 60] : [0, 0, 0, 0], o * 4);
      gate.set([l.after ?? 0, l.minPixels ?? 0], o * 2);
    }
    index.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
  });

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('aCorner', new BufferAttribute(corner, 2));
  geometry.setAttribute('aColor', new BufferAttribute(color, 3));
  geometry.setAttribute('aShape', new BufferAttribute(shape, 4));
  geometry.setAttribute('aRhythm', new BufferAttribute(rhythm, 4));
  geometry.setAttribute('aMove', new BufferAttribute(move, 4));
  geometry.setAttribute('aGate', new BufferAttribute(gate, 2));
  geometry.setIndex(new BufferAttribute(index, 1));

  const own = { uViewport: { value: new Vector2(1, 1) }, uMinPixels: { value: 1.15 } };
  const material = new ShaderMaterial({
    name: 'lamp-glows',
    uniforms: { ...envUniforms, ...groupUniforms, ...own },
    vertexShader,
    fragmentShader,
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
    depthTest: true,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = 'lamp-glows';
  mesh.frustumCulled = false;
  mesh.renderOrder = 20;

  const reflecting = defs.filter((l) => (l.reflect ?? 0) > 0 && !l.move);
  const casting = defs.filter((l) => l.casts && !l.move);
  const scored: Array<{ l: LightDef; score: number; gain: number }> = reflecting.map((l) => ({ l, score: 0, gain: 0 }));
  const castScored: Array<{ l: LightDef; d2: number }> = casting.map((l) => ({ l, d2: 0 }));
  const lit = groupUniforms.uGroupLit.value;

  const switchOf = (l: LightDef): number => {
    const sw = lit[l.group] ?? 1;
    return l.after ? (sw >= l.after - 0.001 ? 1 : 0) : sw;
  };

  const lampY = (l: LightDef, time: number): number =>
    l.floats ? l.y + env.waterLevel + waveHeight(l.x, l.z, time, env.waveScale) : l.y;

  return {
    mesh,
    count: n,
    update(camera, time, viewportHeight, reflections) {
      own.uViewport.value.set(viewportHeight * camera.aspect, viewportHeight);
      const cx = camera.position.x;
      const cz = camera.position.z;

      // Streaks on the water: the brightest lamps as seen from here.
      for (const s of scored) {
        const l = s.l;
        const on = switchOf(l) * rhythmAt(l, time);
        const dist = Math.hypot(l.x - cx, l.z - cz);
        const f = env.fogDensity * dist * 0.62;
        const air = Math.exp(-f * f) * Math.exp(-bankBetween(cx, cz, l.x, l.z) * 0.8);
        s.gain = on * air * l.power;
        // Near lamps win ties; a wide cluster counts for more than a single bulb.
        s.score = s.gain * (l.reflect ?? 0) * (1 + 60 / (40 + dist));
      }
      scored.sort((a, b) => b.score - a.score);
      const posU = reflectionUniforms.uRefPos.value;
      const colU = reflectionUniforms.uRefCol.value;
      const count = Math.min(reflections, MAX_REFLECTIONS);
      // The weakest lamp that made the cut is faded out, so lamps do not pop in and out.
      const floor = scored[count]?.score ?? 0;
      for (let i = 0; i < MAX_REFLECTIONS; i++) {
        const s = i < count ? scored[i] : undefined;
        const p = posU[i] as Vector4;
        const c = colU[i] as Color;
        if (!s || s.gain <= 1e-4) {
          p.set(0, -1000, 0, 0);
          c.setRGB(0, 0, 0);
          continue;
        }
        const fade = floor > 0 ? Math.min(1, (s.score - floor) / (floor * 0.5 + 1e-5)) : 1;
        p.set(s.l.x, lampY(s.l, time), s.l.z, s.l.spread ?? 0);
        c.setHex(s.l.color).multiplyScalar(s.gain * fade);
      }

      // Lamps that light the jetty and the hull: the nearest few.
      for (const s of castScored) {
        const l = s.l;
        s.d2 = (l.x - cx) * (l.x - cx) + (l.z - cz) * (l.z - cz);
      }
      castScored.sort((a, b) => a.d2 - b.d2);
      const lp = lampUniforms.uLampPos.value;
      const lc = lampUniforms.uLampCol.value;
      for (let i = 0; i < MAX_LAMPS; i++) {
        const s = castScored[i];
        const p = lp[i] as Vector4;
        const c = lc[i] as Color;
        if (!s || s.d2 > 220 * 220) {
          p.set(0, -1000, 0, 1);
          c.setRGB(0, 0, 0);
          continue;
        }
        const l = s.l;
        const on = switchOf(l) * rhythmAt(l, time);
        p.set(l.x, lampY(l, time), l.z, 3.2 + l.size * 2.2);
        c.setHex(l.color).multiplyScalar(on * l.power * 1.5);
      }
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
