/**
 * The score: sparse generated music that is almost absent on night 1 and has
 * grown into a full (but still thin) texture by night 12.
 *
 * This file is the pure half: `planBar(night, bar, seed)` says which notes
 * fall in a bar. The same three numbers always give the same notes. The sound
 * engine asks for bars a little ahead of the audio clock and plays them.
 *
 * What joins in, night by night:
 *
 *   1      a single soft glass tone, in roughly one bar out of four
 *   2-3    now and then a thumb-piano note or two
 *   4-5    a low warm pad, very quiet, holding the home note
 *   6-7    the pad starts to move (D, C, G); a breathy flute phrase sometimes
 *   8-9    a light shaker on the off-beats
 *   10-11  a low plucked note under each bar; fuller thumb-piano figures
 *   12     everything, a little louder, still with air between the notes
 *
 * The mode is D Dorian (see motifs.ts).
 */
import { PENTATONIC, type Instrument } from './motifs';
import { clampNight } from './state';
import { clamp, mixSeed, pick, rng } from './util';

export const SCORE_BPM = 63;
export const BEATS_PER_BAR = 4;
/** Length of a bar in seconds. */
export const BAR_SECONDS = (BEATS_PER_BAR * 60) / SCORE_BPM;

export interface ScoreEvent {
  /** Start, in beats from the start of the bar (0 <= beat < 4). */
  readonly beat: number;
  readonly instrument: Instrument;
  /** Scale degree from D. */
  readonly degree: number;
  /** Octaves from D4. */
  readonly octave: number;
  /** Length in beats. */
  readonly len: number;
  /** Loudness 0..1. */
  readonly vel: number;
}

/** 0 on night 1, 1 on night 12. */
export function nightIntensity(night: number): number {
  return (clampNight(night) - 1) / 11;
}

/** Which instruments may play on a given night. */
export function instrumentsForNight(night: number): Instrument[] {
  const n = clampNight(night);
  const out: Instrument[] = ['glass'];
  if (n >= 2) out.push('kalimba');
  if (n >= 4) out.push('pad');
  if (n >= 6) out.push('flute');
  if (n >= 8) out.push('shaker');
  if (n >= 10) out.push('lowPluck');
  return out;
}

/** Root of the harmony for a bar, as a scale degree: D, D, C, G in four-bar turns once the pad moves. */
export function barRoot(night: number, bar: number): number {
  if (clampNight(night) < 6) return 0;
  return [0, 0, -1, 3][((bar % 4) + 4) % 4] as number;
}

/** Chord tones over a root, as degrees (root, third, fifth), folded near the middle of the range. */
function chordTones(root: number): number[] {
  return [root, root + 2, root + 4].map((d) => ((d % 7) + 7) % 7);
}

export function planBar(night: number, bar: number, seed = 1): ScoreEvent[] {
  const n = clampNight(night);
  const k = nightIntensity(n);
  const r = rng(mixSeed(seed, n, bar));
  const events: ScoreEvent[] = [];
  const root = barRoot(n, bar);
  const tones = chordTones(root);

  // Night 1 is this and nothing else: a single soft tone now and then.
  if (n === 1) {
    if (r() < 0.27) {
      events.push({
        beat: Math.floor(r() * 4),
        instrument: 'glass',
        degree: pick(r, [0, 4, 7, 3]),
        octave: 0,
        len: 4,
        vel: 0.3,
      });
    }
    return events;
  }

  // Glass tone: stays all game, as the thread back to night 1.
  if (r() < 0.22 + 0.1 * k) {
    events.push({
      beat: Math.floor(r() * 3),
      instrument: 'glass',
      degree: pick(r, tones) + (r() < 0.4 ? 7 : 0),
      octave: 0,
      len: 4,
      vel: 0.28 + 0.1 * k,
    });
  }

  // Thumb piano: from a note or two to short figures.
  if (r() < 0.3 + 0.55 * k) {
    const count = 1 + Math.floor(r() * (1 + 3.2 * k));
    const grid = k > 0.7 ? [0, 0.5, 1.5, 2, 2.5, 3.5] : [0, 1.5, 2, 3.5];
    let degree: number = pick(r, PENTATONIC);
    const used = new Set<number>();
    for (let i = 0; i < count; i++) {
      const beat = pick(r, grid);
      if (used.has(beat)) continue;
      used.add(beat);
      // Walk through the five-note set, pulled towards the chord.
      const stepIndex = PENTATONIC.indexOf(degree as (typeof PENTATONIC)[number]);
      const move = pick(r, [-1, 1, 1, 2, -2]);
      degree = PENTATONIC[(((stepIndex < 0 ? 0 : stepIndex) + move) % 5 + 5) % 5] as number;
      if (r() < 0.35) degree = pick(r, tones);
      events.push({
        beat,
        instrument: 'kalimba',
        degree: degree + (r() < 0.3 ? 7 : 0),
        octave: 0,
        len: 1,
        vel: 0.32 + 0.22 * k * r() + 0.1 * k,
      });
    }
  }

  // Low warm pad: one long note every other bar, a second and third voice later.
  if (n >= 4 && bar % 2 === 0) {
    const vel = 0.16 + 0.2 * k;
    events.push({ beat: 0, instrument: 'pad', degree: root, octave: -2, len: 8, vel });
    if (n >= 6) events.push({ beat: 0, instrument: 'pad', degree: root + 4, octave: -2, len: 8, vel: vel * 0.7 });
    if (n >= 9) events.push({ beat: 0, instrument: 'pad', degree: root + 2, octave: -1, len: 8, vel: vel * 0.5 });
  }

  // Breathy flute: a short falling or turning phrase, never two bars running.
  if (n >= 6 && bar % 2 === 1 && r() < 0.18 + 0.3 * k) {
    const shapes = [
      [4, 3, 0],
      [7, 6, 4],
      [2, 4, 3, 0],
      [4, 6, 7],
      [7, 4],
    ];
    const shape = pick(r, shapes);
    let beat = r() < 0.5 ? 0 : 1;
    for (const d of shape) {
      const len = beat >= 2.5 ? 1.5 : 1;
      if (beat >= 4) break;
      events.push({ beat, instrument: 'flute', degree: d, octave: 1, len, vel: 0.3 + 0.15 * k });
      beat += len;
    }
  }

  // Light shaker pulse on the off-beats.
  if (n >= 8) {
    const vel = 0.14 + 0.12 * k;
    events.push({ beat: 1, instrument: 'shaker', degree: 0, octave: 0, len: 0.1, vel });
    events.push({ beat: 3, instrument: 'shaker', degree: 0, octave: 0, len: 0.1, vel: vel * 0.9 });
    if (n >= 10 && r() < 0.6) {
      events.push({ beat: 2.5, instrument: 'shaker', degree: 0, octave: 0, len: 0.1, vel: vel * 0.6 });
    }
  }

  // Low pluck: the floor under each bar.
  if (n >= 10) {
    events.push({ beat: 0, instrument: 'lowPluck', degree: root, octave: -2, len: 2, vel: 0.5 });
    if (n >= 12 && r() < 0.5) {
      events.push({ beat: 3.5, instrument: 'lowPluck', degree: root + 4, octave: -2, len: 0.5, vel: 0.35 });
    }
  }

  events.sort((a, b) => a.beat - b.beat);
  return events;
}

/** Average number of notes per bar on a night, over many bars. For tests and the audition page. */
export function averageDensity(night: number, bars = 400, seed = 1): number {
  let total = 0;
  for (let b = 0; b < bars; b++) total += planBar(night, b, seed).length;
  return total / bars;
}

/** The bar that contains a time, and the time that bar starts. */
export function barAt(time: number, origin: number): { bar: number; start: number } {
  const bar = Math.max(0, Math.floor((time - origin) / BAR_SECONDS));
  return { bar, start: origin + bar * BAR_SECONDS };
}

export function beatToSeconds(beat: number): number {
  return clamp(beat, 0, 64) * (60 / SCORE_BPM);
}
