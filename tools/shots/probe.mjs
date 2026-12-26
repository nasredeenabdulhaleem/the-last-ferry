#!/usr/bin/env node
/**
 * Open the built game in headless Chrome, run a snippet against
 * `window.__ferry`, print what it returns and anything the page logs.
 *
 *   node tools/shots/probe.mjs "shot=crossing&t=12" "return __ferry.crossing()"
 *   node tools/shots/probe.mjs "scene=start&auto=1" "__ferry.simulate(60); return __ferry.eventLog()"
 *
 * Uses the existing dist/ (run `npm run build` first). The snippet is the body
 * of an async function.
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const vite = await import('vite');
const server = await vite.preview({ root, logLevel: 'warn', preview: { port: 4333, host: '127.0.0.1' } });
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--headless=new', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-webgl', '--mute-audio'],
});
let failed = false;
try {
  const page = await browser.newPage();
  page.on('console', (m) => console.log(`[page ${m.type()}]`, m.text().slice(0, 400)));
  page.on('pageerror', (e) => {
    failed = true;
    console.log('[page error]', String(e));
  });
  await page.setViewport({ width: 960, height: 600 });
  await page.goto(`${server.resolvedUrls.local[0]}?${process.argv[2] ?? 'shot=start'}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__ferry && window.__ferry.isReady, { timeout: 30000 });
  const code = process.argv[3];
  if (code) {
    const result = await page.evaluate(new Function(`return (async () => {${code}})()`));
    console.log(JSON.stringify(result, null, 1));
  }
  if (process.argv[4]) await page.screenshot({ path: process.argv[4], type: 'png' });
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
