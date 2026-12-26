/**
 * The lagoon swell. One table of waves drives both the water shader (GLSL is
 * generated from the table below) and anything in TypeScript that has to sit
 * on the surface (the boat, later the jetty steps and floating props).
 *
 * The surface is a plain sum of sines with no sideways displacement, so the
 * height at a world position is exact and cheap to sample on the CPU:
 *
 *   height(p, t) = scale * sum_i( amp_i * sin(dot(p, k_i) - omega_i * t + phase_i) )
 *
 * World units are metres, +Y is up, the water plane is X/Z.
 */

export interface Wave {
  /** Direction of travel in degrees, measured from +X towards +Z. */
  readonly dirDeg: number;
  /** Crest to crest distance in metres. */
  readonly wavelength: number;
  /** Height of the crest above the mean surface in metres. */
  readonly amplitude: number;
  /** Phase offset in radians. */
  readonly phase: number;
}

/** Waves large enough to move geometry and the boat. */
export const SWELL: readonly Wave[] = [
  { dirDeg: 18, wavelength: 41, amplitude: 0.3, phase: 0.0 },
  { dirDeg: -32, wavelength: 23, amplitude: 0.15, phase: 1.7 },
  { dirDeg: 64, wavelength: 12.5, amplitude: 0.07, phase: 4.1 },
  { dirDeg: -78, wavelength: 7.1, amplitude: 0.035, phase: 2.6 },
];

/** Small ripples. They only bend the shading normal, never the geometry. */
export const RIPPLES: readonly Wave[] = [
  { dirDeg: 37, wavelength: 3.1, amplitude: 0.014, phase: 0.9 },
  { dirDeg: -51, wavelength: 1.9, amplitude: 0.009, phase: 3.3 },
  { dirDeg: 105, wavelength: 1.15, amplitude: 0.005, phase: 5.2 },
  { dirDeg: -14, wavelength: 0.72, amplitude: 0.003, phase: 2.0 },
];

/** The swell is slower than real deep water so the night feels heavy and calm. */
export const WAVE_TIME_SCALE = 0.55;
const GRAVITY = 9.81;

export interface WaveTerm {
  readonly kx: number;
  readonly kz: number;
  readonly omega: number;
  readonly amplitude: number;
  readonly phase: number;
}

/** Round to the precision written into the shader so CPU and GPU use identical numbers. */
const r6 = (n: number): number => Number(n.toFixed(6));

export function toTerm(w: Wave): WaveTerm {
  const k = (Math.PI * 2) / w.wavelength;
  const a = (w.dirDeg * Math.PI) / 180;
  return {
    kx: r6(Math.cos(a) * k),
    kz: r6(Math.sin(a) * k),
    omega: r6(Math.sqrt(GRAVITY * k) * WAVE_TIME_SCALE),
    amplitude: r6(w.amplitude),
    phase: r6(w.phase),
  };
}

export const SWELL_TERMS: readonly WaveTerm[] = SWELL.map(toTerm);
export const RIPPLE_TERMS: readonly WaveTerm[] = RIPPLES.map(toTerm);

/** Largest possible swell height for scale 1 (all crests aligned). */
export const SWELL_MAX_HEIGHT = SWELL_TERMS.reduce((s, w) => s + w.amplitude, 0);

/** Height of the swell above the mean water level at world (x, z), time t seconds. */
export function waveHeight(x: number, z: number, t: number, scale = 1): number {
  let h = 0;
  for (const w of SWELL_TERMS) {
    h += w.amplitude * Math.sin(x * w.kx + z * w.kz - w.omega * t + w.phase);
  }
  return h * scale;
}

/** Slope of the swell: [dh/dx, dh/dz]. */
export function waveSlope(x: number, z: number, t: number, scale = 1): [number, number] {
  let dx = 0;
  let dz = 0;
  for (const w of SWELL_TERMS) {
    const c = w.amplitude * Math.cos(x * w.kx + z * w.kz - w.omega * t + w.phase);
    dx += c * w.kx;
    dz += c * w.kz;
  }
  return [dx * scale, dz * scale];
}

const f = (n: number): string => n.toFixed(6);

function heightLines(terms: readonly WaveTerm[]): string {
  return terms
    .map(
      (w) =>
        `  h += ${f(w.amplitude)} * sin(dot(p, vec2(${f(w.kx)}, ${f(w.kz)})) - ${f(w.omega)} * t + ${f(w.phase)});`,
    )
    .join('\n');
}

function slopeLines(terms: readonly WaveTerm[]): string {
  return terms
    .map(
      (w) =>
        `  s += vec2(${f(w.kx)}, ${f(w.kz)}) * (${f(w.amplitude)} * cos(dot(p, vec2(${f(w.kx)}, ${f(w.kz)})) - ${f(w.omega)} * t + ${f(w.phase)}));`,
    )
    .join('\n');
}

/**
 * GLSL for the same waves. `p` is world XZ in metres, `t` is seconds.
 * Multiply the results by the env wave scale, exactly as the TS functions do.
 */
export const WAVES_GLSL = /* glsl */ `
float waveHeight(vec2 p, float t) {
  float h = 0.0;
${heightLines(SWELL_TERMS)}
  return h;
}
vec2 waveSlope(vec2 p, float t) {
  vec2 s = vec2(0.0);
${slopeLines(SWELL_TERMS)}
  return s;
}
vec2 rippleSlope(vec2 p, float t) {
  vec2 s = vec2(0.0);
${slopeLines(RIPPLE_TERMS)}
  return s;
}
`;
