/**
 * The story's own sounds: the many small things a `# sfx:` tag can ask for
 * (a dog up the bank, a key turned in a lock, a tune that breaks off).
 *
 * Each cue here has the story's id with hyphens for underscores
 * (`# sfx:boots_knock` plays the cue `boots-knock`), so a writer can find the
 * sound for a tag without a lookup table. They are built from a few shared
 * pieces: knocks, taps, rustles, swells of filtered noise, short gliding
 * tones, the stored engine and bell, and the characters' phrases.
 *
 * Nothing here is loud or sudden. The loudest things in the story (the gate)
 * arrive slowly and from far away.
 */
import type { CueName } from './captions';
import { atDistance, playMotif } from './instruments';
import type { Kit } from './kit';
import { MOTIFS, type Instrument, type Motif, type MotifId } from './motifs';
import { planMurmur } from './murmur';
import { bell, farEngine, groan, ping, rustle, thud, type CueContext, type CuePlayOptions, type CueSound } from './oneshots';
import { playMurmur } from './voice';

interface SwellSpec {
  type: BiquadFilterType;
  hz: number;
  q?: number;
  gain: number;
  attack: number;
  hold: number;
  release: number;
  /** Slide the filter to this frequency over the whole swell. */
  toHz?: number;
  /** Fast unevenness, 0..1 (sizzle, hiss). */
  flutter?: number;
  brown?: boolean;
}

/** Filtered noise that rises, stays and falls: water, breath, hiss, a pour. */
function swell(kit: Kit, out: AudioNode, t: number, s: SwellSpec): number {
  const length = s.attack + s.hold + s.release * 3;
  const src = kit.source(s.brown ? 'brown' : 'noise', true, 0.8 + 0.4 * kit.random());
  const filter = kit.filter(s.type, s.hz, s.q ?? 0.7);
  if (s.toHz) {
    filter.frequency.setValueAtTime(s.hz, t);
    filter.frequency.exponentialRampToValueAtTime(s.toHz, t + s.attack + s.hold);
  }
  const g = kit.gain(0);
  g.gain.setValueAtTime(0, t);
  g.gain.setTargetAtTime(s.gain, t, s.attack / 3);
  g.gain.setTargetAtTime(0, t + s.attack + s.hold, s.release);
  const chain: AudioNode[] = [filter, g];
  if (s.flutter) {
    const wobble = kit.gain(1);
    for (let at = t; at < t + length; at += 0.02 + 0.03 * kit.random()) {
      wobble.gain.setTargetAtTime(1 - s.flutter * kit.random(), at, 0.008);
    }
    src.connect(filter).connect(wobble).connect(g);
    chain.push(wobble);
  } else {
    src.connect(filter).connect(g);
  }
  g.connect(out);
  kit.run(src, t, t + length + 0.1, ...chain);
  return length;
}

/** A short tone that slides from one pitch to another: a drip, a squeak, a bark. */
function glide(
  kit: Kit,
  out: AudioNode,
  t: number,
  type: OscillatorType,
  from: number,
  to: number,
  seconds: number,
  gain: number,
  band?: { hz: number; q: number },
): void {
  const osc = kit.osc(type, from);
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + seconds);
  const g = kit.gain(0);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + Math.min(0.02, seconds * 0.3));
  g.gain.setTargetAtTime(0, t + seconds * 0.6, seconds * 0.2);
  if (band) {
    const f = kit.filter('bandpass', band.hz, band.q);
    osc.connect(f).connect(g).connect(out);
    kit.run(osc, t, t + seconds * 2 + 0.1, f, g);
  } else {
    osc.connect(g).connect(out);
    kit.run(osc, t, t + seconds * 2 + 0.1, g);
  }
}

/** A cue made of one go at the 'foley' voice budget. */
function foley(seconds: number, play: (c: CueContext, t: number, gain: number, o: CuePlayOptions) => void): CueSound {
  return (c, t, o) => {
    if (!c.kit.limiter.tryStart('foley', c.kit.now, t + Math.min(seconds, 2))) return 0;
    play(c, t, o.gain ?? 1, o);
    return seconds;
  };
}

/** Part of a character's phrase on another instrument: hummed, whistled, half remembered. */
function phrase(
  c: CueContext,
  t: number,
  who: MotifId,
  o: {
    instrument: Instrument;
    notes: number;
    /** Skip this many notes at the start (to play only what comes next). */
    from?: number;
    distance: number;
    gain: number;
    octave?: number;
    tempo?: number;
    repeat?: number;
    /** Change one note by this many scale steps ("nearly right"). */
    wrong?: { index: number; by: number };
  },
): number {
  const base = MOTIFS[who];
  const notes = base.notes.slice(o.from ?? 0, o.notes).map((n, i) => ({ ...n, cut: false, d: n.d + (o.wrong?.index === i ? o.wrong.by : 0) }));
  if (notes.length === 0) return 0;
  const motif: Motif = { ...base, instrument: o.instrument, notes, octave: o.octave ?? base.octave, legato: true };
  const one = (notes.reduce((s, n) => s + n.len, 0) * 60) / (base.bpm * (o.tempo ?? 1));
  const repeats = o.repeat ?? 1;
  const total = one * repeats + 0.2 * (repeats - 1);
  const out = atDistance(c.kit, o.distance > 0.5 ? c.mixer.fxFar : c.mixer.fx, c.mixer.reverb, o.distance, t + total + 3);
  for (let i = 0; i < repeats; i++) playMotif(c.kit, motif, out, t + i * (one + 0.2), { gain: o.gain, tempo: o.tempo });
  return total;
}

/** A voice with no words through something small: a telephone, a doorway. */
function smallVoice(c: CueContext, t: number, key: string, text: string, hz: number, gain: number, distance: number): number {
  const { kit, mixer } = c;
  const plan = planMurmur(key, text);
  const tone = kit.filter('bandpass', hz, 1.6);
  const g = kit.gain(gain);
  const out = atDistance(kit, mixer.fx, mixer.reverb, distance, t + plan.duration + 3);
  tone.connect(g).connect(out);
  playMurmur(kit, plan, tone, t);
  const marker = kit.source('noise', false, 1);
  const mute = kit.gain(0);
  marker.connect(mute).connect(g);
  kit.run(marker, t + plan.duration + 1, t + plan.duration + 1.01, mute, tone, g);
  return plan.duration;
}

function strikes(c: CueContext, t: number, count: number, gap: number, gain: number, far: boolean, rate: number): number {
  if (!c.kit.limiter.tryStart('bell', c.kit.now, t + count * gap)) return 0;
  for (let i = 0; i < count; i++) {
    bell(c, t + i * gap * (0.95 + 0.1 * c.kit.random()), gain * (0.8 + 0.2 * c.kit.random()), far, rate, false, i === count - 1 ? 5 : 1.6);
  }
  return count * gap + 3;
}

export const FOLEY_SOUNDS: Readonly<Partial<Record<CueName, CueSound>>> = {
  // ------------------------------------------------------------ bells
  'bell-alarm': (c, t, o) => strikes(c, t, 9, 0.34, 0.4 * (o.gain ?? 1), false, 1),
  'gate-bell': (c, t, o) => strikes(c, t, 7, 0.3, 0.3 * (o.gain ?? 1), true, 1.32),

  // ------------------------------------------------------------ feet, wood, knocks
  'boots-knock': foley(1.5, (c, t, g) => {
    // One, two. One, two.
    [0, 0.28, 0.9, 1.18].forEach((at, i) => thud(c.kit, c.mixer.fx, t + at, i % 2 ? 104 : 118, 0.16 * g, 0.1));
  }),
  'boots-squeak-run': foley(1.9, (c, t, g) => {
    for (let i = 0; i < 7; i++) {
      const at = t + i * 0.25 * (0.95 + 0.1 * c.kit.random());
      const near = 0.4 + (0.6 * i) / 6;
      thud(c.kit, c.mixer.fxWet, at, i % 2 ? 104 : 116, 0.22 * g * near, 0.1);
      glide(c.kit, c.mixer.fx, at + 0.03, 'triangle', 780, 1250 + 150 * c.kit.random(), 0.07, 0.06 * g * near);
    }
  }),
  hatch: foley(0.6, (c, t, g) => {
    thud(c.kit, c.mixer.fxWet, t, 96, 0.28 * g, 0.16);
    c.ambience.creak(t - 0.25 < c.kit.now ? t : t - 0.25, 0.4);
  }),
  'rope-drop': foley(0.4, (c, t, g) => {
    thud(c.kit, c.mixer.fx, t, 130, 0.14 * g, 0.12);
    rustle(c.kit, c.mixer.fx, t, c.kit.filter('bandpass', 700, 0.9), [[0, 0.08 * g], [0.08, 0.03], [0.16, 0.005]], 0.2);
  }),
  'knock-shutter': foley(0.9, (c, t, g) => {
    for (let i = 0; i < 3; i++) {
      const at = t + i * 0.2;
      thud(c.kit, c.mixer.fxWet, at, 150, 0.2 * g, 0.1);
      rustle(c.kit, c.mixer.fxWet, at, c.kit.filter('bandpass', 2100, 2.2), [[0, 0.09 * g], [0.03, 0.02], [0.08, 0.004]], 0.1);
    }
  }),
  'paper-drop': foley(0.3, (c, t, g) => {
    thud(c.kit, c.mixer.fx, t, 320, 0.05 * g, 0.04);
    rustle(c.kit, c.mixer.fx, t, c.kit.filter('highpass', 2500, 0.7), [[0, 0.06 * g], [0.02, 0.006]], 0.05);
  }),
  'mud-scrape': foley(0.8, (c, t, g) => {
    const steps: [number, number][] = [[0, 0.1 * g], [0.2, 0.01], [0.38, 0.12 * g], [0.6, 0.005]];
    rustle(c.kit, c.mixer.fx, t, c.kit.filter('bandpass', 950, 1.3), steps, 0.65);
  }),
  'shoes-squelch': foley(1.5, (c, t, g) => {
    for (let i = 0; i < 3; i++) wetStep(c, t + i * 0.55, g * 0.9);
  }),

  // ------------------------------------------------------------ small metal
  'clock-tick': foley(0.15, (c, t, g) => {
    ping(c.kit, c.mixer.fx, t, 2400, 0.07 * g, 0.006, [1, 1.7]);
    thud(c.kit, c.mixer.fx, t, 420, 0.03 * g, 0.03);
  }),
  'stove-click': foley(0.15, (c, t, g) => {
    ping(c.kit, c.mixer.fx, t, 1500, 0.08 * g, 0.006, [1, 2.4]);
    thud(c.kit, c.mixer.fx, t, 260, 0.04 * g, 0.04);
  }),
  'gate-tick': foley(1, (c, t, g) => {
    // Iron settling: one tick with a long low ring under it.
    ping(c.kit, c.mixer.fxWet, t, 480, 0.12 * g, 0.11, [1, 2.76, 5.4]);
    thud(c.kit, c.mixer.fxWet, t, 70, 0.2 * g, 0.3);
  }),
  'tin-shut': foley(0.3, (c, t, g) => {
    ping(c.kit, c.mixer.fx, t, 1700, 0.09 * g, 0.03, [1, 2.4]);
    thud(c.kit, c.mixer.fx, t, 300, 0.07 * g, 0.05);
  }),
  keys: foley(0.6, (c, t, g) => {
    for (let i = 0; i < 6; i++) {
      ping(c.kit, c.mixer.fx, t + c.kit.random() * 0.4, 2600 + 2200 * c.kit.random(), (0.03 + 0.04 * c.kit.random()) * g, 0.03, [1, 1.47]);
    }
  }),
  'key-scrape': foley(0.5, (c, t, g) => {
    ping(c.kit, c.mixer.fx, t, 3100, 0.04 * g, 0.02, [1, 1.6]);
    rustle(c.kit, c.mixer.fx, t + 0.05, c.kit.filter('bandpass', 3600, 3), [[0, 0.03 * g], [0.15, 0.004]], 0.2);
    ping(c.kit, c.mixer.fx, t + 0.3, 2800, 0.03 * g, 0.02, [1, 1.6]);
  }),
  'lock-turn': foley(0.5, (c, t, g) => {
    ping(c.kit, c.mixer.fx, t, 820, 0.07 * g, 0.012, [1, 2.9]);
    thud(c.kit, c.mixer.fx, t + 0.16, 170, 0.12 * g, 0.07);
    ping(c.kit, c.mixer.fx, t + 0.18, 1100, 0.06 * g, 0.012, [1, 2.5]);
  }),
  'chain-off': foley(1.8, (c, t, g) => {
    // Links running out faster and faster, then the end of it goes.
    const steps: [number, number][] = [];
    let at = 0;
    let gap = 0.1;
    while (at < 1.3) {
      steps.push([at, (0.07 + 0.07 * c.kit.random()) * g], [at + 0.012, 0.01]);
      if (c.kit.random() < 0.4) ping(c.kit, c.mixer.fxWet, t + at, 1900 + 1500 * c.kit.random(), 0.04 * g, 0.02, [1, 1.6]);
      at += gap;
      gap = Math.max(0.022, gap * 0.9);
    }
    rustle(c.kit, c.mixer.fxWet, t, c.kit.filter('bandpass', 2700, 2.6), steps, 1.35);
    thud(c.kit, c.mixer.fxWet, t + 1.4, 82, 0.3 * g, 0.3);
  }),

  // ------------------------------------------------------------ paper, cloth, plastic
  'paper-soft': foley(0.6, (c, t, g) => {
    rustle(c.kit, c.mixer.fx, t, c.kit.filter('bandpass', 1500, 0.8), [[0, 0.07 * g], [0.14, 0.01], [0.3, 0.05 * g], [0.42, 0.004]], 0.5);
  }),
  'plastic-rustle': foley(0.7, (c, t, g) => {
    const steps: [number, number][] = [];
    for (let at = 0; at < 0.55; at += 0.012 + 0.03 * c.kit.random()) steps.push([at, (0.02 + 0.1 * c.kit.random()) * g]);
    rustle(c.kit, c.mixer.fx, t, c.kit.filter('highpass', 4200, 0.7), steps, 0.6);
  }),
  'zip-strain': foley(0.5, (c, t, g) => {
    const f = c.kit.filter('bandpass', 1800, 3);
    f.frequency.setValueAtTime(1700, t);
    f.frequency.linearRampToValueAtTime(3100, t + 0.35);
    const steps: [number, number][] = [];
    for (let at = 0; at < 0.34; at += 0.016) steps.push([at, 0.1 * g], [at + 0.007, 0.015]);
    rustle(c.kit, c.mixer.fx, t, f, steps, 0.36);
  }),
  'crabs-scratch': foley(1.3, (c, t, g) => {
    const steps: [number, number][] = [];
    for (let at = 0; at < 1.1; at += 0.05 + 0.2 * c.kit.random() * c.kit.random()) {
      steps.push([at, (0.02 + 0.05 * c.kit.random()) * g], [at + 0.02, 0.003]);
    }
    rustle(c.kit, c.mixer.fx, t, c.kit.filter('bandpass', 3300, 2.2), steps, 1.15);
  }),

  // ------------------------------------------------------------ water
  drip: foley(1.6, (c, t, g) => {
    let at = t;
    for (let i = 0; i < 3; i++) {
      glide(c.kit, c.mixer.fx, at, 'sine', 1500 + 300 * c.kit.random(), 720, 0.035, 0.07 * g);
      at += 0.45 + 0.3 * c.kit.random();
    }
  }),
  'water-lap': foley(2.6, (c, t, g) => {
    swell(c.kit, c.mixer.fx, t, { type: 'bandpass', hz: 520, q: 0.8, gain: 0.5 * g, attack: 0.35, hold: 0.1, release: 0.3 });
    swell(c.kit, c.mixer.fx, t + 1.2, { type: 'bandpass', hz: 430, q: 0.8, gain: 0.4 * g, attack: 0.4, hold: 0.1, release: 0.3 });
  }),
  'water-step': foley(1.8, (c, t, g) => {
    c.ambience.slap(t, 0.45 * g, -0.2);
    swell(c.kit, c.mixer.fx, t + 0.05, { type: 'bandpass', hz: 900, q: 0.8, gain: 0.35 * g, attack: 0.08, hold: 0.05, release: 0.2 });
    c.ambience.slap(t + 0.9, 0.35 * g, 0.2);
  }),
  'water-planks': foley(3.2, (c, t, g) => {
    // Hollow: the water knocks about under the boards.
    for (const at of [0, 1.0, 1.9]) {
      swell(c.kit, c.mixer.fxWet, t + at, { type: 'bandpass', hz: 300 + 80 * c.kit.random(), q: 1.4, gain: 0.5 * g, attack: 0.25, hold: 0.05, release: 0.22 });
      thud(c.kit, c.mixer.fxWet, t + at + 0.2, 88, 0.07 * g, 0.2);
    }
  }),
  'river-press': foley(9, (c, t, g) => {
    swell(c.kit, c.mixer.fxFarWet, t, { type: 'lowpass', hz: 420, gain: 0.5 * g, attack: 2.2, hold: 3, release: 1.1 });
    groan(c, t + 2.5, 0.16 * g, 3);
  }),
  'fuel-pour': foley(1.9, (c, t, g) => {
    swell(c.kit, c.mixer.fx, t, { type: 'bandpass', hz: 800, q: 0.9, gain: 0.12 * g, attack: 0.15, hold: 1.1, release: 0.15 });
    for (let at = 0.1; at < 1.4; at += 0.16 + 0.1 * c.kit.random()) {
      glide(c.kit, c.mixer.fx, t + at, 'sine', 170 + 60 * c.kit.random(), 330, 0.08, 0.1 * g);
    }
  }),

  // ------------------------------------------------------------ the gate
  'gate-crack': foley(2.5, (c, t, g) => {
    // "A crack like a slap", but from upstream: the echo is most of it.
    thud(c.kit, c.mixer.fxFarWet, t, 92, 0.5 * g, 0.3);
    swell(c.kit, c.mixer.fxFarWet, t, { type: 'bandpass', hz: 1500, q: 0.7, gain: 0.5 * g, attack: 0.02, hold: 0.01, release: 0.05 });
  }),
  'gate-scrape': (c, t, o) => groan(c, t, 0.3 * (o.gain ?? 1), 1.4, 2.1),
  'gate-open': foley(9, (c, t, g) => {
    groan(c, t, 0.4 * g, 3.2);
    swell(c.kit, c.mixer.fxFarWet, t + 1.5, { type: 'lowpass', hz: 300, toHz: 1100, gain: 0.55 * g, attack: 2.5, hold: 2.5, release: 1.2, brown: false });
  }),
  'gate-open-far': foley(12, (c, t, g) => {
    swell(c.kit, c.mixer.fxFarWet, t, { type: 'lowpass', hz: 520, gain: 0.45 * g, attack: 2.5, hold: 5, release: 1.4 });
  }),

  // ------------------------------------------------------------ engines and machines
  'small-engine': (c, t, o) => farEngine(c, t, { seconds: 9, ...o }, false, 1.75, 1300),
  'bus-start': (c, t, o) => farEngine(c, t, { seconds: 7, pan: 0.5, ...o }, true, 0.8, 600),
  pump: (c, t, o) => farEngine(c, t, { seconds: 7, pan: 0.3, ...o, gain: 1.1 * (o.gain ?? 1) }, false, 0.42, 380),
  'pump-far': (c, t, o) => farEngine(c, t, { seconds: 7, pan: 0.4, ...o, gain: 0.5 * (o.gain ?? 1) }, false, 0.42, 300),
  'generator-start': foley(6, (c, t, g) => {
    const { kit, mixer } = c;
    const src = kit.source('generator', true, 0.4);
    src.playbackRate.setValueAtTime(0.4, t);
    src.playbackRate.setTargetAtTime(1, t + 0.3, 0.4);
    const tone = kit.filter('lowpass', 700, 0.7);
    const level = kit.gain(0);
    level.gain.setValueAtTime(0, t);
    level.gain.setTargetAtTime(0.3 * g, t, 0.3);
    level.gain.setTargetAtTime(0, t + 4, 0.6);
    const place = kit.panner(-0.4);
    src.connect(tone).connect(level).connect(place.node).connect(mixer.fxFarWet);
    kit.run(src, t, t + 6.5, tone, level, place.node);
  }),

  // ------------------------------------------------------------ fire, kitchen, lamp, radio
  'fire-far': foley(6, (c, t, g) => {
    const { kit, mixer } = c;
    swell(kit, mixer.fxFarWet, t, { type: 'lowpass', hz: 500, gain: 0.3 * g, attack: 1, hold: 3, release: 0.7, flutter: 0.5 });
    for (let i = 0; i < 26; i++) {
      const at = t + 0.3 + kit.random() * 4.5;
      ping(kit, mixer.fxFarWet, at, 900 + 1500 * kit.random(), (0.02 + 0.05 * kit.random()) * g, 0.004 + 0.006 * kit.random(), [1]);
    }
    // People shouting, too far to make out.
    smallVoice(c, t + 0.8, 'voice-up-the-bank', 'Water! Bring water!', 900, 0.25 * g, 0.85);
    smallVoice(c, t + 2.6, 'another-voice', 'Here! Over here!', 1000, 0.2 * g, 0.9);
  }),
  'frying-far': foley(4, (c, t, g) => {
    const out = atDistance(c.kit, c.mixer.fx, c.mixer.reverb, 0.45, t + 6);
    swell(c.kit, out, t, { type: 'highpass', hz: 3600, gain: 0.5 * g, attack: 0.3, hold: 2.6, release: 0.3, flutter: 0.7 });
  }),
  'lamp-out': foley(0.6, (c, t, g) => {
    swell(c.kit, c.mixer.fx, t, { type: 'lowpass', hz: 900, gain: 0.25 * g, attack: 0.02, hold: 0.02, release: 0.09 });
    ping(c.kit, c.mixer.fx, t + 0.12, 1250, 0.03 * g, 0.02, [1, 2.2]);
  }),
  'radio-hiss': foley(2.4, (c, t, g) => {
    const out = atDistance(c.kit, c.mixer.fx, c.mixer.reverb, 0.4, t + 5);
    swell(c.kit, out, t, { type: 'bandpass', hz: 2300, q: 0.6, gain: 0.5 * g, attack: 0.2, hold: 1.5, release: 0.25, flutter: 0.25 });
    glide(c.kit, out, t + 0.5, 'sine', 900, 2300, 0.5, 0.03 * g);
  }),

  // ------------------------------------------------------------ animals and people
  'dog-far': foley(1.2, (c, t, g) => {
    const out = atDistance(c.kit, c.mixer.fxFar, c.mixer.reverb, 0.8, t + 4);
    glide(c.kit, out, t, 'sawtooth', 430, 300, 0.11, 0.9 * g, { hz: 900, q: 2 });
    glide(c.kit, out, t + 0.3, 'sawtooth', 410, 290, 0.1, 0.7 * g, { hz: 900, q: 2 });
  }),
  'dog-sigh': foley(1.1, (c, t, g) => {
    swell(c.kit, c.mixer.fx, t, { type: 'bandpass', hz: 650, q: 1, gain: 0.2 * g, attack: 0.18, hold: 0.1, release: 0.2, toHz: 420 });
  }),
  'newborn-far': foley(2, (c, t, g) => {
    // Once, and far behind: small and thin, more a mew than a cry.
    const out = atDistance(c.kit, c.mixer.fxFar, c.mixer.reverb, 0.7, t + 5);
    glide(c.kit, out, t, 'sawtooth', 430, 520, 0.22, 0.6 * g, { hz: 1150, q: 2.5 });
    glide(c.kit, out, t + 0.22, 'sawtooth', 520, 400, 0.4, 0.6 * g, { hz: 1050, q: 2.5 });
  }),
  'phone-shout': (c, t, o) =>
    c.kit.limiter.tryStart('foley', c.kit.now, t + 2) ? smallVoice(c, t, 'caller', 'Where is the boat? Answer me! WHERE?', 1900, 0.35 * (o.gain ?? 1), 0) : 0,

  // ------------------------------------------------------------ tunes inside the story
  'ifeoma-hum': (c, t, o) => phrase(c, t, 'ifeoma', { instrument: 'hum', notes: 3, octave: 0, distance: 0.25, gain: 0.7 * (o.gain ?? 1), repeat: 3 }),
  'kunle-hum-breaks': (c, t, o) => phrase(c, t, 'kunle', { instrument: 'hum', notes: 2, octave: -1, distance: 0, gain: 0.8 * (o.gain ?? 1) }),
  'risi-singing-far': (c, t, o) => phrase(c, t, 'mama-risi', { instrument: 'hum', notes: 7, octave: 0, distance: 0.8, gain: o.gain ?? 1, repeat: 2, tempo: 0.8 }),
  'whistling-far': (c, t, o) => phrase(c, t, 'kunle', { instrument: 'humanWhistle', notes: 4, octave: 1, distance: 0.8, gain: o.gain ?? 1, repeat: 2 }),
  'preye-tune-five': (c, t, o) => phrase(c, t, 'preye', { instrument: 'humanWhistle', notes: 5, distance: 0, gain: 0.8 * (o.gain ?? 1) }),
  'preye-tune-sixth': (c, t, o) => phrase(c, t, 'preye', { instrument: 'humanWhistle', notes: 6, from: 5, distance: 0, gain: 0.8 * (o.gain ?? 1) }),
  'phone-ring': foley(2.2, (c, t, g) => {
    // An old desk telephone: two bursts of a fast two-note trill.
    for (const burst of [0, 1.1]) {
      for (let i = 0; i < 16; i++) {
        ping(c.kit, c.mixer.fxWet, t + burst + i * 0.045, i % 2 ? 1480 : 1180, 0.05 * g, 0.02, [1, 2.7]);
      }
    }
  }),
  'tin-whistle-five': (c, t, o) =>
    phrase(c, t, 'preye', { instrument: 'whistle', notes: 5, distance: 0.1, gain: 0.9 * (o.gain ?? 1), wrong: { index: 3, by: 1 } }),
};

function wetStep(c: CueContext, t: number, gain: number): void {
  thud(c.kit, c.mixer.fx, t, 92, 0.16 * gain, 0.12);
  const band = c.kit.filter('bandpass', 1100, 1.6);
  band.frequency.setValueAtTime(1500, t);
  band.frequency.exponentialRampToValueAtTime(500, t + 0.12);
  rustle(c.kit, c.mixer.fx, t + 0.01, band, [[0, 0.22 * gain], [0.05, 0.08], [0.1, 0.01]], 0.14);
}
