/** The built-in debug panels: frame statistics, the crossing, the shared env, the town's lights and the finishing pass. */
import type { WebGLRenderer } from 'three';
import type { Loop } from '../engine/loop';
import type { Post } from '../engine/post';
import type { Engine } from '../engine/renderer';
import { WEATHERS, env, setEnv, type Weather } from '../world/env';
import { STEPS, stepAtWaterLevel, waterLevelForStep } from '../world/layout';
import { CAMERA_CUES, SCENE_NAMES, type CameraCueName, type SceneName } from '../world/scenes';
import { BUILDINGS } from '../world/town';
import type { World } from '../world/world';
import { button, checkbox, readout, registerDebugPanel, select, slider } from './overlay';

export interface FrameStats {
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
}

/**
 * Rough stand-ins for the twelve nights, for looking at the world only. The
 * story (phase 3 on) owns the real values.
 */
const NIGHTS: ReadonlyArray<{ step: number; weather: Weather }> = [
  { step: 1, weather: 'clear' },
  { step: 1, weather: 'clear' },
  { step: 1, weather: 'mist' },
  { step: 3, weather: 'clear' },
  { step: 3, weather: 'heat-lightning' },
  { step: 4, weather: 'mist' },
  { step: 4, weather: 'drizzle' },
  { step: 5, weather: 'clear' },
  { step: 6, weather: 'storm' },
  { step: 6, weather: 'drizzle' },
  { step: 7, weather: 'calm' },
  { step: 8, weather: 'storm' },
];

export function registerCorePanels(deps: {
  renderer: WebGLRenderer;
  loop: Loop;
  world: World;
  post: Post;
  engine: Engine;
  quality: string;
  stats(): FrameStats;
}): void {
  const { renderer, loop, world, post, engine } = deps;

  registerDebugPanel({
    id: 'frame',
    title: 'Frame',
    build(body) {
      const fps = readout(body, 'fps');
      const calls = readout(body, 'draw calls');
      const tris = readout(body, 'triangles');
      const mem = readout(body, 'geo / tex / prog');
      const size = readout(body, 'buffer');
      const scale = readout(body, 'resolution scale');
      const time = readout(body, 'world time');
      readout(body, 'quality tier')(deps.quality);
      const tiers = document.createElement('div');
      body.append(tiers);
      for (const q of ['low', 'medium', 'high', 'auto'] as const) {
        button(tiers, q, () => {
          const url = new URL(location.href);
          if (q === 'auto') url.searchParams.delete('q');
          else url.searchParams.set('q', q);
          location.href = url.href;
        });
      }
      const refresh = [
        slider(body, 'degrade', { min: 0, max: 2, step: 1, get: () => world.degrade, set: (v) => world.setDegrade(v) }),
      ];
      this.update = () => {
        const s = deps.stats();
        fps(loop.isRunning ? loop.fps.toFixed(0) : 'paused');
        calls(String(s.drawCalls));
        tris(s.triangles.toLocaleString('en'));
        mem(`${s.geometries} / ${s.textures} / ${s.programs}`);
        const c = renderer.domElement;
        size(`${c.width}x${c.height} @${renderer.getPixelRatio().toFixed(2)}`);
        scale(engine.resolutionScale.toFixed(2));
        time(`${loop.time.toFixed(1)}s${loop.isFrozen ? ' (frozen)' : ''}`);
        for (const fn of refresh) fn();
      };
    },
  });

  registerDebugPanel({
    id: 'crossing',
    title: 'Crossing',
    build(body) {
      const refresh = [
        select(body, 'scene', {
          options: SCENE_NAMES,
          get: () => world.sceneName,
          set: (v: SceneName) => world.setScene(v),
        }),
        select(body, 'camera', {
          options: Object.keys(CAMERA_CUES) as CameraCueName[],
          get: () => (Object.keys(CAMERA_CUES) as CameraCueName[]).find((k) => CAMERA_CUES[k] === world.cameraCue) ?? 'chase',
          set: (v: CameraCueName) => world.setCameraCue(v, 1.2),
        }),
        slider(body, 'teleport', {
          min: 0, max: 1, step: 0.01,
          get: () => world.crossing.progress,
          set: (v) => world.teleport(v),
        }),
        checkbox(body, 'story mode (steers itself)', { get: () => world.storyMode, set: (v) => world.setStoryMode(v) }),
        checkbox(body, 'reduced motion', { get: () => world.reducedMotion, set: (v) => world.setReducedMotion(v) }),
      ];
      const row = document.createElement('div');
      body.append(row);
      button(row, 'moor old', () => world.moor('old'));
      button(row, 'moor far', () => world.moor('far'));
      button(row, 'bell', () => world.ringBell());
      button(row, 'canopy', () => {
        spread = !spread;
        world.boat.setCanopy(spread ? 'spread' : 'furled');
      });
      let spread = false;
      const clock = readout(body, 'clock');
      const progress = readout(body, 'progress');
      const fog = readout(body, 'fog depth');
      const ride = readout(body, 'ride smoothness');
      const bumps = readout(body, 'bumps (worst)');
      const moored = readout(body, 'moored / bound for');
      const boat = readout(body, 'boat');
      const lastEvent = readout(body, 'last event');
      for (const type of ['bump', 'fogEnter', 'fogExit', 'depart', 'arrive', 'bell'] as const) {
        world.events.on(type, (p) => lastEvent(`${type} ${JSON.stringify(p).slice(0, 28)}`));
      }
      this.update = () => {
        for (const fn of refresh) fn();
        const c = world.crossing;
        clock(c.clockText);
        progress(c.progress.toFixed(3));
        fog(`${c.fogDepth.toFixed(2)}${c.inFog ? ' (in fog)' : ''}`);
        ride(`${c.ride.smoothness.toFixed(2)}  avg ${c.ride.average.toFixed(2)}`);
        bumps(`${c.ride.bumps} (${c.ride.worstBump.toFixed(2)})`);
        moored(`${c.mooredAt ?? '-'} / ${c.destination}`);
        const s = world.boat.state;
        boat(`${s.speed.toFixed(1)} m/s  thr ${s.throttle.toFixed(2)}`);
      };
    },
  });

  registerDebugPanel({
    id: 'env',
    title: 'Env',
    build(body) {
      let night = 1;
      const env1 = (key: 'fogDensity' | 'bankDensity' | 'waveScale' | 'chop' | 'wind' | 'cloud' | 'rain' | 'fogLayers' | 'desaturate' | 'lanternIntensity' | 'moonIntensity' | 'starIntensity' | 'lightning' | 'exposure', label: string, min: number, max: number, step: number): (() => void) =>
        slider(body, label, { min, max, step, get: () => env[key], set: (v) => void setEnv({ [key]: v }) });
      const refresh = [
        select(body, 'weather', {
          options: WEATHERS,
          get: () => env.weather,
          set: (v) => void setEnv({ weather: v }),
        }),
        slider(body, 'night (rough preset)', {
          min: 1, max: 12, step: 1,
          get: () => night,
          set: (v) => {
            night = v;
            const n = NIGHTS[v - 1];
            if (n) setEnv({ weather: n.weather, waterLevel: waterLevelForStep(n.step) });
          },
        }),
        slider(body, 'water at step', {
          min: 1, max: STEPS.top, step: 1,
          get: () => stepAtWaterLevel(env.waterLevel),
          set: (v) => void setEnv({ waterLevel: waterLevelForStep(v) }),
        }),
        slider(body, 'water level', {
          min: -0.5, max: 2.5, step: 0.02,
          get: () => env.waterLevel,
          set: (v) => void setEnv({ waterLevel: v }),
        }),
        env1('fogDensity', 'fog', 0, 0.008, 0.0001),
        env1('bankDensity', 'fog bank', 0, 0.05, 0.001),
        env1('fogLayers', 'mist layers', 0, 1, 0.05),
        env1('waveScale', 'waves', 0, 3, 0.05),
        env1('chop', 'chop', 0, 1, 0.01),
        env1('wind', 'wind', 0, 1, 0.05),
        env1('cloud', 'cloud', 0, 1, 0.05),
        env1('rain', 'rain', 0, 1, 0.05),
        env1('desaturate', 'desaturate', 0, 1, 0.02),
        env1('lanternIntensity', 'lantern', 0, 2, 0.05),
        env1('moonIntensity', 'moon', 0, 2, 0.05),
        env1('starIntensity', 'stars', 0, 1.5, 0.05),
        env1('lightning', 'lightning', 0, 1, 0.02),
        env1('exposure', 'exposure', 0.3, 2.5, 0.05),
      ];
      this.update = () => {
        for (const fn of refresh) fn();
      };
    },
  });

  registerDebugPanel({
    id: 'town',
    title: 'Town lights',
    open: false,
    build(body) {
      const note = document.createElement('div');
      note.className = 'note';
      note.textContent = 'Untick to put a light out. Hover a name to read how its light is recognised.';
      body.append(note);
      const refresh: Array<() => void> = [];
      const grid = document.createElement('div');
      grid.className = 'cols';
      body.append(grid);
      for (const id of world.town.ids) {
        const def = BUILDINGS.find((b) => (b.group ?? b.id) === id);
        refresh.push(
          checkbox(grid, id, {
            get: () => world.town.get(id).lit > 0,
            set: (v) => void world.town.set(id, { state: v ? 'lit' : 'dark' }),
            title: def?.signature ?? def?.title ?? id,
          }),
        );
      }
      const row = document.createElement('div');
      body.append(row);
      button(row, 'all on', () => world.town.reset());
      button(row, 'burn the shop', () => void world.town.set('mama-risi', { state: 'burned' }));
      this.update = () => {
        for (const fn of refresh) fn();
      };
    },
  });

  registerDebugPanel({
    id: 'post',
    title: 'Finishing pass',
    open: false,
    build(body) {
      const refresh = [
        slider(body, 'bloom', { min: 0, max: 3, step: 0.05, get: () => post.bloom, set: (v) => (post.bloom = v) }),
        slider(body, 'grain', { min: 0, max: 4, step: 0.1, get: () => post.grain, set: (v) => (post.grain = v) }),
        slider(body, 'resolution', {
          min: 0.4, max: 1, step: 0.05,
          get: () => engine.resolutionScale,
          set: (v) => window.__ferry?.setResolutionScale(v),
        }),
      ];
      button(body, 'automatic resolution', () => window.__ferry?.setResolutionScale(null));
      this.update = () => {
        for (const fn of refresh) fn();
      };
    },
  });
}
