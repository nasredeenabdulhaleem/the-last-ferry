/**
 * One small tileable noise texture shared by every shader (env uniform
 * `uNoise`). Built once on the CPU, so there is nothing to download.
 *
 *   r, g  two independent soft cloud fields (0..1), a few octaves each
 *   b, a  the slope of a rippled height field, packed 0..1 around 0.5
 */
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, RepeatWrapping, UnsignedByteType } from 'three';

export const NOISE_SIZE = 256;

/** Deterministic integer hash to 0..1. */
function hash(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

/** Value noise that repeats every `period` cells. */
function valueNoise(x: number, y: number, period: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = fade(x - xi);
  const fy = fade(y - yi);
  const x0 = ((xi % period) + period) % period;
  const y0 = ((yi % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;
  const a = hash(x0, y0, seed);
  const b = hash(x1, y0, seed);
  const c = hash(x0, y1, seed);
  const d = hash(x1, y1, seed);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/** Tileable fractal noise over the unit square, 0..1. */
export function tileNoise(u: number, v: number, base: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let period = base;
  for (let o = 0; o < octaves; o++) {
    sum += valueNoise(u * period, v * period, period, seed + o * 17) * amp;
    norm += amp;
    amp *= 0.5;
    period *= 2;
  }
  return sum / norm;
}

export function createNoiseTexture(size = NOISE_SIZE): DataTexture {
  const data = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      height[y * size + x] = tileNoise(x / size, y / size, 8, 4, 91);
    }
  }
  const at = (x: number, y: number): number =>
    height[(((y % size) + size) % size) * size + (((x % size) + size) % size)] ?? 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const r = tileNoise(x / size, y / size, 4, 5, 3);
      const g = tileNoise(x / size, y / size, 6, 4, 47);
      const dx = (at(x + 1, y) - at(x - 1, y)) * 9;
      const dy = (at(x, y + 1) - at(x, y - 1)) * 9;
      // Stretch the cloud fields to use the whole 0..1 range.
      data[i] = Math.max(0, Math.min(255, Math.round(((r - 0.5) * 1.9 + 0.5) * 255)));
      data[i + 1] = Math.max(0, Math.min(255, Math.round(((g - 0.5) * 1.9 + 0.5) * 255)));
      data[i + 2] = Math.max(0, Math.min(255, Math.round((dx * 0.5 + 0.5) * 255)));
      data[i + 3] = Math.max(0, Math.min(255, Math.round((dy * 0.5 + 0.5) * 255)));
    }
  }
  const tex = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  tex.name = 'shared-noise';
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}
