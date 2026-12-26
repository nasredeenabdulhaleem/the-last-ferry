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
import { SAMPLE_GAIN, type LoopName } from './samples';
import type { Mix } from './state';
import { clamp, smoothstep } from './util';

interface Layer {
  /** Steer the layer. */
  apply(mix: Mix, now: number): void;
  /** `fade`: let it die away over a moment instead of cutting it (when a file takes over from the synthesized layer). */
  stop(fade?: boolean): void;
}

/** Builds a layer when its level rises above silence and removes it when it has been silent a while. */
class Lazy {
  private layer: Layer | null = null;
  private silentSince = -1;

  /** Which sound files the layer was built with (so it can be rebuilt when one arrives). */
  private built = '';

  constructor(
    private readonly level: (mix: Mix) => number,
    private readonly build: () => Layer,
    /** The files this layer would use, as they stand now: a short text that changes when one arrives. */
    private readonly files: () => string = () => '',
  ) {}

  /** A file may have arrived: if this layer is running without it, fade it out so the next apply builds it again. */
  refresh(): void {
    if (this.layer && this.files() !== this.built) {
      this.layer.stop(true);
      this.layer = null;
    }
  }

  apply(mix: Mix, now: number): void {
    const level = this.level(mix);
    if (level > 0.003) {
      this.silentSince = -1;
      if (!this.layer) {
        this.built = this.files();
        this.layer = this.build();
      }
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
  /** The engine layer is a sound file (it is faded, never made to cough by bending its speed). */
  private engineSampled = false;
  private stale = false;
  private mix: Mix | null = null;

  constructor(
    private readonly kit: Kit,
    private readonly mixer: Mixer,
  ) {
    const have = (...names: LoopName[]) => (): string => names.filter((n) => this.file(n, false) !== null).join(' ');
    this.layers = {
      engine: new Lazy((m) => m.engine.gain, () => this.buildEngine(), have('engine-putter')),
      water: new Lazy(() => 1, () => this.buildWater(), have('water-hull')),
      nightlifeOld: new Lazy((m) => m.nightlifeOld.gain, () => this.buildNightlife('old'), have('night-insects')),
      nightlifeFar: new Lazy((m) => m.nightlifeFar.gain, () => this.buildNightlife('far'), have('night-insects')),
      generator: new Lazy((m) => m.generator.gain, () => this.buildGenerator(), have('generators-far')),
      rain: new Lazy((m) => m.rain.bed + m.rain.roof, () => this.buildRain(), have('rain-canopy', 'storm-canopy')),
      wind: new Lazy((m) => m.wind.gain, () => this.buildWind()),
    };
    kit.samples?.onLoop(() => (this.stale = true));
  }

  /**
   * The sound file for a layer, if there is one and it has arrived. Asking
   * starts the download (`fetch` false only looks), so a layer's file is only
   * fetched once that layer is really wanted.
   */
  private file(name: LoopName, fetch = true): AudioBuffer | null {
    const bank = this.kit.samples;
    if (!bank) return null;
    return fetch ? bank.loop(name) : bank.peekLoop(name);
  }

  /** Names of the layers that are running now (for the audition page and tests). */
  get running(): string[] {
    return Object.entries(this.layers)
      .filter(([, layer]) => layer.running)
      .map(([name]) => name);
  }

  apply(mix: Mix, now: number): void {
    this.mix = mix;
    if (this.stale) {
      this.stale = false;
      for (const layer of Object.values(this.layers)) layer.refresh();
    }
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
    const file = kit.samples?.take('hull-slap', kit.random()) ?? null;
    if (file) {
      const one = kit.play(file, false, 0.88 + 0.3 * kit.random());
      const g = kit.gain(gain * 0.5 * SAMPLE_GAIN.near);
      const where = kit.panner(pan);
      one.connect(g).connect(where.node).connect(this.mixer.near);
      kit.run(one, t, t + file.duration / 0.88 + 0.05, g, where.node);
      return;
    }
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
    const file = kit.samples?.take('creak', kit.random()) ?? null;
    if (file) {
      const one = kit.play(file, false, 0.9 + 0.22 * kit.random());
      const g = kit.gain((0.07 + 0.3 * clamp(intensity, 0, 1)) * SAMPLE_GAIN.near);
      const where = kit.panner(kit.random() * 1.4 - 0.7);
      one.connect(g).connect(where.node).connect(this.mixer.nearWet);
      kit.run(one, t, t + file.duration / 0.9 + 0.05, g, where.node);
      return;
    }
    const index = Math.floor(kit.random() * 5);
    const name = (['creak0', 'creak1', 'creak2', 'creak3', 'creak4'] as const)[index] ?? 'creak0';
    const src = kit.source(name, false, 0.78 + 0.5 * kit.random());
    const g = kit.gain(0.05 + 0.22 * clamp(intensity, 0, 1));
    const place = kit.panner(kit.random() * 1.4 - 0.7);
    src.connect(g).connect(place.node).connect(this.mixer.nearWet);
    kit.run(src, t, t + 1.6, g, place.node);
  }

  /**
   * The engine coughs into life. Returns when it is running. With `after`
   * (seconds) the cough is a sound file that is already playing: the running
   * engine just comes up under it from that moment.
   */
  engineStart(t: number, after?: number): number {
    const g = this.engineGain;
    const src = this.engineSrc;
    const mix = this.mix;
    if (!g || !src || !mix) return t;
    const level = Math.max(0.3, mix.engine.gain);
    if (after !== undefined || this.engineSampled) {
      const from = t + (after ?? 0.3);
      const k = this.engineSampled ? SAMPLE_GAIN.loops['engine-putter'] : 1;
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(0, t);
      g.gain.setTargetAtTime(level * k, from, 0.45);
      this.engineBusyUntil = from + 1.6;
      return from + 1.4;
    }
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
    src.playbackRate.setTargetAtTime(this.engineSampled ? 0.8 : 0.4, t, 0.6);
    this.engineBusyUntil = t + 2.5;
    return t + 2.2;
  }

  stop(): void {
    for (const layer of Object.values(this.layers)) layer.stop();
    this.engineGain = this.engineSrc = this.lapGain = this.windGain = this.windBand = null;
    this.engineSampled = false;
  }

  private loop(src: AudioBufferSourceNode, offsetShare = 0): void {
    const length = src.buffer?.duration ?? 0;
    try {
      src.start(0, length * offsetShare);
    } catch {
      // the context has gone
    }
  }

  private stopper(src: AudioScheduledSourceNode[], nodes: AudioNode[], outs: GainNode[] = []): (fade?: boolean) => void {
    return (fade) => {
      if (fade && outs.length > 0) {
        // Die away over a third of a second, then come apart by itself.
        const now = this.kit.now;
        for (const g of outs) {
          g.gain.cancelScheduledValues(now);
          g.gain.setTargetAtTime(0, now, 0.08);
        }
        let left = src.length;
        for (const s of src) {
          s.onended = () => {
            if (--left <= 0) this.kit.release(...src, ...nodes);
          };
          try {
            s.stop(now + 0.45);
          } catch {
            // never started
          }
        }
        return;
      }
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
    const file = this.file('engine-putter');
    if (file) {
      // A recorded engine: level by the throttle as before; pitch within a modest range, so it stays a recording.
      const k = SAMPLE_GAIN.loops['engine-putter'];
      const src = kit.play(file, true, 0.9);
      const tone = kit.filter('lowpass', 3000, 0.5);
      const g = kit.gain(0);
      src.connect(tone).connect(g).connect(this.mixer.near);
      this.loop(src);
      this.engineGain = g;
      this.engineSrc = src;
      this.engineSampled = true;
      const stop = this.stopper([src], [tone, g], [g]);
      return {
        apply: (mix, now) => {
          aim(tone.frequency, 1500 + 2.4 * mix.engine.cutoff, now, 0.25);
          if (now < this.engineBusyUntil) return;
          aim(g.gain, mix.engine.gain * k, now, 0.3);
          aim(src.playbackRate, clamp(0.88 + 0.27 * (mix.engine.rate - 1), 0.85, 1.2), now, 0.4);
        },
        stop: (fade) => {
          stop(fade);
          this.engineGain = this.engineSrc = null;
          this.engineSampled = false;
        },
      };
    }
    this.engineSampled = false;
    const src = kit.source('engine', true, 1);
    const tone = kit.filter('lowpass', 300, 0.9);
    const g = kit.gain(0);
    src.connect(tone).connect(g).connect(this.mixer.near);
    this.loop(src);
    this.engineGain = g;
    this.engineSrc = src;
    const stop = this.stopper([src], [tone, g], [g]);
    return {
      apply: (mix, now) => {
        aim(tone.frequency, mix.engine.cutoff, now, 0.25);
        if (now < this.engineBusyUntil) return;
        aim(g.gain, mix.engine.gain, now, 0.3);
        aim(src.playbackRate, mix.engine.rate, now, 0.4);
      },
      stop: (fade) => {
        stop(fade);
        this.engineGain = this.engineSrc = null;
      },
    };
  }

  private buildWater(): Layer {
    const kit = this.kit;
    const file = this.file('water-hull');
    if (file) {
      // Recorded water on the hull. The laps still swell and sink (schedule() moves `lap`); speed adds the brighter wash.
      const k = SAMPLE_GAIN.loops['water-hull'];
      const src = kit.play(file, true, 1);
      const trim = kit.gain(k * 4);
      const lap = kit.gain(0.05);
      const washTone = kit.filter('highpass', 700, 0.6);
      const wash = kit.gain(0);
      src.connect(trim);
      trim.connect(lap).connect(this.mixer.near);
      trim.connect(washTone).connect(wash).connect(this.mixer.near);
      this.loop(src, 0.2);
      this.lapGain = lap;
      const stop = this.stopper([src], [trim, lap, washTone, wash], [lap, wash]);
      return {
        apply: (mix, now) => aim(wash.gain, mix.water.wash * 2, now, 0.6),
        stop: (fade) => {
          stop(fade);
          this.lapGain = null;
        },
      };
    }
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
    const stop = this.stopper([src], [low, high, highGain, lap, washTone, washTop, wash], [lap, wash]);
    return {
      apply: (mix, now) => aim(wash.gain, mix.water.wash, now, 0.6),
      stop: (fade) => {
        stop(fade);
        this.lapGain = null;
      },
    };
  }

  private buildNightlife(shore: 'old' | 'far'): Layer {
    const kit = this.kit;
    // The same stored chorus, played a little slower and from a different place for the far shore.
    const file = this.file('night-insects');
    const k = file ? SAMPLE_GAIN.loops['night-insects'] : 1;
    const src = file ? kit.play(file, true, shore === 'old' ? 1 : 0.94) : kit.source('nightlife', true, shore === 'old' ? 1 : 0.92);
    const g = kit.gain(0);
    const place = kit.panner(0);
    src.connect(g).connect(place.node).connect(this.mixer.farWet);
    this.loop(src, shore === 'old' ? 0 : 0.43);
    const stop = this.stopper([src], [g, place.node], [g]);
    return {
      apply: (mix, now) => {
        const m = shore === 'old' ? mix.nightlifeOld : mix.nightlifeFar;
        aim(g.gain, m.gain * k, now, 0.8);
        aim(place.pan, m.pan * 0.7, now, 0.5);
      },
      stop,
    };
  }

  private buildGenerator(): Layer {
    const kit = this.kit;
    const file = this.file('generators-far');
    const k = file ? SAMPLE_GAIN.loops['generators-far'] : 1;
    const src = file ? kit.play(file, true, 1) : kit.source('generator', true, 1);
    const tone = kit.filter('lowpass', 200, 0.7);
    const g = kit.gain(0);
    const place = kit.panner(0);
    src.connect(tone).connect(g).connect(place.node).connect(this.mixer.far);
    this.loop(src);
    const stop = this.stopper([src], [tone, g, place.node], [g]);
    return {
      apply: (mix, now) => {
        aim(g.gain, mix.generator.gain * k, now, 0.8);
        // A recording is already a far-off hum: leave it more of its own top.
        aim(tone.frequency, mix.generator.cutoff * (file ? 3 : 1), now, 0.8);
        aim(place.pan, mix.generator.pan, now, 0.5);
      },
      stop,
    };
  }

  private buildRain(): Layer {
    const kit = this.kit;
    const light = this.file('rain-canopy');
    const heavy = this.file('storm-canopy');
    if (light || heavy) {
      // Recorded rain on the canopy. With both files, light rain gives way to the storm as it gets heavier.
      const srcs: AudioBufferSourceNode[] = [];
      const gains: GainNode[] = [];
      const add = (file: AudioBuffer | null, offset: number): GainNode | null => {
        if (!file) return null;
        const src = kit.play(file, true, 1);
        const g = kit.gain(0);
        src.connect(g).connect(this.mixer.near);
        this.loop(src, offset);
        srcs.push(src);
        gains.push(g);
        return g;
      };
      const lightGain = add(light, 0.1);
      const heavyGain = add(heavy, 0.5);
      const stop = this.stopper(srcs, gains, gains);
      return {
        apply: (mix, now) => {
          const level = mix.rain.bed + mix.rain.roof;
          const rain = Math.pow(clamp(mix.rain.bed / 0.2, 0, 1), 1 / 1.2);
          const storm = lightGain && heavyGain ? smoothstep(0.5, 0.85, rain) : heavyGain ? 1 : 0;
          if (lightGain) aim(lightGain.gain, level * (1 - storm) * SAMPLE_GAIN.loops['rain-canopy'], now, 0.7);
          if (heavyGain) aim(heavyGain.gain, level * storm * SAMPLE_GAIN.loops['storm-canopy'], now, 0.7);
        },
        stop,
      };
    }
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
    const stop = this.stopper([src, roofSrc], [low, high, bed, roof], [bed, roof]);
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
    const stop = this.stopper([src], [band, g], [g]);
    return {
      apply: (mix, now) => {
        aim(g.gain, mix.wind.gain, now, 1.2);
        aim(band.frequency, mix.wind.freq, now, 1.2);
      },
      stop: (fade) => {
        stop(fade);
        this.windGain = this.windBand = null;
      },
    };
  }
}
