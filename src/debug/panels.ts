/** The built-in debug panels: frame statistics and the shared env. */
import type { WebGLRenderer } from 'three';
import type { Loop } from '../engine/loop';
import { WEATHERS, env, setEnv } from '../world/env';
import { SCENE_NAMES, type SceneName } from '../world/scenes';
import type { World } from '../world/world';
import { readout, registerDebugPanel, select, slider } from './overlay';

export interface FrameStats {
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
}

export function registerCorePanels(deps: {
  renderer: WebGLRenderer;
  loop: Loop;
  world: World;
  quality: string;
  stats(): FrameStats;
}): void {
  const { renderer, loop, world } = deps;

  registerDebugPanel({
    id: 'frame',
    title: 'Frame',
    build(body) {
      const fps = readout(body, 'fps');
      const calls = readout(body, 'draw calls');
      const tris = readout(body, 'triangles');
      const mem = readout(body, 'geo / tex / prog');
      const size = readout(body, 'buffer');
      const time = readout(body, 'world time');
      readout(body, 'quality')(deps.quality);
      this.update = () => {
        const s = deps.stats();
        fps(loop.isRunning ? loop.fps.toFixed(0) : 'paused');
        calls(String(s.drawCalls));
        tris(s.triangles.toLocaleString('en'));
        mem(`${s.geometries} / ${s.textures} / ${s.programs}`);
        const c = renderer.domElement;
        size(`${c.width}x${c.height} @${renderer.getPixelRatio().toFixed(2)}`);
        time(`${loop.time.toFixed(1)}s${loop.isFrozen ? ' (frozen)' : ''}`);
      };
    },
  });

  registerDebugPanel({
    id: 'env',
    title: 'Env',
    build(body) {
      const refresh = [
        select(body, 'scene', {
          options: SCENE_NAMES,
          get: () => world.sceneName,
          set: (v: SceneName) => world.setScene(v),
        }),
        select(body, 'weather', {
          options: WEATHERS,
          get: () => env.weather,
          set: (v) => void setEnv({ weather: v }),
        }),
        slider(body, 'water level', {
          min: -0.5, max: 2.5, step: 0.05,
          get: () => env.waterLevel,
          set: (v) => void setEnv({ waterLevel: v }),
        }),
        slider(body, 'fog', {
          min: 0, max: 0.06, step: 0.0005,
          get: () => env.fogDensity,
          set: (v) => void setEnv({ fogDensity: v }),
        }),
        slider(body, 'waves', {
          min: 0, max: 3, step: 0.05,
          get: () => env.waveScale,
          set: (v) => void setEnv({ waveScale: v }),
        }),
        slider(body, 'desaturate', {
          min: 0, max: 1, step: 0.02,
          get: () => env.desaturate,
          set: (v) => void setEnv({ desaturate: v }),
        }),
        slider(body, 'lantern', {
          min: 0, max: 2, step: 0.05,
          get: () => env.lanternIntensity,
          set: (v) => void setEnv({ lanternIntensity: v }),
        }),
        slider(body, 'moon', {
          min: 0, max: 2, step: 0.05,
          get: () => env.moonIntensity,
          set: (v) => void setEnv({ moonIntensity: v }),
        }),
        slider(body, 'lightning', {
          min: 0, max: 1, step: 0.02,
          get: () => env.lightning,
          set: (v) => void setEnv({ lightning: v }),
        }),
      ];
      const tod = readout(body, 'time of night');
      const rain = readout(body, 'rain');
      const boat = readout(body, 'boat');
      this.update = () => {
        for (const fn of refresh) fn();
        tod(env.timeOfNight.toFixed(2));
        rain(env.rain.toFixed(2));
        const s = world.boat.state;
        boat(`${s.speed.toFixed(1)} m/s  thr ${s.throttle.toFixed(2)}`);
      };
    },
  });
}
