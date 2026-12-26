/**
 * Automatic resolution: the first thing given up when frames are slow.
 * Drops fast (a second of slow frames is enough) and recovers slowly (many
 * seconds of fast ones), so it settles instead of pumping.
 */
export interface DynamicResolutionOptions {
  /** Frame time we want, seconds. */
  target?: number;
  min?: number;
  max?: number;
}

export class DynamicResolution {
  /** Current factor on the pixel ratio, min..max. */
  scale: number;
  private readonly target: number;
  private readonly min: number;
  private readonly max: number;
  private slow = 0;
  private fast = 0;
  private smoothed = 0;

  constructor(opts: DynamicResolutionOptions = {}) {
    this.target = opts.target ?? 1 / 55;
    this.min = opts.min ?? 0.55;
    this.max = opts.max ?? 1;
    this.scale = this.max;
  }

  /**
   * Feed it the real time the last frame took. Returns true when the scale
   * changed. Frames longer than a quarter of a second are ignored (tab
   * switches, loading hitches).
   */
  sample(frameSeconds: number): boolean {
    if (!(frameSeconds > 0) || frameSeconds > 0.25) return false;
    this.smoothed = this.smoothed === 0 ? frameSeconds : this.smoothed + (frameSeconds - this.smoothed) * 0.2;
    const before = this.scale;
    if (this.smoothed > this.target * 1.25) {
      this.slow += frameSeconds;
      this.fast = 0;
      if (this.slow > 0.8) {
        // The slower it runs, the bigger the step down.
        const over = Math.min(2.5, this.smoothed / this.target);
        this.scale = Math.max(this.min, this.scale * (over > 1.7 ? 0.75 : 0.87));
        this.slow = 0;
      }
    } else if (this.smoothed < this.target * 0.92) {
      this.fast += frameSeconds;
      this.slow = 0;
      if (this.fast > 6) {
        this.scale = Math.min(this.max, this.scale + 0.05);
        this.fast = 0;
      }
    } else {
      this.slow = 0;
      this.fast = Math.max(0, this.fast - frameSeconds);
    }
    return this.scale !== before;
  }

  reset(): void {
    this.scale = this.max;
    this.slow = this.fast = this.smoothed = 0;
  }
}
