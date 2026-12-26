/**
 * Sounds that are worked out once, in plain JavaScript, and then played from
 * memory: noise, the bell, one loop of the engine, the frogs and insects, rain
 * on the canopy, thunder, wood creaks, the generators, and the echo of the
 * open lagoon. Playing a stored sound costs a phone almost nothing, however
 * complicated it was to make.
 *
 * Everything here is original and comes from arithmetic: sine waves, random
 * numbers and simple filters. No recordings. No Web Audio either, so the
 * tests can check these sounds directly.
 *
 * All functions take the sample rate and return Float32Array samples in -1..1.
 */
import { clamp, rng, type Rng } from './util';

const TAU = Math.PI * 2;

function normalize(x: Float32Array, target: number): Float32Array {
  let p = 0;
  for (let i = 0; i < x.length; i++) p = Math.max(p, Math.abs(x[i] as number));
  if (p > 0) {
    const k = target / p;
    for (let i = 0; i < x.length; i++) x[i] = (x[i] as number) * k;
  }
  return x;
}

function fadeEnds(x: Float32Array, sr: number, inSec: number, outSec: number): void {
  const a = Math.min(x.length, Math.floor(inSec * sr));
  const b = Math.min(x.length, Math.floor(outSec * sr));
  for (let i = 0; i < a; i++) x[i] = (x[i] as number) * (i / a);
  for (let i = 0; i < b; i++) {
    const j = x.length - 1 - i;
    x[j] = (x[j] as number) * (i / b);
  }
}

/** Blend the end of a sound into its start so it can repeat without a click. Returns a shorter array. */
export function makeLoop(x: Float32Array, fade: number): Float32Array {
  const n = x.length - fade;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = x[i] as number;
  for (let i = 0; i < fade; i++) {
    const t = i / fade;
    out[i] = (x[i] as number) * Math.sin((t * Math.PI) / 2) + (x[n + i] as number) * Math.cos((t * Math.PI) / 2);
  }
  return out;
}

/** One-pole low-pass, in place. */
function lowpass(x: Float32Array, sr: number, hz: number): void {
  const a = 1 - Math.exp((-TAU * hz) / sr);
  let y = 0;
  for (let i = 0; i < x.length; i++) {
    y += a * ((x[i] as number) - y);
    x[i] = y;
  }
}

/** Two-pole band-pass (resonator), returns a new array. */
function resonate(x: Float32Array, sr: number, hz: number, q: number): Float32Array {
  const w = (TAU * hz) / sr;
  const alpha = Math.sin(w) / (2 * q);
  const b0 = alpha;
  const a0 = 1 + alpha;
  const a1 = -2 * Math.cos(w);
  const a2 = 1 - alpha;
  const out = new Float32Array(x.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const xi = x[i] as number;
    const y = (b0 * xi - b0 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1;
    x1 = xi;
    y2 = y1;
    y1 = y;
    out[i] = y;
  }
  return out;
}

export function whiteNoise(sr: number, seconds: number, seed = 1): Float32Array {
  const r = rng(seed);
  const x = new Float32Array(Math.floor(sr * seconds));
  for (let i = 0; i < x.length; i++) x[i] = r() * 2 - 1;
  return x;
}

/** Deep, soft noise (each sample a small step from the last). Loops cleanly. */
export function brownNoise(sr: number, seconds: number, seed = 2): Float32Array {
  const r = rng(seed);
  const fade = Math.floor(sr * 0.25);
  const x = new Float32Array(Math.floor(sr * seconds) + fade);
  let y = 0;
  for (let i = 0; i < x.length; i++) {
    y = (y + (r() * 2 - 1) * 0.04) * 0.998;
    x[i] = y;
  }
  return normalize(makeLoop(x, fade), 0.9);
}

/**
 * The brass bell. A struck bell is not a musical note with tidy overtones: its
 * partials sit at uneven ratios (a deep "hum" an octave below, a minor third,
 * a fifth, then closer and closer above), each dying at its own speed, the
 * high ones fastest. The lowest partials are doubled a hair apart, which gives
 * the slow shimmer of a real bell that is never perfectly round.
 */
export const BELL_PARTIALS: readonly { ratio: number; amp: number; decay: number }[] = [
  { ratio: 0.5, amp: 0.3, decay: 7.5 },
  { ratio: 1.0, amp: 1.0, decay: 5.5 },
  { ratio: 1.183, amp: 0.55, decay: 4.4 },
  { ratio: 1.506, amp: 0.32, decay: 3.4 },
  { ratio: 2.0, amp: 0.6, decay: 2.9 },
  { ratio: 2.514, amp: 0.3, decay: 2.1 },
  { ratio: 2.662, amp: 0.22, decay: 1.8 },
  { ratio: 3.011, amp: 0.28, decay: 1.5 },
  { ratio: 4.166, amp: 0.18, decay: 1.0 },
  { ratio: 5.433, amp: 0.12, decay: 0.7 },
  { ratio: 6.796, amp: 0.08, decay: 0.45 },
];
/** Strike note of the bell: the D above middle C, the home note of the score. */
export const BELL_HZ = 587.33;

export function bell(sr: number, hz = BELL_HZ, seconds = 7): Float32Array {
  const x = new Float32Array(Math.floor(sr * seconds));
  const r = rng(77);
  BELL_PARTIALS.forEach((p, index) => {
    const twins = index < 5 ? [1, 1.0017] : [1];
    twins.forEach((detune, t) => {
      const f = hz * p.ratio * detune;
      if (f > sr * 0.45) return;
      const amp = p.amp * (t === 0 ? 1 : 0.45);
      const phase = r() * TAU;
      const k = 6.91 / p.decay; // falls 60 dB in `decay` seconds
      const w = (TAU * f) / sr;
      for (let i = 0; i < x.length; i++) {
        const time = i / sr;
        x[i] = (x[i] as number) + amp * Math.exp(-k * time) * Math.sin(w * i + phase);
      }
    });
  });
  // The clapper: a few milliseconds of bright noise.
  const strike = Math.floor(sr * 0.012);
  for (let i = 0; i < strike; i++) {
    x[i] = (x[i] as number) + (r() * 2 - 1) * 0.6 * Math.pow(1 - i / strike, 2);
  }
  fadeEnds(x, sr, 0.0015, 0.2);
  return normalize(x, 0.85);
}

/** Firings per second in the stored engine loop, at idle. */
export const ENGINE_IDLE_HZ = 6;
export const ENGINE_LOOP_SECONDS = 2;

/**
 * Two seconds of an old single-cylinder diesel at idle: twelve firings, each a
 * low thump with a puff of exhaust and a small valve clack between. No two
 * firings are quite the same, and every second one is a little weaker, which
 * is what makes it putter instead of buzz. The loop is played faster as the
 * throttle opens.
 */
export function engineLoop(sr: number, seed = 5): Float32Array {
  const n = Math.floor(sr * ENGINE_LOOP_SECONDS);
  const x = new Float32Array(n);
  const r = rng(seed);
  const noise = whiteNoise(sr, 0.2, seed + 1);
  lowpass(noise, sr, 1400);
  const firings = ENGINE_IDLE_HZ * ENGINE_LOOP_SECONDS;
  const add = (index: number, value: number): void => {
    const j = ((index % n) + n) % n;
    x[j] = (x[j] as number) + value;
  };
  for (let k = 0; k < firings; k++) {
    const start = Math.floor(((k + (r() - 0.5) * 0.05) / ENGINE_IDLE_HZ) * sr);
    const strength = (k % 2 === 0 ? 1 : 0.78) * (0.9 + r() * 0.2);
    const f0 = 92 + r() * 10;
    // Thump: a low tone that drops as the stroke ends.
    let phase = 0;
    const thumpLen = Math.floor(sr * 0.12);
    for (let i = 0; i < thumpLen; i++) {
      const t = i / sr;
      const f = 46 + (f0 - 46) * Math.exp(-t / 0.03);
      phase += (TAU * f) / sr;
      const env = Math.exp(-t / 0.04) * Math.min(1, i / (sr * 0.002));
      // Overtones on the thump, so it still reads as an engine on a small speaker with no bass.
      const s = Math.sin(phase) + 0.6 * Math.sin(2 * phase) + 0.4 * Math.sin(3 * phase) + 0.25 * Math.sin(4 * phase);
      add(start + i, strength * 0.6 * env * s);
    }
    // Exhaust: a short soft puff, a moment later.
    const puffLen = Math.floor(sr * 0.07);
    const offset = Math.floor(r() * (noise.length - puffLen));
    const puffStart = start + Math.floor(sr * 0.012);
    for (let i = 0; i < puffLen; i++) {
      const t = i / sr;
      const env = Math.exp(-t / 0.018) * Math.min(1, i / (sr * 0.003));
      add(puffStart + i, strength * 2.6 * env * (noise[offset + i] as number));
    }
    // Valve clack halfway to the next firing.
    const clackStart = start + Math.floor((sr / ENGINE_IDLE_HZ) * (0.5 + (r() - 0.5) * 0.06));
    const clackLen = Math.floor(sr * 0.02);
    const cf = 1250 + r() * 300;
    for (let i = 0; i < clackLen; i++) {
      const t = i / sr;
      add(clackStart + i, 0.05 * Math.exp(-t / 0.004) * Math.sin(TAU * cf * t));
    }
  }
  // The hull humming along with it.
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    x[i] = (x[i] as number) + 0.07 * Math.sin(TAU * 36 * t) + 0.03 * Math.sin(TAU * 72 * t + 1);
  }
  return normalize(x, 0.85);
}

export const NIGHTLIFE_SECONDS = 11;

/**
 * Frogs and night insects, eleven seconds that repeat: small reed frogs that
 * call in quick runs of clicks, two bigger frogs with a low "wonk", crickets
 * that chirp steadily, and a thin high shimmer. Made as a left and a right
 * channel so the shore has some width.
 */
export function nightlifeLoop(sr: number, seed = 11): [Float32Array, Float32Array] {
  const n = Math.floor(sr * NIGHTLIFE_SECONDS);
  const left = new Float32Array(n);
  const right = new Float32Array(n);
  const r = rng(seed);
  const add = (index: number, value: number, pan: number): void => {
    const j = ((index % n) + n) % n;
    left[j] = (left[j] as number) + value * Math.cos(((pan + 1) * Math.PI) / 4);
    right[j] = (right[j] as number) + value * Math.sin(((pan + 1) * Math.PI) / 4);
  };
  const tone = (start: number, seconds: number, hz: number, amp: number, pan: number, glide = 0, buzz = 0): void => {
    const len = Math.floor(seconds * sr);
    let phase = r() * TAU;
    for (let i = 0; i < len; i++) {
      const u = i / len;
      const env = Math.sin(Math.PI * u) ** 2;
      phase += (TAU * hz * (1 + glide * u)) / sr;
      const am = buzz > 0 ? 0.55 + 0.45 * Math.sin((TAU * buzz * i) / sr) : 1;
      add(start + i, amp * env * am * (Math.sin(phase) + 0.25 * Math.sin(2 * phase)), pan);
    }
  };

  // Reed frogs: runs of short clicks.
  for (let v = 0; v < 6; v++) {
    const hz = 1900 + r() * 1300;
    const pan = r() * 2 - 1;
    const amp = 0.1 + r() * 0.25;
    const pulseHz = 13 + r() * 9;
    let t = r() * 2;
    while (t < NIGHTLIFE_SECONDS) {
      const pulses = 3 + Math.floor(r() * 5);
      for (let k = 0; k < pulses; k++) {
        tone(Math.floor((t + k / pulseHz) * sr), 0.028, hz * (1 + (r() - 0.5) * 0.02), amp * (0.7 + 0.3 * r()), pan);
      }
      t += pulses / pulseHz + 0.7 + r() * 1.9;
    }
  }
  // Two big frogs.
  for (let v = 0; v < 2; v++) {
    const hz = 300 + r() * 170;
    const pan = r() * 1.6 - 0.8;
    let t = 0.5 + r() * 3;
    while (t < NIGHTLIFE_SECONDS - 0.3) {
      tone(Math.floor(t * sr), 0.13 + r() * 0.05, hz, 0.3, pan, 0.18, 55 + r() * 20);
      if (r() < 0.4) tone(Math.floor((t + 0.24) * sr), 0.12, hz * 0.97, 0.22, pan, 0.18, 60);
      t += 2.2 + r() * 2.6;
    }
  }
  // Crickets: three clicks, again and again.
  for (let v = 0; v < 3; v++) {
    const hz = 4200 + r() * 1100;
    const pan = r() * 2 - 1;
    const amp = 0.05 + r() * 0.06;
    const period = 0.34 + r() * 0.14;
    let t = r() * period;
    while (t < NIGHTLIFE_SECONDS) {
      // A cricket rests now and then.
      if (r() < 0.93) {
        for (let k = 0; k < 3; k++) tone(Math.floor((t + k * 0.017) * sr), 0.012, hz, amp, pan);
      }
      t += period * (1 + (r() - 0.5) * 0.03);
    }
  }
  // Shimmer: many insects too far away to tell apart.
  const fade = Math.floor(sr * 0.3);
  const hiss = whiteNoise(sr, NIGHTLIFE_SECONDS + 0.3, seed + 3);
  const band = makeLoop(resonate(hiss, sr, 6400, 9), fade);
  for (let i = 0; i < n; i++) {
    const am = 0.6 + 0.4 * Math.sin((TAU * 38 * i) / sr);
    const s = (band[i] as number) * am * 0.35;
    left[i] = (left[i] as number) + s;
    right[i] = (right[i] as number) + s * 0.8;
  }
  let p = 0;
  for (let i = 0; i < n; i++) p = Math.max(p, Math.abs(left[i] as number), Math.abs(right[i] as number));
  const k = p > 0 ? 0.7 / p : 1;
  for (let i = 0; i < n; i++) {
    left[i] = (left[i] as number) * k;
    right[i] = (right[i] as number) * k;
  }
  return [left, right];
}

export const ROOF_SECONDS = 4;

/** Rain on the canopy: four seconds of separate drops, each a tiny tap on taut canvas or tin. Loops. */
export function roofLoop(sr: number, seed = 21): Float32Array {
  const n = Math.floor(sr * ROOF_SECONDS);
  const x = new Float32Array(n);
  const r = rng(seed);
  const drops = Math.floor(ROOF_SECONDS * 70);
  for (let d = 0; d < drops; d++) {
    const start = Math.floor(r() * n);
    const heavy = r() < 0.25;
    const hz = heavy ? 280 + r() * 380 : 1300 + r() * 2600;
    const decay = heavy ? 0.018 + r() * 0.012 : 0.003 + r() * 0.006;
    const amp = (heavy ? 0.7 : 0.5) * (0.15 + 0.85 * r() * r());
    const len = Math.floor(decay * 6 * sr);
    const phase = r() * TAU;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const j = (start + i) % n;
      x[j] = (x[j] as number) + amp * Math.exp(-t / decay) * Math.sin(TAU * hz * t + phase);
    }
  }
  return normalize(x, 0.7);
}

/**
 * Distant thunder. Deep filtered noise under a slow, lumpy envelope: it swells
 * for half a second before it is loud at all, so it can never startle, and it
 * has no crack, only the roll.
 */
export function thunder(sr: number, seed = 31, seconds = 8): Float32Array {
  const n = Math.floor(sr * seconds);
  const r = rng(seed);
  const x = new Float32Array(n);
  let y = 0;
  for (let i = 0; i < n; i++) {
    const w = r() * 2 - 1;
    y = (y + w * 0.05) * 0.997;
    // Mostly deep rumble, with some rougher grain on top of it.
    x[i] = y + w * 1.6;
  }
  // Not only sub-bass: a phone's small speaker has to be able to carry it.
  lowpass(x, sr, 420);
  lowpass(x, sr, 700);
  const env = new Float32Array(n);
  const bumps = 4 + Math.floor(r() * 3);
  for (let b = 0; b < bumps; b++) {
    const at = (b === 0 ? 0.2 : 0.2 + r() * seconds * 0.45) * sr;
    const rise = (0.45 + r() * 0.5) * sr;
    const fall = (1.1 + r() * 1.8) * sr;
    const amp = b === 0 ? 0.8 : 0.4 + r() * 0.6;
    for (let i = Math.floor(at); i < n; i++) {
      const d = i - at;
      const e = d < rise ? 0.5 - 0.5 * Math.cos((Math.PI * d) / rise) : Math.exp(-(d - rise) / fall);
      env[i] = (env[i] as number) + amp * e;
    }
  }
  for (let i = 0; i < n; i++) x[i] = (x[i] as number) * (env[i] as number);
  fadeEnds(x, sr, 0.3, 1.5);
  return normalize(x, 0.8);
}

/**
 * A wood creak. Old timber does not slide, it sticks and slips: a run of tiny
 * knocks that speeds up or slows down, ringing through the plank. Each `seed`
 * gives a different creak.
 */
export function creak(sr: number, seed = 41): Float32Array {
  const r = rng(seed);
  const seconds = 0.35 + r() * 0.55;
  const n = Math.floor(sr * (seconds + 0.15));
  const knocks = new Float32Array(n);
  const from = 28 + r() * 30;
  const to = from * (r() < 0.5 ? 1.6 + r() * 0.8 : 0.55 + r() * 0.2);
  let t = 0;
  while (t < seconds) {
    const u = t / seconds;
    const i = Math.floor(t * sr);
    const env = Math.sin(Math.PI * Math.min(1, u * 1.05)) ** 0.7;
    knocks[i] = (0.6 + 0.4 * r()) * env * (r() < 0.5 ? 1 : -1);
    const rate = from + (to - from) * u;
    t += (1 / rate) * (0.8 + 0.4 * r());
  }
  const f1 = 380 + r() * 420;
  const f2 = 1200 + r() * 1300;
  const a = resonate(knocks, sr, f1, 14);
  const b = resonate(knocks, sr, f2, 18);
  const c = resonate(knocks, sr, f1 * 2.76, 20);
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = (a[i] as number) + 0.55 * (b[i] as number) + 0.3 * (c[i] as number);
  fadeEnds(x, sr, 0.002, 0.08);
  return normalize(x, 0.7);
}

export const GENERATOR_SECONDS = 2;

/** A petrol generator somewhere in the town: a rough low drone with a flutter in it. Loops. */
export function generatorLoop(sr: number, seed = 51): Float32Array {
  const n = Math.floor(sr * GENERATOR_SECONDS);
  const x = new Float32Array(n);
  const fade = Math.floor(sr * 0.2);
  const hiss = whiteNoise(sr, GENERATOR_SECONDS + 0.2, seed);
  lowpass(hiss, sr, 1300);
  const rattle = makeLoop(hiss, fade);
  const base = 24.5; // 49 whole turns in two seconds, so the loop closes
  const harmonics: readonly [number, number][] = [
    [2, 1],
    [3, 0.35],
    [4, 0.6],
    [6, 0.45],
    [8, 0.4],
    [10, 0.3],
    [12, 0.25],
    [16, 0.2],
    [20, 0.12],
  ];
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let s = 0;
    for (const [h, amp] of harmonics) s += amp * Math.sin(TAU * base * h * t + h);
    const flutter = 0.8 + 0.2 * Math.sin(TAU * 12.5 * t) + 0.08 * Math.sin(TAU * 3 * t);
    x[i] = s * flutter + 1.2 * (rattle[i] as number) * (0.6 + 0.4 * Math.sin(TAU * 24.5 * t));
  }
  return normalize(x, 0.6);
}

/**
 * The echo of open water with a shore somewhere: used as the impulse response
 * of the one shared reverb. Noise that dies away over about two seconds and
 * gets duller as it goes, different in each ear.
 */
export function reverbImpulse(sr: number, seconds = 2.2, seed = 61): [Float32Array, Float32Array] {
  const make = (r: Rng): Float32Array => {
    const n = Math.floor(sr * seconds);
    const x = new Float32Array(n);
    const pre = Math.floor(sr * 0.012);
    let y = 0;
    for (let i = pre; i < n; i++) {
      const t = (i - pre) / sr;
      const u = t / seconds;
      // Duller with time: the filter closes from wide open to about 1.2 kHz.
      const hz = 9000 * Math.pow(1200 / 9000, clamp(u * 1.4, 0, 1));
      const a = 1 - Math.exp((-TAU * hz) / sr);
      y += a * (r() * 2 - 1 - y);
      x[i] = y * Math.exp((-6.91 * t) / seconds) * Math.min(1, t / 0.004);
    }
    return x;
  };
  return [make(rng(seed)), make(rng(seed + 1))];
}
