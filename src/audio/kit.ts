/**
 * The shared toolbox for everything that makes sound: the audio context, the
 * stored sounds from buffers.ts (made on first use and kept), a random number
 * source, the voice counter, and a few helpers for building small node graphs
 * that clean up after themselves.
 *
 * It works with a live AudioContext and with an OfflineAudioContext, which is
 * how the render check (__render__/) measures sounds without playing them.
 */
import * as make from './buffers';
import type { SampleBank } from './samples';
import { VoiceLimiter } from './state';
import { rng, type Rng } from './util';

export type BufferName =
  | 'noise'
  | 'brown'
  | 'bell'
  | 'engine'
  | 'nightlife'
  | 'roof'
  | 'generator'
  | 'reverb'
  | 'thunder0'
  | 'thunder1'
  | 'thunder2'
  | 'creak0'
  | 'creak1'
  | 'creak2'
  | 'creak3'
  | 'creak4';

const BUILDERS: Readonly<Record<BufferName, (sr: number) => Float32Array[]>> = {
  noise: (sr) => [make.whiteNoise(sr, 3, 101)],
  brown: (sr) => [make.brownNoise(sr, 4, 102)],
  bell: (sr) => [make.bell(sr)],
  engine: (sr) => [make.engineLoop(sr)],
  nightlife: (sr) => make.nightlifeLoop(sr),
  roof: (sr) => [make.roofLoop(sr)],
  generator: (sr) => [make.generatorLoop(sr)],
  reverb: (sr) => make.reverbImpulse(sr),
  thunder0: (sr) => [make.thunder(sr, 31)],
  thunder1: (sr) => [make.thunder(sr, 32)],
  thunder2: (sr) => [make.thunder(sr, 33)],
  creak0: (sr) => [make.creak(sr, 41)],
  creak1: (sr) => [make.creak(sr, 42)],
  creak2: (sr) => [make.creak(sr, 43)],
  creak3: (sr) => [make.creak(sr, 44)],
  creak4: (sr) => [make.creak(sr, 45)],
};

export const BUFFER_NAMES = Object.keys(BUILDERS) as BufferName[];

export class Kit {
  readonly ctx: BaseAudioContext;
  readonly random: Rng;
  readonly limiter = new VoiceLimiter();
  /** Sound files that replace synthesized sounds, when there are any (samples.ts). */
  samples: SampleBank | null = null;
  private readonly buffers = new Map<BufferName, AudioBuffer>();
  private readonly waves = new Map<string, PeriodicWave>();
  /** Every node made through `own()`, so dispose() can cut them all loose. */
  private readonly live = new Set<AudioNode>();

  constructor(ctx: BaseAudioContext, seed = 1) {
    this.ctx = ctx;
    this.random = rng(seed);
  }

  get now(): number {
    return this.ctx.currentTime;
  }

  /** A stored sound, made the first time it is asked for. */
  buffer(name: BufferName): AudioBuffer {
    let buf = this.buffers.get(name);
    if (!buf) {
      const channels = BUILDERS[name](this.ctx.sampleRate);
      const first = channels[0] as Float32Array;
      buf = this.ctx.createBuffer(channels.length, first.length, this.ctx.sampleRate);
      channels.forEach((data, c) => (buf as AudioBuffer).getChannelData(c).set(data));
      this.buffers.set(name, buf);
    }
    return buf;
  }

  hasBuffer(name: BufferName): boolean {
    return this.buffers.has(name);
  }

  /** A waveform built from the loudness of each overtone (first entry = the note itself). */
  wave(key: string, harmonics: readonly number[]): PeriodicWave {
    let w = this.waves.get(key);
    if (!w) {
      const real = new Float32Array(harmonics.length + 1);
      const imag = new Float32Array(harmonics.length + 1);
      harmonics.forEach((h, i) => (imag[i + 1] = h));
      w = this.ctx.createPeriodicWave(real, imag);
      this.waves.set(key, w);
    }
    return w;
  }

  gain(value = 1): GainNode {
    const g = this.ctx.createGain();
    g.gain.value = value;
    return this.own(g);
  }

  filter(type: BiquadFilterType, frequency: number, q = 0.7071): BiquadFilterNode {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = Math.min(frequency, this.ctx.sampleRate * 0.45);
    f.Q.value = q;
    return this.own(f);
  }

  osc(type: OscillatorType | PeriodicWave, frequency: number): OscillatorNode {
    const o = this.ctx.createOscillator();
    if (type instanceof Object) o.setPeriodicWave(type);
    else o.type = type;
    o.frequency.value = frequency;
    return this.own(o);
  }

  /** A player for a stored sound. `loop` plays it round and round. */
  source(name: BufferName, loop = false, rate = 1): AudioBufferSourceNode {
    const s = this.ctx.createBufferSource();
    s.buffer = this.buffer(name);
    s.loop = loop;
    s.playbackRate.value = rate;
    return this.own(s);
  }

  /** A player for a decoded sound file. */
  play(buffer: AudioBuffer, loop = false, rate = 1): AudioBufferSourceNode {
    const s = this.ctx.createBufferSource();
    s.buffer = buffer;
    s.loop = loop;
    s.playbackRate.value = rate;
    return this.own(s);
  }

  /** Left/right placement. Falls back to a plain gain where panning is missing. */
  panner(pan = 0): { node: AudioNode; pan: AudioParam | null } {
    if (typeof this.ctx.createStereoPanner === 'function') {
      const p = this.ctx.createStereoPanner();
      p.pan.value = pan;
      this.own(p);
      return { node: p, pan: p.pan };
    }
    return { node: this.gain(1), pan: null };
  }

  own<T extends AudioNode>(node: T): T {
    this.live.add(node);
    return node;
  }

  /**
   * Start a one-shot source and take its whole little graph apart when it
   * ends, so finished sounds cost nothing.
   */
  run(src: AudioScheduledSourceNode, start: number, stop: number, ...chain: AudioNode[]): void {
    const cleanup = (): void => {
      for (const node of [src, ...chain]) {
        try {
          node.disconnect();
        } catch {
          // already gone
        }
        this.live.delete(node);
      }
    };
    src.onended = cleanup;
    try {
      src.start(Math.max(0, start));
      src.stop(Math.max(start + 0.01, stop));
    } catch {
      cleanup();
    }
  }

  /** Forget a node that was taken apart by hand. */
  release(...nodes: AudioNode[]): void {
    for (const node of nodes) {
      try {
        node.disconnect();
      } catch {
        // already gone
      }
      this.live.delete(node);
    }
  }

  get liveNodes(): number {
    return this.live.size;
  }

  dispose(): void {
    for (const node of this.live) {
      try {
        if ('stop' in node && typeof (node as AudioScheduledSourceNode).stop === 'function') {
          (node as AudioScheduledSourceNode).onended = null;
          (node as AudioScheduledSourceNode).stop();
        }
      } catch {
        // never started
      }
      try {
        node.disconnect();
      } catch {
        // already gone
      }
    }
    this.live.clear();
    this.samples?.dispose();
    this.samples = null;
    this.buffers.clear();
    this.waves.clear();
    this.limiter.reset();
  }
}

const lastAim = new WeakMap<AudioParam, number>();

/**
 * Glide a parameter towards a value. Skips the call when the target has not
 * really changed, so calling this every frame does not pile up work.
 */
export function aim(param: AudioParam | null, value: number, now: number, seconds = 0.15): void {
  if (!param || !Number.isFinite(value)) return;
  const before = lastAim.get(param);
  if (before !== undefined && Math.abs(before - value) <= Math.abs(before) * 0.004 + 1e-5) return;
  lastAim.set(param, value);
  param.setTargetAtTime(value, now, Math.max(0.005, seconds));
}

/** Rise to `level` over `attack`, then die away with time constant `decay`. For plucked and struck sounds. */
export function pluckEnv(param: AudioParam, t: number, level: number, attack: number, decay: number): void {
  param.setValueAtTime(0, t);
  param.linearRampToValueAtTime(level, t + attack);
  param.setTargetAtTime(0, t + attack, decay);
}

/** Rise, hold until `t + hold`, then fall over `release`. For blown and bowed sounds. */
export function holdEnv(param: AudioParam, t: number, level: number, attack: number, hold: number, release: number): void {
  param.setValueAtTime(0, t);
  param.linearRampToValueAtTime(level, t + attack);
  param.setValueAtTime(level, Math.max(t + attack, t + hold));
  param.linearRampToValueAtTime(0, Math.max(t + attack, t + hold) + release);
}
