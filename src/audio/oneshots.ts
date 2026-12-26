/**
 * The one-shot sounds behind `cue(name)`: the bell, thunder, coins, footsteps
 * and the rest. Each function schedules its sound at time `t` and returns how
 * long it lasts. Cues that are only a caption (rain begins) have no entry in
 * here and make no sound of their own: the ambience is already doing it.
 */
import type { Ambience } from './ambience';
import type { CueName } from './captions';
import { atDistance, playMotif, playNote } from './instruments';
import { pluckEnv, type Kit } from './kit';
import type { Mixer } from './mixer';
import { MOTIFS, degreeToHz } from './motifs';
import { planMurmur } from './murmur';
import type { Radio } from './radio';
import { clamp } from './util';
import { playMurmur } from './voice';

export interface CueContext {
  kit: Kit;
  mixer: Mixer;
  ambience: Ambience;
  radio: Radio;
}

export interface CuePlayOptions {
  /** Loudness multiplier, default 1. */
  gain?: number;
  /** -1 left .. 1 right, where it makes sense. */
  pan?: number;
  /** For the far engines: how long they run, seconds. */
  seconds?: number;
}

export type CueSound = (c: CueContext, t: number, o: CuePlayOptions) => number;

/** A short low knock: a tone that drops, plus a puff of dull noise. */
export function thud(kit: Kit, out: AudioNode, t: number, hz: number, gain: number, length = 0.2): void {
  const osc = kit.osc('sine', hz);
  const g = kit.gain(0);
  osc.frequency.setValueAtTime(hz * 1.6, t);
  osc.frequency.exponentialRampToValueAtTime(hz * 0.7, t + length * 0.6);
  pluckEnv(g.gain, t, gain, 0.004, length / 4);
  osc.connect(g).connect(out);
  kit.run(osc, t, t + length + 0.1, g);
  const src = kit.source('noise', true, 0.6 + 0.3 * kit.random());
  const tone = kit.filter('bandpass', hz * 8, 0.8);
  const ng = kit.gain(0);
  pluckEnv(ng.gain, t, gain * 1.2, 0.002, length / 8);
  src.connect(tone).connect(ng).connect(out);
  kit.run(src, t, t + length, tone, ng);
}

/** Noise shaped by a list of [time, level] steps: for paper, pencil, static. */
export function rustle(
  kit: Kit,
  out: AudioNode,
  t: number,
  filter: BiquadFilterNode,
  steps: readonly (readonly [number, number])[],
  length: number,
): void {
  const src = kit.source('noise', true, 0.8 + 0.4 * kit.random());
  const g = kit.gain(0);
  g.gain.setValueAtTime(0, t);
  for (const [at, level] of steps) g.gain.setTargetAtTime(level, t + at, 0.006);
  g.gain.setTargetAtTime(0, t + length, 0.02);
  src.connect(filter).connect(g).connect(out);
  kit.run(src, t, t + length + 0.15, filter, g);
}

export function bell(c: CueContext, t: number, gain: number, far: boolean, rate = 1, counted = true, ring = 7.5): number {
  const { kit, mixer } = c;
  if (counted && !kit.limiter.tryStart('bell', kit.now, t + 3)) return 0;
  const src = kit.source('bell', false, (far ? 0.97 : 1) * rate);
  const g = kit.gain(gain);
  if (far) {
    const dull = kit.filter('lowpass', 1500, 0.6);
    src.connect(dull).connect(g).connect(mixer.fxFarWet);
    g.gain.setTargetAtTime(0, t + ring - 0.4, 0.1);
    kit.run(src, t, t + ring, dull, g);
  } else {
    src.connect(g).connect(mixer.fxWet);
    g.gain.setTargetAtTime(0, t + ring - 0.4, 0.1);
    kit.run(src, t, t + ring, g);
  }
  return 7;
}

function thunderRoll(c: CueContext, t: number, gain: number, cutoff: number): number {
  const { kit, mixer } = c;
  if (!kit.limiter.tryStart('thunder', kit.now, t + 6)) return 0;
  const name = (['thunder0', 'thunder1', 'thunder2'] as const)[Math.floor(kit.random() * 3)] ?? 'thunder0';
  const rate = 0.85 + 0.25 * kit.random();
  const src = kit.source(name, false, rate);
  const tone = kit.filter('lowpass', cutoff, 0.6);
  const g = kit.gain(gain);
  const place = kit.panner(kit.random() * 1.2 - 0.6);
  src.connect(tone).connect(g).connect(place.node).connect(mixer.fxFarWet);
  kit.run(src, t, t + 8 / rate + 0.1, tone, g, place.node);
  return 8 / rate;
}

/** Another boat's engine, somewhere out in the fog: the same putter, dull and far, fading in and out. */
export function farEngine(c: CueContext, t: number, o: CuePlayOptions, cough: boolean, rate = 1, cutoff = 800): number {
  const { kit, mixer } = c;
  const seconds = clamp(o.seconds ?? 16, 4, 120);
  const src = kit.source('engine', true, (cough ? 0.5 : 1.22) * rate);
  const tone = kit.filter('lowpass', cutoff, 0.7);
  const g = kit.gain(0);
  const level = 0.4 * (o.gain ?? 1);
  g.gain.setValueAtTime(0, t);
  if (cough) {
    // It catches on the third try, like ours.
    g.gain.linearRampToValueAtTime(level * 0.6, t + 0.15);
    g.gain.setTargetAtTime(0.02, t + 0.3, 0.08);
    g.gain.setTargetAtTime(level * 0.7, t + 0.8, 0.05);
    g.gain.setTargetAtTime(0.03, t + 1.05, 0.1);
    g.gain.setTargetAtTime(level, t + 1.6, 0.4);
    src.playbackRate.setTargetAtTime(1.08 * rate, t + 1.6, 0.4);
  } else {
    g.gain.setTargetAtTime(level, t, 1.2);
  }
  g.gain.setTargetAtTime(0, t + seconds - 3, 1);
  const place = kit.panner(o.pan ?? (cough ? -0.3 : 0.4));
  src.connect(tone).connect(g).connect(place.node).connect(mixer.fxFarWet);
  kit.run(src, t, t + seconds + 1, tone, g, place.node);
  return seconds;
}

/** Steel under strain: a low rasp ringing through two narrow resonances that slowly bend. */
export function groan(c: CueContext, t: number, gain: number, length: number, pitch = 1): number {
  const { kit, mixer } = c;
  if (!kit.limiter.tryStart('foley', kit.now, t + length)) return 0;
  const osc = kit.osc('sawtooth', 58 * pitch);
  osc.frequency.setValueAtTime((52 + 10 * kit.random()) * pitch, t);
  osc.frequency.linearRampToValueAtTime((64 + 12 * kit.random()) * pitch, t + length * 0.6);
  osc.frequency.linearRampToValueAtTime(44 * pitch, t + length);
  const a = kit.filter('bandpass', 330 * pitch, 14);
  const b = kit.filter('bandpass', 905 * pitch, 18);
  a.frequency.setValueAtTime(300 * pitch, t);
  a.frequency.linearRampToValueAtTime(390 * pitch, t + length);
  b.frequency.setValueAtTime(980 * pitch, t);
  b.frequency.linearRampToValueAtTime(820 * pitch, t + length);
  const g = kit.gain(0);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + length * 0.35);
  g.gain.setTargetAtTime(0, t + length * 0.6, length * 0.15);
  osc.connect(a).connect(g);
  osc.connect(b).connect(g);
  g.connect(mixer.fxFarWet);
  kit.run(osc, t, t + length + 0.6, a, b, g);
  return length;
}

function footsteps(c: CueContext, t: number, count: number, gap: number, gain: number, approaching: boolean): number {
  const { kit, mixer } = c;
  if (!kit.limiter.tryStart('foley', kit.now, t + count * gap)) return 0;
  for (let i = 0; i < count; i++) {
    const at = t + i * gap * (0.94 + 0.12 * kit.random());
    const near = approaching ? 0.35 + (0.65 * i) / Math.max(1, count - 1) : 1;
    thud(kit, mixer.fxWet, at, (i % 2 === 0 ? 118 : 104) + 8 * kit.random(), gain * near * (0.8 + 0.2 * kit.random()), 0.11);
  }
  return count * gap;
}

function whistle(c: CueContext, t: number, who: 'nengi' | 'preye', distance: number, gain: number): number {
  const { kit, mixer } = c;
  const motif = MOTIFS[who];
  const length = (motif.notes.reduce((s, n) => s + n.len, 0) * 60) / motif.bpm;
  const out = atDistance(kit, distance > 0.5 ? mixer.fxFar : mixer.fx, mixer.reverb, distance, t + length + 3);
  return playMotif(kit, motif, out, t, { gain });
}

/** A short ringing tap: a few sine partials that die quickly. For glass, coins, metal. */
export function ping(kit: Kit, out: AudioNode, t: number, hz: number, gain: number, decay: number, ratios: readonly number[] = [1, 1.5]): void {
  ratios.forEach((ratio, i) => {
    const osc = kit.osc('sine', Math.min(hz * ratio, 16000));
    const g = kit.gain(0);
    pluckEnv(g.gain, t, gain / (i + 1), 0.001, decay / (i + 1));
    osc.connect(g).connect(out);
    kit.run(osc, t, t + decay * 8 + 0.05, g);
  });
}

/** A party on the far shore: a dull thump of music and the wash of a crowd. */
function party(c: CueContext, t: number, o: CuePlayOptions, near: boolean): number {
  const { kit, mixer } = c;
  if (!kit.limiter.tryStart('foley', kit.now, t + 4)) return 0;
  const seconds = clamp(o.seconds ?? 10, 3, 120);
  const level = (near ? 0.3 : 0.16) * (o.gain ?? 1);
  const out = kit.gain(0);
  out.gain.setValueAtTime(0, t);
  out.gain.setTargetAtTime(level, t, 0.8);
  out.gain.setTargetAtTime(0, t + seconds - 2.5, 0.8);
  const dull = kit.filter('lowpass', near ? 2600 : 950, 0.6);
  out.connect(dull).connect(mixer.fxFarWet);
  // The beat: one low oscillator, opened for a moment twice a second.
  const beat = kit.osc('sine', 62);
  const beatGain = kit.gain(0);
  const step = 60 / 118;
  for (let at = t; at < t + seconds; at += step) {
    beatGain.gain.setTargetAtTime(1, at, 0.004);
    beatGain.gain.setTargetAtTime(0, at + 0.03, 0.06);
  }
  beat.connect(beatGain).connect(out);
  kit.run(beat, t, t + seconds + 0.5, beatGain, out, dull);
  // The crowd: mid noise that swells and sinks.
  const crowd = kit.source('noise', true, 0.9);
  const band = kit.filter('bandpass', 950, 0.7);
  const crowdGain = kit.gain(0.25);
  for (let at = t; at < t + seconds; at += 0.7 + kit.random()) {
    crowdGain.gain.setTargetAtTime(0.15 + 0.3 * kit.random(), at, 0.4);
  }
  crowd.connect(band).connect(crowdGain).connect(out);
  kit.run(crowd, t, t + seconds + 0.5, band, crowdGain);
  return seconds;
}

export const CUE_SOUNDS: Readonly<Partial<Record<CueName, CueSound>>> = {
  bell: (c, t, o) => bell(c, t, 0.5 * (o.gain ?? 1), false),
  'bell-far': (c, t, o) => bell(c, t, 0.22 * (o.gain ?? 1), true),

  'engine-start': (c, t) => c.ambience.engineStart(t) - t,
  'engine-stop': (c, t) => c.ambience.engineStop(t) - t,
  'engine-far': (c, t, o) => farEngine(c, t, o, false),
  'engine-third': (c, t, o) => farEngine(c, t, o, true),

  bump: (c, t, o) => {
    if (!c.kit.limiter.tryStart('foley', c.kit.now, t + 0.4)) return 0;
    thud(c.kit, c.mixer.fxWet, t, 62, 0.5 * (o.gain ?? 1), 0.3);
    c.ambience.creak(t + 0.08, 0.8);
    return 0.5;
  },
  creak: (c, t, o) => {
    c.ambience.creak(t, clamp(o.gain ?? 0.6, 0, 1));
    return 0.8;
  },
  'hull-slap': (c, t, o) => {
    c.ambience.slap(t, 0.5 * (o.gain ?? 1), o.pan ?? 0);
    return 0.5;
  },
  seat: (c, t, o) => {
    if (!c.kit.limiter.tryStart('foley', c.kit.now, t + 0.3)) return 0;
    thud(c.kit, c.mixer.fx, t, 95, 0.22 * (o.gain ?? 1), 0.14);
    c.ambience.creak(t + 0.05, 0.25);
    return 0.4;
  },

  thunder: (c, t, o) => thunderRoll(c, t, 0.36 * (o.gain ?? 1), 480),
  'thunder-roll': (c, t, o) => thunderRoll(c, t, 0.5 * (o.gain ?? 1), 900),

  'gate-groan': (c, t, o) => groan(c, t, 0.5 * (o.gain ?? 1), 2.6 + c.kit.random()),
  'gate-breaks': (c, t, o) => {
    const { kit, mixer } = c;
    if (!kit.limiter.tryStart('thunder', kit.now, t + 9)) return 0;
    // A deep roar that takes a second and a half to arrive: weight, not shock.
    const src = kit.source('noise', true, 0.8);
    const deep = kit.filter('lowpass', 500, 0.6);
    const tone = kit.filter('lowpass', 160, 0.7);
    tone.frequency.setValueAtTime(260, t);
    tone.frequency.linearRampToValueAtTime(1300, t + 5);
    tone.frequency.linearRampToValueAtTime(420, t + 11);
    const g = kit.gain(0);
    g.gain.setValueAtTime(0, t);
    g.gain.setTargetAtTime(0.9 * (o.gain ?? 1), t, 0.9);
    g.gain.setTargetAtTime(0.3 * (o.gain ?? 1), t + 6, 2.5);
    g.gain.setTargetAtTime(0, t + 10, 1);
    src.connect(deep).connect(tone).connect(g).connect(mixer.fxFarWet);
    kit.run(src, t, t + 14, deep, tone, g);
    groan(c, t + 0.2, 0.45, 3.5);
    return 13;
  },

  'radio-tune': (c, t) => c.radio.tune(t),

  whistle: (c, t, o) => whistle(c, t, 'nengi', 0, o.gain ?? 1),
  'whistle-far': (c, t, o) => whistle(c, t, 'nengi', 0.85, o.gain ?? 1),
  'whistle-preye': (c, t, o) => whistle(c, t, 'preye', 0.7, o.gain ?? 1),

  coin: (c, t, o) => {
    const { kit, mixer } = c;
    if (!kit.limiter.tryStart('foley', kit.now, t + 0.5)) return 0;
    const count = 2 + Math.floor(kit.random() * 3);
    for (let i = 0; i < count; i++) {
      const at = t + i * (0.05 + 0.07 * kit.random());
      const base = 3800 + 1800 * kit.random();
      for (const [ratio, level, decay] of [
        [1, 0.1, 0.05],
        [1.47, 0.07, 0.035],
        [2.09, 0.04, 0.02],
      ] as const) {
        const osc = kit.osc('sine', base * ratio);
        const g = kit.gain(0);
        pluckEnv(g.gain, at, level * (o.gain ?? 1), 0.001, decay);
        osc.connect(g).connect(mixer.fxWet);
        kit.run(osc, at, at + 0.35, g);
      }
    }
    return 0.6;
  },
  banknote: (c, t, o) => {
    const { kit, mixer } = c;
    if (!kit.limiter.tryStart('foley', kit.now, t + 0.5)) return 0;
    // New paper: quick, dry crackles.
    const steps: [number, number][] = [];
    let at = 0;
    while (at < 0.42) {
      steps.push([at, (0.05 + 0.12 * kit.random()) * (o.gain ?? 1)], [at + 0.012, 0.01]);
      at += 0.025 + 0.06 * kit.random();
    }
    rustle(kit, mixer.fx, t, kit.filter('highpass', 3200, 0.7), steps, 0.45);
    return 0.5;
  },
  pencil: (c, t, o) => {
    const { kit, mixer } = c;
    if (!kit.limiter.tryStart('foley', kit.now, t + 0.5)) return 0;
    const steps: [number, number][] = [];
    for (let i = 0; i < 3; i++) {
      const at = i * 0.16;
      steps.push([at, 0.09 * (o.gain ?? 1)], [at + 0.1, 0.015]);
    }
    rustle(kit, mixer.fx, t, kit.filter('bandpass', 2400, 1.2), steps, 0.5);
    return 0.6;
  },
  footsteps: (c, t, o) => footsteps(c, t, 4, 0.52, 0.2 * (o.gain ?? 1), false),
  'footsteps-running': (c, t, o) => footsteps(c, t, 8, 0.23, 0.24 * (o.gain ?? 1), true),

  'ui-tick': (c, t, o) => {
    const { kit, mixer } = c;
    if (!kit.limiter.tryStart('foley', kit.now, t + 0.05)) return 0;
    const osc = kit.osc('sine', 1150);
    const g = kit.gain(0);
    pluckEnv(g.gain, t, 0.08 * (o.gain ?? 1), 0.001, 0.008);
    osc.connect(g).connect(mixer.fx);
    kit.run(osc, t, t + 0.08, g);
    return 0.05;
  },
  'ui-mark': (c, t, o) => {
    const { kit, mixer } = c;
    if (kit.limiter.tryStart('foley', kit.now, t + 0.3)) {
      rustle(kit, mixer.fx, t, kit.filter('bandpass', 2400, 1.2), [[0, 0.08 * (o.gain ?? 1)], [0.14, 0.01]], 0.2);
    }
    playNote(kit, 'kalimba', mixer.music, { t: t + 0.12, hz: degreeToHz(0, 0), dur: 1, vel: 0.5 * (o.gain ?? 1) });
    return 1;
  },
  'bell-twice': (c, t, o) => {
    bell(c, t, 0.5 * (o.gain ?? 1), false);
    bell(c, t + 0.85, 0.46 * (o.gain ?? 1), false);
    return 7.9;
  },
  'paper-tear': (c, t, o) => {
    const { kit, mixer } = c;
    if (!kit.limiter.tryStart('foley', kit.now, t + 0.4)) return 0;
    const steps: [number, number][] = [];
    for (let at = 0; at < 0.26; at += 0.011) steps.push([at, (0.04 + 0.4 * at) * (0.6 + 0.4 * kit.random()) * (o.gain ?? 1)]);
    rustle(kit, mixer.fx, t, kit.filter('highpass', 2600, 0.7), steps, 0.27);
    return 0.35;
  },
  'boots-squeak': (c, t, o) => {
    const { kit, mixer } = c;
    if (!kit.limiter.tryStart('foley', kit.now, t + 0.5)) return 0;
    // Stiff rubber: two short chirps, the second smaller.
    [0, 0.24].forEach((offset, i) => {
      const at = t + offset;
      const osc = kit.osc('triangle', 900);
      const g = kit.gain(0);
      const top = 1250 + 200 * kit.random();
      osc.frequency.setValueAtTime(720, at);
      osc.frequency.exponentialRampToValueAtTime(top, at + 0.07);
      osc.frequency.exponentialRampToValueAtTime(top * 0.72, at + 0.13);
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime((i === 0 ? 0.09 : 0.055) * (o.gain ?? 1), at + 0.02);
      g.gain.setTargetAtTime(0, at + 0.09, 0.02);
      osc.connect(g).connect(mixer.fx);
      kit.run(osc, at, at + 0.25, g);
    });
    return 0.5;
  },
  'wet-step': (c, t, o) => {
    const { kit, mixer } = c;
    if (!kit.limiter.tryStart('foley', kit.now, t + 0.3)) return 0;
    thud(kit, mixer.fx, t, 92, 0.16 * (o.gain ?? 1), 0.12);
    const band = kit.filter('bandpass', 1100, 1.6);
    band.frequency.setValueAtTime(1500, t);
    band.frequency.exponentialRampToValueAtTime(500, t + 0.12);
    rustle(kit, mixer.fx, t + 0.01, band, [[0, 0.22 * (o.gain ?? 1)], [0.05, 0.08], [0.1, 0.01]], 0.14);
    return 0.3;
  },
  'ice-shift': (c, t, o) => {
    const { kit, mixer } = c;
    if (!kit.limiter.tryStart('foley', kit.now, t + 0.7)) return 0;
    const count = 5 + Math.floor(kit.random() * 4);
    for (let i = 0; i < count; i++) {
      const at = t + kit.random() * 0.5;
      ping(kit, mixer.fx, at, 1800 + 2400 * kit.random(), (0.03 + 0.05 * kit.random()) * (o.gain ?? 1), 0.012 + 0.012 * kit.random(), [1, 1.83]);
    }
    thud(kit, mixer.fx, t + 0.05, 140, 0.1 * (o.gain ?? 1), 0.1);
    return 0.7;
  },
  locker: (c, t, o) => {
    const { kit, mixer } = c;
    if (!kit.limiter.tryStart('foley', kit.now, t + 0.4)) return 0;
    thud(kit, mixer.fxWet, t, 108, 0.32 * (o.gain ?? 1), 0.18);
    ping(kit, mixer.fxWet, t + 0.004, 620, 0.06 * (o.gain ?? 1), 0.05, [1, 2.39]);
    return 0.4;
  },
  'book-close': (c, t, o) => {
    const { kit, mixer } = c;
    if (!kit.limiter.tryStart('foley', kit.now, t + 0.3)) return 0;
    thud(kit, mixer.fx, t, 84, 0.16 * (o.gain ?? 1), 0.12);
    rustle(kit, mixer.fx, t, kit.filter('highpass', 1800, 0.7), [[0, 0.07 * (o.gain ?? 1)], [0.03, 0.01]], 0.08);
    return 0.3;
  },
  shutter: (c, t, o) => {
    const { kit, mixer } = c;
    if (!kit.limiter.tryStart('foley', kit.now, t + 1.1)) return 0;
    // Slats rattling down faster and faster, then the bar hits the sill.
    const steps: [number, number][] = [];
    let at = 0;
    let gap = 0.09;
    while (at < 0.72) {
      steps.push([at, (0.1 + 0.06 * kit.random()) * (o.gain ?? 1)], [at + 0.014, 0.008]);
      at += gap;
      gap = Math.max(0.028, gap * 0.9);
    }
    rustle(kit, mixer.fxWet, t, kit.filter('bandpass', 2100, 2.2), steps, 0.76);
    thud(kit, mixer.fxWet, t + 0.76, 74, 0.34 * (o.gain ?? 1), 0.24);
    return 1.1;
  },
  'party-far': (c, t, o) => party(c, t, o, false),
  'party-near': (c, t, o) => party(c, t, o, true),
  'applause-far': (c, t, o) => {
    const { kit, mixer } = c;
    if (!kit.limiter.tryStart('foley', kit.now, t + 4)) return 0;
    const seconds = clamp(o.seconds ?? 6, 2, 30);
    const src = kit.source('noise', true, 1.1);
    const band = kit.filter('bandpass', 2100, 0.8);
    const flutter = kit.gain(0.6);
    // Many hands: the level jitters quickly and never repeats.
    for (let at = t; at < t + seconds; at += 0.025 + 0.02 * kit.random()) {
      flutter.gain.setTargetAtTime(0.45 + 0.55 * kit.random(), at, 0.008);
    }
    const dull = kit.filter('lowpass', 1900, 0.6);
    const g = kit.gain(0);
    g.gain.setValueAtTime(0, t);
    g.gain.setTargetAtTime(0.14 * (o.gain ?? 1), t, 0.35);
    g.gain.setTargetAtTime(0, t + seconds - 2.2, 0.7);
    src.connect(band).connect(flutter).connect(dull).connect(g).connect(mixer.fxFarWet);
    kit.run(src, t, t + seconds + 0.5, band, flutter, dull, g);
    return seconds;
  },
  'pa-voice': (c, t, o) => {
    const { kit, mixer } = c;
    if (!kit.limiter.tryStart('foley', kit.now, t + 3)) return 0;
    // Somebody making a speech through a loudspeaker on the other shore: a murmur, thin and echoing.
    const plan = planMurmur('wariso', 'Ladies and gentlemen! Welcome, welcome to the Far Shore.');
    const horn = kit.filter('bandpass', 1300, 1.3);
    const g = kit.gain(1.4 * (o.gain ?? 1));
    const out = atDistance(kit, mixer.fxFar, mixer.reverb, 0.72, t + plan.duration + 3);
    horn.connect(g).connect(out);
    playMurmur(kit, plan, horn, t);
    // The horn chain goes when the far chain does.
    const marker = kit.source('noise', false, 1);
    const mute = kit.gain(0);
    marker.connect(mute).connect(g);
    kit.run(marker, t + plan.duration + 1, t + plan.duration + 1.01, mute, horn, g);
    return plan.duration;
  },
  click: (c, t, o) => {
    const { kit, mixer } = c;
    if (!kit.limiter.tryStart('foley', kit.now, t + 0.15)) return 0;
    ping(kit, mixer.fx, t, 950, 0.09 * (o.gain ?? 1), 0.006, [1, 2.7]);
    ping(kit, mixer.fx, t + 0.07, 1350, 0.06 * (o.gain ?? 1), 0.005, [1, 2.2]);
    return 0.15;
  },
  'glass-tap': (c, t, o) => {
    const { kit, mixer } = c;
    if (!kit.limiter.tryStart('foley', kit.now, t + 0.4)) return 0;
    ping(kit, mixer.fxWet, t, 2900, 0.09 * (o.gain ?? 1), 0.05, [1, 1.51, 2.3]);
    ping(kit, mixer.fx, t + 0.05, 3300, 0.04 * (o.gain ?? 1), 0.02, [1]);
    thud(kit, mixer.fx, t, 310, 0.05 * (o.gain ?? 1), 0.04);
    return 0.4;
  },
  'phone-lift': (c, t, o) => {
    const { kit, mixer } = c;
    if (!kit.limiter.tryStart('foley', kit.now, t + 1.2)) return 0;
    ping(kit, mixer.fx, t, 1100, 0.09 * (o.gain ?? 1), 0.008, [1, 2.6]);
    thud(kit, mixer.fx, t + 0.03, 200, 0.06 * (o.gain ?? 1), 0.05);
    // The line humming in the earpiece.
    const tone = kit.osc('sine', 425);
    const g = kit.gain(0);
    g.gain.setValueAtTime(0, t + 0.2);
    g.gain.linearRampToValueAtTime(0.025 * (o.gain ?? 1), t + 0.26);
    g.gain.setTargetAtTime(0, t + 0.95, 0.06);
    tone.connect(g).connect(mixer.fx);
    kit.run(tone, t + 0.2, t + 1.3, g);
    return 1.2;
  },
  spray: (c, t, o) => {
    const { kit, mixer } = c;
    if (!kit.limiter.tryStart('slap', kit.now, t + 0.9)) return 0;
    c.ambience.slap(t, 0.5 * (o.gain ?? 1), kit.random() - 0.5);
    const src = kit.source('noise', true, 1.2);
    const hiss = kit.filter('highpass', 1700, 0.6);
    const g = kit.gain(0);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.2 * (o.gain ?? 1), t + 0.12);
    g.gain.setTargetAtTime(0, t + 0.16, 0.22);
    src.connect(hiss).connect(g).connect(mixer.fx);
    kit.run(src, t, t + 1.3, hiss, g);
    return 1;
  },
};
