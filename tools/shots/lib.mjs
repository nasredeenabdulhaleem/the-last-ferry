/**
 * Shared by the story tools (story.mjs, play.mjs): finding Chrome, getting a
 * WebGL 2 picture out of it headless, serving the build, and driving the
 * game through `window.__ferry.game` (src/hook.ts).
 */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

export function findChrome() {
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

const GL_ATTEMPTS = [
  { name: 'angle-metal', args: ['--use-angle=metal'], platforms: ['darwin'] },
  { name: 'angle-default', args: ['--use-gl=angle'] },
  { name: 'swiftshader', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
];

export const VIEWPORTS = {
  desktop: { width: 1440, height: 900, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
  phone: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};
export const PHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

/**
 * Build (unless told not to) and serve the build, or use a given URL.
 * `port` and `dist` let two runs work side by side; `base` builds and serves
 * under a sub-path, as GitHub Pages does ("/the-last-ferry/").
 */
export async function serve({ url = null, build = true, port = 4321, dist = null, base = null } = {}) {
  if (url) return { baseUrl: url, close: async () => {} };
  if (base) process.env.BASE_PATH = base;
  const vite = await import('vite');
  const outDir = dist ? { build: { outDir: resolve(root, dist), emptyOutDir: true } } : {};
  if (build) {
    const { execFileSync } = await import('node:child_process');
    execFileSync(process.execPath, [resolve(root, 'src/story/build/compile-ink.mjs')], { stdio: 'ignore' });
    await vite.build({ root, logLevel: 'warn', ...outDir });
  } else if (!existsSync(resolve(root, dist ?? 'dist', 'index.html'))) throw new Error(`${dist ?? 'dist'}/ is missing. Run without --no-build.`);
  const server = await vite.preview({ root, logLevel: 'warn', ...outDir, preview: { port, host: '127.0.0.1' } });
  return { baseUrl: server.resolvedUrls.local[0], close: () => server.close() };
}

/** The options every tool shares: `--url`, `--no-build`, `--port`, `--dist`, `--base`. */
export function serveArgs(argv, port) {
  const val = (f, d) => (argv.includes(f) ? argv[argv.indexOf(f) + 1] : d);
  return { url: val('--url', null), build: !argv.includes('--no-build'), port: Number(val('--port', port)), dist: val('--dist', null), base: val('--base', null) };
}

/**
 * What kind of graphics back end drew the pictures, without the machine's
 * model: "ANGLE (Apple, ANGLE Metal Renderer: <chip>...)" becomes "Metal".
 */
export function gpuKind(renderer) {
  const s = String(renderer ?? '');
  if (/swiftshader/i.test(s)) return 'SwiftShader (software)';
  for (const kind of ['Metal', 'Vulkan', 'Direct3D', 'OpenGL']) if (new RegExp(kind, 'i').test(s)) return kind;
  return 'unknown';
}

/** Any headless Chrome will do for putting pictures together (no WebGL needed). */
export function launchPlain() {
  return puppeteer.launch({ executablePath: findChrome(), headless: true, args: ['--headless=new', '--hide-scrollbars', '--no-first-run', '--force-color-profile=srgb', '--allow-file-access-from-files', ...(process.env.CI ? ['--no-sandbox'] : [])] });
}

/** A browser whose WebGL really draws. */
export async function launch(baseUrl) {
  const failures = [];
  for (const attempt of GL_ATTEMPTS) {
    if (attempt.platforms && !attempt.platforms.includes(process.platform)) continue;
    let browser;
    try {
      browser = await puppeteer.launch({
        executablePath: findChrome(),
        headless: true,
        args: ['--headless=new', '--hide-scrollbars', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--ignore-gpu-blocklist', '--enable-webgl', '--no-first-run', '--force-color-profile=srgb', ...(process.env.CI ? ['--no-sandbox'] : []), ...attempt.args],
      });
      const page = await browser.newPage();
      await page.setViewport({ width: 640, height: 400 });
      const u = new URL(baseUrl);
      u.searchParams.set('shot', 'start');
      await page.goto(u.href, { waitUntil: 'load', timeout: 120000 });
      await page.waitForFunction(() => window.__ferry && window.__ferry.isReady, { timeout: 120000 });
      const ok = await page.evaluate(() => {
        window.__ferry.renderOnce();
        const c = document.createElement('canvas');
        c.width = c.height = 32;
        const g = c.getContext('2d');
        g.drawImage(document.getElementById('scene'), 0, 0, 32, 32);
        const d = g.getImageData(0, 0, 32, 32).data;
        const seen = new Set();
        for (let i = 0; i < d.length; i += 4) seen.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
        return seen.size > 24;
      });
      await page.close();
      if (!ok) throw new Error('blank canvas');
      return { browser, gl: attempt.name };
    } catch (err) {
      failures.push(`${attempt.name}: ${err.message}`);
      await browser?.close().catch(() => {});
    }
  }
  throw new Error(`No headless WebGL set-up produced a picture:\n  ${failures.join('\n  ')}`);
}

/**
 * A fresh page (its own storage) on the real game. `log` collects console
 * errors, failed requests and HTTP errors.
 */
export async function openGame(browser, baseUrl, { size = 'desktop', params = {}, context = null } = {}) {
  const ctx = context ?? (await browser.createBrowserContext());
  const page = await ctx.newPage();
  const log = { errors: [], warnings: [], requests: 0, bytes: 0 };
  page.on('pageerror', (e) => log.errors.push(`page error: ${e}`));
  page.on('console', (m) => {
    if (m.type() === 'error') log.errors.push(`console: ${m.text()}`);
    else if (m.type() === 'warn') log.warnings.push(m.text());
  });
  page.on('requestfailed', (r) => log.errors.push(`request failed: ${r.url()}`));
  page.on('response', (r) => {
    log.requests++;
    if (r.status() >= 400) log.errors.push(`HTTP ${r.status()}: ${r.url()}`);
  });
  if (size === 'phone') await page.setUserAgent(PHONE_UA);
  await page.setViewport(VIEWPORTS[size]);
  const u = new URL(baseUrl);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, String(v));
  const go = async () => {
    await page.goto(u.href, { waitUntil: 'load', timeout: 120000 });
    await page.waitForFunction(() => window.__ferry && window.__ferry.isReady && window.__ferry.game, { timeout: 120000 });
  };
  await go();
  return { page, context: ctx, log, reload: go, url: u.href };
}

/** One step of a story moment (see story.mjs for the vocabulary). */
export async function runStep(session, step) {
  const { page } = session;
  const g = (fn, ...args) => page.evaluate(fn, ...args);
  if (step.new) return g(() => window.__ferry.game.newGame(0));
  if (step.continue) return g(() => window.__ferry.game.continue());
  if (step.speed !== undefined) return g((n) => window.__ferry.game.setSpeed(n), step.speed);
  if (step.settings) return g((s) => void window.__ferry.game.game.applySettings(s), step.settings);
  if (step.runTo) {
    const r = await g((t, o) => window.__ferry.game.runTo(t, o), step.runTo, step.opts ?? {});
    if (!r.ok) throw new Error(`runTo ${JSON.stringify(step.runTo)} failed: ${r.why} at night ${r.state.night} ${r.state.phase}, line ${JSON.stringify(r.state.line)}`);
    return r;
  }
  if (step.choose !== undefined) {
    const ok = await g((c) => window.__ferry.game.choose(c), step.choose);
    if (!ok) throw new Error(`choose ${step.choose}: not on offer`);
    return ok;
  }
  if (step.advance !== undefined) {
    for (let i = 0; i < step.advance; i++) {
      await page.waitForFunction(() => window.__ferry.game.advance(), { timeout: 20000, polling: 50 });
      await new Promise((r) => setTimeout(r, 60));
    }
    return true;
  }
  if (step.wait !== undefined) return new Promise((r) => setTimeout(r, step.wait));
  if (step.waitFor) return page.waitForFunction(step.waitFor, { timeout: step.timeout ?? 30000, polling: 60 });
  if (step.click) {
    await page.waitForSelector(step.click, { timeout: 15000 });
    return page.evaluate((sel) => document.querySelector(sel).click(), step.click);
  }
  if (step.key) return page.keyboard.press(step.key);
  if (step.eval) return page.evaluate(step.eval);
  if (step.jump) return g((n, p) => window.__ferry.game.jump(n, p), step.jump[0], step.jump[1]);
  if (step.reload) return session.reload();
  throw new Error(`Unknown step ${JSON.stringify(step)}`);
}

// ------------------------------------------------------------------ slim sets
/**
 * Where a tool's pictures go. A folder inside the repository that git would
 * keep (anything but shots/ and dist/, for example review/phase4) gets the
 * slim form: the full PNGs are written to shots/_full/<folder>/ (not
 * committed) and the folder itself receives contact sheets and key frames.
 * `--full` keeps PNGs in the folder as before; `--slim` forces the slim form
 * anywhere.
 */
export function keptSet(outDir, argv = []) {
  const rel = relative(root, outDir);
  const inside = !rel.startsWith('..') && !isAbsolute(rel);
  const top = rel.split(sep)[0];
  const slim = argv.includes('--slim') || (inside && top !== 'shots' && top !== 'dist' && !argv.includes('--full'));
  const pngDir = slim ? resolve(root, 'shots/_full', inside ? rel : basename(outDir)) : outDir;
  const val = (f, d) => (argv.includes(f) ? argv[argv.indexOf(f) + 1] : d);
  return { slim, pngDir, key: val('--key', null)?.split(',') ?? null };
}

/**
 * A kept review set must be small: the repository is cloned by everybody.
 * `slimSet` turns a folder of PNG screenshots into
 *
 *   sheet.<group>[-n].jpg   contact sheets: every picture, small, with its name
 *   key/<name>.jpg          a handful of key frames at full size
 *
 * and makes them fit a size limit (3 MB by default) by lowering the JPEG
 * quality, then the size of the key frames. It uses headless Chrome to draw
 * (no image library needed). Groups are the size suffixes of the file names
 * (".desktop", ".phone"); files without one go to "other".
 */
export async function slimSet(browser, srcDir, outDir, { key = null, keyCount = 10, maxBytes = 3_000_000, perSheet = 48, log = () => {} } = {}) {
  const names = readdirSync(srcDir).filter((f) => f.toLowerCase().endsWith('.png') && !/^sheet\./.test(f)).sort();
  if (names.length === 0) return { files: [], bytes: 0, pictures: 0 };
  const groupOf = (f) => (/\.(desktop|phone)\.png$/i.exec(f)?.[1] ?? 'other').toLowerCase();
  const groups = {};
  for (const f of names) (groups[groupOf(f)] ??= []).push(f);

  // Key frames: the ones asked for (by part of the name), or some spread evenly over the computer-size pictures.
  let keys;
  if (key && key.length) keys = names.filter((f) => key.some((k) => f.includes(k)));
  else {
    const pool = groups.desktop ?? groups.other ?? names;
    const n = Math.min(keyCount, pool.length);
    keys = Array.from({ length: n }, (_, i) => pool[Math.floor(((i + 0.5) * pool.length) / n)]);
    if (groups.phone && groups.desktop) keys.push(groups.phone[Math.floor(groups.phone.length / 2)]);
  }
  keys = [...new Set(keys)];

  const work = mkdtempSync(join(tmpdir(), 'ferry-slim-'));
  const page = await browser.newPage();
  const src = (f) => pathToFileURL(resolve(srcDir, f)).href;
  // setContent pages are about:blank and may not read file: pictures; go through a real file instead.
  const show = async (html, width, height) => {
    const file = join(work, 'page.html');
    writeFileSync(file, `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:#0b0f10}</style>${html}`);
    await page.setViewport({ width, height, deviceScaleFactor: 1 });
    await page.goto(pathToFileURL(file).href, { waitUntil: 'load' });
    await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {}))));
  };

  const render = async (quality, keyScale) => {
    // Only this function's own files are replaced: notes and reports in the folder stay.
    rmSync(resolve(outDir, 'key'), { recursive: true, force: true });
    mkdirSync(resolve(outDir, 'key'), { recursive: true });
    for (const f of readdirSync(outDir)) if (/^sheet\..*\.jpg$/.test(f)) rmSync(resolve(outDir, f));
    const made = [];
    for (const [group, files] of Object.entries(groups)) {
      // The shape of the tiles comes from the first picture of the group.
      await show(`<img src="${src(files[0])}">`, 100, 100);
      const first = await page.evaluate(() => ({ w: document.images[0].naturalWidth, h: document.images[0].naturalHeight }));
      const tall = first.h > first.w;
      const cols = tall ? 8 : 4;
      const tileW = tall ? 236 : 476;
      const tileH = Math.round((tileW * first.h) / first.w);
      const pages = Math.ceil(files.length / perSheet);
      for (let p = 0; p < pages; p++) {
        const part = files.slice(p * perSheet, (p + 1) * perSheet);
        const rows = Math.ceil(part.length / cols);
        const tiles = part.map((f) => `<figure><img src="${src(f)}"><figcaption>${f.replace(/(\.(desktop|phone))?\.png$/i, '')}</figcaption></figure>`).join('');
        await show(
          `<style>body{display:grid;grid-template-columns:repeat(${cols},${tileW}px);gap:4px;padding:4px;font:11px ui-monospace,Menlo,monospace;color:#cfd8d6}figure{margin:0;position:relative;width:${tileW}px;height:${tileH}px;overflow:hidden}img{width:100%;height:100%;object-fit:cover;display:block}figcaption{position:absolute;left:4px;top:3px;text-shadow:0 0 3px #000,0 0 3px #000}</style>${tiles}`,
          cols * (tileW + 4) + 4,
          rows * (tileH + 4) + 4,
        );
        const name = `sheet.${group}${pages > 1 ? `-${p + 1}` : ''}.jpg`;
        await page.screenshot({ path: resolve(outDir, name), type: 'jpeg', quality });
        made.push(name);
      }
    }
    for (const f of keys) {
      await show(`<img src="${src(f)}">`, 100, 100);
      const d = await page.evaluate(() => ({ w: document.images[0].naturalWidth, h: document.images[0].naturalHeight }));
      const scale = Math.min(1, (1440 * keyScale) / Math.max(d.w, d.h));
      const w = Math.max(1, Math.round(d.w * scale));
      const h = Math.max(1, Math.round(d.h * scale));
      await show(`<img src="${src(f)}" style="width:${w}px;height:${h}px;display:block">`, w, h);
      const name = `key/${basename(f).replace(/\.png$/i, '.jpg')}`;
      await page.screenshot({ path: resolve(outDir, name), type: 'jpeg', quality });
      made.push(name);
    }
    return { files: made, bytes: made.reduce((n, f) => n + statSync(resolve(outDir, f)).size, 0) };
  };

  let result = null;
  try {
    for (const [quality, keyScale] of [[82, 1], [72, 1], [64, 0.8], [56, 0.67], [48, 0.5]]) {
      result = await render(quality, keyScale);
      log(`  ${basename(srcDir)}: ${names.length} pictures -> ${result.files.length} files, ${(result.bytes / 1e6).toFixed(2)} MB at quality ${quality}`);
      if (result.bytes <= maxBytes) break;
    }
  } finally {
    await page.close();
    rmSync(work, { recursive: true, force: true });
  }
  return { ...result, pictures: names.length, keys };
}
