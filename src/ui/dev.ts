/**
 * The UI dev page (ui-dev.html): the whole game with no 3D world. A MockWorld
 * stands in for the picture and a painted backdrop for the scene, so the
 * story, the flow and every screen can be worked on and screenshotted alone.
 *
 *   ui-dev.html                 saves in this browser, like the real game
 *   ?mem=1                      saves in memory only (a clean start every load)
 *   ?blocked=1                  as if the browser refused storage (shows the warning)
 *   ?speed=20                   everything 20 times faster
 *   ?describe=1                 stage directions shown in words
 *   ?rough=1                    a rough ride
 *   ?touch=1                    show the phone buttons
 *   ?debug=1                    the debug overlay with the game panels
 */
import { MockAudio, MockWorld, createGame } from '../game';
import { registerGameDebugPanels } from '../game/debugPanels';
import { MemoryBackend, SafeStorage, createSaveManager, defaultSettings } from '../save';
import { createBrowserNightLoader } from '../story';
import { createUI } from './index';

const params = new URLSearchParams(location.search);
const canvas = document.getElementById('backdrop') as HTMLCanvasElement;

const world = new MockWorld({
  actionMs: 2500,
  scheduler: { now: () => performance.now(), setTimeout: (fn, ms) => setTimeout(fn, ms / speed), clearTimeout: (h) => clearTimeout(h as number) },
  viewport: () => ({ width: innerWidth, height: innerHeight }),
});
const speed = Math.max(0.1, Number(params.get('speed') ?? 1) || 1);
if (params.get('rough') === '1') world.smoothness = 0.1;
const audio = new MockAudio();
const loader = createBrowserNightLoader();

async function main(): Promise<void> {
  const manifest = await loader.manifest();
  const storage = params.get('blocked') === '1' ? new SafeStorage(null, 'blocked') : params.get('mem') === '1' ? SafeStorage.over(new MemoryBackend()) : undefined;
  const saves = createSaveManager({
    ...(storage ? { storage } : {}),
    ...(manifest ? { story: { schema: manifest.schema, defaults: manifest.defaults } } : {}),
    settingsBase: defaultSettings({ reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches }),
  });
  const game = createGame({ world, audio, saves, loader, timeScale: 1 / speed, describe: params.get('describe') === '1' });
  const ui = createUI(document.body, game, { world, saves, audio });
  if (params.get('touch') === '1') {
    ui.root.dataset['touch'] = '1';
    ui.root.classList.add('lf-touch');
  }
  Object.assign(window, { __game: game, __ui: ui, __world: world, __audio: audio, __saves: saves });
  if (params.get('debug') === '1') {
    const debug = await import('../debug');
    registerGameDebugPanels(game, debug.registerDebugPanel);
    debug.openDebugOverlay();
  }
  paint(game.phase, false);
  game.events.on('phase', ({ phase }) => paint(phase, true));
  game.events.on('screen', ({ screen }) => paint(screen === 'playing' ? game.phase : 'jetty', screen === 'playing'));
  addEventListener('resize', () => paint(game.phase, game.screen === 'playing'));
}

/** A rough painting of the scene, so text can be judged over something like the real picture. */
function paint(phase: string, people: boolean): void {
  const dpr = Math.min(2, devicePixelRatio || 1);
  const w = (canvas.width = Math.round(innerWidth * dpr));
  const h = (canvas.height = Math.round(innerHeight * dpr));
  const c = canvas.getContext('2d');
  if (!c) return;
  const fog = phase === 'fog';
  const dawn = phase === 'lastbeat';
  const dark = phase === 'recap';
  const horizon = h * 0.52;
  const sky = c.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, dark ? '#010608' : fog ? '#3c4e50' : dawn ? '#1b3a48' : '#04161c');
  sky.addColorStop(1, dark ? '#020a0d' : fog ? '#5d7071' : dawn ? '#6d7f86' : '#14444d');
  c.fillStyle = sky;
  c.fillRect(0, 0, w, horizon);
  const water = c.createLinearGradient(0, horizon, 0, h);
  water.addColorStop(0, dark ? '#020a0d' : fog ? '#4f6263' : '#0e3c42');
  water.addColorStop(1, dark ? '#010608' : fog ? '#27373a' : '#03141a');
  c.fillStyle = water;
  c.fillRect(0, horizon, w, h - horizon);
  if (dark) return;
  if (!fog) {
    // The far town lights.
    let seed = 11;
    const r = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 46; i++) {
      const x = r() * w;
      const y = horizon - r() * h * 0.05;
      c.fillStyle = `rgba(255,182,92,${0.35 + r() * 0.5})`;
      c.fillRect(x, y, 2 * dpr, 2 * dpr);
      c.fillStyle = 'rgba(255,182,92,0.12)';
      c.fillRect(x, horizon + 2, 2 * dpr, h * (0.03 + r() * 0.05));
    }
  }
  const onJetty = phase === 'jetty' || phase === 'boarding' || phase === 'dawn' || phase === 'lastbeat' || phase === 'shore';
  if (onJetty) {
    c.fillStyle = '#061318';
    c.fillRect(0, h * 0.58, w, h * 0.05);
    for (let i = 0; i < 9; i++) c.fillRect((i + 0.3) * (w / 9), h * 0.6, w * 0.012, h * 0.2);
    const glow = c.createRadialGradient(w * 0.5, h * 0.3, 0, w * 0.5, h * 0.3, h * 0.55);
    glow.addColorStop(0, 'rgba(255,182,92,0.5)');
    glow.addColorStop(0.3, 'rgba(255,182,92,0.14)');
    glow.addColorStop(1, 'rgba(255,182,92,0)');
    c.fillStyle = glow;
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#0a1c22';
    c.fillRect(w * 0.497, h * 0.3, w * 0.006, h * 0.29);
    if (people && phase === 'jetty') {
      for (const id of ['dauda', 'risi', 'girl']) {
        const p = world.hotspotScreenPosition(id);
        if (!p) continue;
        const x = p.x * dpr;
        const size = (id === 'girl' ? 0.1 : 0.15) * h;
        c.fillStyle = '#030d11';
        c.beginPath();
        c.ellipse(x, h * 0.585 - size * 0.42, size * 0.17, size * 0.42, 0, 0, Math.PI * 2);
        c.fill();
        c.beginPath();
        c.arc(x, h * 0.585 - size * 0.95, size * 0.13, 0, Math.PI * 2);
        c.fill();
      }
    }
  } else {
    // From the helm: the bow and the lantern.
    c.fillStyle = '#04100f';
    c.beginPath();
    c.moveTo(w * 0.28, h);
    c.lineTo(w * 0.42, h * 0.7);
    c.lineTo(w * 0.58, h * 0.7);
    c.lineTo(w * 0.72, h);
    c.closePath();
    c.fill();
    const glow = c.createRadialGradient(w * 0.5, h * 0.62, 0, w * 0.5, h * 0.62, h * 0.4);
    glow.addColorStop(0, `rgba(255,182,92,${fog ? 0.75 : 0.55})`);
    glow.addColorStop(0.3, `rgba(255,182,92,${fog ? 0.3 : 0.14})`);
    glow.addColorStop(1, 'rgba(255,182,92,0)');
    c.fillStyle = glow;
    c.fillRect(0, 0, w, h);
  }
}

void main();
