/**
 * The instruments, all built from oscillators and filtered noise.
 *
 * Struck and plucked (ring and die away by themselves):
 *   kalimba   thumb piano: a pure tone plus one high, out-of-tune "tine" overtone
 *   lowPluck  a soft low string
 *   guitar    a brighter string whose tone closes as it rings
 *   marimba   a short woody bar
 *   glass     a long clear tone, like a rubbed glass or a small chime
 *   vibes     soft mallets with a slow wobble
 *   musicBox  small, high and quick
 *   shaker    a breath of high noise
 *
 * Blown and held (last as long as the note):
 *   whistle       tin whistle: clear, with overtones, a "chiff" of air at the start of each note
 *   humanWhistle  a person whistling: one pure, airy tone that slides between notes
 *   breath        low and mostly air, like blowing across a bottle
 *   flute         breathy, with a late gentle vibrato
 *   organ         the little electric organ of the radio jingle
 *   reed          low and nasal
 *   hum           somebody humming with their mouth closed
 *   pad           the slow warm bed of the score
 */
import { pluckEnv, type Kit } from './kit';
import { degreeToHz, motifDuration, type Instrument, type Motif } from './motifs';
import { clamp, semitones } from './util';

export interface NoteSpec {
  /** Start time on the audio clock. */
  t: number;
  hz: number;
  /** Seconds. Struck instruments ignore it and ring out. */
  dur: number;
  /** Loudness 0..1. */
  vel: number;
  /** Tin whistle ornament. */
  cut?: boolean;
}

interface Partial {
  /** Frequency as a multiple of the note. */
  ratio: number;
  gain: number;
  /** Time constant of its decay, seconds. */
  decay: number;
  type?: OscillatorType;
}

interface StruckSpec {
  partials: readonly Partial[];
  attack: number;
  level: number;
  /** How long until the voice is cut, seconds. */
  life: number;
  /** A filter that closes as the note rings: starts at `from` x note, ends at `to` x note. */
  sweep?: { from: number; to: number; time: number };
  /** Slow loudness wobble (vibes). */
  tremolo?: { hz: number; depth: number };
}

const STRUCK: Readonly<Record<string, StruckSpec>> = {
  kalimba: {
    partials: [
      { ratio: 1, gain: 1, decay: 0.38 },
      { ratio: 5.42, gain: 0.16, decay: 0.05 },
    ],
    attack: 0.003,
    level: 0.26,
    life: 2.2,
  },
  lowPluck: {
    partials: [
      { ratio: 1, gain: 1, decay: 0.5, type: 'triangle' },
      { ratio: 2, gain: 0.25, decay: 0.2 },
    ],
    attack: 0.004,
    level: 0.34,
    life: 2.6,
    sweep: { from: 6, to: 1.5, time: 0.15 },
  },
  guitar: {
    partials: [
      { ratio: 1, gain: 1, decay: 0.45, type: 'sawtooth' },
      { ratio: 1.003, gain: 0.5, decay: 0.4, type: 'sawtooth' },
    ],
    attack: 0.003,
    level: 0.25,
    life: 2.4,
    sweep: { from: 8, to: 2, time: 0.12 },
  },
  marimba: {
    partials: [
      { ratio: 1, gain: 1, decay: 0.2 },
      { ratio: 4, gain: 0.22, decay: 0.035 },
      { ratio: 9.2, gain: 0.06, decay: 0.012 },
    ],
    attack: 0.002,
    level: 0.4,
    life: 1.2,
  },
  glass: {
    partials: [
      { ratio: 1, gain: 1, decay: 0.95 },
      { ratio: 2.76, gain: 0.11, decay: 0.5 },
      { ratio: 5.4, gain: 0.035, decay: 0.2 },
    ],
    attack: 0.012,
    level: 0.18,
    life: 4.5,
  },
  vibes: {
    partials: [
      { ratio: 1, gain: 1, decay: 1.0 },
      { ratio: 4, gain: 0.09, decay: 0.12 },
    ],
    attack: 0.006,
    level: 0.22,
    life: 4.5,
    tremolo: { hz: 4.5, depth: 0.25 },
  },
  musicBox: {
    partials: [
      { ratio: 1, gain: 1, decay: 0.5 },
      { ratio: 3.0, gain: 0.2, decay: 0.1 },
      { ratio: 6.3, gain: 0.07, decay: 0.04 },
    ],
    attack: 0.002,
    level: 0.2,
    life: 2.4,
  },
};

interface BlownSpec {
  /** Loudness of each overtone of the tone. */
  harmonics: readonly number[];
  level: number;
  attack: number;
  release: number;
  /** Air: loudness, where it sits (multiple of the note) and how narrow. */
  air: { gain: number; ratio: number; q: number };
  /** Short burst of air at the start of each note. */
  chiff?: { gain: number; ratio: number; time: number };
  /** Vibrato: speed, depth as a fraction of the pitch, and how long before it starts. */
  vibrato?: { hz: number; depth: number; delay: number };
  /** Each note starts this many cents flat and slides up. */
  scoop?: number;
  /** Seconds to slide from one note to the next when notes are joined. */
  glide: number;
  /** A low-pass over the tone, as a multiple of the note (reed). */
  lowpass?: number;
}

const BLOWN: Readonly<Record<string, BlownSpec>> = {
  whistle: {
    harmonics: [1, 0.45, 0.22, 0.1, 0.05],
    level: 0.16,
    attack: 0.014,
    release: 0.05,
    air: { gain: 0.05, ratio: 3, q: 0.8 },
    chiff: { gain: 0.3, ratio: 2.5, time: 0.035 },
    vibrato: { hz: 5.5, depth: 0.003, delay: 0.2 },
    scoop: 40,
    glide: 0.012,
  },
  humanWhistle: {
    harmonics: [1, 0.035],
    level: 0.17,
    attack: 0.05,
    release: 0.12,
    air: { gain: 0.3, ratio: 1, q: 9 },
    vibrato: { hz: 5, depth: 0.007, delay: 0.3 },
    scoop: 60,
    glide: 0.045,
  },
  breath: {
    harmonics: [1, 0.08],
    level: 0.075,
    attack: 0.2,
    release: 0.45,
    air: { gain: 2, ratio: 1, q: 5 },
    scoop: 25,
    glide: 0.09,
  },
  flute: {
    harmonics: [1, 0.25, 0.08],
    level: 0.17,
    attack: 0.07,
    release: 0.16,
    air: { gain: 0.14, ratio: 2, q: 2 },
    vibrato: { hz: 5, depth: 0.004, delay: 0.28 },
    glide: 0.03,
  },
  organ: {
    harmonics: [1, 0.6, 0.35, 0.25, 0.1, 0.12],
    level: 0.17,
    attack: 0.012,
    release: 0.07,
    air: { gain: 0, ratio: 1, q: 1 },
    vibrato: { hz: 6.2, depth: 0.003, delay: 0 },
    glide: 0.004,
  },
  reed: {
    harmonics: [1, 0.5, 0.33, 0.25, 0.2, 0.17, 0.14, 0.12],
    level: 0.2,
    attack: 0.09,
    release: 0.22,
    air: { gain: 0.03, ratio: 4, q: 1 },
    glide: 0.03,
    lowpass: 7,
  },
  hum: {
    harmonics: [1, 0.5, 0.28, 0.14, 0.06],
    level: 0.16,
    attack: 0.09,
    release: 0.22,
    air: { gain: 0.04, ratio: 2, q: 1 },
    vibrato: { hz: 4.8, depth: 0.004, delay: 0.35 },
    scoop: 30,
    glide: 0.06,
    lowpass: 3.2,
  },
  pad: {
    harmonics: [1, 0.2, 0.3, 0.05],
    level: 0.13,
    attack: 1.8,
    release: 2.6,
    air: { gain: 0, ratio: 1, q: 1 },
    glide: 0.2,
    lowpass: 4,
  },
};

function struck(kit: Kit, spec: StruckSpec, out: AudioNode, note: NoteSpec): number {
  const { t, hz } = note;
  const end = t + spec.life;
  const amp = kit.gain(0);
  pluckEnv(amp.gain, t, spec.level * clamp(note.vel, 0, 1), spec.attack, 10);
  // The envelope of each partial does the dying away; `amp` only shapes the attack and the final cut.
  amp.gain.setTargetAtTime(0, end - 0.25, 0.06);
  const chain: AudioNode[] = [amp];
  let dest: AudioNode = amp;
  if (spec.sweep) {
    const f = kit.filter('lowpass', hz * spec.sweep.from, 0.9);
    f.frequency.setValueAtTime(Math.min(hz * spec.sweep.from, 12000), t);
    f.frequency.setTargetAtTime(hz * spec.sweep.to, t, spec.sweep.time);
    f.connect(amp);
    chain.push(f);
    dest = f;
  }
  if (spec.tremolo) {
    const lfo = kit.osc('sine', spec.tremolo.hz);
    const depth = kit.gain(spec.level * note.vel * spec.tremolo.depth);
    lfo.connect(depth).connect(amp.gain);
    kit.run(lfo, t, end, depth);
  }
  amp.connect(out);
  spec.partials.forEach((p, i) => {
    const f = hz * p.ratio;
    if (f > kit.ctx.sampleRate * 0.45) return;
    const osc = kit.osc(p.type ?? 'sine', f);
    const g = kit.gain(0);
    g.gain.setValueAtTime(p.gain, t);
    g.gain.setTargetAtTime(0, t + spec.attack, p.decay);
    osc.connect(g).connect(dest);
    // The first partial carries the shared chain so it is torn down once.
    kit.run(osc, t, end, g, ...(i === 0 ? chain : []));
  });
  return end;
}

/**
 * One blown voice for a whole run of notes. With one note it is a single
 * note; with several it is a joined phrase (the pitch slides, the breath does
 * not stop).
 */
function blown(kit: Kit, name: string, spec: BlownSpec, out: AudioNode, notes: readonly NoteSpec[]): number {
  const first = notes[0];
  const last = notes[notes.length - 1];
  if (!first || !last) return kit.now;
  const t0 = first.t;
  const tEnd = last.t + last.dur;
  const stopAt = tEnd + spec.release + 0.05;
  const level = spec.level;

  const osc = kit.osc(kit.wave(name, spec.harmonics), first.hz);
  const amp = kit.gain(0);
  const chain: AudioNode[] = [amp];
  if (spec.lowpass) {
    const lp = kit.filter('lowpass', Math.min(first.hz * spec.lowpass, 2400), 0.8);
    osc.connect(lp).connect(amp);
    chain.push(lp);
  } else {
    osc.connect(amp);
  }
  amp.connect(out);

  // Pitch: each note, with an optional scoop up into it and a slide from the last.
  notes.forEach((note, i) => {
    const scoop = spec.scoop && (i === 0 || notes.length === 1) ? semitones(-spec.scoop / 100) : 1;
    if (i === 0) osc.frequency.setValueAtTime(note.hz * scoop, note.t);
    if (note.cut) {
      // A "cut": a flick to the note above, as a whistle player does to separate two notes.
      osc.frequency.setValueAtTime(note.hz * semitones(3), note.t);
      osc.frequency.setTargetAtTime(note.hz, note.t + 0.03, 0.006);
    } else {
      osc.frequency.setTargetAtTime(note.hz, note.t, i === 0 ? 0.02 : spec.glide);
    }
  });

  // Loudness: one breath, with a small dip where each new note is tongued.
  amp.gain.setValueAtTime(0, t0);
  amp.gain.linearRampToValueAtTime(level * first.vel, t0 + spec.attack);
  for (let i = 1; i < notes.length; i++) {
    const note = notes[i] as NoteSpec;
    amp.gain.setTargetAtTime(level * note.vel * 0.55, Math.max(t0 + spec.attack, note.t - 0.025), 0.01);
    amp.gain.setTargetAtTime(level * note.vel, note.t + 0.005, Math.max(0.012, spec.attack * 0.4));
  }
  amp.gain.setTargetAtTime(0, tEnd, spec.release / 3);

  if (spec.vibrato) {
    const lfo = kit.osc('sine', spec.vibrato.hz);
    const depth = kit.gain(0);
    const hzDepth = first.hz * spec.vibrato.depth;
    depth.gain.setValueAtTime(0, t0);
    depth.gain.setTargetAtTime(hzDepth, t0 + spec.vibrato.delay, 0.15);
    lfo.connect(depth).connect(osc.frequency);
    kit.run(lfo, t0, stopAt, depth);
  }

  if (spec.air.gain > 0 || spec.chiff) {
    const noise = kit.source('noise', true, 1);
    const band = kit.filter('bandpass', first.hz * spec.air.ratio, spec.air.q);
    const air = kit.gain(spec.air.gain * 6);
    noise.connect(band).connect(air).connect(amp);
    for (const note of notes) band.frequency.setTargetAtTime(note.hz * spec.air.ratio, note.t, 0.03);
    const extra: AudioNode[] = [band, air];
    if (spec.chiff) {
      const chiffBand = kit.filter('bandpass', first.hz * spec.chiff.ratio, 1.4);
      const chiff = kit.gain(0);
      noise.connect(chiffBand).connect(chiff).connect(out);
      for (const note of notes) {
        chiff.gain.setValueAtTime(spec.chiff.gain * level * note.vel * 6, note.t);
        chiff.gain.setTargetAtTime(0, note.t + 0.004, spec.chiff.time / 3);
        chiffBand.frequency.setValueAtTime(Math.min(note.hz * spec.chiff.ratio, 9000), note.t);
      }
      extra.push(chiffBand, chiff);
    }
    kit.run(noise, t0, stopAt, ...extra);
  }

  kit.run(osc, t0, stopAt, ...chain);
  return stopAt;
}

function shaker(kit: Kit, out: AudioNode, note: NoteSpec): number {
  const src = kit.source('noise', true, 1);
  const hp = kit.filter('highpass', 5200, 0.8);
  const g = kit.gain(0);
  pluckEnv(g.gain, note.t, 0.22 * note.vel, 0.006, 0.022);
  src.connect(hp).connect(g).connect(out);
  kit.run(src, note.t, note.t + 0.16, hp, g);
  return note.t + 0.16;
}

/** Play one note. Returns the time the voice ends, or 0 if it was skipped (too many voices). */
export function playNote(kit: Kit, instrument: Instrument, out: AudioNode, note: NoteSpec): number {
  if (!(note.hz > 0) || !(note.vel > 0)) return 0;
  const struckSpec = STRUCK[instrument];
  const life = struckSpec ? struckSpec.life : note.dur + (BLOWN[instrument]?.release ?? 0.2);
  if (!kit.limiter.tryStart('note', kit.now, note.t + Math.min(life, 2.5))) return 0;
  if (instrument === 'shaker') return shaker(kit, out, note);
  if (struckSpec) return struck(kit, struckSpec, out, note);
  const blownSpec = BLOWN[instrument];
  if (blownSpec) return blown(kit, instrument, blownSpec, out, [note]);
  return 0;
}

export interface MotifPlayOptions {
  /** Loudness multiplier, default 1. */
  gain?: number;
  /** Speed multiplier, default 1 (2 = twice as fast). */
  tempo?: number;
  /** Shift in semitones. */
  transpose?: number;
}

/** Play a character's phrase starting at `t0`. Returns its length in seconds. */
export function playMotif(kit: Kit, motif: Motif, out: AudioNode, t0: number, opts: MotifPlayOptions = {}): number {
  const tempo = clamp(opts.tempo ?? 1, 0.25, 4);
  const beat = 60 / (motif.bpm * tempo);
  const shift = semitones(opts.transpose ?? 0);
  const gain = clamp(opts.gain ?? 1, 0, 2);
  const blownSpec = BLOWN[motif.instrument];
  let t = t0;
  const notes: NoteSpec[] = motif.notes.map((n) => {
    const spec: NoteSpec = {
      t,
      hz: degreeToHz(n.d, motif.octave, n.acc ?? 0) * shift,
      dur: n.len * beat * (motif.legato ? 1 : 0.86),
      vel: clamp((n.vel ?? 0.8) * gain, 0, 1),
      cut: n.cut,
    };
    t += n.len * beat;
    return spec;
  });
  if (motif.legato && blownSpec) {
    const lastNote = notes[notes.length - 1];
    if (lastNote && kit.limiter.tryStart('note', kit.now, lastNote.t + lastNote.dur)) {
      blown(kit, motif.instrument, blownSpec, out, notes);
    }
  } else {
    for (const note of notes) playNote(kit, motif.instrument, out, note);
  }
  return motifDuration(motif, tempo);
}

/**
 * Make a sound seem far away: quieter, duller, and mostly echo. Returns the
 * node to play into. `distance` 0 = here, 1 = across the lagoon. The little
 * chain removes itself at `until`.
 */
export function atDistance(kit: Kit, dry: AudioNode, wet: AudioNode, distance: number, until: number): AudioNode {
  const d = clamp(distance, 0, 1);
  if (d <= 0) return dry;
  const input = kit.gain(1);
  const lp = kit.filter('lowpass', 9000 * Math.pow(1500 / 9000, d), 0.6);
  const direct = kit.gain((1 - d) * (1 - d) * 0.9 + 0.04);
  const echo = kit.gain(0.25 + 0.3 * d * (1 - 0.6 * d));
  input.connect(lp);
  lp.connect(direct).connect(dry);
  lp.connect(echo).connect(wet);
  // A silent one-sample marker whose end tells us when to clean up.
  const marker = kit.ctx.createBufferSource();
  marker.buffer = kit.ctx.createBuffer(1, 2, kit.ctx.sampleRate);
  kit.own(marker);
  marker.connect(input);
  kit.run(marker, until, until + 0.01, input, lp, direct, echo);
  return input;
}
