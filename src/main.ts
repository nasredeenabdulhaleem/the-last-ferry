import { Loop, createEngine, createSteeringInput, pickQuality, webgl2Available } from './engine';
import type { FerryHook, FerryStats } from './hook';
import { envUniforms, setEnv, snapshotEnv } from './world/env';
import { DEFAULT_SCENE, SCENE_NAMES, isSceneName } from './world/scenes';
import { createWorld } from './world/world';

const params = new URLSearchParams(location.search);
const canvas = document.getElementById('scene') as HTMLCanvasElement;
const hint = document.getElementById('hint') as HTMLElement;
const notice = document.getElementById('notice') as HTMLElement;

function showNotice(text: string | null): void {
  notice.textContent = text ?? '';
  notice.classList.toggle('on', text !== null);
}

function start(): FerryHook {
  const quality = pickQuality(params);
  const engine = createEngine(canvas, quality);
  const { renderer } = engine;
  const world = createWorld(quality);
  const input = createSteeringInput(canvas);

  const shot = params.get('shot');
  const startScene = shot ?? params.get('scene') ?? DEFAULT_SCENE;
  world.setScene(isSceneName(startScene) ? startScene : DEFAULT_SCENE);

  let last: FerryStats = {
    drawCalls: 0, triangles: 0, geometries: 0, textures: 0, programs: 0, width: 0, height: 0, pixelRatio: 1,
  };
  let markReady: () => void = () => {};
  let isReady = false;
  const ready = new Promise<void>((resolve) => (markReady = resolve));

  const loop = new Loop((dt, time) => {
    engine.resize(world.camera);
    envUniforms.uTime.value = time;
    world.update(dt, time, input);
    renderer.render(world.scene, world.camera);
    const info = renderer.info;
    last = {
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      programs: info.programs?.length ?? 0,
      width: canvas.width,
      height: canvas.height,
      pixelRatio: renderer.getPixelRatio(),
    };
    if (!isReady) {
      isReady = true;
      markReady();
    }
    if (input.used && hint.style.opacity !== '0') hint.style.opacity = '0';
  });

  engine.onContextLost(() => {
    loop.stop();
    showNotice('The picture was interrupted. Bringing it back…');
  });
  engine.onContextRestored(() => {
    showNotice(null);
    loop.start();
  });

  if (shot !== null) {
    // Screenshot mode: fixed time, no hints.
    loop.freeze(Number(params.get('t') ?? 12) || 0);
    hint.style.display = 'none';
  } else {
    const touch = matchMedia('(pointer: coarse)').matches;
    hint.textContent = touch
      ? 'Drag left or right to steer, up or down for speed'
      : 'A / D to steer · W / S for speed';
  }

  loop.start();
  // A hidden tab never gets an animation frame; draw once so tools are not left waiting.
  if (document.hidden) loop.renderOnce();

  if (params.get('debug') === '1') {
    void import('./debug').then((debug) => {
      debug.registerCorePanels({ renderer, loop, world, quality: quality.name, stats: () => last });
      debug.openDebugOverlay();
    });
  }

  return {
    phase: 1,
    ready,
    get isReady() {
      return isReady;
    },
    scenes: SCENE_NAMES,
    get scene() {
      return world.sceneName;
    },
    quality: quality.name,
    setScene(name) {
      if (!isSceneName(name)) throw new Error(`Unknown scene "${name}". Known: ${SCENE_NAMES.join(', ')}`);
      world.setScene(name);
    },
    setEnv(patch) {
      setEnv(patch);
      return snapshotEnv();
    },
    getEnv: snapshotEnv,
    freezeTime: (t) => loop.freeze(t),
    renderOnce() {
      loop.renderOnce();
      return { ...last };
    },
    stats: () => ({ ...last }),
    time: () => loop.time,
    boat: () => ({ ...world.boat.state }),
    loseContext: () => renderer.forceContextLoss(),
    restoreContext: () => renderer.forceContextRestore(),
  };
}

if (!webgl2Available()) {
  showNotice('This game needs WebGL 2. Please try a recent version of Chrome, Safari, Firefox or Edge.');
  hint.style.display = 'none';
} else {
  try {
    window.__ferry = start();
  } catch (err) {
    console.error(err);
    showNotice('The game could not start on this device.');
  }
}
