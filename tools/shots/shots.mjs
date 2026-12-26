#!/usr/bin/env node
/**
 * Screenshot tool. Opens the game in headless Chrome, goes to each fixed
 * moment in moments.json, and saves a PNG at computer and phone sizes, plus a
 * stats.json with draw calls and triangles per moment.
 *
 *   npm run shots                         build, preview, save into shots/
 *   npm run shots -- --out review/phase4  keep a set for review: contact sheets and key frames as JPEG
 *                                         (under 3 MB); the full PNGs go to shots/_full/review/phase4/
 *   npm run shots -- --out review/phase4 --key 12-hero,06-fog-deep   which frames to keep at full size
 *   npm run shots -- --out some/dir --full   PNGs in a folder of the repository after all (heavy: do not commit)
 *   npm run shots -- --url https://...    shoot a deployed site instead
 *   npm run shots -- --only 03-mist       one moment (comma separated list)
 *   npm run shots -- --sizes phone        one size (desktop, phone)
 *   npm run shots -- --no-build           reuse the existing dist/
 *   npm run shots -- --phone-dpr 3        full phone pixel density (bigger files)
 *   npm run shots -- --q low              force a quality tier (low, medium, high)
 *   npm run shots -- --no-sheet           skip the contact sheets
 *   npm run shots -- --port 4320 --dist /tmp/d   own port and build folder (two runs side by side)
 *   npm run shots -- --moments my.json    another list of moments (path from the repo root)
 *
 * A moment is { name, scene, t, env?, town?, camera?, look?, canopy?, note? }:
 * a scene from src/world/scenes.ts, a fixed world time, then optional changes.
 * Besides the PNGs it writes stats.json (draw calls and triangles per moment,
 * with the worst case per size) and one contact sheet per size. Moments with
 * a `story` list belong to `npm run shots:story` and are skipped here.
 *
 * Chrome is found through CHROME_PATH, or in the usual places.
 * Headless Chrome cannot tell you the real frame rate. Test speed on devices.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { gpuKind, keptSet, slimSet } from './lib.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');

function parseArgs(argv) {
  const args = { out: 'shots', url: null, build: true, only: null, sizes: ['desktop', 'phone'], phoneDpr: 2, q: null, sheet: true, port: 4319, dist: null, moments: null, rest: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`Missing value after ${a}`);
      return v;
    };
    if (a === '--out') args.out = next();
    else if (a === '--url') args.url = next();
    else if (a === '--no-build') args.build = false;
    else if (a === '--only') args.only = next().split(',');
    else if (a === '--sizes') args.sizes = next().split(',');
    else if (a === '--phone-dpr') args.phoneDpr = Number(next());
    else if (a === '--q') args.q = next();
    else if (a === '--no-sheet') args.sheet = false;
    else if (a === '--port') args.port = Number(next());
    else if (a === '--dist') args.dist = next();
    else if (a === '--moments') args.moments = next();
    else if (a === '--full' || a === '--slim') args.rest.push(a);
    else if (a === '--key') args.rest.push(a, next());
    else if (a === '--help' || a === '-h') {
      console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0]);
      process.exit(0);
    } else throw new Error(`Unknown option ${a}`);
  }
  return args;
}

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ].filter(Boolean);
  const found = candidates.find((p) => existsSync(p));
  if (!found) throw new Error('Chrome not found. Set CHROME_PATH to the Chrome executable.');
  return found;
}

/** Ways to get a working WebGL 2 context in headless Chrome, best first. */
const GL_ATTEMPTS = [
  { name: 'angle-metal', args: ['--use-angle=metal'], platforms: ['darwin'] },
  { name: 'angle-default', args: ['--use-gl=angle'] },
  { name: 'swiftshader', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
];

const VIEWPORTS = (phoneDpr) => ({
  desktop: { width: 1440, height: 900, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
  phone: { width: 390, height: 844, deviceScaleFactor: phoneDpr, isMobile: true, hasTouch: true },
});

const PHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

/** Runs in the page: draw one frame and measure whether the canvas shows a picture. */
function probeInPage() {
  const ferry = window.__ferry;
  const stats = ferry.renderOnce();
  const src = document.getElementById('scene');
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(src, 0, 0, 64, 64);
  const d = g.getImageData(0, 0, 64, 64).data;
  const colours = new Set();
  let min = 255;
  let max = 0;
  for (let i = 0; i < d.length; i += 4) {
    colours.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
    const l = Math.round(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]);
    if (l < min) min = l;
    if (l > max) max = l;
  }
  const gl = src.getContext('webgl2');
  const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
  return {
    stats,
    colours: colours.size,
    lumaMin: min,
    lumaMax: max,
    gpu: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown',
    scene: ferry.scene,
    quality: ferry.quality,
    env: ferry.getEnv(),
  };
}

const isBlank = (p) => p.colours < 24 || p.lumaMax - p.lumaMin < 10;

async function openMoment(page, baseUrl, moment, errors, q) {
  const url = new URL(baseUrl);
  url.searchParams.set('shot', moment.scene);
  url.searchParams.set('t', String(moment.t ?? 12));
  if (q) url.searchParams.set('q', q);
  errors.length = 0;
  // A busy machine can take a long time over shader compiles: wait generously, and try again once or twice.
  for (let attempt = 1; ; attempt++) {
    try {
      await page.goto(url.href, { waitUntil: 'load', timeout: 120000 });
      await page.waitForFunction(() => window.__ferry && window.__ferry.isReady, { timeout: 120000 });
      break;
    } catch (err) {
      if (attempt >= 3) throw err;
      errors.length = 0;
    }
  }
  const { env, town, camera, look, canopy } = moment;
  await page.evaluate(
    async (patch) => {
      window.__ferry.apply(patch);
      await window.__ferry.whenIdle();
    },
    { env, town, camera, look, canopy },
  );
  return page.evaluate(probeInPage);
}

/** One picture of all the pictures of a size, so a whole round can be looked at in one go. */
async function contactSheet(browser, outDir, size, files, viewport) {
  const cols = size === 'phone' ? 8 : 4;
  const tileW = size === 'phone' ? 240 : 480;
  const tileH = Math.round((tileW * viewport.height) / viewport.width);
  const rows = Math.ceil(files.length / cols);
  const tiles = files
    .map(
      (f) =>
        `<figure><img src="data:image/png;base64,${readFileSync(resolve(outDir, f)).toString('base64')}"><figcaption>${f.replace(`.${size}.png`, '')}</figcaption></figure>`,
    )
    .join('');
  const html = `<style>body{margin:0;background:#0b0f10;display:grid;grid-template-columns:repeat(${cols},${tileW}px);gap:4px;padding:4px;font:11px ui-monospace,Menlo,monospace;color:#cfd8d6}figure{margin:0;position:relative}img{width:${tileW}px;height:${tileH}px;display:block}figcaption{position:absolute;left:4px;top:3px;text-shadow:0 0 3px #000,0 0 3px #000}</style>${tiles}`;
  const page = await browser.newPage();
  await page.setViewport({ width: cols * (tileW + 4) + 4, height: rows * (tileH + 4) + 4, deviceScaleFactor: 1 });
  await page.setContent(html, { waitUntil: 'load' });
  await page.screenshot({ path: resolve(outDir, `sheet.${size}.png`), type: 'png' });
  await page.close();
}

async function launchWorking(chromePath, baseUrl, moment) {
  const failures = [];
  for (const attempt of GL_ATTEMPTS) {
    if (attempt.platforms && !attempt.platforms.includes(process.platform)) continue;
    let browser;
    try {
      browser = await puppeteer.launch({
        executablePath: chromePath,
        headless: true,
        args: [
          '--headless=new',
          '--hide-scrollbars',
          '--mute-audio',
          '--ignore-gpu-blocklist',
          '--enable-webgl',
          '--no-first-run',
          '--force-color-profile=srgb',
          ...(process.env.CI ? ['--no-sandbox'] : []),
          ...attempt.args,
        ],
      });
      const page = await browser.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e)));
      await page.setViewport({ width: 640, height: 400 });
      const probe = await openMoment(page, baseUrl, moment, errors, null);
      await page.close();
      if (isBlank(probe)) throw new Error(`blank canvas (${probe.colours} colours, gpu ${probe.gpu})`);
      return { browser, attempt: attempt.name, gpu: probe.gpu };
    } catch (err) {
      failures.push(`${attempt.name}: ${err.message}`);
      await browser?.close().catch(() => {});
    }
  }
  throw new Error(`No headless WebGL set-up produced a picture:\n  ${failures.join('\n  ')}`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const outDir = resolve(root, args.out);
  const kept = keptSet(outDir, args.rest);
  // Story moments are shot on the real game page by story.mjs, not here as a bare scene.
  let moments = JSON.parse(readFileSync(args.moments ? resolve(root, args.moments) : resolve(here, 'moments.json'), 'utf8')).filter((m) => !m.story);
  if (args.only) {
    moments = moments.filter((m) => args.only.includes(m.name) || args.only.includes(m.scene));
    if (moments.length === 0) throw new Error(`--only matched no moment`);
  }
  const viewports = VIEWPORTS(args.phoneDpr);
  for (const s of args.sizes) if (!viewports[s]) throw new Error(`Unknown size ${s}`);

  let server = null;
  let baseUrl = args.url;
  if (!baseUrl) {
    const vite = await import('vite');
    if (args.build) {
      console.log('Building...');
      await vite.build({ root, logLevel: 'warn', ...(args.dist ? { build: { outDir: args.dist, emptyOutDir: true } } : {}) });
    } else if (!existsSync(resolve(root, args.dist ?? 'dist', 'index.html'))) {
      throw new Error('dist/ is missing. Run without --no-build.');
    }
    server = await vite.preview({ root, logLevel: 'warn', ...(args.dist ? { build: { outDir: args.dist } } : {}), preview: { port: args.port, host: '127.0.0.1' } });
    baseUrl = server.resolvedUrls.local[0];
  }
  console.log(`Shooting ${baseUrl}`);

  const chromePath = findChrome();
  const { browser, attempt, gpu } = await launchWorking(chromePath, baseUrl, moments[0]);
  console.log(`Chrome ${await browser.version()} | WebGL via ${attempt} | ${gpuKind(gpu)}`);

  mkdirSync(outDir, { recursive: true });
  mkdirSync(kept.pngDir, { recursive: true });
  const report = {
    url: args.url ?? 'local build',
    chrome: await browser.version(),
    webgl: attempt,
    gpu: gpuKind(gpu),
    note: 'Draw calls and triangles come from renderer.info for one frame. Headless Chrome cannot measure real frame rate.',
    sizes: Object.fromEntries(args.sizes.map((s) => [s, viewports[s]])),
    budgets: { desktop: { drawCalls: 120, triangles: 400000 }, phone: { drawCalls: 70, triangles: 150000 } },
    worst: {},
    moments: {},
  };
  const problems = [];

  try {
    for (const size of args.sizes) {
      const page = await browser.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(`page error: ${e}`));
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(`console: ${m.text()}`);
      });
      page.on('requestfailed', (r) => errors.push(`request failed: ${r.url()}`));
      page.on('response', (r) => {
        if (r.status() >= 400) errors.push(`HTTP ${r.status()}: ${r.url()}`);
      });
      if (size === 'phone') await page.setUserAgent(PHONE_UA);
      await page.setViewport(viewports[size]);

      const files = [];
      const worst = { drawCalls: 0, triangles: 0, drawCallsAt: '', trianglesAt: '', quality: '' };
      for (const moment of moments) {
        const probe = await openMoment(page, baseUrl, moment, errors, args.q);
        const file = `${moment.name}.${size}.png`;
        await page.screenshot({ path: resolve(kept.pngDir, file), type: 'png' });
        files.push(file);
        worst.quality = probe.quality;
        if (probe.stats.drawCalls > worst.drawCalls) Object.assign(worst, { drawCalls: probe.stats.drawCalls, drawCallsAt: moment.name });
        if (probe.stats.triangles > worst.triangles) Object.assign(worst, { triangles: probe.stats.triangles, trianglesAt: moment.name });
        const blank = isBlank(probe);
        if (blank) problems.push(`${file}: canvas looks blank (${probe.colours} colours)`);
        for (const e of errors) problems.push(`${file}: ${e}`);
        report.moments[moment.name] ??= { scene: moment.scene, t: moment.t ?? 12, note: moment.note ?? '' };
        report.moments[moment.name][size] = {
          file,
          drawCalls: probe.stats.drawCalls,
          triangles: probe.stats.triangles,
          geometries: probe.stats.geometries,
          textures: probe.stats.textures,
          programs: probe.stats.programs,
          buffer: `${probe.stats.width}x${probe.stats.height}`,
          quality: probe.quality,
          colours: probe.colours,
        };
        console.log(
          `  ${file.padEnd(28)} ${String(probe.stats.drawCalls).padStart(3)} calls ${String(probe.stats.triangles).padStart(7)} tris  ${probe.stats.width}x${probe.stats.height}${blank ? '  BLANK' : ''}`,
        );
      }
      await page.close();
      report.worst[size] = worst;
      const budget = report.budgets[size];
      console.log(`  ${size} worst: ${worst.drawCalls} calls (${worst.drawCallsAt}), ${worst.triangles} tris (${worst.trianglesAt}), tier ${worst.quality}`);
      if (worst.drawCalls >= budget.drawCalls) problems.push(`${size}: ${worst.drawCalls} draw calls at ${worst.drawCallsAt}, budget is under ${budget.drawCalls}`);
      if (worst.triangles >= budget.triangles) problems.push(`${size}: ${worst.triangles} triangles at ${worst.trianglesAt}, budget is under ${budget.triangles}`);
      if (args.sheet && !kept.slim) await contactSheet(browser, outDir, size, files, viewports[size]);
    }
    if (kept.slim) {
      const r = await slimSet(browser, kept.pngDir, outDir, { key: kept.key, log: console.log });
      console.log(`Kept set: ${r.files.length} JPEGs, ${(r.bytes / 1e6).toFixed(2)} MB in ${args.out}/; full PNGs in ${kept.pngDir}`);
    }
  } finally {
    await browser.close();
    await server?.close();
  }

  writeFileSync(resolve(outDir, 'stats.json'), `${JSON.stringify(report, null, 2)}\n`);
  console.log(`Saved ${Object.keys(report.moments).length * args.sizes.length} pictures and stats.json in ${args.out}/`);
  if (problems.length > 0) {
    console.error(`\n${problems.length} problem(s):\n  ${problems.join('\n  ')}`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err.message ?? err);
  process.exit(1);
});
