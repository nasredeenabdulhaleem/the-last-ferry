#!/usr/bin/env node
/**
 * Makes the link-preview picture and the icons from the game itself.
 *
 *   node tools/shots/og.mjs                    public/og.jpg (1200x630, under 300 KB) and the PNG icons
 *   node tools/shots/og.mjs --scene hero --t 12
 *   node tools/shots/og.mjs --out /tmp/og.jpg  somewhere else (the icons are then skipped)
 *   node tools/shots/og.mjs --icons-only
 *   node tools/shots/og.mjs --port 4400 --dist /tmp/d --no-build --url http://...
 *
 * The picture is a real frame of the crossing (`?shot=<scene>`: the boat, its
 * lantern, the water, the fog bank; no passenger and no line of the story),
 * with the title lettered over it by headless Chrome. It must never show
 * anything of the plot: the preview is seen by people who have not played.
 *
 * The icons (apple-touch-icon.png, icon-192.png, icon-512.png) are
 * public/favicon.svg, the lantern, drawn without rounded corners.
 */
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launch, root, serve, serveArgs } from './lib.mjs';

const argv = process.argv.slice(2);
if (argv.includes('--help') || argv.includes('-h')) {
  console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0]);
  process.exit(0);
}
const val = (f, d) => (argv.includes(f) ? argv[argv.indexOf(f) + 1] : d);
const scene = val('--scene', 'hero');
const t = Number(val('--t', 12));
const out = resolve(root, val('--out', 'public/og.jpg'));
const W = 1200;
const H = 630;
const MAX = 300_000;

const server = await serve(serveArgs(argv, 4327));
const { browser } = await launch(server.baseUrl);
const work = mkdtempSync(join(tmpdir(), 'ferry-og-'));
try {
  const page = await browser.newPage();
  if (!argv.includes('--icons-only')) {
    // The frame, at twice the size so the lettering and the edges come out clean.
    await page.setViewport({ width: W, height: H, deviceScaleFactor: 2 });
    const u = new URL(server.baseUrl);
    u.searchParams.set('shot', scene);
    u.searchParams.set('t', String(t));
    u.searchParams.set('q', 'high');
    await page.goto(u.href, { waitUntil: 'load', timeout: 120000 });
    await page.waitForFunction(() => window.__ferry && window.__ferry.isReady, { timeout: 120000 });
    await page.evaluate(async () => {
      await window.__ferry.whenIdle();
      window.__ferry.renderOnce();
    });
    const frame = join(work, 'frame.png');
    await page.screenshot({ path: frame, type: 'png' });

    // The title over it.
    const html = `<!doctype html><meta charset="utf-8"><style>
      html,body{margin:0;width:${W}px;height:${H}px;overflow:hidden;background:#06141a}
      .frame{position:absolute;inset:0;background:url("${pathToFileURL(frame).href}") center/cover}
      .shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(6,20,26,.62) 0%,rgba(6,20,26,.18) 34%,rgba(6,20,26,0) 55%)}
      h1{position:absolute;left:64px;top:44px;margin:0;font:400 76px/1 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;
         letter-spacing:.05em;color:#f3e6c4;text-shadow:0 2px 22px rgba(6,20,26,.85),0 0 60px rgba(255,182,92,.22)}
      i{position:absolute;left:68px;top:136px;width:92px;height:2px;background:#ffb65c;opacity:.85}
    </style><div class="frame"></div><div class="shade"></div><h1>The Last Ferry</h1><i></i>`;
    const file = join(work, 'og.html');
    writeFileSync(file, html);
    await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
    await page.goto(pathToFileURL(file).href, { waitUntil: 'load' });
    let size = 0;
    for (const quality of [88, 82, 76, 70, 62, 54]) {
      await page.screenshot({ path: out, type: 'jpeg', quality });
      size = statSync(out).size;
      if (size <= MAX) {
        console.log(`${out}: ${W}x${H}, ${(size / 1000).toFixed(0)} KB at quality ${quality} (scene ${scene}, t ${t})`);
        break;
      }
    }
    if (size > MAX) throw new Error(`og.jpg is ${size} bytes, over ${MAX}`);
  }

  if (!argv.includes('--out')) {
    const svg = readFileSync(resolve(root, 'public/favicon.svg'), 'utf8').replace('rx="6"', 'rx="0"');
    for (const [name, px] of [['apple-touch-icon.png', 180], ['icon-192.png', 192], ['icon-512.png', 512]]) {
      await page.setViewport({ width: px, height: px, deviceScaleFactor: 1 });
      await page.setContent(`<style>html,body{margin:0;background:#06141a}svg{display:block;width:${px}px;height:${px}px}</style>${svg}`, { waitUntil: 'load' });
      await page.screenshot({ path: resolve(root, 'public', name), type: 'png' });
      console.log(`public/${name}: ${px}x${px}, ${statSync(resolve(root, 'public', name)).size} bytes`);
    }
  }
  await page.close();
} finally {
  await browser.close();
  await server.close();
  rmSync(work, { recursive: true, force: true });
}
