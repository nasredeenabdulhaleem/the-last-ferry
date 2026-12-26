/**
 * The world you hear all the time: the engine, the water, the frogs and
 * insects near each shore, the town's generators, rain, wind.
 *
 * Each layer is one stored sound (or filtered noise) playing round and round,
 * with its level and tone steered by the mix (state.ts). A layer that is
 * silent is taken apart after a few seconds and rebuilt when it is needed
 * again, so mid-lagoon on a dry night only the engine and the water are
 * actually running.
 */
import { aim, type Kit } from './kit';
import type { Mixer } from './mixer';
import type { Mix } from './state';
import { clamp } from './util';

interface Layer {
  /** Steer the layer. */
  apply(mix: Mix, now: number): void;
  stop(): void;
}

/** Builds a layer when its level rises above silence and removes it when it has been silent a while. */
class Lazy {
  private layer: Layer | null = null;
  private silentSince = -1;

  constructor(
    private readonly level: (mix: Mix) => number,
    private readonly build: () => Layer,
  ) {}

  apply(mix: Mix, now: number): void {
    const level = this.level(mix);
    if (level > 0.003) {
      this.silentSince = -1;
      if (!this.layer) this.layer = this.build();
    } else if (this.layer) {
      if (this.silentSince < 0) this.silentSince = now;
      else if (now - this.silentSince > 4) {
        this.layer.stop();
        this.layer = null;
        return;
      }
    }
    this.layer?.apply(mix, now);
  }

  get running(): boolean {
    return this.layer !== null;
  }

  stop(): void {
    this.layer?.stop();
    this.layer = null;
  }
}

export class Ambience {
  private readonly layers: Record<string, Lazy>;
  private engineGain: GainNode | null = null;
  private engineSrc: AudioBufferSourceNode | null = null;
  private lapGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private windBand: BiquadFilterNode | null = null;
  private nextLap = 0;
  private nextSlap = 0;
  private nextGust = 0;
  /** While the engine is starting or stopping, the mix leaves its level alone until this time. */
  private engineBusyUntil = 0;
  private mix: Mix | null = null;

  constructor(
    private readonly kit: Kit,
    private readonly mixer: Mixer,
  ) {
    this.layers = {
      engine: new Lazy((m) => m.engine.gain, () => this.buildEngine()),
      water: new Lazy(() => 1, () => this.buildWater()),
      nightlifeOld: new Lazy((m) => m.nightlifeOld.gain, () => this.buildNightlife('old')),
      nightlifeFar: new Lazy((m) => m.nightlifeFar.gain, () => this.buildNightlife('far')),
      generator: new Lazy((m) => m.generator.gain, () => this.buildGenerator()),
      rain: new Lazy((m) => m.rain.bed + m.rain.roof, () => this.buildRain()),
      wind: new Lazy((m) => m.wind.gain, () => this.buildWind()),
    };
  }

  /** Names of the layers that are running now (for the audition page and tests). */
  get running(): string[] {
    return Object.entries(this.layers)
      .filter(([, layer]) => layer.running)
      .map(([name]) => name);
  }

  apply(mix: Mix, now: number): void {
    this.mix = mix;
    for (const layer of Object.values(this.layers)) layer.apply(mix, now);
  }

  /** Schedule the irregular things (laps, slaps, gusts) that fall between two times. */
  schedule(from: number, to: number): string[] {
    const mix = this.mix;
    const events: string[] = [];
    if (!mix) return events;
    const r = this.kit.random;

    // Laps: the level of the water noise swells and sinks, never evenly.
    if (this.nextLap < from) this.nextLap = from;
    while (this.nextLap < to) {
      const t = this.nextLap;
      if (this.lapGain) {
        const top = mix.water.lap * (0.7 + 0.9 * r());
        this.lapGain.gain.setTargetAtTime(top, t, 0.12 + 0.2 * r());
        this.lapGain.gain.setTargetAtTime(mix.water.lap * 0.3, t + 0.35 + 0.3 * r(), 0.35);
      }
      this.nextLap = t + (0.9 + 1.6 * r()) / clamp(0.6 + 0.4 * (mix.water.lap / 0.15), 0.6, 1.6);
    }

    // Hull slaps: more of them the faster the boat and the bigger the swell.
    if (this.nextSlap < from) this.nextSlap = from + r() / Math.max(0.05, mix.water.slapsPerSecond);
    while (this.nextSlap < to) {
      this.slap(this.nextSlap, mix.water.slapGain * (0.5 + 0.5 * r()), r() * 1.2 - 0.6);
      events.push('hull-slap');
      this.nextSlap += (0.5 + r()) / Math.max(0.03, mix.water.slapsPerSecond);
    }

    // Gusts: the wind leans in for a few seconds and lets go.
    if (this.nextGust < from) this.nextGust = from + 2 + 6 * r();
    while (this.nextGust < to) {
      const t = this.nextGust;
      if (this.windGain && this.windBand && mix.wind.gain > 0.01) {
        const size = 0.5 + r();
        const rise = 0.8 + 1.5 * r();
        this.windGain.gain.setTargetAtTime(mix.wind.gain * (1 + size), t, rise / 2);
        this.windGain.gain.setTargetAtTime(mix.wind.gain * 0.6, t + rise * 1.5, 1.2);
        this.windBand.frequency.setTargetAtTime(mix.wind.freq * (1 + 0.5 * size), t, rise / 2);
        this.windBand.frequency.setTargetAtTime(mix.wind.freq, t + rise * 1.5, 1.5);
        if (size > 1 && mix.wind.gain > 0.45) events.push('wind-gust');
      }
      this.nextGust = t + 4 + 9 * r();
    }
    return events;
  }

  /** One slap of water on the hull. */
  slap(t: number, gain: number, pan = 0): void {
    const kit = this.kit;
    if (!kit.limiter.tryStart('slap', kit.now, t + 0.5)) return;
    const src = kit.source('noise', true, 0.7 + 0.5 * kit.random());
    const thud = kit.filter('lowpass', 420 + 500 * kit.random(), 1.2);
    const thudGain = kit.gain(0);
    const splash = kit.filter('bandpass', 1500 + 1200 * kit.random(), 0.9);
    const splashGain = kit.gain(0);
    const place = kit.panner(pan);
    thudGain.gain.setValueAtTime(0, t);
    thudGain.gain.linearRampToValueAtTime(gain, t + 0.018);
    thudGain.gain.setTargetAtTime(0, t + 0.02, 0.05);
    splashGain.gain.setValueAtTime(0, t);
    splashGain.gain.linearRampToValueAtTime(gain * 0.35, t + 0.05);
    splashGain.gain.setTargetAtTime(0, t + 0.06, 0.1);
    src.connect(thud).connect(thudGain).connect(place.node);
    src.connect(splash).connect(splashGain).connect(place.node);
    place.node.connect(this.mixer.near);
    kit.run(src, t, t + 0.55, thud, thudGain, splash, splashGain, place.node);
  }

  /** One wood creak. `intensity` 0..1. */
  creak(t: number, intensity: number): void {
    const kit = this.kit;
    if (!kit.limiter.tryStart('creak', kit.now, t + 0.8)) return;
    const index = Math.floor(kit.random() * 5);
    const name = (['creak0', 'creak1', 'creak2', 'creak3', 'creak4'] as const)[index] ?? 'creak0';
    const src = kit.source(name, false, 0.78 + 0.5 * kit.random());
    const g = kit.gain(0.05 + 0.22 * clamp(intensity, 0, 1));
    const place = kit.panner(kit.random() * 1.4 - 0.7);
    src.connect(g).connect(place.node).connect(this.mixer.nearWet);
    kit.run(src, t, t + 1.6, g, place.node);
  }

  /** The engine coughs into life. Returns when it is running. */
  engineStart(t: number): number {
    const g = this.engineGain;
    const src = this.engineSrc;
    const mix = this.mix;
    if (!g || !src || !mix) return t;
    const level = Math.max(0.3, mix.engine.gain);
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(0, t);
    // Two tries that do not catch, then it does.
    g.gain.linearRampToValueAtTime(level * 0.8, t + 0.12);
    g.gain.setTargetAtTime(0.02, t + 0.3, 0.08);
    g.gain.setTargetAtTime(level * 0.9, t + 0.75, 0.05);
    g.gain.setTargetAtTime(0.04, t + 1.0, 0.1);
    g.gain.setTargetAtTime(level, t + 1.5, 0.25);
    src.playbackRate.cancelScheduledValues(t);
    src.playbackRate.setValueAtTime(0.45, t);
    src.playbackRate.setTargetAtTime(0.6, t + 0.75, 0.1);
    src.playbackRate.setTargetAtTime(mix.engine.rate, t + 1.5, 0.35);
    this.engineBusyUntil = t + 2.6;
    return t + 2.4;
  }

  /** The engine runs down and stops. */
  engineStop(t: number): number {
    const g = this.engineGain;
    const src = this.engineSrc;
    if (!g || !src) return t;
    g.gain.cancelScheduledValues(t);
    g.gain.setTargetAtTime(0, t + 0.5, 0.45);
    src.playbackRate.cancelScheduledValues(t);
    src.playbackRate.setTargetAtTime(0.4, t, 0.6);
    this.engineBusyUntil = t + 2.5;
    return t + 2.2;
  }

  stop(): void {
    for (const layer of Object.values(this.layers)) layer.stop();
    this.engineGain = this.engineSrc = this.lapGain = this.windGain = this.windBand = null;
  }

  private loop(src: AudioBufferSourceNode, offsetShare = 0): void {
    const length = src.buffer?.duration ?? 0;
    try {
      src.start(0, length * offsetShare);
    } catch {
      // the context has gone
    }
  }

  private stopper(src: AudioScheduledSourceNode[], nodes: AudioNode[]): () => void {
    return () => {
      for (const s of src) {
        try {
          s.stop();
        } catch {
          // never started
        }
      }
      this.kit.release(...src, ...nodes);
    };
  }

  private buildEngine(): Layer {
    const kit = this.kit;
    const src = kit.source('engine', true, 1);
    const tone = kit.filter('lowpass', 300, 0.9);
    const g = kit.gain(0);
    src.connect(tone).connect(g).connect(this.mixer.near);
    this.loop(src);
    this.engineGain = g;
    this.engineSrc = src;
    const stop = this.stopper([src], [tone, g]);
    return {
      apply: (mix, now) => {
        aim(tone.frequency, mix.engine.cutoff, now, 0.25);
        if (now < this.engineBusyUntil) return;
        aim(g.gain, mix.engine.gain, now, 0.3);
        aim(src.playbackRate, mix.engine.rate, now, 0.4);
      },
      stop: () => {
        stop();
        this.engineGain = this.engineSrc = null;
      },
    };
  }

  private buildWater(): Layer {
    const kit = this.kit;
    const src = kit.source('noise', true, 1);
    const low = kit.filter('bandpass', 430, 0.8);
    const high = kit.filter('bandpass', 1900, 1.1);
    const highGain = kit.gain(0.3);
    const lap = kit.gain(0.05);
    const washTone = kit.filter('highpass', 900, 0.6);
    const washTop = kit.filter('lowpass', 5200, 0.6);
    const wash = kit.gain(0);
    src.connect(low).connect(lap);
    src.connect(high).connect(highGain).connect(lap);
    lap.connect(this.mixer.near);
    src.connect(washTone).connect(washTop).connect(wash).connect(this.mixer.near);
    this.loop(src);
    this.lapGain = lap;
    const stop = this.stopper([src], [low, high, highGain, lap, washTone, washTop, wash]);
    return {
      apply: (mix, now) => aim(wash.gain, mix.water.wash, now, 0.6),
      stop: () => {
        stop();
        this.lapGain = null;
      },
    };
  }

  private buildNightlife(shore: 'old' | 'far'): Layer {
    const kit = this.kit;
    // The same stored chorus, played a little slower and from a different place for the far shore.
    const src = kit.source('nightlife', true, shore === 'old' ? 1 : 0.92);
    const g = kit.gain(0);
    const place = kit.panner(0);
    src.connect(g).connect(place.node).connect(this.mixer.farWet);
    this.loop(src, shore === 'old' ? 0 : 0.43);
    const stop = this.stopper([src], [g, place.node]);
    return {
      apply: (mix, now) => {
        const m = shore === 'old' ? mix.nightlifeOld : mix.nightlifeFar;
        aim(g.gain, m.gain, now, 0.8);
        aim(place.pan, m.pan * 0.7, now, 0.5);
      },
      stop,
    };
  }

  private buildGenerator(): Layer {
    const kit = this.kit;
    const src = kit.source('generator', true, 1);
    const tone = kit.filter('lowpass', 200, 0.7);
    const g = kit.gain(0);
    const place = kit.panner(0);
    src.connect(tone).connect(g).connect(place.node).connect(this.mixer.far);
    this.loop(src);
    const stop = this.stopper([src], [tone, g, place.node]);
    return {
      apply: (mix, now) => {
        aim(g.gain, mix.generator.gain, now, 0.8);
        aim(tone.frequency, mix.generator.cutoff, now, 0.8);
        aim(place.pan, mix.generator.pan, now, 0.5);
      },
      stop,
    };
  }

  private buildRain(): Layer {
    const kit = this.kit;
    const src = kit.source('noise', true, 0.93);
    const low = kit.filter('highpass', 1400, 0.6);
    const high = kit.filter('lowpass', 8500, 0.6);
    const bed = kit.gain(0);
    src.connect(low).connect(high).connect(bed).connect(this.mixer.near);
    this.loop(src, 0.37);
    const roofSrc = kit.source('roof', true, 1);
    const roof = kit.gain(0);
    roofSrc.connect(roof).connect(this.mixer.near);
    this.loop(roofSrc);
    const stop = this.stopper([src, roofSrc], [low, high, bed, roof]);
    return {
      apply: (mix, now) => {
        aim(bed.gain, mix.rain.bed, now, 0.7);
        aim(roof.gain, mix.rain.roof, now, 0.7);
        // Heavier rain is also denser: the stored drops play a little faster.
        aim(roofSrc.playbackRate, 0.85 + 0.5 * clamp(mix.rain.roof / 0.2, 0, 1), now, 1);
      },
      stop,
    };
  }

  private buildWind(): Layer {
    const kit = this.kit;
    const src = kit.source('brown', true, 1);
    const band = kit.filter('bandpass', 300, 1.1);
    const g = kit.gain(0);
    src.connect(band).connect(g).connect(this.mixer.far);
    this.loop(src);
    this.windGain = g;
    this.windBand = band;
    const stop = this.stopper([src], [band, g]);
    return {
      apply: (mix, now) => {
        aim(g.gain, mix.wind.gain, now, 1.2);
        aim(band.frequency, mix.wind.freq, now, 1.2);
      },
      stop: () => {
        stop();
        this.windGain = this.windBand = null;
      },
    };
  }
}
