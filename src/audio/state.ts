/**
 * The thinking part of the sound engine, with no Web Audio in it: how the
 * plain values the game already has (speed, rain, fog depth...) become levels
 * for each layer, and the small state machines that decide when a cue fires.
 * Everything here is pure and tested.
 */
import type { CueName } from './captions';
import { clamp, clamp01, expLerp, lerp, num, smoothstep, type Rng } from './util';

/** Full ahead in metres per second (the same number as BOAT.maxSpeed in the world code). */
export const MAX_BOAT_SPEED = 4.2;

/** Everything `update()` accepts. All fields are optional on each call; missing ones keep their last value. */
export interface UpdateParams {
  /** Metres per second through the water. */
  speed: number;
  /** The engine telegraph: -0.35 (slow astern) .. 1 (full ahead). */
  throttle: number;
  /** Roll of the hull in radians (positive either way; about 0.1 is a lively rock). */
  lean: number;
  /** 0 = glass, 1 = a normal night, 2+ = storm. The same number as env.waveScale. */
  waveScale: number;
  /** 0..1. Drizzle is about 0.3, a storm 0.8 and up. */
  rain: number;
  /** 0..1. */
  wind: number;
  /** 0 = clear air, 1 = the middle of the fog bank. */
  fogDepth: number;
  /** 0..1 for each shore: 1 at the jetty, 0 out of earshot. */
  shoreProximity: { old: number; far: number };
  /** The named weather (env.weather). Only 'heat-lightning' and 'storm' change anything by themselves. */
  weather: string;
  /** 1..12. Drives how much music there is. */
  night: number;
  /** The game is paused: everything is suspended. */
  paused: boolean;

  /** Optional. Is the engine running? Default true. `cue('engine-start' | 'engine-stop')` also changes it. */
  engineOn: boolean;
  /**
   * Optional. The current lightning flash, 0..1 (env.lightning). When the game
   * sends this, soft thunder follows each flash a few seconds later and the
   * engine stops inventing its own thunder.
   */
  lightning: number;
  /**
   * Optional. Where each shore is, as an angle in radians from the bow
   * (0 ahead, positive to starboard, pi behind). Used to place the town's
   * generators and the frogs left or right. Without it the Old Jetty sits a
   * little to port and the Far Shore a little to starboard.
   */
  bearing: { old: number; far: number };
}

export const DEFAULT_PARAMS: Readonly<UpdateParams> = Object.freeze({
  speed: 0,
  throttle: 0,
  lean: 0,
  waveScale: 1,
  rain: 0,
  wind: 0.1,
  fogDepth: 0,
  shoreProximity: Object.freeze({ old: 1, far: 0 }),
  weather: 'clear',
  night: 1,
  paused: false,
  engineOn: true,
  lightning: -1,
  bearing: Object.freeze({ old: Number.NaN, far: Number.NaN }),
}) as Readonly<UpdateParams>;

/** Copy the valid fields of a partial update over the current values. Bad numbers are ignored. */
export function mergeParams(current: UpdateParams, patch: Partial<UpdateParams> | null | undefined): UpdateParams {
  if (!patch) return current;
  const sp = patch.shoreProximity;
  const be = patch.bearing;
  return {
    speed: num(patch.speed, current.speed),
    throttle: clamp(num(patch.throttle, current.throttle), -1, 1),
    lean: num(patch.lean, current.lean),
    waveScale: clamp(num(patch.waveScale, current.waveScale), 0, 4),
    rain: clamp01(num(patch.rain, current.rain)),
    wind: clamp01(num(patch.wind, current.wind)),
    fogDepth: clamp01(num(patch.fogDepth, current.fogDepth)),
    shoreProximity: sp
      ? {
          old: clamp01(num(sp.old, current.shoreProximity.old)),
          far: clamp01(num(sp.far, current.shoreProximity.far)),
        }
      : current.shoreProximity,
    weather: typeof patch.weather === 'string' ? patch.weather : current.weather,
    night: clampNight(num(patch.night, current.night)),
    paused: typeof patch.paused === 'boolean' ? patch.paused : current.paused,
    engineOn: typeof patch.engineOn === 'boolean' ? patch.engineOn : current.engineOn,
    lightning: num(patch.lightning, current.lightning),
    bearing: be
      ? { old: num(be.old, current.bearing.old), far: num(be.far, current.bearing.far) }
      : current.bearing,
  };
}

export function clampNight(night: number): number {
  return clamp(Math.round(num(night, 1)), 1, 12);
}

/** Target levels for every continuous layer. Gains are linear, frequencies in Hz. */
export interface Mix {
  engine: { gain: number; rate: number; cutoff: number };
  water: { lap: number; wash: number; slapsPerSecond: number; slapGain: number };
  nightlifeOld: { gain: number; pan: number };
  nightlifeFar: { gain: number; pan: number };
  generator: { gain: number; pan: number; cutoff: number };
  rain: { bed: number; roof: number };
  wind: { gain: number; freq: number };
  /** Everything at a distance: frogs, generators, thunder, wind, rain bed, the score. */
  far: { gain: number; cutoff: number };
  /** Everything on the boat: engine, hull, creaks, bell, canopy. */
  near: { gain: number; cutoff: number };
  /** Level of the shared reverb tail. */
  reverb: number;
  /** Stereo width, 1 = full, 0 = mono. */
  width: number;
}

function panFromBearing(bearing: number, fallback: number): { pan: number; behind: number } {
  if (!Number.isFinite(bearing)) return { pan: fallback, behind: 0 };
  return { pan: clamp(Math.sin(bearing) * 0.85, -1, 1), behind: clamp01(-Math.cos(bearing)) };
}

/**
 * Inside the fog, the radio dies and sound goes close: distant layers drop
 * away and lose their top, the reverb tail shrinks, the stereo picture
 * narrows, and what is left is the boat itself, slightly muffled.
 */
export function fogMix(fogDepth: number): Pick<Mix, 'far' | 'near' | 'reverb' | 'width'> {
  const f = smoothstep(0, 1, clamp01(fogDepth));
  return {
    far: { gain: lerp(1, 0.28, f), cutoff: expLerp(18000, 650, f) },
    near: { gain: lerp(1, 1.12, f), cutoff: expLerp(18000, 3600, f) },
    reverb: lerp(1, 0.08, f),
    width: lerp(1, 0.2, f),
  };
}

export function deriveMix(p: UpdateParams): Mix {
  const speedN = clamp01(Math.abs(p.speed) / MAX_BOAT_SPEED);
  const thr = clamp01(Math.abs(p.throttle));
  // Load: the engine works hardest when asked for more than the hull is giving.
  const load = clamp01(thr - speedN * 0.8 + 0.15 * thr);
  const wave = clamp(p.waveScale, 0, 3);
  const storm = p.weather === 'storm' ? 1 : 0;
  const old = clamp01(p.shoreProximity.old);
  const far = clamp01(p.shoreProximity.far);
  const oldPos = panFromBearing(p.bearing.old, -0.35);
  const farPos = panFromBearing(p.bearing.far, 0.35);
  // Rain and wind cover the small night sounds.
  const cover = 1 - 0.75 * smoothstep(0.1, 0.9, Math.max(p.rain, p.wind * 0.8));
  const wind = Math.max(p.wind, storm * 0.35);

  return {
    engine: {
      gain: p.engineOn ? 0.3 + 0.2 * thr : 0,
      rate: 1 + 1.05 * thr + 0.1 * speedN,
      cutoff: 650 + 1300 * thr + 600 * load,
    },
    water: {
      lap: 0.09 + 0.06 * Math.min(wave, 2),
      wash: 0.13 * Math.pow(speedN, 1.5),
      slapsPerSecond: clamp(0.04 + 0.45 * speedN * wave + 0.08 * Math.max(0, wave - 1), 0, 1.2),
      slapGain: 0.25 + 0.45 * clamp01(wave / 2.5),
    },
    nightlifeOld: { gain: 0.26 * Math.pow(old, 1.5) * cover, pan: oldPos.pan },
    nightlifeFar: { gain: 0.22 * Math.pow(far, 1.5) * cover, pan: farPos.pan },
    generator: {
      gain: (0.008 + 0.12 * old * old) * (1 - 0.3 * oldPos.behind),
      pan: oldPos.pan,
      cutoff: (260 + 900 * old) * (1 - 0.35 * oldPos.behind),
    },
    rain: {
      bed: 0.2 * Math.pow(p.rain, 1.2),
      roof: 0.2 * smoothstep(0.03, 0.85, p.rain),
    },
    wind: { gain: 1.2 * Math.pow(wind, 1.3), freq: 260 + 380 * wind },
    ...fogMix(p.fogDepth),
  };
}

/** How much of the radio signal gets through: 1 = clean, 0 = nothing. */
export function radioIntegrity(fogDepth: number): number {
  return 1 - clamp01((clamp01(fogDepth) - RADIO_BREAK_AT) / (RADIO_DEAD_AT - RADIO_BREAK_AT));
}

export const RADIO_BREAK_AT = 0.18;
export const RADIO_DEAD_AT = 0.7;
const RADIO_BACK_AT = 0.5;
const RADIO_CLEAR_AT = 0.1;

export type RadioSignal = 'clear' | 'breaking' | 'dead';

/**
 * The radio in the fog. It starts to break up, then dies, and it only comes
 * back once the boat is well out again (so it cannot flicker at the edge).
 */
export class RadioFog {
  signal: RadioSignal = 'clear';

  /** Returns the cue to fire for this change, if any. */
  step(fogDepth: number): CueName | null {
    const f = clamp01(fogDepth);
    switch (this.signal) {
      case 'clear':
        if (f >= RADIO_DEAD_AT) {
          this.signal = 'dead';
          return 'radio-dies';
        }
        if (f >= RADIO_BREAK_AT) {
          this.signal = 'breaking';
          return 'radio-breakup';
        }
        return null;
      case 'breaking':
        if (f >= RADIO_DEAD_AT) {
          this.signal = 'dead';
          return 'radio-dies';
        }
        if (f < RADIO_CLEAR_AT) this.signal = 'clear';
        return null;
      case 'dead':
        if (f < RADIO_BACK_AT) {
          this.signal = f < RADIO_CLEAR_AT ? 'clear' : 'breaking';
          return 'radio-returns';
        }
        return null;
    }
  }
}

/** Watches rain and fog and says when a caption-worthy change has happened. */
export class WorldWatcher {
  private raining = false;
  private storming = false;
  private inFog = false;

  step(p: Pick<UpdateParams, 'rain' | 'fogDepth'>): CueName[] {
    const out: CueName[] = [];
    if (!this.raining && p.rain >= 0.1) {
      this.raining = true;
      out.push('rain-start');
    } else if (this.raining && p.rain < 0.04) {
      this.raining = false;
      this.storming = false;
      out.push('rain-stop');
    }
    if (!this.storming && p.rain >= 0.7) {
      this.storming = true;
      out.push('storm');
    } else if (this.storming && p.rain < 0.5) {
      this.storming = false;
    }
    if (!this.inFog && p.fogDepth >= 0.5) {
      this.inFog = true;
      out.push('fog-enter');
    } else if (this.inFog && p.fogDepth < 0.25) {
      this.inFog = false;
      out.push('fog-leave');
    }
    return out;
  }
}

/**
 * Wood creaks when the hull works: the faster it rolls and the further it
 * leans, the sooner the next creak. Strain builds up until it passes a
 * threshold that is picked at random each time, so creaks never tick evenly.
 */
export class CreakTrigger {
  private strain = 0;
  private threshold: number;
  private lastLean = 0;
  private sinceLast = 10;

  constructor(private readonly random: Rng) {
    this.threshold = 0.5 + random() * 0.9;
  }

  /** Call every update with the time step in seconds. Returns 0..1 loudness when a creak should play, else 0. */
  step(lean: number, waveScale: number, dt: number): number {
    if (!(dt > 0) || dt > 1) {
      this.lastLean = lean;
      return 0;
    }
    const rollRate = Math.abs(lean - this.lastLean) / dt;
    this.lastLean = lean;
    this.sinceLast += dt;
    this.strain += (rollRate * 2.5 + Math.abs(lean) * 0.4 + clamp(waveScale, 0, 3) * 0.02) * dt;
    if (this.strain < this.threshold || this.sinceLast < 0.4) return 0;
    this.strain = 0;
    this.sinceLast = 0;
    this.threshold = 0.5 + this.random() * 0.9;
    return clamp(0.3 + rollRate * 2 + Math.abs(lean) * 1.5, 0.3, 1);
  }

  /** A bump (against the jetty, a wave) adds strain at once. */
  jolt(amount: number): void {
    this.strain += clamp01(amount);
  }
}

export type ThunderMode = 'none' | 'heat' | 'storm';

export function thunderMode(weather: string): ThunderMode {
  if (weather === 'heat-lightning') return 'heat';
  if (weather === 'storm') return 'storm';
  return 'none';
}

/**
 * When to roll thunder. If the game reports lightning flashes, thunder follows
 * each flash after a delay (it is far away). If it does not, thunder comes at
 * random in the weathers that have it.
 */
export class ThunderClock {
  private next = -1;
  private armed = true;
  private pending: { at: number; cue: CueName }[] = [];

  constructor(private readonly random: Rng) {}

  step(now: number, mode: ThunderMode, lightning: number): CueName[] {
    const out: CueName[] = [];
    const cue: CueName = mode === 'storm' ? 'thunder-roll' : 'thunder';
    if (lightning >= 0) {
      // Driven by the game's flashes.
      this.next = -1;
      if (this.armed && lightning > 0.45) {
        this.armed = false;
        const delay = mode === 'storm' ? 1.2 + this.random() * 2.2 : 3 + this.random() * 4;
        this.pending.push({ at: now + delay, cue });
      } else if (!this.armed && lightning < 0.15) {
        this.armed = true;
      }
    } else if (mode === 'none') {
      this.next = -1;
    } else {
      if (this.next < 0) this.next = now + this.gap(mode) * 0.5;
      if (now >= this.next) {
        out.push(cue);
        this.next = now + this.gap(mode);
      }
    }
    if (this.pending.length > 0) {
      const due = this.pending.filter((p) => p.at <= now);
      this.pending = this.pending.filter((p) => p.at > now);
      for (const p of due) out.push(p.cue);
    }
    return out;
  }

  private gap(mode: ThunderMode): number {
    return mode === 'storm' ? 14 + this.random() * 22 : 24 + this.random() * 36;
  }
}

/** Music (and a little of the radio) steps back while somebody speaks. */
export class Ducker {
  private until = -1;

  /** Somebody speaks from now until `endTime` (audio clock seconds). */
  hold(endTime: number): void {
    if (endTime > this.until) this.until = endTime;
  }

  release(): void {
    this.until = -1;
  }

  isDucked(now: number): boolean {
    return now < this.until;
  }

  /** Target gain for the music bus. */
  target(now: number, depth = 0.4): number {
    return this.isDucked(now) ? depth : 1;
  }
}

export type VoiceKind = 'note' | 'voice' | 'creak' | 'slap' | 'thunder' | 'bell' | 'foley' | 'radio' | 'bed';

/** The most sounds of each kind that may ring at once, and overall. */
export const VOICE_CAPS: Readonly<Record<VoiceKind, number>> = {
  note: 12,
  voice: 2,
  creak: 2,
  slap: 4,
  thunder: 2,
  bell: 3,
  foley: 4,
  radio: 3,
  bed: 6,
};
export const MAX_VOICES = 24;

/** Counts one-shot sounds so a busy moment cannot overload a phone. */
export class VoiceLimiter {
  private active: { kind: VoiceKind; end: number }[] = [];

  /** Ask to start a sound that ends at `end`. False means: skip it. */
  tryStart(kind: VoiceKind, now: number, end: number): boolean {
    this.active = this.active.filter((v) => v.end > now);
    if (this.active.length >= MAX_VOICES) return false;
    let same = 0;
    for (const v of this.active) if (v.kind === kind) same++;
    if (same >= VOICE_CAPS[kind]) return false;
    this.active.push({ kind, end });
    return true;
  }

  count(now: number): number {
    this.active = this.active.filter((v) => v.end > now);
    return this.active.length;
  }

  reset(): void {
    this.active = [];
  }
}

/** Bus volumes, 0..1. These are the player's settings. */
export interface Volumes {
  master: number;
  /** The score and the characters' phrases. */
  music: number;
  /** The continuous world: engine, water, frogs, generators, rain, wind. */
  ambience: number;
  /** One-off sounds: the bell, thunder, creaks, coins, footsteps. */
  effects: number;
  /** Passengers' voices. */
  voice: number;
  /** The ferry's radio: Sunny, the jingle, the music bed, the static. */
  radio: number;
}

export const DEFAULT_VOLUMES: Readonly<Volumes> = Object.freeze({
  master: 0.9,
  music: 0.8,
  ambience: 0.8,
  effects: 0.8,
  voice: 0.9,
  radio: 0.7,
});

export const BUS_NAMES = ['master', 'music', 'ambience', 'effects', 'voice', 'radio'] as const;
export type BusName = (typeof BUS_NAMES)[number];

/** A slider value 0..1 as a gain. Squared, so the middle of the slider sounds like half. */
export function volumeToGain(v: number): number {
  const c = clamp01(num(v, 0));
  return c * c;
}
