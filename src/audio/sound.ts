/**
 * Everything that actually makes sound, wired together on one audio context:
 * the mixing desk, the ambience, the radio, the score and the one-shots.
 *
 * It has no timers and knows nothing about the page. The engine (engine.ts)
 * drives it from the live audio clock; the render check drives it on an
 * offline context to measure the result.
 */
import { Ambience } from './ambience';
import type { CueName } from './captions';
import { atDistance, playMotif, playNote, type MotifPlayOptions } from './instruments';
import { Kit } from './kit';
import { Mixer } from './mixer';
import { MOTIFS, degreeToHz, motifDuration, type Motif, type MotifId } from './motifs';
import type { MurmurPlan } from './murmur';
import { FOLEY_SOUNDS } from './foley';
import { CUE_SOUNDS, type CuePlayOptions } from './oneshots';
import { Radio } from './radio';
import { SAMPLE_GAIN, SAMPLE_TRIM, SampleBank, samplePlace, type SampleFetch, type SampleIndex } from './samples';
import { BAR_SECONDS, beatToSeconds, planBar } from './score';
import {
  DEFAULT_VOLUMES,
  Ducker,
  clampNight,
  deriveMix,
  radioIntegrity,
  type BusName,
  type RadioSignal,
  type UpdateParams,
  type Volumes,
} from './state';
import { clamp } from './util';
import { playMurmur, type PlayingVoice } from './voice';

/** How often the score returns to the current theme. */
const THEME_EVERY_BARS = 8;

export interface MotifOptions extends MotifPlayOptions {
  /** 0 = right here, 1 = far across the water (quiet, dull, mostly echo). */
  distance?: number;
  /** 'music' (default), 'radio' (through the radio's speaker) or 'world' (a real sound out on the lagoon). */
  through?: 'music' | 'radio' | 'world';
}

export class Sound {
  readonly kit: Kit;
  readonly mixer: Mixer;
  readonly ambience: Ambience;
  readonly radio: Radio;
  readonly ducker = new Ducker();
  private night = 1;
  private musicOn = true;
  private scoreOrigin = -1;
  private nextBar = 0;
  private readonly scoreSeed: number;
  private theme: Motif | null = null;
  private themeBar = 0;

  constructor(
    ctx: BaseAudioContext,
    opts: { volumes?: Volumes; seed?: number; samples?: SampleIndex; fetchSample?: SampleFetch; warn?: (message: string) => void } = {},
  ) {
    this.kit = new Kit(ctx, opts.seed ?? 1);
    if (opts.samples && opts.samples.size > 0) this.kit.samples = new SampleBank(ctx, opts.samples, opts.fetchSample, opts.warn);
    this.mixer = new Mixer(this.kit, ctx.destination, opts.volumes ?? DEFAULT_VOLUMES);
    this.ambience = new Ambience(this.kit, this.mixer);
    this.radio = new Radio(this.kit, this.mixer);
    this.scoreSeed = opts.seed ?? 1;
  }

  /** Steer every continuous layer from the game's values. */
  apply(params: UpdateParams, now = this.kit.now): void {
    const mix = deriveMix(params);
    this.night = params.night;
    this.ambience.apply(mix, now);
    this.mixer.applyFog(mix, now);
  }

  setRadioSignal(signal: RadioSignal, fogDepth: number, now = this.kit.now): void {
    this.radio.setSignal(signal, radioIntegrity(fogDepth), now);
  }

  setVolume(bus: BusName, value: number): void {
    this.mixer.setVolume(bus, value);
  }

  /** The night, 1..12, for the score. `apply` sets it too. */
  setNight(night: number): void {
    this.night = clampNight(night);
  }

  /**
   * Whose phrase the score keeps returning to. Setting it plays the phrase
   * once; from night 3 the score then brings it back, softly and from a
   * little way off, every eight bars, until it is cleared with null.
   */
  setTheme(id: Motif | null, t = this.kit.now): number {
    this.theme = id;
    if (!id) return 0;
    this.themeBar = this.nextBar + THEME_EVERY_BARS;
    return this.motif(id, t);
  }

  setMusic(on: boolean): void {
    this.musicOn = on;
  }

  /**
   * Schedule everything that falls between two times on the audio clock:
   * score notes, water laps and slaps, gusts, radio crackle. Returns the names
   * of any captionable things that were scheduled.
   */
  schedule(from: number, to: number): CueName[] {
    const events = this.ambience.schedule(from, to) as CueName[];
    this.radio.schedule(from, to);
    this.scheduleScore(from, to);
    this.mixer.duck(this.ducker.target(from), from);
    return events;
  }

  /** Play a cue's sound at `t`. Returns its length in seconds (0 if it has no sound or was skipped). */
  cue(name: CueName, t = this.kit.now, opts: CuePlayOptions = {}): number {
    const at = Math.max(t, this.kit.now);
    // A sound file for this cue, if one has arrived. Creaks and hull slaps are the ambience's own (it looks for files itself).
    const bank = this.kit.samples;
    if (bank && name !== 'creak' && name !== 'hull-slap' && bank.has(name)) {
      const buffer = bank.take(name, this.kit.random());
      if (buffer) return this.playSample(name, buffer, at, opts);
    }
    const sound = CUE_SOUNDS[name] ?? FOLEY_SOUNDS[name];
    if (!sound) return 0;
    return sound({ kit: this.kit, mixer: this.mixer, ambience: this.ambience, radio: this.radio }, Math.max(t, this.kit.now), opts);
  }

  /**
   * Play a sound file in place of a synthesized cue: the same buses (so the
   * effects volume, the fog's muffling, the echo and the limiter all apply),
   * the same voice caps, the same gain and pan options.
   */
  private playSample(name: CueName, buffer: AudioBuffer, at: number, opts: CuePlayOptions): number {
    const kit = this.kit;
    const far = samplePlace(name) === 'far';
    const kind = name.startsWith('bell') || name === 'gate-bell' ? 'bell' : name.startsWith('thunder') ? 'thunder' : name === 'spray' ? 'slap' : 'foley';
    if (!kit.limiter.tryStart(kind, kit.now, at + Math.min(buffer.duration, 3))) return 0;
    const src = kit.play(buffer);
    const g = kit.gain(clamp(opts.gain ?? 1, 0, 2) * (far ? SAMPLE_GAIN.far : SAMPLE_GAIN.near) * (SAMPLE_TRIM[name] ?? 1));
    const place = kit.panner(opts.pan ?? (far ? kit.random() * 1.2 - 0.6 : kit.random() * 0.4 - 0.2));
    src.connect(g).connect(place.node).connect(far ? this.mixer.fxFarWet : this.mixer.fxWet);
    kit.run(src, at, at + buffer.duration + 0.05, g, place.node);
    // What the synthesized cue also does to the rest of the boat.
    if (name === 'engine-start') this.ambience.engineStart(at, buffer.duration * 0.55);
    else if (name === 'engine-stop') this.ambience.engineStop(at);
    else if (name === 'bump') this.ambience.creak(at + 0.12, 0.6);
    return buffer.duration;
  }

  /** Play a character's phrase. Returns its length in seconds. */
  motif(id: MotifId | Motif, t = this.kit.now, opts: MotifOptions = {}): number {
    const motif = typeof id === 'string' ? MOTIFS[id] : id;
    const at = Math.max(t, this.kit.now);
    const length = motifDuration(motif, clamp(opts.tempo ?? 1, 0.25, 4));
    const through = opts.through ?? 'music';
    const dry = through === 'radio' ? this.radio.input : through === 'world' ? this.mixer.fxFar : this.mixer.music;
    const out = atDistance(this.kit, dry, this.mixer.reverb, opts.distance ?? 0, at + length + 3);
    playMotif(this.kit, motif, out, at, opts);
    return length;
  }

  /** Speak a murmur plan, as a passenger on the boat or as a voice on the radio. */
  speak(plan: MurmurPlan, target: 'voice' | 'radio', t = this.kit.now, gain = 1): PlayingVoice | null {
    const at = Math.max(t, this.kit.now);
    if (plan.duration <= 0) return null;
    if (!this.kit.limiter.tryStart('voice', this.kit.now, at + plan.duration)) return null;
    if (plan.lost) {
      // Drowned by the ride: spray over the trace of a voice. Nothing steps back for it.
      this.cue('spray', at);
      if (plan.duration > 1.6) this.cue('spray', at + plan.duration * 0.55, { gain: 0.7 });
    } else {
      this.noteSpeech(target, at + plan.duration);
    }
    return playMurmur(this.kit, plan, target === 'radio' ? this.radio.input : this.mixer.voice, at, gain);
  }

  /** Play a decoded recording in place of a murmur. Returns a handle like `speak`. */
  playRecording(buffer: AudioBuffer, target: 'voice' | 'radio', t = this.kit.now, gain = 1): PlayingVoice {
    const kit = this.kit;
    const at = Math.max(t, kit.now);
    const src = kit.own(kit.ctx.createBufferSource());
    src.buffer = buffer;
    const g = kit.gain(gain);
    src.connect(g).connect(target === 'radio' ? this.radio.input : this.mixer.voice);
    kit.run(src, at, at + buffer.duration + 0.05, g);
    this.noteSpeech(target, at + buffer.duration);
    return {
      end: at + buffer.duration,
      stop: () => {
        try {
          g.gain.setTargetAtTime(0, kit.now, 0.02);
          src.stop(kit.now + 0.12);
        } catch {
          // already finished
        }
      },
    };
  }

  dispose(): void {
    this.ambience.stop();
    this.radio.stop();
    this.kit.dispose();
  }

  private noteSpeech(target: 'voice' | 'radio', end: number): void {
    if (target === 'radio') this.radio.talkUntil(end + 0.3);
    else this.ducker.hold(end + 0.25);
  }

  private scheduleScore(from: number, to: number): void {
    if (!this.musicOn) {
      this.scoreOrigin = -1;
      return;
    }
    if (this.scoreOrigin < 0) {
      // Music does not start the instant the game does.
      this.scoreOrigin = from + 1.5;
      this.nextBar = 0;
    }
    for (;;) {
      const barStart = this.scoreOrigin + this.nextBar * BAR_SECONDS;
      if (barStart >= to) break;
      for (const ev of planBar(this.night, this.nextBar, this.scoreSeed)) {
        playNote(this.kit, ev.instrument, this.mixer.music, {
          t: Math.max(barStart + beatToSeconds(ev.beat), this.kit.now),
          hz: degreeToHz(ev.degree, ev.octave),
          dur: beatToSeconds(ev.len),
          vel: ev.vel,
        });
      }
      if (this.theme && this.night >= 3 && this.nextBar >= this.themeBar) {
        this.themeBar = this.nextBar + THEME_EVERY_BARS;
        this.motif(this.theme, barStart + beatToSeconds(2), { gain: 0.5, distance: 0.35 });
      }
      this.nextBar++;
    }
  }
}
