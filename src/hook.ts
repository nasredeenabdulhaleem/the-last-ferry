/**
 * `window.__ferry`: the deterministic hook for tools (screenshots, tests,
 * the automatic reader later on). Not used by the game itself.
 *
 * Typical use from a tool:
 *
 *   await __ferry.ready;
 *   __ferry.setScene('mist');
 *   __ferry.setEnv({ waterLevel: 0.4 });
 *   __ferry.freezeTime(12);
 *   const stats = __ferry.renderOnce();
 */
import type { BoatState } from './world/boat';
import type { Env } from './world/env';

export interface FerryStats {
  /** Draw calls in the last rendered frame. */
  drawCalls: number;
  /** Triangles in the last rendered frame. */
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
  /** Drawing buffer size in real pixels. */
  width: number;
  height: number;
  pixelRatio: number;
}

export interface FerryHook {
  /** Phase of the build, for tools that want to know what to expect. */
  readonly phase: number;
  /** Resolves after the first frame has been drawn. Rejects if the game cannot start. */
  readonly ready: Promise<void>;
  readonly isReady: boolean;
  /** Names accepted by `setScene`. */
  readonly scenes: readonly string[];
  readonly scene: string;
  readonly quality: string;
  /** Jump to a named set-up: resets the env, places the boat and the camera. */
  setScene(name: string): void;
  /** Change part of the shared env. Returns the full env afterwards. */
  setEnv(patch: Partial<Env>): Env;
  getEnv(): Env;
  /** Pin world time at `t` seconds; null lets time run again. */
  freezeTime(t: number | null): void;
  /** Draw one frame now (without advancing time) and return its statistics. */
  renderOnce(): FerryStats;
  /** Statistics of the most recent frame, from renderer.info. */
  stats(): FerryStats;
  /** World time in seconds. */
  time(): number;
  /** A copy of the boat's position, heading, speed and controls. */
  boat(): BoatState;
  /** Testing only: drop the WebGL context, or bring it back. */
  loseContext(): void;
  restoreContext(): void;
}

declare global {
  interface Window {
    __ferry?: FerryHook;
  }
}
