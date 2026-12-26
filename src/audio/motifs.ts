/**
 * The musical material of the game, as data.
 *
 * Everything is written in one mode: D Dorian (D E F G A B C). It is minor and
 * warm, and its raised sixth (B) lets a phrase brighten without leaving the
 * key. The score engine (score.ts) mostly stays on the five-note subset
 * D F G A C and keeps B and E for colour.
 *
 * A note is a scale degree, counted from D: 0 = D, 1 = E, 2 = F, 3 = G, 4 = A,
 * 5 = B, 6 = C, 7 = the D above, -1 = the C below, and so on. `octave` moves
 * the whole phrase (0 puts degree 0 on D4, 293.66 Hz).
 *
 * Hidden family ties (tested in motifs.test.ts, never explained in the game):
 *
 *  - The hooded Girl's phrase has the same contour as Nengi's (up, down, up,
 *    up, down), but with smaller steps, on a different starting note, more
 *    than three times slower, even rhythm instead of skipping rhythm, and on
 *    a low breathy voice instead of a tin whistle. It is not a transposition.
 *  - Tari's phrase is the opening of Captain Preye's whistled tune turned
 *    upside down (his falls in thirds, theirs climbs in thirds), with the
 *    same rhythm.
 *  - Kunle's phrase rises and stops on B; Ifeoma's starts above it and falls,
 *    at the same tempo, so the two can be played as question and answer.
 */
import { speakerKey, type CharacterId } from './characters';

/** Semitones above the tonic for each degree of D Dorian. */
export const MODE = [0, 2, 3, 5, 7, 9, 10] as const;
/** MIDI note of degree 0 at octave 0: D4. */
export const TONIC_MIDI = 62;
/** Degrees the score leans on: D F G A C. */
export const PENTATONIC = [0, 2, 3, 4, 6] as const;

export const INSTRUMENTS = [
  'whistle',
  'humanWhistle',
  'breath',
  'flute',
  'kalimba',
  'lowPluck',
  'guitar',
  'marimba',
  'glass',
  'vibes',
  'musicBox',
  'organ',
  'reed',
  'hum',
  'pad',
  'shaker',
] as const;
export type Instrument = (typeof INSTRUMENTS)[number];

export interface MotifNote {
  /** Scale degree from D (see the top of this file). */
  readonly d: number;
  /** Length in beats. */
  readonly len: number;
  /** Raise or lower by a semitone, outside the mode. Used once, for Mr Wariso. */
  readonly acc?: -1 | 1;
  /** Loudness 0..1 (default 0.8). */
  readonly vel?: number;
  /** Tin whistle ornament: a very short higher note at the start. */
  readonly cut?: boolean;
}

export interface Motif {
  readonly id: MotifId;
  /** One line for people reading the data. */
  readonly about: string;
  readonly instrument: Instrument;
  /** Octaves above (or below) D4 for degree 0. */
  readonly octave: number;
  /** Beats per minute. */
  readonly bpm: number;
  readonly notes: readonly MotifNote[];
  /** Notes run into each other (whistled or sung in one breath). */
  readonly legato?: boolean;
  /** Caption, sent only when the caller asks for one. Must not give the story away. */
  readonly caption: string;
}

/** Every character with a phrase. 'stranger' has none on purpose. */
export type MotifId = Exclude<CharacterId, 'stranger'>;

function n(d: number, len: number, extra: Partial<MotifNote> = {}): MotifNote {
  return { d, len, ...extra };
}

export const MOTIFS: Readonly<Record<MotifId, Motif>> = {
  nengi: {
    id: 'nengi',
    about: 'Tin whistle. A skipping, bright tune a nine-year-old could play.',
    instrument: 'whistle',
    octave: 1,
    bpm: 132,
    notes: [n(0, 0.5), n(4, 0.5), n(3, 0.5), n(4, 0.5), n(7, 1, { cut: true }), n(5, 1.5)],
    caption: '[a tin whistle tune]',
  },
  girl: {
    id: 'girl',
    about: "Low breathy voice. Nengi's contour, slower and closer together. Do not make it obvious.",
    instrument: 'breath',
    octave: 0,
    bpm: 54,
    notes: [n(4, 1), n(6, 1), n(5, 1), n(6, 1), n(8, 1.5), n(7, 2.5)],
    legato: true,
    caption: '[music: a slow, breathy phrase]',
  },
  preye: {
    id: 'preye',
    about: 'A man whistling through his teeth: falling thirds, then a lift. Only he knew it.',
    instrument: 'humanWhistle',
    octave: 1,
    bpm: 84,
    notes: [n(7, 1), n(4, 0.5), n(5, 1), n(2, 0.5), n(3, 1), n(0, 1), n(4, 2)],
    legato: true,
    caption: '[somebody whistles a tune]',
  },
  tari: {
    id: 'tari',
    about: "Thumb piano. Climbing thirds: the start of Preye's tune upside down.",
    instrument: 'kalimba',
    octave: 0,
    bpm: 76,
    notes: [n(0, 1), n(3, 0.5), n(2, 1), n(5, 0.5), n(4, 2)],
    caption: '[music: a few plucked notes]',
  },
  dauda: {
    id: 'dauda',
    about: 'Low plucked string. Unhurried, comes home to D. A friend sitting down.',
    instrument: 'lowPluck',
    octave: -1,
    bpm: 72,
    notes: [n(2, 1.5), n(4, 0.5), n(3, 1), n(0, 2)],
    caption: '[music: a low, easy phrase]',
  },
  'mama-risi': {
    id: 'mama-risi',
    about: 'Thumb piano, off the beat and cheerful. She is already talking before she sits.',
    instrument: 'kalimba',
    octave: 0,
    bpm: 116,
    notes: [n(4, 0.75), n(4, 0.25), n(7, 0.5), n(5, 0.75), n(4, 0.25), n(2, 0.5), n(4, 1)],
    caption: '[music: a bouncing phrase]',
  },
  boma: {
    id: 'boma',
    about: 'Wooden bars, low. The same note again and again, like a night shift, then a step down.',
    instrument: 'marimba',
    octave: -1,
    bpm: 80,
    notes: [n(0, 0.5), n(0, 0.5), n(2, 1), n(0, 0.5), n(-1, 1.5)],
    caption: '[music: low wooden notes]',
  },
  halima: {
    id: 'halima',
    about: 'Glass. Four exact steps up, then back to where she started. Precise and tired.',
    instrument: 'glass',
    octave: 1,
    bpm: 100,
    notes: [n(4, 0.5), n(5, 0.5), n(6, 0.5), n(7, 0.5), n(4, 1.5)],
    caption: '[music: four clear, even notes]',
  },
  kunle: {
    id: 'kunle',
    about: 'Guitar-like pluck. Rises hopefully and stops in the air, waiting for an answer.',
    instrument: 'guitar',
    octave: 0,
    bpm: 88,
    notes: [n(0, 0.5), n(2, 0.5), n(4, 1), n(5, 2)],
    caption: '[music: a rising phrase, unanswered]',
  },
  ifeoma: {
    id: 'ifeoma',
    about: "Flute. The answer to Kunle's phrase, falling, and it does not quite land.",
    instrument: 'flute',
    octave: 1,
    bpm: 88,
    notes: [n(7, 1), n(5, 0.5), n(4, 1), n(1, 2.5)],
    caption: '[music: a falling phrase on a flute]',
  },
  sunny: {
    id: 'sunny',
    about: 'The show jingle. A bright climb on a small organ, the one major-sounding thing in town.',
    instrument: 'organ',
    octave: 0,
    bpm: 138,
    notes: [n(3, 0.5), n(5, 0.5), n(7, 0.5), n(8, 0.25), n(7, 0.25), n(10, 1.5)],
    caption: '[radio jingle]',
  },
  ese: {
    id: 'ese',
    about: 'Soft mallets. Slow, steady, careful hands.',
    instrument: 'vibes',
    octave: 0,
    bpm: 60,
    notes: [n(7, 1.5), n(6, 0.5), n(4, 1), n(5, 2)],
    caption: '[music: slow, soft notes]',
  },
  wariso: {
    id: 'wariso',
    about: 'Low reed. Sure of itself for two notes, then one note that does not belong, then home.',
    instrument: 'reed',
    octave: -2,
    bpm: 66,
    notes: [n(0, 1), n(4, 1), n(3, 0.5), n(1, 0.5, { acc: -1 }), n(0, 2)],
    caption: '[music: a heavy, low phrase]',
  },
  blessing: {
    id: 'blessing',
    about: 'Music box. A rocking lullaby in three.',
    instrument: 'musicBox',
    octave: 1,
    bpm: 90,
    notes: [n(2, 1), n(4, 0.5), n(2, 1), n(0, 0.5), n(2, 2)],
    caption: '[music: a small lullaby]',
  },
};

export const MOTIF_IDS = Object.keys(MOTIFS) as MotifId[];

export function isMotifId(id: string): id is MotifId {
  return Object.prototype.hasOwnProperty.call(MOTIFS, id);
}

/** MIDI note number for a scale degree. Degrees may be negative or above 6. */
export function degreeToMidi(degree: number, octave = 0, acc = 0): number {
  const oct = Math.floor(degree / 7);
  const step = ((degree % 7) + 7) % 7;
  return TONIC_MIDI + 12 * (oct + octave) + (MODE[step] as number) + acc;
}

export function degreeToHz(degree: number, octave = 0, acc = 0): number {
  return 440 * Math.pow(2, (degreeToMidi(degree, octave, acc) - 69) / 12);
}

/** Length of a phrase in seconds, at its own tempo. */
export function motifDuration(m: Motif, tempoScale = 1): number {
  const beats = m.notes.reduce((sum, note) => sum + note.len, 0);
  return (beats * 60) / (m.bpm * tempoScale);
}

/** MIDI notes of a phrase, in order. */
export function motifMidi(m: Motif): number[] {
  return m.notes.map((note) => degreeToMidi(note.d, m.octave, note.acc ?? 0));
}

/** Direction of each step: 1 up, -1 down, 0 same. */
export function contour(m: Motif): number[] {
  const midi = motifMidi(m);
  const out: number[] = [];
  for (let i = 1; i < midi.length; i++) {
    out.push(Math.sign((midi[i] as number) - (midi[i - 1] as number)));
  }
  return out;
}

/** Size and direction of each step, in scale degrees. */
export function degreeSteps(m: Motif): number[] {
  const out: number[] = [];
  for (let i = 1; i < m.notes.length; i++) {
    out.push((m.notes[i] as MotifNote).d - (m.notes[i - 1] as MotifNote).d);
  }
  return out;
}

/** 32-bit hash for picking a minor character's notes. */
function hashKey(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i) & 0xff;
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * The phrase for anybody the story can name in `# music:<id>`. The main cast
 * have theirs above. A minor character (Papa Ebi, Zainab, Felix, Tonye) gets
 * a small one made from the name: three to five thumb-piano or wooden notes
 * on the five-note set, always the same for the same name. The radio
 * stranger, and "none", have no phrase.
 */
export function motifFor(name: string): Motif | null {
  const key = speakerKey(name);
  if (isMotifId(key)) return MOTIFS[key];
  if (key === 'stranger' || key === 'none') return null;
  let h = hashKey(`motif:${key}`);
  const next = (n: number): number => {
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
    h = (h ^ (h >>> 12)) >>> 0;
    return h % n;
  };
  const count = 3 + next(3);
  let index = next(5);
  const notes: MotifNote[] = [];
  for (let i = 0; i < count; i++) {
    notes.push({ d: PENTATONIC[index] as number, len: i === count - 1 ? 2 : [0.5, 1, 1, 1.5][next(4)] as number });
    index = (index + [1, 2, 4, 3][next(4)]!) % 5;
  }
  return {
    id: key as MotifId,
    about: 'A minor character: phrase made from the name.',
    instrument: (['kalimba', 'marimba', 'glass', 'lowPluck'] as const)[next(4)] as Instrument,
    octave: next(2) === 0 ? 0 : -1,
    bpm: 70 + next(5) * 8,
    notes,
    caption: '[music: a few passing notes]',
  };
}
