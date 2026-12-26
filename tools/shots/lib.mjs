/**
 * Shared by the story tools (story.mjs, play.mjs): finding Chrome, getting a
 * WebGL 2 picture out of it headless, serving the build, and driving the
 * game through `window.__ferry.game` (src/hook.ts).
 */
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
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

/** Build (unless told not to) and serve dist/, or use a given URL. */
export async function serve({ url = null, build = true, port = 4321 } = {}) {
  if (url) return { baseUrl: url, close: async () => {} };
  const vite = await import('vite');
  if (build) {
    const { execFileSync } = await import('node:child_process');
    execFileSync(process.execPath, [resolve(root, 'src/story/build/compile-ink.mjs')], { stdio: 'ignore' });
    await vite.build({ root, logLevel: 'warn' });
  } else if (!existsSync(resolve(root, 'dist/index.html'))) throw new Error('dist/ is missing. Run without --no-build.');
  const server = await vite.preview({ root, logLevel: 'warn', preview: { port, host: '127.0.0.1' } });
  return { baseUrl: server.resolvedUrls.local[0], close: () => server.close() };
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
