import { Vector3 } from 'three';
import { DynamicResolution, Loop, createEngine, createPost, createSteeringInput, pickQuality, webgl2Available } from './engine';
import type { FerryHook, FerryStats } from './hook';
import { ANCHOR_NAMES } from './world/boat';
import { envUniforms, setEnv, snapshotEnv } from './world/env';
import type { WorldEvents } from './world/events';
import { CAMERA_CUES, DEFAULT_SCENE, SCENE_NAMES, isSceneName, type CameraCueName } from './world/scenes';
import { BUILDINGS } from './world/town';
import { createWorld, type WorldInput } from './world/world';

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
  const world = createWorld(quality, import.meta.env.BASE_URL);
  const post = createPost(renderer, quality, envUniforms);
  const shot = params.get('shot');
  const touch = matchMedia('(pointer: coarse)').matches;
  const input = createSteeringInput(canvas, { touchButtons: touch && shot === null });
  const dynres = new DynamicResolution();
  let manualScale: number | null = null;
  let slowAtFloor = 0;

  const startScene = shot ?? params.get('scene') ?? DEFAULT_SCENE;
  world.setScene(isSceneName(startScene) ? startScene : DEFAULT_SCENE);
  world.setStoryMode(params.get('auto') === '1');
  world.setReducedMotion(params.get('rm') === '1' || (params.get('rm') === null && matchMedia('(prefers-reduced-motion: reduce)').matches));

  let last: FerryStats = {
    drawCalls: 0, triangles: 0, geometries: 0, textures: 0, programs: 0, width: 0, height: 0, pixelRatio: 1,
  };
  let markReady: () => void = () => {};
  let isReady = false;
  const ready = new Promise<void>((resolve) => (markReady = resolve));
  /** Extra look offset set by tools, on top of the player's. */
  const toolLook = { yaw: 0, pitch: 0 };
  let lastFrameAt = 0;

  const frameInput: WorldInput = {
    get steer() {
      return input.steer;
    },
    get power() {
      return input.power;
    },
    get throttleTarget() {
      return input.throttleTarget;
    },
    get lookYaw() {
      return input.lookYaw + toolLook.yaw;
    },
    get lookPitch() {
      return input.lookPitch + toolLook.pitch;
    },
    get looking() {
      return input.looking;
    },
    consumeBell: () => input.consumeBell(),
  };

  const loop = new Loop((dt, time) => {
    // Automatic resolution: only when time is really running.
    const now = performance.now();
    if (dt > 0 && lastFrameAt > 0 && manualScale === null) {
      const real = (now - lastFrameAt) / 1000;
      if (dynres.sample(real)) engine.setResolutionScale(dynres.scale);
      // Still slow at the lowest resolution: give up reflections, then mist.
      if (dynres.scale <= 0.56 && real > 1 / 40) {
        slowAtFloor += real;
        if (slowAtFloor > 4 && world.degrade < 2) {
          world.setDegrade(world.degrade + 1);
          slowAtFloor = 0;
        }
      } else slowAtFloor = Math.max(0, slowAtFloor - real * 0.5);
    }
    lastFrameAt = dt > 0 ? now : 0;

    if (engine.resize(world.camera) || canvas.width !== last.width || canvas.height !== last.height) {
      post.setSize(canvas.width, canvas.height);
    }
    world.viewportHeight = canvas.height;
    envUniforms.uTime.value = time;
    world.update(dt, time, frameInput);

    renderer.info.reset();
    post.render(world.scene, world.camera, time);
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
    if (input.used && hint.style.opacity !== '0') hint.style.opacity = '0';
  });

  engine.onContextLost(() => {
    loop.stop();
    showNotice('The picture was interrupted. Bringing it back…');
  });
  engine.onContextRestored(() => {
    showNotice(null);
    last.width = 0; // forces the finishing pass to rebuild its buffers
    loop.start();
    if (document.hidden || loop.isFrozen) loop.renderOnce();
  });

  if (shot !== null) {
    // Screenshot mode: fixed time, no hints.
    loop.freeze(Number(params.get('t') ?? 12) || 0);
    hint.style.display = 'none';
  } else {
    hint.textContent = touch
      ? 'Drag left or right to steer · drag the sky to look around'
      : 'A / D steer · W / S speed · Space rings the bell · drag to look';
  }

  loop.start();
  // A hidden tab never gets an animation frame; draw once so tools are not left waiting.
  if (document.hidden) loop.renderOnce();
  void world.whenIdle().then(() => {
    loop.renderOnce();
    isReady = true;
    markReady();
  });

  // A record of what happened, for tools.
  const log: Array<{ type: keyof WorldEvents; time: number; payload: unknown }> = [];
  for (const type of ['bump', 'fogEnter', 'fogExit', 'depart', 'arrive', 'bell'] as const) {
    world.events.on(type, (payload) => {
      log.push({ type, time: loop.time, payload });
      if (log.length > 500) log.shift();
    });
  }

  if (params.get('debug') === '1') {
    void import('./debug').then((debug) => {
      debug.registerCorePanels({ renderer, loop, world, post, engine, quality: quality.name, stats: () => last });
      debug.openDebugOverlay();
    });
  }

  const v = new Vector3();
  const hook: FerryHook = {
    phase: 2,
    ready,
    get isReady() {
      return isReady;
    },
    scenes: SCENE_NAMES,
    get scene() {
      return world.sceneName;
    },
    quality: quality.name,
    cameraCues: Object.keys(CAMERA_CUES),
    setScene(name) {
      if (!isSceneName(name)) throw new Error(`Unknown scene "${name}". Known: ${SCENE_NAMES.join(', ')}`);
      toolLook.yaw = toolLook.pitch = 0;
      world.setScene(name);
    },
    setEnv(patch) {
      setEnv(patch);
      return snapshotEnv();
    },
    getEnv: snapshotEnv,
    apply(patch) {
      if (patch.env) setEnv(patch.env);
      for (const [id, p] of Object.entries(patch.town ?? {})) world.town.set(id, p);
      if (patch.camera !== undefined) hook.setCameraCue(patch.camera, 0);
      if (patch.canopy) world.boat.setCanopy(patch.canopy);
      if (patch.storyMode !== undefined) world.setStoryMode(patch.storyMode);
      if (patch.reducedMotion !== undefined) world.setReducedMotion(patch.reducedMotion);
      if (patch.look) {
        toolLook.yaw = patch.look.yaw ?? 0;
        toolLook.pitch = patch.look.pitch ?? 0;
      }
    },
    freezeTime: (t) => loop.freeze(t),
    renderOnce() {
      loop.renderOnce();
      return { ...last };
    },
    simulate(seconds, held = {}) {
      const step = 1 / 30;
      const fake: WorldInput = { steer: held.steer ?? 0, power: held.power ?? 0, throttleTarget: null };
      for (let t = 0; t < seconds; t += step) {
        loop.time += step;
        envUniforms.uTime.value = loop.time;
        world.update(step, loop.time, fake);
      }
    },
    stats: () => ({ ...last }),
    time: () => loop.time,
    boat: () => ({ ...world.boat.state }),
    crossing() {
      const c = world.crossing;
      return {
        progress: c.progress,
        clock: c.clock,
        clockText: c.clockText,
        fogDepth: c.fogDepth,
        inFog: c.inFog,
        mooredAt: c.mooredAt,
        destination: c.destination,
        smoothness: c.ride.smoothness,
        averageSmoothness: c.ride.average,
        bumps: c.ride.bumps,
        worstBump: c.ride.worstBump,
        storyMode: world.storyMode,
        reducedMotion: world.reducedMotion,
      };
    },
    town: {
      ids: world.town.ids,
      get: (id) => ({ ...world.town.get(id) }),
      set: (id, patch) => ({ ...world.town.set(id, patch) }),
      reset: () => world.town.reset(),
      snapshot: () => world.town.snapshot(),
      landmarks: () =>
        BUILDINGS.filter((b) => b.signature).map((b) => ({ id: b.group ?? b.id, title: b.title, signature: b.signature ?? '' })),
    },
    on: (type, fn) => world.events.on(type, fn),
    eventLog: () => log.map((e) => ({ ...e })),
    setStoryMode: (on) => world.setStoryMode(on),
    setReducedMotion: (on) => world.setReducedMotion(on),
    setCameraCue(cue, seconds) {
      if (typeof cue === 'string') {
        if (!(cue in CAMERA_CUES)) throw new Error(`Unknown camera cue "${cue}". Known: ${Object.keys(CAMERA_CUES).join(', ')}`);
        world.setCameraCue(cue as CameraCueName, seconds);
      } else world.setCameraCue(cue, seconds);
    },
    teleport: (progress) => world.teleport(progress),
    moor: (at) => world.moor(at),
    ringBell: () => world.ringBell(),
    anchors: ANCHOR_NAMES,
    anchorWorld(name) {
      world.boat.anchorWorld(name, v);
      return [v.x, v.y, v.z];
    },
    setResolutionScale(scale) {
      manualScale = scale;
      if (scale === null) dynres.reset();
      engine.setResolutionScale(scale ?? 1);
    },
    get resolutionScale() {
      return engine.resolutionScale;
    },
    setDegrade: (level) => world.setDegrade(level),
    whenIdle: () => world.whenIdle(),
    loseContext: () => renderer.forceContextLoss(),
    restoreContext: () => renderer.forceContextRestore(),
    dispose() {
      loop.dispose();
      input.dispose();
      world.dispose();
      post.dispose();
      engine.dispose();
    },
  };
  return hook;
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
