/**
 * Passenger voices without voice acting: soft wordless "murmur blips".
 *
 * This file is the pure half. It turns a line of text into a plan (a list of
 * syllables with times, pitches and vowel colours). The same text for the same
 * character always gives exactly the same plan, so the text reveal can be
 * timed against it and a line sounds the same every time it is replayed.
 * voice.ts turns a plan into sound.
 *
 * What the text decides:
 *  - Length: one blip per syllable (vowel groups), long lines are thinned so
 *    nothing drags. "No." is one short blip.
 *  - Punctuation: commas and full stops are pauses, a question mark makes the
 *    last syllables rise, an exclamation mark starts higher and louder, an
 *    ellipsis slows down and trails off, CAPITALS are louder.
 *  - Vowel colour: each blip takes the vowel actually written in that syllable,
 *    softened towards a neutral "uh" so it stays a murmur.
 *
 * What the character decides: pitch, pitch range, speed, breathiness, mouth
 * size (formant shift) and how even the rhythm is. See VOICES.
 */
import { CHARACTER_IDS, type CharacterId } from './characters';
import { clamp, fnv1a, mixSeed, rng, semitones } from './util';

export interface VoiceProfile {
  /** Resting pitch in Hz. Kept low enough that nobody sounds like a cartoon. */
  readonly pitch: number;
  /** How far the melody of speech moves, in semitones. */
  readonly range: number;
  /** Syllables per second. */
  readonly rate: number;
  /** 0..1 amount of air in the voice. */
  readonly breath: number;
  /** Scales the vowel resonances: above 1 is a smaller mouth (a child), below 1 a larger one. */
  readonly formant: number;
  /** 0 = even as a metronome, 1 = very uneven syllable lengths. */
  readonly swing: number;
  /** Loudness 0..1. */
  readonly gain: number;
  /** One line for people reading the data. */
  readonly about: string;
}

export const VOICES: Readonly<Record<CharacterId, VoiceProfile>> = {
  tari: { pitch: 165, range: 3, rate: 5.2, breath: 0.2, formant: 1.0, swing: 0.25, gain: 0.8, about: 'Mid, dry, level. Neither high nor low.' },
  nengi: { pitch: 292, range: 6, rate: 6.4, breath: 0.15, formant: 1.2, swing: 0.5, gain: 0.8, about: 'A child: quick, bright, wide swoops, never shrill.' },
  girl: { pitch: 268, range: 2, rate: 4.2, breath: 0.5, formant: 1.17, swing: 0.1, gain: 0.6, about: 'A child, but slow, even and breathy. Says little.' },
  boma: { pitch: 185, range: 3, rate: 4.8, breath: 0.3, formant: 1.03, swing: 0.2, gain: 0.75, about: 'Low for a woman, tired, steady.' },
  halima: { pitch: 205, range: 2.5, rate: 5.6, breath: 0.1, formant: 1.06, swing: 0.05, gain: 0.75, about: 'Clipped and even. Every syllable the same length.' },
  dauda: { pitch: 112, range: 4, rate: 4.6, breath: 0.25, formant: 0.92, swing: 0.4, gain: 0.85, about: 'Deep, warm, unhurried, with a lilt.' },
  'mama-risi': { pitch: 215, range: 7, rate: 6.0, breath: 0.15, formant: 1.04, swing: 0.6, gain: 0.9, about: 'Big, musical, fast, all over the place.' },
  kunle: { pitch: 132, range: 5, rate: 5.6, breath: 0.2, formant: 0.96, swing: 0.35, gain: 0.8, about: 'Young man, eager, a little too fast.' },
  ifeoma: { pitch: 225, range: 3.5, rate: 5.0, breath: 0.3, formant: 1.08, swing: 0.2, gain: 0.72, about: 'Soft, held back, careful.' },
  sunny: { pitch: 122, range: 6, rate: 5.4, breath: 0.08, formant: 0.94, swing: 0.45, gain: 0.9, about: 'Radio voice: low, smooth, rolling.' },
  ese: { pitch: 198, range: 3, rate: 5.0, breath: 0.35, formant: 1.05, swing: 0.15, gain: 0.7, about: 'Gentle and plain, a little out of breath.' },
  wariso: { pitch: 98, range: 3.5, rate: 4.4, breath: 0.15, formant: 0.88, swing: 0.3, gain: 0.9, about: 'Heavy, slow, used to being listened to.' },
  blessing: { pitch: 190, range: 2.5, rate: 4.0, breath: 0.3, formant: 1.03, swing: 0.1, gain: 0.7, about: 'Very calm, slow, low.' },
  preye: { pitch: 104, range: 3, rate: 4.2, breath: 0.45, formant: 0.9, swing: 0.25, gain: 0.7, about: 'Deep and far away, mostly air.' },
  stranger: { pitch: 148, range: 1.5, rate: 5.8, breath: 0.05, formant: 0.98, swing: 0.0, gain: 0.8, about: 'Flat and stiff. Reads, does not talk.' },
};

/**
 * A voice for somebody outside the main cast (Papa Ebi, Zainab, a voice in
 * the crowd): made from the name, so the same person always sounds the same
 * and two people rarely sound alike. Kept inside an ordinary adult range.
 */
export function generatedVoice(key: string): VoiceProfile {
  const r = rng(fnv1a(`voice:${key}`));
  const low = r() < 0.5;
  return {
    pitch: low ? 100 + r() * 45 : 180 + r() * 50,
    range: 2.5 + r() * 3.5,
    rate: 4.4 + r() * 1.6,
    breath: 0.1 + r() * 0.3,
    formant: low ? 0.9 + r() * 0.08 : 1.02 + r() * 0.08,
    swing: 0.1 + r() * 0.45,
    gain: 0.75,
    about: 'A minor character: voice made from the name.',
  };
}

/** The voice for a speaker key (see speakerKey in characters.ts). */
export function voiceFor(key: string): VoiceProfile {
  return (CHARACTER_IDS as readonly string[]).includes(key) ? VOICES[key as CharacterId] : generatedVoice(key);
}

/** No voice may go above this, whatever the text does. */
export const MAX_PITCH_HZ = 400;
/** A single line never lasts longer than this. */
export const MAX_LINE_SECONDS = 6;
const MAX_SYLLABLES = 22;

/** Vowel colours: 0 a, 1 e, 2 i, 3 o, 4 u. First and second resonance in Hz. */
export const VOWELS: readonly (readonly [number, number])[] = [
  [730, 1090],
  [530, 1840],
  [270, 2290],
  [570, 840],
  [300, 870],
];
const NEUTRAL: readonly [number, number] = [500, 1500];
/** How far each vowel is pulled towards the neutral "uh" (0 = clear vowels, 1 = all the same). */
const MURMUR = 0.45;

export interface Syllable {
  /** Start, seconds from the start of the line. */
  readonly t: number;
  /** Length in seconds. */
  readonly dur: number;
  /** Pitch at the start and end of the syllable, Hz. */
  readonly pitch: number;
  readonly pitchEnd: number;
  /** First and second resonance, Hz. */
  readonly f1: number;
  readonly f2: number;
  /** Loudness 0..1. */
  readonly gain: number;
}

export interface MurmurPlan {
  /** The speaker key. */
  readonly character: string;
  /** Whole length in seconds, including the tail. 0 for an empty line. */
  readonly duration: number;
  readonly syllables: readonly Syllable[];
  /** 0..1 air in the voice, after the `faint` change. */
  readonly breath: number;
  /** Drowned by spray: played very quiet and dull. */
  readonly lost: boolean;
  /** Heard from a little further off. */
  readonly faint: boolean;
}

export interface MurmurOptions {
  /**
   * The line is lost: the ride is rough and spray drowns it. The plan (and so
   * the timing) is the same; it is played as a dull trace under a burst of
   * water. The words on screen become a name and a dash.
   */
  readonly lost?: boolean;
  /**
   * Heard from a little further away than the seat beside you: slower, a
   * shade lower, more air, quieter, with one faint echo. Not used by the
   * game by default (it would give away who comes from tomorrow).
   */
  readonly faint?: boolean;
}

interface Token {
  syllableVowels: number[];
  /** Pause after the word, seconds. */
  pause: number;
  /** Ends a sentence. */
  end: '' | '.' | '?' | '!' | '…';
  loud: boolean;
}

const VOWEL_INDEX: Readonly<Record<string, number>> = { a: 0, e: 1, i: 2, o: 3, u: 4, y: 2 };

/** Vowel colour of each syllable in a word (one per group of vowels). */
export function wordSyllables(word: string): number[] {
  const letters = word
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z]/g, '');
  if (!letters) return [];
  const out: number[] = [];
  let inGroup = false;
  for (let i = 0; i < letters.length; i++) {
    const ch = letters[i] as string;
    const v = VOWEL_INDEX[ch];
    const isVowel = v !== undefined && !(ch === 'y' && i === 0);
    if (isVowel && !inGroup) out.push(v);
    inGroup = isVowel;
  }
  // A silent final "e" ("smoke", "safe") is not a syllable of its own.
  if (out.length > 1 && /[^aeiouy]e$/.test(letters) && !/le$/.test(letters)) out.pop();
  if (out.length === 0) out.push(4);
  return out.slice(0, 4);
}

function tokenize(text: string): Token[] {
  // Stage directions in round brackets are not spoken.
  const spoken = text.replace(/\([^)]*\)/g, ' ').replace(/\.{3,}/g, '…');
  const tokens: Token[] = [];
  for (const raw of spoken.split(/\s+/)) {
    if (!raw) continue;
    const syllableVowels = wordSyllables(raw);
    const tail = (/[.,;:!?…—–-]+["'”’)]*$/.exec(raw)?.[0] ?? '').replace(/["'”’)]/g, '');
    let pause = 0;
    let end: Token['end'] = '';
    if (tail.includes('…')) {
      pause = 0.42;
      end = '…';
    } else if (tail.includes('?')) {
      pause = 0.3;
      end = '?';
    } else if (tail.includes('!')) {
      pause = 0.26;
      end = '!';
    } else if (tail.includes('.')) {
      pause = 0.28;
      end = '.';
    } else if (/[,;:]/.test(tail)) pause = 0.15;
    else if (/[—–-]/.test(tail)) pause = 0.18;

    if (syllableVowels.length === 0) {
      // Punctuation on its own ("...", "—"): a pause added to the word before.
      const prev = tokens[tokens.length - 1];
      if (prev) {
        prev.pause = Math.max(prev.pause, pause);
        if (end) prev.end = end;
      } else if (pause > 0) {
        tokens.push({ syllableVowels: [], pause, end, loud: false });
      }
      continue;
    }
    const lettersOnly = raw.replace(/[^A-Za-z]/g, '');
    const loud = lettersOnly.length > 1 && lettersOnly === lettersOnly.toUpperCase();
    tokens.push({ syllableVowels, pause, end, loud });
  }
  return tokens;
}

/** Count of spoken syllables in a line, before thinning. */
export function countSyllables(text: string): number {
  return tokenize(text).reduce((sum, t) => sum + t.syllableVowels.length, 0);
}

interface Slot {
  vowel: number;
  pause: number;
  end: Token['end'];
  loud: boolean;
  /** Position in its sentence, 0..1. */
  pos: number;
  /** Syllables left in the sentence after this one. */
  fromEnd: number;
  sentenceEnd: Token['end'];
}

/**
 * Plan the murmur for one line. Pure and deterministic: the result depends
 * only on the character, the text and the options.
 */
export function planMurmur(character: string, text: string, opts: MurmurOptions = {}): MurmurPlan {
  const voice = voiceFor(character);
  const lost = opts.lost === true;
  const faint = opts.faint === true;
  const breath = clamp(voice.breath + (faint ? 0.25 : 0), 0, 1);
  const tokens = tokenize(String(text));

  // One slot per syllable. Punctuation belongs to the last syllable of its word.
  let slots: Slot[] = [];
  let leadPause = 0;
  for (const tok of tokens) {
    if (tok.syllableVowels.length === 0) {
      leadPause = Math.max(leadPause, tok.pause);
      continue;
    }
    tok.syllableVowels.forEach((vowel, i) => {
      const last = i === tok.syllableVowels.length - 1;
      slots.push({
        vowel,
        pause: last ? tok.pause : 0,
        end: last ? tok.end : '',
        loud: tok.loud,
        pos: 0,
        fromEnd: 0,
        sentenceEnd: '',
      });
    });
  }
  if (slots.length === 0) {
    return { character, duration: 0, syllables: [], breath, lost, faint };
  }

  // Thin long lines: keep the start and the end (the end carries the question or the full stop).
  if (slots.length > MAX_SYLLABLES) {
    const head = slots.slice(0, MAX_SYLLABLES - 8);
    const tail = slots.slice(slots.length - 8);
    const cut = head[head.length - 1] as Slot;
    head[head.length - 1] = { ...cut, pause: Math.max(cut.pause, 0.12) };
    slots = [...head, ...tail];
  }

  // Mark sentences.
  let start = 0;
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i] as Slot;
    const closes = slot.end !== '' || i === slots.length - 1;
    if (!closes) continue;
    const len = i - start + 1;
    for (let j = start; j <= i; j++) {
      const s = slots[j] as Slot;
      s.pos = len > 1 ? (j - start) / (len - 1) : 1;
      s.fromEnd = i - j;
      s.sentenceEnd = slot.end === '' ? '.' : slot.end;
    }
    start = i + 1;
  }

  const random = rng(mixSeed(fnv1a(character), fnv1a(String(text)), faint ? 1 : 0));
  const rate = voice.rate * (faint ? 0.86 : 1);
  const base = voice.pitch * semitones(faint ? -0.8 : 0);
  const pauseScale = faint ? 1.3 : 1;

  const syllables: Syllable[] = [];
  let t = Math.min(leadPause, 0.2);
  let drift = 0;
  for (const slot of slots) {
    // Rhythm.
    let dur = (1 / rate) * (1 - voice.swing * 0.35 + random() * voice.swing * 0.7);
    if (slot.fromEnd === 0) dur *= slot.sentenceEnd === '…' ? 1.7 : 1.3;
    else if (slot.sentenceEnd === '…' && slot.fromEnd <= 2) dur *= 1.25;
    dur = clamp(dur, 0.07, 0.5);

    // Melody of speech, in semitones around the resting pitch.
    drift = clamp(drift + (random() - 0.5) * voice.range * 0.5, -voice.range * 0.5, voice.range * 0.5);
    let st = drift + (0.5 - slot.pos) * voice.range * 0.6; // sentences sink as they go
    let stEnd = st;
    let gain = voice.gain * (0.85 + random() * 0.15) * (faint ? 0.85 : 1);
    if (slot.sentenceEnd === '?') {
      if (slot.fromEnd === 0) {
        st += 2.5;
        stEnd = st + 3;
      } else if (slot.fromEnd === 1) {
        st += 1;
        stEnd = st + 1;
      }
    } else if (slot.sentenceEnd === '!') {
      st += 2 * (1 - slot.pos);
      gain *= 1.15;
      if (slot.fromEnd === 0) stEnd = st - 2;
    } else if (slot.sentenceEnd === '…') {
      if (slot.fromEnd <= 1) {
        stEnd = st - 1.5;
        gain *= 0.75;
      }
    } else if (slot.fromEnd === 0) {
      st -= 1;
      stEnd = st - 2;
    }
    if (slot.loud) gain *= 1.2;

    const vowel = VOWELS[slot.vowel] ?? NEUTRAL;
    syllables.push({
      t,
      dur,
      pitch: Math.min(MAX_PITCH_HZ, base * semitones(st)),
      pitchEnd: Math.min(MAX_PITCH_HZ, base * semitones(stEnd)),
      f1: (vowel[0] + (NEUTRAL[0] - vowel[0]) * MURMUR) * voice.formant,
      f2: (vowel[1] + (NEUTRAL[1] - vowel[1]) * MURMUR) * voice.formant,
      gain: clamp(gain, 0, 1),
    });
    t += dur + slot.pause * pauseScale;
  }

  // Drop the pause after the very last syllable, keep a short tail for the release.
  const last = syllables[syllables.length - 1] as Syllable;
  let duration = last.t + last.dur + 0.1;

  // Squeeze anything that still runs too long.
  if (duration > MAX_LINE_SECONDS) {
    const k = MAX_LINE_SECONDS / duration;
    for (let i = 0; i < syllables.length; i++) {
      const s = syllables[i] as Syllable;
      syllables[i] = { ...s, t: s.t * k, dur: Math.max(0.06, s.dur * k) };
    }
    duration = MAX_LINE_SECONDS;
  }
  return { character, duration, syllables, breath, lost, faint };
}
