/**
 * Weather that moves by itself: lightning flashes and wind gusts. Both are
 * plain functions of world time, so a screenshot at time t always shows the
 * same sky.
 */
import type { Weather } from './env';

function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export interface Flash {
  /** 0..1 brightness now. */
  value: number;
  /** Compass bearing of the flash as a unit (x, z). */
  dir: [number, number];
}

const SLOT: Readonly<Partial<Record<Weather, { every: number; chance: number; strength: number }>>> = {
  'heat-lightning': { every: 5.5, chance: 0.75, strength: 0.85 },
  storm: { every: 7.5, chance: 0.6, strength: 1.1 },
};

/**
 * Silent flashes inside the clouds. Time is cut into slots; each slot may hold
 * one flash: a fast attack, a dip, a second weaker pulse, then a slow decay.
 */
export function lightningAt(weather: Weather, t: number): Flash {
  const cfg = SLOT[weather];
  const none: Flash = { value: 0, dir: [0, 1] };
  if (!cfg || t < 0) return none;
  const slot = Math.floor(t / cfg.every);
  if (hash(slot * 3.17 + 1) > cfg.chance) return none;
  const start = slot * cfg.every + hash(slot * 7.91 + 2) * (cfg.every - 1.6);
  const age = t - start;
  if (age < 0 || age > 1.6) return none;
  const first = Math.min(1, age / 0.04) * Math.exp(-age * 9);
  const second = age > 0.22 ? 0.7 * Math.min(1, (age - 0.22) / 0.04) * Math.exp(-(age - 0.22) * 5) : 0;
  const bearing = hash(slot * 13.3 + 3) * Math.PI * 2;
  const power = cfg.strength * (0.55 + 0.45 * hash(slot * 5.3 + 4));
  return { value: Math.min(1.4, (first + second) * power * 1.25), dir: [Math.sin(bearing), Math.cos(bearing)] };
}

/** 0..1 gustiness on top of the steady wind: slow swells of wind with a faster flutter. */
export function gustAt(t: number): number {
  const slow = Math.sin(t * 0.21) * 0.5 + Math.sin(t * 0.083 + 1.7) * 0.5;
  const fast = Math.sin(t * 1.3 + 0.4) * 0.2;
  return Math.max(0, Math.min(1, 0.5 + slow * 0.45 + fast));
}
