/**
 * The ferry's radio: The Midnight Sunny Show.
 *
 * Whatever is "on air" (Sunny's voice, the jingle, the music bed) is played
 * into `input` and comes out sounding like a small radio: no bass, no top, a
 * bump in the middle, slightly overdriven, with static underneath and the odd
 * crackle.
 *
 * In the fog the signal breaks up (the programme drops out in bursts while
 * the static rises) and then dies: a clean cut to nothing, no hiss left
 * behind. See RadioFog in state.ts for when.
 */
import { aim, pluckEnv, type Kit } from './kit';
import type { Mixer } from './mixer';
import { degreeToHz } from './motifs';
import type { RadioSignal } from './state';
import { clamp } from './util';

/** Tempo of the music bed. Brighter and quicker than the score: it is somebody's favourite station. */
export const BED_BPM = 96;

export interface BedNote {
  /** Start in beats from the start of the bar. */
  beat: number;
  degree: number;
  octave: number;
  vel: number;
  kind: 'pluck' | 'bass' | 'tick';
}

/**
 * The music bed, bar by bar: a rolling plucked figure over G and C (the
 * brightest corner of the mode), a bass note, and a tick on the off-beats.
 * Four bars that repeat with small differences.
 */
export function planBedBar(bar: number): BedNote[] {
  const turn = ((bar % 4) + 4) % 4;
  const root = turn === 2 ? 6 : turn === 3 ? 4 : 3; // G, G, C, A
  const figure = turn % 2 === 0 ? [0, 2, 4, 2, 5, 4, 2, 4] : [0, 2, 4, 5, 4, 2, 0, 2];
  const notes: BedNote[] = [{ beat: 0, degree: root, octave: -2, vel: 0.7, kind: 'bass' }];
  if (turn === 1 || turn === 3) notes.push({ beat: 2.5, degree: root + 4, octave: -2, vel: 0.5, kind: 'bass' });
  figure.forEach((step, i) => {
    // Leave a hole in the figure so it breathes.
    if ((turn === 0 && i === 3) || (turn === 2 && i === 6)) return;
    notes.push({ beat: i * 0.5, degree: root + step, octave: 0, vel: i % 2 === 0 ? 0.6 : 0.42, kind: 'pluck' });
  });
  for (const beat of [0.5, 1.5, 2.5, 3.5]) notes.push({ beat, degree: 0, octave: 0, vel: 0.3, kind: 'tick' });
  return notes;
}

function overdrive(amount: number): Float32Array<ArrayBuffer> {
  const n = 1024;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * amount) / Math.tanh(amount);
  }
  return curve;
}

/** What the set is doing, apart from the fog. */
export type RadioMode = 'on' | 'static' | 'cut';

export class Radio {
  /** Play the programme into this. */
  readonly input: GainNode;
  private readonly bedBus: GainNode;
  private readonly gate: GainNode;
  private readonly staticGain: GainNode;
  private readonly power: GainNode;
  private readonly out: GainNode;
  private noise: AudioBufferSourceNode | null = null;
  private on = false;
  private bed = true;
  private mode: RadioMode = 'on';
  private signal: RadioSignal = 'clear';
  private integrity = 1;
  private nextDrop = 0;
  private nextCrackle = 0;
  private bedOrigin = 0;
  private nextBedBar = 0;
  private bedDuckUntil = 0;

  constructor(
    private readonly kit: Kit,
    mixer: Mixer,
  ) {
    const ctx = kit.ctx;
    this.input = kit.gain(1);
    this.bedBus = kit.gain(0.55);
    this.bedBus.connect(this.input);

    // The little speaker.
    const lowCut = kit.filter('highpass', 380, 0.8);
    const lowCut2 = kit.filter('highpass', 300, 0.7);
    const highCut = kit.filter('lowpass', 3100, 0.8);
    const nose = kit.filter('peaking', 1500, 1);
    nose.gain.value = 5;
    const drive = kit.own(ctx.createWaveShaper());
    drive.curve = overdrive(2.2);
    this.gate = kit.gain(1);
    this.staticGain = kit.gain(0);
    this.power = kit.gain(0);
    this.input.connect(lowCut).connect(lowCut2).connect(nose).connect(drive).connect(highCut).connect(this.gate).connect(this.power);
    this.staticGain.connect(this.power);
    this.out = kit.gain(0.32);
    this.power.connect(this.out).connect(mixer.radio);
  }

  get isOn(): boolean {
    return this.on;
  }

  /** Switch on. `bed` false means talk only, no music underneath. */
  switchOn(t: number, bed = true): void {
    if (this.on) {
      this.bed = bed;
      return;
    }
    this.on = true;
    this.bed = bed;
    this.startStatic();
    this.click(t);
    this.power.gain.cancelScheduledValues(t);
    this.power.gain.setTargetAtTime(1, t + 0.02, 0.04);
    this.bedOrigin = t + 0.6;
    this.nextBedBar = 0;
    this.nextDrop = this.nextCrackle = t;
    this.settle(t + 0.03, false);
  }

  switchOff(t: number): void {
    if (!this.on) return;
    this.on = false;
    this.click(t);
    this.power.gain.cancelScheduledValues(t);
    this.power.gain.setTargetAtTime(0, t, 0.015);
    const noise = this.noise;
    this.noise = null;
    if (noise) {
      try {
        noise.stop(t + 0.3);
      } catch {
        // never started
      }
    }
  }

  /**
   * What the set is doing, apart from the fog: 'on' plays the programme,
   * 'static' is hiss with no programme (off the station), 'cut' is sudden
   * complete silence with the set still switched on (the 11:58 silence).
   */
  setMode(mode: RadioMode, now: number): void {
    if (mode === this.mode) return;
    const was = this.silent();
    this.mode = mode;
    this.settle(now, was);
  }

  /** Follow the fog. `integrity` 1 = clean, 0 = gone. */
  setSignal(signal: RadioSignal, integrity: number, now: number): void {
    const was = this.silent();
    const changed = signal !== this.signal || Math.abs(integrity - this.integrity) > 0.01;
    this.signal = signal;
    this.integrity = clamp(integrity, 0, 1);
    if (changed) this.settle(now, was);
  }

  /** No programme and no hiss: the fog has killed it, or the story has cut it. */
  private silent(): boolean {
    return this.signal === 'dead' || this.mode === 'cut';
  }

  /** Set the programme gate and the hiss for the current mode and signal. */
  private settle(now: number, wasSilent: boolean): void {
    if (!this.on) return;
    const gate = this.gate.gain;
    const hiss = this.staticGain.gain;
    gate.cancelScheduledValues(now);
    hiss.cancelScheduledValues(now);
    if (this.silent()) {
      // It dies cleanly: one moment a voice, the next nothing. No hiss left behind.
      gate.setTargetAtTime(0, now, 0.012);
      hiss.setTargetAtTime(0, now, 0.02);
      return;
    }
    if (this.mode === 'static') {
      gate.setTargetAtTime(0, now, 0.03);
      hiss.setTargetAtTime(0.09, now, 0.08);
      return;
    }
    const level = 0.012 + 0.1 * (1 - this.integrity);
    if (wasSilent) {
      // It comes back through a swell of static.
      hiss.setTargetAtTime(0.14, now, 0.1);
      hiss.setTargetAtTime(level, now + 0.6, 0.3);
      gate.setTargetAtTime(1, now + 0.35, 0.15);
    } else {
      hiss.setTargetAtTime(level, now, 0.3);
      gate.setTargetAtTime(1, now, 0.05);
    }
  }

  /** The bed steps back while somebody talks on air. */
  talkUntil(end: number): void {
    this.bedDuckUntil = Math.max(this.bedDuckUntil, end);
  }

  /** Schedule crackles, drop-outs and the music bed between two times. */
  schedule(from: number, to: number): void {
    if (!this.on) return;
    const kit = this.kit;
    const r = kit.random;
    const alive = !this.silent();
    const playing = alive && this.mode === 'on';

    aim(this.bedBus.gain, from < this.bedDuckUntil ? 0.2 : 0.55, from, 0.25);

    // Crackle: small pops, more of them as the signal weakens.
    if (this.nextCrackle < from) this.nextCrackle = from;
    while (this.nextCrackle < to) {
      const t = this.nextCrackle;
      if (alive) this.pop(t, 0.05 + 0.2 * r() * (1.3 - this.integrity));
      this.nextCrackle = t + (0.15 + 2.2 * r() * r()) * (0.25 + this.integrity);
    }

    // Drop-outs while breaking up: the programme vanishes for a moment.
    if (this.nextDrop < from) this.nextDrop = from;
    while (this.nextDrop < to) {
      const t = this.nextDrop;
      const weak = 1 - this.integrity;
      if (playing && this.signal === 'breaking' && weak > 0.02) {
        const length = 0.04 + r() * (0.1 + 0.5 * weak);
        const depth = r() < 0.5 + 0.5 * weak ? 0 : 0.3;
        this.gate.gain.setTargetAtTime(depth, t, 0.006);
        this.gate.gain.setTargetAtTime(1, t + length, 0.012);
        this.nextDrop = t + length + (0.08 + 1.4 * r()) * (1.05 - weak);
      } else {
        this.nextDrop = t + 0.25;
      }
    }

    // Music bed.
    if (!this.bed || !playing) return;
    const barSeconds = (4 * 60) / BED_BPM;
    for (;;) {
      const barStart = this.bedOrigin + this.nextBedBar * barSeconds;
      if (barStart >= to) break;
      if (barStart + barSeconds > from) {
        for (const note of planBedBar(this.nextBedBar)) {
          const t = barStart + (note.beat * 60) / BED_BPM;
          if (t >= from) this.bedNote(t, note);
        }
      }
      this.nextBedBar++;
    }
  }

  /** The tuning sound: a whistle sliding through static as the dial turns. Returns its length. */
  tune(t: number): number {
    const kit = this.kit;
    const length = 1.6;
    const osc = kit.osc('sine', 500);
    const g = kit.gain(0);
    osc.frequency.setValueAtTime(350, t);
    osc.frequency.exponentialRampToValueAtTime(2600, t + 0.5);
    osc.frequency.exponentialRampToValueAtTime(700, t + 0.9);
    osc.frequency.exponentialRampToValueAtTime(1900, t + 1.25);
    osc.frequency.exponentialRampToValueAtTime(180, t + length);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.1, t + 0.08);
    g.gain.setValueAtTime(0.1, t + length - 0.2);
    g.gain.linearRampToValueAtTime(0, t + length);
    osc.connect(g).connect(this.power);
    kit.run(osc, t, t + length + 0.05, g);
    // Static swells while the dial moves, and the programme is pushed aside.
    this.staticGain.gain.setTargetAtTime(0.12, t, 0.05);
    this.staticGain.gain.setTargetAtTime(this.silent() ? 0 : this.mode === 'static' ? 0.09 : 0.012 + 0.1 * (1 - this.integrity), t + length - 0.2, 0.15);
    if (!this.silent() && this.mode === 'on') {
      this.gate.gain.setTargetAtTime(0.1, t, 0.03);
      this.gate.gain.setTargetAtTime(1, t + length - 0.15, 0.08);
    }
    return length;
  }

  stop(): void {
    this.on = false;
    try {
      this.noise?.stop();
    } catch {
      // never started
    }
    this.noise = null;
  }

  private startStatic(): void {
    if (this.noise) return;
    const kit = this.kit;
    const noise = kit.source('noise', true, 1.07);
    const band = kit.filter('bandpass', 2300, 0.6);
    noise.connect(band).connect(this.staticGain);
    noise.onended = () => kit.release(noise, band);
    try {
      noise.start(0, 1.1);
    } catch {
      // the context has gone
    }
    this.noise = noise;
  }

  private click(t: number): void {
    const kit = this.kit;
    const osc = kit.osc('sine', 1800);
    const g = kit.gain(0);
    pluckEnv(g.gain, t, 0.25, 0.001, 0.006);
    osc.frequency.setValueAtTime(2400, t);
    osc.frequency.exponentialRampToValueAtTime(300, t + 0.03);
    // The click skips the power switch, so it is heard when the radio goes off too.
    osc.connect(g).connect(this.out);
    kit.run(osc, t, t + 0.08, g);
  }

  private pop(t: number, gain: number): void {
    const kit = this.kit;
    if (!kit.limiter.tryStart('radio', kit.now, t + 0.03)) return;
    const src = kit.source('noise', true, 0.5 + kit.random());
    const g = kit.gain(0);
    pluckEnv(g.gain, t, gain, 0.0008, 0.003 + 0.004 * kit.random());
    src.connect(g).connect(this.power);
    kit.run(src, t, t + 0.04, g);
  }

  private bedNote(t: number, note: BedNote): void {
    const kit = this.kit;
    if (!kit.limiter.tryStart('bed', kit.now, t + 0.35)) return;
    if (note.kind === 'tick') {
      const src = kit.source('noise', true, 1);
      const hp = kit.filter('highpass', 2500, 0.7);
      const g = kit.gain(0);
      pluckEnv(g.gain, t, 0.1 * note.vel, 0.002, 0.012);
      src.connect(hp).connect(g).connect(this.bedBus);
      kit.run(src, t, t + 0.08, hp, g);
      return;
    }
    // One oscillator per note is enough: the radio's speaker hides the rest.
    const hz = degreeToHz(note.degree, note.octave);
    const osc = kit.osc(note.kind === 'bass' ? 'sawtooth' : 'triangle', hz);
    const g = kit.gain(0);
    pluckEnv(g.gain, t, (note.kind === 'bass' ? 0.3 : 0.26) * note.vel, 0.004, note.kind === 'bass' ? 0.16 : 0.09);
    osc.connect(g).connect(this.bedBus);
    kit.run(osc, t, t + (note.kind === 'bass' ? 0.8 : 0.5), g);
  }
}
