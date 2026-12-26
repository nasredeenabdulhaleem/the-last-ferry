import { Quaternion, Vector3 } from 'three';
import { createAudio, createAudioPort } from './audio';
import { DynamicResolution, Loop, createEngine, createPost, createSteeringInput, pickQuality, webgl2Available } from './engine';
import { createGame } from './game';
import { createRealWorld } from './game/worldAdapter';
import { storyYear, withStoryYear } from './game/year';
import type { FerryHook, FerryStats, GameHook, GameRunTarget, GameSnapshot } from './hook';
import { MemoryBackend, SafeStorage, createSaveManager, defaultSettings } from './save';
import { ROUGH, createBrowserNightLoader } from './story';
import { createUI } from './ui';
import { ANCHOR_NAMES } from './world/boat';
import { env, envUniforms, setEnv, snapshotEnv } from './world/env';
import { FAR_JETTY, OLD_JETTY } from './world/layout';
import type { WorldEvents } from './world/events';
import { CAMERA_CUES, DEFAULT_SCENE, SCENE_NAMES, isSceneName, type CameraCueName } from './world/scenes';
import { BUILDINGS } from './world/town';
import { createWorld, type WorldInput } from './world/world';

/** `__ferry.phase`: which phase of the build this is (1 world, 2 crossing, 3 the game wired end to end, 4 the audited game with voices; review/phase4). */
const BUILD_PHASE = 4;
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
  /**
   * The game runs unless a tool asks for the bare world: `?shot=<scene>` (a
   * frozen picture of a named scene) or `?world=1` (free steering, no story).
   */
  const playing = shot === null && params.get('world') !== '1';
  /** `?speed=20`: the story and the boat both run this many times faster (tools). */
  let speed = playing ? Math.max(1, Math.min(60, Number(params.get('speed') ?? 1) || 1)) : 1;
  const debugOn = params.get('debug') === '1';
  // In the game the UI draws its own bell and slow buttons.
  const input = createSteeringInput(canvas, { touchButtons: touch && !playing });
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

  /** A small JPEG of the town as it is now, for the Continue card: seen from the water, whatever the camera is doing. */
  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = 320;
  thumbCanvas.height = 180;
  const thumbnail = (): string | null => {
    const g = thumbCanvas.getContext('2d');
    if (!g || canvas.width === 0) return null;
    const cam = world.camera;
    const pos = cam.position.clone();
    const quat = new Quaternion().copy(cam.quaternion);
    const fov = cam.fov;
    cam.position.set(26, env.waterLevel + 7.5, 104);
    cam.fov = 40;
    cam.updateProjectionMatrix();
    cam.lookAt(-14, 7, -44);
    cam.updateMatrixWorld(true);
    post.render(world.scene, cam, loop.time);
    // Cover-crop the frame to 16:9.
    const sw = canvas.width;
    const sh = canvas.height;
    const want = 320 / 180;
    const cw = Math.min(sw, sh * want);
    const ch = cw / want;
    g.drawImage(canvas, (sw - cw) / 2, (sh - ch) * 0.42, cw, ch, 0, 0, 320, 180);
    cam.position.copy(pos);
    cam.quaternion.copy(quat);
    cam.fov = fov;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    post.render(world.scene, cam, loop.time);
    for (const q of [0.62, 0.45, 0.3]) {
      const url = thumbCanvas.toDataURL('image/jpeg', q);
      if (url.length <= 26_000) return url;
    }
    return null;
  };

  const real = createRealWorld({ world, canvas, baseUrl: import.meta.env.BASE_URL, get year() { return storyYear(); }, speed: () => speed, debug: debugOn, thumbnail });
  if (playing) world.drive.mode = 'hold';
  let audioUpdate: ((dt: number) => void) | null = null;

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
    // In the game Space belongs to the UI (it rings through the story); here it is only swallowed.
    consumeBell: () => input.consumeBell() && !playing,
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
    if (dt > 0 && playing && real.paused) {
      // A menu or the ledger is open: the boat, the people and the clock all hold still.
      loop.time -= dt;
      time = loop.time;
    } else if (dt > 0 && speed > 1) {
      // Tools: run the world faster in a few larger steps.
      const total = dt * speed;
      const n = Math.max(1, Math.ceil(total / (1 / 15)));
      const step = total / n;
      let t = time - dt;
      for (let i = 0; i < n; i++) {
        t += step;
        envUniforms.uTime.value = t;
        world.update(step, t, frameInput);
        real.update(step);
      }
      loop.time = t;
      time = t;
    } else {
      envUniforms.uTime.value = time;
      world.update(dt, time, frameInput);
      if (playing) real.update(dt);
    }
    audioUpdate?.(dt);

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
    if ((input.used || playing) && hint.style.opacity !== '0') hint.style.opacity = '0';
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

  if (debugOn && !playing) {
    void import('./debug').then((debug) => {
      debug.registerCorePanels({ renderer, loop, world, post, engine, quality: quality.name, stats: () => last });
      debug.openDebugOverlay();
    });
  }

  // ---------------------------------------------------------------- the game
  let gameHook: GameHook | null = null;
  const bootGame = async (): Promise<void> => {
    hint.style.display = 'none';
    const loader = createBrowserNightLoader();
    const manifest = await loader.manifest();
    // `?mem=1`: saves in memory only (a clean start on every load; tools).
    const storage = params.get('mem') === '1' ? SafeStorage.over(new MemoryBackend()) : undefined;
    // Every save carries the story's own year (src/game/year.ts).
    const saves = withStoryYear(createSaveManager({
      ...(storage ? { storage } : {}),
      ...(manifest ? { story: { schema: manifest.schema, defaults: manifest.defaults } } : {}),
      settingsBase: defaultSettings({ reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches }),
    }));
    const sound = createAudio();
    const port = createAudioPort(sound);
    // What the story asked the sound for, counted (tools check that cues really fire).
    const heard = { sfx: {} as Record<string, number>, speak: 0, music: 0, radio: 0, bell: 0, captions: [] as string[], lines: [] as { who: string; id: string; radio: boolean; lost: boolean; source: string; seconds: number }[] };
    sound.on('caption', (c) => {
      heard.captions.push(c.text);
      if (heard.captions.length > 200) heard.captions.shift();
    }, { all: true });
    const audio: typeof port = {
      ...port,
      sfx(id) {
        heard.sfx[id] = (heard.sfx[id] ?? 0) + 1;
        port.sfx(id);
      },
      speak(line) {
        heard.speak++;
        const voice = port.speak(line);
        // What each line was given (tools check that recorded voices really play): a promise means a recording was found.
        const entry = { who: line.speakerId, id: line.lineId, radio: line.radio, lost: line.lost, source: voice ? 'recording' : 'murmur', seconds: 0 };
        heard.lines.push(entry);
        if (heard.lines.length > 600) heard.lines.shift();
        if (voice) void voice.then((seconds) => {
          entry.seconds = seconds;
          if (!(seconds > 0)) entry.source = 'murmur';
        }, () => undefined);
        return voice;
      },
      music(id) {
        heard.music++;
        port.music(id);
      },
      radio(state) {
        heard.radio++;
        port.radio(state);
      },
      bell() {
        heard.bell++;
        port.bell();
      },
    };
    const g = createGame({ world: real, audio, saves, loader, timeScale: 1 / speed });
    const ui = createUI(document.body, g, { world: real, saves, audio });
    if (params.get('touch') === '1') {
      ui.root.dataset['touch'] = '1';
      ui.root.classList.add('lf-touch');
    }

    // Sound may only start after a touch or a key.
    const unlock = (): void => audio.unlock();
    window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
    window.addEventListener('keydown', unlock, { capture: true });

    // What the sound engine hears of the world, every frame.
    const near = (m: { x: number; z: number }): number => Math.max(0, Math.min(1, 1 - Math.hypot(world.boat.state.x - m.x, world.boat.state.z - m.z) / 420));
    const bearing = (m: { x: number; z: number }): number => {
      const b = world.boat.state;
      const a = Math.atan2(m.x - b.x, m.z - b.z) - b.heading;
      // Port is +X here; the engine wants positive to starboard.
      return -Math.atan2(Math.sin(a), Math.cos(a));
    };
    // The hull against something: a knock and a creak, as hard as it was (a brush with the jetty stays quiet).
    world.events.on('bump', ({ severity }) => {
      if (g.screen !== 'playing') return;
      if (severity < 0.1) sound.cue('creak', { gain: 0.5, caption: false });
      else sound.cue('bump', { gain: Math.min(1.3, 0.55 + 0.8 * severity) });
    });
    // The engine is off at the old jetty as a night opens; the story starts it (`# sfx:engine_start`).
    let restEngine = true;
    audioUpdate = () => {
      const b = world.boat.state;
      if (world.crossing.mooredAt === null) {
        restEngine = false;
        // Under way with a cold engine (a night resumed past its start line): it starts now.
        if (g.screen === 'playing' && !sound.getParams().engineOn) sound.update({ engineOn: true });
      } else if (restEngine && world.crossing.mooredAt === 'old') {
        restEngine = false;
        sound.restEngine();
      }
      // Tonight's logs and current (src/world/hazards.ts) follow the night being played.
      if (g.screen === 'playing') world.crossing.setNight(g.night);
      sound.update({
        speed: Math.abs(b.speed),
        throttle: b.throttle,
        lean: Math.abs(world.boat.group.rotation.z),
        waveScale: env.waveScale,
        rain: env.rain,
        wind: env.wind,
        fogDepth: world.crossing.fogDepth,
        shoreProximity: { old: near(OLD_JETTY), far: near(FAR_JETTY) },
        bearing: { old: bearing(OLD_JETTY), far: bearing(FAR_JETTY) },
        weather: env.weather,
        night: g.night,
        paused: g.paused || document.hidden,
        lightning: envUniforms.uLightning?.value ?? env.lightning,
      });
      real.setPastTown(g.screen === 'playing' && g.night === 13 && g.globals()['epilogue_past'] === true);
      real.setRadio(g.screen === 'playing' && (g.scene.radio === 'on' || g.scene.radio === 'static'));
    };

    const toMenu = (): void => real.showMenu(saves.getContinue());
    g.events.on('screen', ({ screen }) => {
      if (screen === 'menu') toMenu();
    });
    g.events.on('line', (p) => {
      if (p.line.kind === 'speech' && !p.line.lost) real.speak(p.line.speakerId, p.line.tags.radio);
    });
    g.events.on('lineDone', () => real.speak(null));
    g.events.on('ride', ({ ride }) => real.setRough(ride === ROUGH));
    g.events.on('night', ({ night }) => {
      real.setRough(false);
      restEngine = true;
      // The next night's people, while this one plays (the story file is preloaded by the game itself).
      window.setTimeout(() => real.preloadNight(night + 1), 20_000 / speed);
    });
    // A hidden tab: the loop stops by itself; hold the story's timers too.
    document.addEventListener('visibilitychange', () => {
      if (g.screen === 'playing') g.setHold('hidden', document.hidden);
      if (document.hidden) saves.flush();
    });
    toMenu();

    if (debugOn) {
      const debug = await import('./debug');
      const { auditionPanel } = await import('./audio/audition');
      debug.registerCorePanels({ renderer, loop, world, post, engine, quality: quality.name, stats: () => last });
      const { registerGameDebugPanels } = await import('./game/debugPanels');
      registerGameDebugPanels(g, debug.registerDebugPanel);
      debug.registerDebugPanel(auditionPanel(sound));
      debug.openDebugOverlay();
    }

    // ------------------------------------------------------------ for tools
    const snapshot = (): GameSnapshot => {
      const line = g.currentLine;
      const set = g.currentChoices;
      return {
        screen: g.screen,
        night: g.night,
        title: g.nightTitle,
        phase: g.phase,
        held: g.held,
        clock: g.scene.clock,
        route: g.scene.route,
        place: g.scene.place,
        cam: g.scene.cam,
        seats: g.scene.seats.slice(),
        waiting: g.scene.waiting.slice(),
        line: line ? { kind: line.line.kind, speaker: line.line.speakerId, text: line.line.text, lost: line.line.lost } : null,
        choices: set ? { kind: set.kind, list: set.choices.map((c) => ({ index: c.index, kind: c.kind, id: c.id, label: c.label })) } : null,
        nextCard: g.nextCard ? { night: g.nextCard.night, nextNight: g.nextCard.nextNight, nextTitle: g.nextCard.nextTitle, available: g.nextCard.available } : null,
        logLength: g.log.length,
        lastLog: g.log.slice(-1).map((e) => `${e.speaker}: ${e.text}`)[0] ?? '',
      };
    };
    let seed = 12345;
    const random = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const savePoints: string[] = [];
    const lines: string[] = [];
    g.events.on('savePoint', ({ path }) => savePoints.push(`${g.night}:${path}`));
    g.events.on('line', (p) => {
      lines.push(`${p.line.prefix}: ${p.line.text}`);
      if (lines.length > 400) lines.shift();
    });
    /** How often runTo took each choice of a night (kept between calls), so that 'first' does not go round a hub for ever. */
    const taken = new Map<string, number>();
    const key = (x: { kind: string; id: string; label: string }): string => `${g.night}:${x.kind}:${x.id}:${x.label}`;
    const matches = (t: GameRunTarget, s: GameSnapshot): boolean => {
      if (t.screen !== undefined && s.screen !== t.screen) return false;
      if (t.night !== undefined && s.night !== t.night) return false;
      if (t.phase !== undefined && s.phase !== t.phase) return false;
      if (t.text !== undefined && !(s.line && s.line.text.includes(t.text))) return false;
      if (t.choices !== undefined && !(s.choices && s.choices.kind === t.choices)) return false;
      if (t.choiceLabel !== undefined && !(s.choices && s.choices.list.some((c) => c.label.includes(t.choiceLabel as string)))) return false;
      return true;
    };
    // The tools' hook is for `?debug=1`, `?hook=1` and automated browsers (the shots and play tools); players do not get it.
    if (debugOn || params.get('hook') === '1' || navigator.webdriver === true) gameHook = {
      game: g,
      ui,
      saves,
      world: real,
      state: snapshot,
      async newGame(slot = 0) {
        audio.unlock();
        taken.clear();
        return g.newGame(slot as 0 | 1 | 2, { overwrite: true });
      },
      async continue() {
        const c = saves.getContinue();
        return c ? g.continueGame(c.id) : false;
      },
      advance: () => g.advance(),
      choose(what) {
        const set = g.currentChoices;
        if (!set) return false;
        const c = typeof what === 'number' ? set.choices.find((x) => x.index === what) : set.choices.find((x) => `${x.kind}:${x.id}` === what || x.kind === what || x.label.includes(what));
        return c ? g.choose(c.index) : false;
      },
      jump: (night, path) => g.debugNight(night, path),
      setSpeed(n) {
        speed = Math.max(1, Math.min(60, n));
        g.timeScale = 1 / speed;
      },
      async runTo(target, opts = {}) {
        const policy = opts.pick ?? 'first';
        const prefer = opts.prefer ?? [];
        const deadline = performance.now() + (opts.timeoutMs ?? 120_000);
        if (opts.seed !== undefined) seed = opts.seed;
        let picks = 0;
        let heldFor = 0;
        for (;;) {
          const s = snapshot();
          if (matches(target, s)) return { ok: true, state: s, picks };
          if (performance.now() > deadline) return { ok: false, state: s, picks, why: 'timeout' };
          if (s.screen === 'nextcard' && target.screen !== 'nextcard') return { ok: false, state: s, picks, why: 'night ended' };
          if (s.screen === 'menu') return { ok: false, state: s, picks, why: 'at the menu' };
          const set = g.currentChoices;
          if (g.held && !g.paused && !set && ++heldFor > 12) {
            // The book was opened for the player to read: close it, as they would.
            ui.closeLedger();
            heldFor = 0;
          }
          if (set && !g.paused) {
            const list = set.choices;
            let c = list.find((x) => prefer.includes(`${x.kind}:${x.id}`) || prefer.some((p) => p.length > 3 && x.label.includes(p)));
            if (!c) {
              const open = list.filter((x) => !(x.kind === 'hotspot' && x.id === 'bell'));
              const bell = list.find((x) => x.kind === 'hotspot' && x.id === 'bell');
              if (policy === 'silence') c = list.find((x) => x.kind === 'silence');
              if (!c && policy === 'random') {
                // Hubs can go round for ever: lean on the bell and on seats once a few things have been looked at.
                const pool = bell && picks % 5 === 4 ? [bell] : list;
                c = pool[Math.floor(random() * pool.length)];
              }
              if (!c) {
                // The first thing not yet taken; once everything on offer has been taken, the bell; else the least taken.
                const least = open.reduce<(typeof open)[number] | undefined>((a, x) => (a === undefined || (taken.get(key(x)) ?? 0) < (taken.get(key(a)) ?? 0) ? x : a), undefined);
                c = least && (taken.get(key(least)) ?? 0) === 0 ? least : (bell ?? least ?? list[0]);
              }
            }
            if (c && g.choose(c.index)) {
              picks++;
              taken.set(key(c), (taken.get(key(c)) ?? 0) + 1);
            }
          } else if (s.line || s.screen === 'playing') {
            g.advance();
          }
          await new Promise((r) => setTimeout(r, opts.stepMs ?? 25));
        }
      },
      lines: () => lines.slice(),
      savePoints: () => savePoints.slice(),
      unknown: () => ({
        cams: real.unknown.cams.slice(),
        acts: real.unknown.acts.slice(),
        looks: real.unknown.looks.slice(),
        shows: real.unknown.shows.slice(),
        hotspots: real.unknown.hotspots.slice(),
        sfx: audio.unknownSfx.slice(),
        sfxGuessed: audio.guessedSfx.slice(),
      }),
      audio: () => ({ ...sound.stats(), state: sound.state, params: sound.getParams(), volumes: sound.getVolumes(), heard: { ...heard, sfx: { ...heard.sfx }, captions: heard.captions.slice(), lines: heard.lines.map((l) => ({ ...l })) } }),
      people: () => [...real.stage.people.all()].filter((p) => p.root.parent !== null).map((p) => p.id),
      thumbnail,
    };
  };
  if (playing) void bootGame().catch((err: unknown) => {
    console.error(err);
    showNotice('The story could not be started. Please reload the page.');
  });

  const v = new Vector3();
  const hook: FerryHook = {
    phase: BUILD_PHASE,
    ready,
    get game() {
      return gameHook;
    },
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
