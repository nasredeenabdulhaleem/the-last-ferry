import { describe, expect, it } from 'vitest';
import {
  CreakTrigger,
  DEFAULT_PARAMS,
  Ducker,
  MAX_VOICES,
  RadioFog,
  ThunderClock,
  VOICE_CAPS,
  VoiceLimiter,
  WorldWatcher,
  clampNight,
  deriveMix,
  fogMix,
  mergeParams,
  radioIntegrity,
  thunderMode,
  volumeToGain,
} from './state';
import { rng } from './util';

const base = { ...DEFAULT_PARAMS };

describe('update values', () => {
  it('merge, clamp and ignore rubbish', () => {
    const p = mergeParams(base, { speed: 3, rain: 7, fogDepth: -1, wind: Number.NaN, night: 99, shoreProximity: { old: 2, far: 0.5 } });
    expect(p.speed).toBe(3);
    expect(p.rain).toBe(1);
    expect(p.fogDepth).toBe(0);
    expect(p.wind).toBe(base.wind);
    expect(p.night).toBe(12);
    expect(p.shoreProximity).toEqual({ old: 1, far: 0.5 });
    expect(mergeParams(base, null)).toBe(base);
    expect(mergeParams(base, { weather: 5 as unknown as string }).weather).toBe('clear');
    expect(clampNight(0)).toBe(1);
    expect(clampNight(6.4)).toBe(6);
  });
});

describe('the mix', () => {
  it('the engine follows the throttle and idles at the jetty', () => {
    const idle = deriveMix(mergeParams(base, { throttle: 0, speed: 0 })).engine;
    const full = deriveMix(mergeParams(base, { throttle: 1, speed: 4.2 })).engine;
    const pulling = deriveMix(mergeParams(base, { throttle: 1, speed: 0 })).engine;
    expect(idle.gain).toBeGreaterThan(0);
    expect(idle.rate).toBe(1);
    expect(full.rate).toBeGreaterThan(idle.rate * 1.8);
    expect(full.gain).toBeGreaterThan(idle.gain);
    expect(pulling.cutoff).toBeGreaterThan(full.cutoff); // under load
    expect(deriveMix(mergeParams(base, { engineOn: false })).engine.gain).toBe(0);
    expect(deriveMix(mergeParams(base, { throttle: -0.35 })).engine.rate).toBeGreaterThan(1);
  });

  it('water answers speed and swell', () => {
    const still = deriveMix(mergeParams(base, { speed: 0, waveScale: 1 })).water;
    const fast = deriveMix(mergeParams(base, { speed: 4.2, waveScale: 2 })).water;
    expect(still.wash).toBe(0);
    expect(fast.wash).toBeGreaterThan(0.1);
    expect(fast.lap).toBeGreaterThan(still.lap);
    expect(fast.slapsPerSecond).toBeGreaterThan(still.slapsPerSecond * 5);
  });

  it('frogs and generators belong to the shores and fade mid-lagoon', () => {
    const jetty = deriveMix(mergeParams(base, { shoreProximity: { old: 1, far: 0 } }));
    const mid = deriveMix(mergeParams(base, { shoreProximity: { old: 0, far: 0 } }));
    const farSide = deriveMix(mergeParams(base, { shoreProximity: { old: 0, far: 1 } }));
    expect(jetty.nightlifeOld.gain).toBeGreaterThan(0.2);
    expect(mid.nightlifeOld.gain).toBe(0);
    expect(mid.nightlifeFar.gain).toBe(0);
    expect(farSide.nightlifeFar.gain).toBeGreaterThan(0.15);
    expect(mid.generator.gain).toBeLessThan(jetty.generator.gain * 0.1);
    expect(farSide.generator.gain).toBeLessThan(jetty.generator.gain * 0.1);
  });

  it('the town is placed by its bearing', () => {
    const at = (old: number) => deriveMix(mergeParams(base, { bearing: { old, far: 0 } })).generator;
    expect(at(Math.PI / 2).pan).toBeGreaterThan(0.7);
    expect(at(-Math.PI / 2).pan).toBeLessThan(-0.7);
    expect(Math.abs(at(0).pan)).toBeLessThan(0.01);
    expect(at(Math.PI).gain).toBeLessThan(at(0).gain); // behind: duller and quieter
    expect(at(Math.PI).cutoff).toBeLessThan(at(0).cutoff);
    expect(deriveMix(base).generator.pan).toBeLessThan(0); // default: a little to port
  });

  it('rain and wind rise with their values and cover the frogs', () => {
    const dry = deriveMix(mergeParams(base, { rain: 0, wind: 0 }));
    const drizzle = deriveMix(mergeParams(base, { rain: 0.3 }));
    const storm = deriveMix(mergeParams(base, { rain: 1, wind: 1, weather: 'storm' }));
    expect(dry.rain.bed).toBe(0);
    expect(dry.rain.roof).toBe(0);
    expect(drizzle.rain.roof).toBeGreaterThan(0);
    expect(storm.rain.bed).toBeGreaterThan(drizzle.rain.bed * 2);
    expect(storm.wind.gain).toBeGreaterThan(dry.wind.gain);
    expect(storm.nightlifeOld.gain).toBeLessThan(dry.nightlifeOld.gain * 0.5);
    expect(deriveMix(mergeParams(base, { wind: 0, weather: 'storm' })).wind.gain).toBeGreaterThan(0);
  });

  it('every number is finite for extreme input', () => {
    const p = mergeParams(base, { speed: 1e9, throttle: -5, lean: 1e6, waveScale: 99, rain: 9, wind: 9, fogDepth: 9 });
    const flat = JSON.stringify(deriveMix(p));
    expect(flat).not.toMatch(/null|NaN|Infinity/);
  });
});

describe('the fog', () => {
  it('drains the top, shrinks the echo and narrows the picture, steadily', () => {
    let last = fogMix(0);
    expect(last.far.gain).toBe(1);
    expect(last.width).toBe(1);
    expect(last.far.cutoff).toBeGreaterThan(15000);
    for (let f = 0.1; f <= 1.0001; f += 0.1) {
      const m = fogMix(f);
      expect(m.far.cutoff).toBeLessThan(last.far.cutoff);
      expect(m.near.cutoff).toBeLessThan(last.near.cutoff);
      expect(m.far.gain).toBeLessThan(last.far.gain);
      expect(m.reverb).toBeLessThan(last.reverb);
      expect(m.width).toBeLessThan(last.width);
      expect(m.near.gain).toBeGreaterThanOrEqual(last.near.gain);
      last = m;
    }
    // Close: what is near stays clearer and louder than what is far.
    expect(last.near.cutoff).toBeGreaterThan(last.far.cutoff * 3);
    expect(last.near.gain).toBeGreaterThan(last.far.gain * 3);
    expect(last.reverb).toBeLessThan(0.15);
    expect(last.width).toBeLessThan(0.3);
  });

  it('the radio breaks up, dies, and only comes back well outside', () => {
    const radio = new RadioFog();
    expect(radio.step(0.1)).toBeNull();
    expect(radio.step(0.3)).toBe('radio-breakup');
    expect(radio.signal).toBe('breaking');
    expect(radio.step(0.5)).toBeNull();
    expect(radio.step(0.75)).toBe('radio-dies');
    expect(radio.step(1)).toBeNull();
    expect(radio.step(0.65)).toBeNull(); // still dead just inside the edge
    expect(radio.signal).toBe('dead');
    expect(radio.step(0.4)).toBe('radio-returns');
    expect(radio.signal).toBe('breaking');
    expect(radio.step(0.05)).toBeNull();
    expect(radio.signal).toBe('clear');
    expect(new RadioFog().step(1)).toBe('radio-dies');
  });

  it('signal strength falls from clean to nothing', () => {
    expect(radioIntegrity(0)).toBe(1);
    expect(radioIntegrity(0.18)).toBe(1);
    expect(radioIntegrity(0.44)).toBeCloseTo(0.5, 2);
    expect(radioIntegrity(0.7)).toBe(0);
    expect(radioIntegrity(1)).toBe(0);
  });
});

describe('watchers and triggers', () => {
  it('rain and fog changes are announced once', () => {
    const w = new WorldWatcher();
    expect(w.step({ rain: 0, fogDepth: 0 })).toEqual([]);
    expect(w.step({ rain: 0.2, fogDepth: 0 })).toEqual(['rain-start']);
    expect(w.step({ rain: 0.3, fogDepth: 0 })).toEqual([]);
    expect(w.step({ rain: 0.8, fogDepth: 0.6 })).toEqual(['storm', 'fog-enter']);
    expect(w.step({ rain: 0.75, fogDepth: 0.4 })).toEqual([]);
    expect(w.step({ rain: 0, fogDepth: 0.1 })).toEqual(['rain-stop', 'fog-leave']);
    expect(w.step({ rain: 1, fogDepth: 0 })).toEqual(['rain-start', 'storm']);
  });

  it('a rocking boat creaks more than a still one, and never evenly', () => {
    const count = (amplitude: number): number[] => {
      const trigger = new CreakTrigger(rng(4));
      const times: number[] = [];
      for (let i = 0; i < 60 * 60; i++) {
        const t = i / 60;
        if (trigger.step(amplitude * Math.sin(t * 2.4), 1, 1 / 60) > 0) times.push(t);
      }
      return times;
    };
    const still = count(0);
    const rocking = count(0.09);
    expect(rocking.length).toBeGreaterThan(still.length * 3);
    expect(rocking.length).toBeGreaterThan(8);
    expect(rocking.length).toBeLessThan(60);
    const gaps = rocking.slice(1).map((t, i) => t - (rocking[i] as number));
    expect(Math.max(...gaps)).toBeGreaterThan(Math.min(...gaps) * 1.5);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(0.39);
  });

  it('a bump brings the next creak forward, and odd time steps are ignored', () => {
    const t = new CreakTrigger(rng(1));
    expect(t.step(0, 1, 0)).toBe(0);
    expect(t.step(0, 1, 5)).toBe(0);
    for (let i = 0; i < 3; i++) t.jolt(1);
    expect(t.step(0, 1, 1 / 60)).toBeGreaterThan(0);
  });

  it('thunder follows lightning after a delay, or comes by itself in the right weather', () => {
    expect(thunderMode('heat-lightning')).toBe('heat');
    expect(thunderMode('storm')).toBe('storm');
    expect(thunderMode('clear')).toBe('none');

    const driven = new ThunderClock(rng(2));
    expect(driven.step(0, 'heat', 0)).toEqual([]);
    expect(driven.step(1, 'heat', 0.9)).toEqual([]); // the flash: no sound yet
    expect(driven.step(2, 'heat', 0.9)).toEqual([]);
    const heard: number[] = [];
    for (let t = 2; t < 12; t += 0.1) if (driven.step(t, 'heat', 0).length) heard.push(t);
    expect(heard).toHaveLength(1);
    expect(heard[0]).toBeGreaterThanOrEqual(4); // at least three seconds behind the flash

    const free = new ThunderClock(rng(3));
    let rolls = 0;
    let none = 0;
    for (let t = 0; t < 600; t += 0.5) {
      rolls += free.step(t, 'storm', -1).length;
      none += new ThunderClock(rng(3)).step(t, 'none', -1).length;
    }
    expect(rolls).toBeGreaterThan(10);
    expect(rolls).toBeLessThan(45);
    expect(none).toBe(0);
    expect(new ThunderClock(rng(5)).step(0, 'storm', -1)).toEqual([]); // never the instant the weather starts
  });

  it('music ducks while somebody speaks', () => {
    const d = new Ducker();
    expect(d.target(0)).toBe(1);
    d.hold(2);
    d.hold(1);
    expect(d.target(1.5)).toBeLessThan(0.5);
    expect(d.target(2.1)).toBe(1);
    d.hold(9);
    d.release();
    expect(d.isDucked(3)).toBe(false);
  });

  it('voices are limited by kind and overall', () => {
    const l = new VoiceLimiter();
    for (let i = 0; i < VOICE_CAPS.creak; i++) expect(l.tryStart('creak', 0, 1)).toBe(true);
    expect(l.tryStart('creak', 0, 1)).toBe(false);
    expect(l.tryStart('creak', 1.1, 2)).toBe(true); // the old ones have ended
    const all = new VoiceLimiter();
    let started = 0;
    for (const kind of Object.keys(VOICE_CAPS) as (keyof typeof VOICE_CAPS)[]) {
      for (let i = 0; i < 20; i++) if (all.tryStart(kind, 0, 10)) started++;
    }
    expect(started).toBe(MAX_VOICES);
    expect(all.count(0)).toBe(MAX_VOICES);
    expect(all.count(11)).toBe(0);
  });

  it('volume sliders', () => {
    expect(volumeToGain(0)).toBe(0);
    expect(volumeToGain(1)).toBe(1);
    expect(volumeToGain(0.5)).toBe(0.25);
    expect(volumeToGain(7)).toBe(1);
    expect(volumeToGain(Number.NaN)).toBe(0);
  });
});
