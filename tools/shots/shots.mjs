#!/usr/bin/env node
/**
 * Screenshot tool. Opens the game in headless Chrome, goes to each fixed
 * moment in moments.json, and saves a PNG at computer and phone sizes, plus a
 * stats.json with draw calls and triangles per moment.
 *
 *   npm run shots                         build, preview, save into shots/
 *   npm run shots -- --out review/phase1  keep a set for review
 *   npm run shots -- --url https://...    shoot a deployed site instead
 *   npm run shots -- --only 03-mist       one moment (comma separated list)
 *   npm run shots -- --sizes phone        one size (desktop, phone)
 *   npm run shots -- --no-build           reuse the existing dist/
 *   npm run shots -- --phone-dpr 3        full phone pixel density (bigger files)
 *
 * Chrome is found through CHROME_PATH, or in the usual places.
 * Headless Chrome cannot tell you the real frame rate. Test speed on devices.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');

function parseArgs(argv) {
  const args = { out: 'shots', url: null, build: true, only: null, sizes: ['desktop', 'phone'], phoneDpr: 2 };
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
    env: ferry.getEnv(),
  };
}

const isBlank = (p) => p.colours < 24 || p.lumaMax - p.lumaMin < 10;

async function openMoment(page, baseUrl, moment, errors) {
  const url = new URL(baseUrl);
  url.searchParams.set('shot', moment.scene);
  url.searchParams.set('t', String(moment.t ?? 12));
  errors.length = 0;
  await page.goto(url.href, { waitUntil: 'load', timeout: 30000 });
  await page.waitForFunction(() => window.__ferry && window.__ferry.isReady, { timeout: 20000 });
  if (moment.env) await page.evaluate((env) => void window.__ferry.setEnv(env), moment.env);
  return page.evaluate(probeInPage);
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
      const probe = await openMoment(page, baseUrl, moment, errors);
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
  let moments = JSON.parse(readFileSync(resolve(here, 'moments.json'), 'utf8'));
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
      await vite.build({ root, logLevel: 'warn' });
    } else if (!existsSync(resolve(root, 'dist/index.html'))) {
      throw new Error('dist/ is missing. Run without --no-build.');
    }
    server = await vite.preview({ root, logLevel: 'warn', preview: { port: 4319, host: '127.0.0.1' } });
    baseUrl = server.resolvedUrls.local[0];
  }
  console.log(`Shooting ${baseUrl}`);

  const chromePath = findChrome();
  const { browser, attempt, gpu } = await launchWorking(chromePath, baseUrl, moments[0]);
  console.log(`Chrome ${await browser.version()} | WebGL via ${attempt} | ${gpu}`);

  mkdirSync(outDir, { recursive: true });
  const report = {
    url: args.url ?? 'local build',
    chrome: await browser.version(),
    webgl: attempt,
    gpu,
    note: 'Draw calls and triangles come from renderer.info for one frame. Headless Chrome cannot measure real frame rate.',
    sizes: Object.fromEntries(args.sizes.map((s) => [s, viewports[s]])),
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

      for (const moment of moments) {
        const probe = await openMoment(page, baseUrl, moment, errors);
        const file = `${moment.name}.${size}.png`;
        await page.screenshot({ path: resolve(outDir, file), type: 'png' });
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
          colours: probe.colours,
        };
        console.log(
          `  ${file.padEnd(28)} ${String(probe.stats.drawCalls).padStart(3)} calls ${String(probe.stats.triangles).padStart(7)} tris  ${probe.stats.width}x${probe.stats.height}${blank ? '  BLANK' : ''}`,
        );
      }
      await page.close();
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
