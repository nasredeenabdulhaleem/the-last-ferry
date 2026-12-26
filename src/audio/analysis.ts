/**
 * Measuring sound without ears: level, length and brightness of a rendered
 * buffer. Used by the tests and by the offline render check
 * (__render__/). Pure maths, no Web Audio.
 */

export function peak(x: ArrayLike<number>): number {
  let p = 0;
  for (let i = 0; i < x.length; i++) {
    const a = Math.abs(x[i] as number);
    if (a > p) p = a;
  }
  return p;
}

export function rms(x: ArrayLike<number>, from = 0, to = x.length): number {
  const a = Math.max(0, Math.floor(from));
  const b = Math.min(x.length, Math.floor(to));
  if (b <= a) return 0;
  let sum = 0;
  for (let i = a; i < b; i++) sum += (x[i] as number) * (x[i] as number);
  return Math.sqrt(sum / (b - a));
}

export function hasBadSamples(x: ArrayLike<number>): boolean {
  for (let i = 0; i < x.length; i++) if (!Number.isFinite(x[i] as number)) return true;
  return false;
}

/** Seconds from the first to the last sample louder than `threshold`. */
export function activeDuration(x: ArrayLike<number>, sampleRate: number, threshold = 0.001): number {
  let first = -1;
  let last = -1;
  for (let i = 0; i < x.length; i++) {
    if (Math.abs(x[i] as number) > threshold) {
      if (first < 0) first = i;
      last = i;
    }
  }
  return first < 0 ? 0 : (last - first + 1) / sampleRate;
}

/** In-place radix-2 FFT. `re` and `im` must have a power-of-two length. */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i] as number;
      re[i] = re[j] as number;
      re[j] = tr;
      const ti = im[i] as number;
      im[i] = im[j] as number;
      im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k;
        const b = a + len / 2;
        const xr = (re[b] as number) * cr - (im[b] as number) * ci;
        const xi = (re[b] as number) * ci + (im[b] as number) * cr;
        re[b] = (re[a] as number) - xr;
        im[b] = (im[a] as number) - xi;
        re[a] = (re[a] as number) + xr;
        im[a] = (im[a] as number) + xi;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}

/** Average magnitude spectrum (Hann windows, half overlap). Bin k is k * sampleRate / size Hz. */
export function averageSpectrum(x: ArrayLike<number>, size = 4096, from = 0, to = x.length): Float64Array {
  const out = new Float64Array(size / 2);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  let frames = 0;
  const end = Math.min(x.length, to);
  for (let start = Math.max(0, from); start + size <= end || frames === 0; start += size / 2) {
    for (let i = 0; i < size; i++) {
      const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1));
      const s = start + i < end ? (x[start + i] as number) : 0;
      re[i] = s * w;
      im[i] = 0;
    }
    fft(re, im);
    for (let k = 0; k < size / 2; k++) {
      out[k] = (out[k] as number) + Math.hypot(re[k] as number, im[k] as number);
    }
    frames++;
    if (start + size > end) break;
  }
  for (let k = 0; k < out.length; k++) out[k] = (out[k] as number) / frames;
  return out;
}

/**
 * The "centre of gravity" of the spectrum in Hz: low for an engine, high for a
 * whistle. Weighted by power (magnitude squared), so a loud tone counts for
 * more than the faint hiss spread across all the bins beside it.
 */
export function spectralCentroid(x: ArrayLike<number>, sampleRate: number, size = 4096): number {
  const spec = averageSpectrum(x, size);
  let weighted = 0;
  let total = 0;
  for (let k = 1; k < spec.length; k++) {
    const m = (spec[k] as number) ** 2;
    weighted += m * ((k * sampleRate) / size);
    total += m;
  }
  return total > 0 ? weighted / total : 0;
}

export interface SpectrumPeak {
  freq: number;
  /** Relative to the strongest peak (1 = strongest). */
  level: number;
}

/** The strongest separate peaks in a stretch of sound, strongest first. */
export function spectrumPeaks(
  x: ArrayLike<number>,
  sampleRate: number,
  opts: { size?: number; count?: number; from?: number; minHz?: number; floor?: number } = {},
): SpectrumPeak[] {
  const size = opts.size ?? 32768;
  const from = Math.floor((opts.from ?? 0) * sampleRate);
  const spec = averageSpectrum(x, size, from, from + size);
  const minBin = Math.ceil(((opts.minHz ?? 40) * size) / sampleRate);
  const found: { bin: number; mag: number }[] = [];
  for (let k = Math.max(2, minBin); k < spec.length - 2; k++) {
    const m = spec[k] as number;
    if (
      m > (spec[k - 1] as number) &&
      m >= (spec[k + 1] as number) &&
      m > (spec[k - 2] as number) &&
      m > (spec[k + 2] as number)
    ) {
      found.push({ bin: k, mag: m });
    }
  }
  found.sort((a, b) => b.mag - a.mag);
  const top = found[0]?.mag ?? 0;
  const floor = opts.floor ?? 0.02;
  const out: SpectrumPeak[] = [];
  for (const f of found) {
    if (out.length >= (opts.count ?? 8) || f.mag < top * floor) break;
    // Refine the frequency with a parabola through the three bins around the peak.
    const a = spec[f.bin - 1] as number;
    const b = f.mag;
    const c = spec[f.bin + 1] as number;
    const shift = (0.5 * (a - c)) / (a - 2 * b + c || 1);
    const freq = ((f.bin + shift) * sampleRate) / size;
    if (out.some((p) => Math.abs(p.freq - freq) < (3 * sampleRate) / size)) continue;
    out.push({ freq, level: f.mag / top });
  }
  return out;
}

/** Share of the sound's power between two frequencies, 0..1. */
export function bandShare(x: ArrayLike<number>, sampleRate: number, lowHz: number, highHz: number, size = 4096): number {
  const spec = averageSpectrum(x, size);
  let inside = 0;
  let total = 0;
  for (let k = 1; k < spec.length; k++) {
    const f = (k * sampleRate) / size;
    const m = (spec[k] as number) ** 2;
    total += m;
    if (f >= lowHz && f < highHz) inside += m;
  }
  return total > 0 ? inside / total : 0;
}

export interface SoundReport {
  seconds: number;
  /** Seconds between the first and last audible sample. */
  active: number;
  peak: number;
  rms: number;
  centroidHz: number;
  bad: boolean;
}

/** Measure one channel (or the louder of two). */
export function measure(channels: readonly ArrayLike<number>[], sampleRate: number): SoundReport {
  let best: ArrayLike<number> = channels[0] ?? [];
  for (const ch of channels) if (rms(ch) > rms(best)) best = ch;
  let p = 0;
  let bad = false;
  for (const ch of channels) {
    p = Math.max(p, peak(ch));
    bad = bad || hasBadSamples(ch);
  }
  return {
    seconds: best.length / sampleRate,
    active: activeDuration(best, sampleRate),
    peak: p,
    rms: rms(best),
    centroidHz: spectralCentroid(best, sampleRate),
    bad,
  };
}
