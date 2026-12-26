/**
 * The main loop. Owns world time.
 *
 *  - Stops completely while the tab is hidden, and never passes a huge time
 *    step to the game when it comes back.
 *  - `freeze(t)` pins world time for tools: frames still draw, but time stands
 *    still, so screenshots are repeatable.
 */
export type Frame = (dt: number, time: number) => void;

const MAX_STEP = 1 / 20;

export class Loop {
  /** World time in seconds. */
  time = 0;
  /** Smoothed frames per second, for the debug overlay. */
  fps = 0;
  private raf = 0;
  private last = 0;
  private running = false;
  private wanted = false;
  private frozen = false;

  constructor(private readonly frame: Frame) {
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  /** Ask the loop to run. It still waits while the tab is hidden. */
  start(): void {
    this.wanted = true;
    if (!document.hidden) this.resume();
  }

  /** Stop until `start` is called again (used while the graphics context is lost). */
  stop(): void {
    this.wanted = false;
    this.pause();
  }

  /** Pin world time at `t` seconds, or pass null to let it run again. */
  freeze(t: number | null): void {
    this.frozen = t !== null;
    if (t !== null) this.time = t;
  }

  get isFrozen(): boolean {
    return this.frozen;
  }

  get isRunning(): boolean {
    return this.running;
  }

  /** Draw one frame right now without advancing time. */
  renderOnce(): void {
    this.frame(0, this.time);
  }

  dispose(): void {
    this.stop();
    document.removeEventListener('visibilitychange', this.onVisibility);
  }

  private readonly onVisibility = (): void => {
    if (document.hidden) this.pause();
    else if (this.wanted) this.resume();
  };

  private resume(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  private pause(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  private readonly tick = (now: number): void => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.tick);
    const raw = (now - this.last) / 1000;
    this.last = now;
    if (raw > 0) this.fps += (1 / raw - this.fps) * (this.fps === 0 ? 1 : 0.08);
    const dt = this.frozen ? 0 : Math.min(Math.max(raw, 0), MAX_STEP);
    this.time += dt;
    this.frame(dt, this.time);
  };
}
