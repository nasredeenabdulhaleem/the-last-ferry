#!/usr/bin/env node
/**
 * Pictures of story moments on the REAL game page (the 3D world with the UI
 * over it), at computer and phone sizes.
 *
 *   npm run shots:story                         every story moment into shots/story/
 *   npm run shots:story -- --out review/phase4  keep a set (slim: JPEG contact sheets and key frames;
 *                                               full PNGs in shots/_full/review/phase4/; --full, --key as in shots.mjs)
 *   npm run shots:story -- --port 4400 --dist /tmp/d --base /the-last-ferry/   own port, build folder, sub-path
 *   npm run shots:story -- --only s05,s06       some moments (prefix match)
 *   npm run shots:story -- --sizes phone
 *   npm run shots:story -- --no-build | --url http://localhost:5173/
 *
 * A story moment in moments.json is { name, story: [steps], settle?, note }.
 * Each moment starts on a fresh page with empty storage. Steps:
 *
 *   { "new": true }                       New game
 *   { "continue": true }                  Continue the latest save
 *   { "speed": 15 }                       run the story and the boat faster (1 = as played)
 *   { "settings": { "lineAdvance": "tap" } }
 *   { "runTo": { "text": "..." | "phase": "fog" | "choices": "marks" | "screen": "nextcard" },
 *     "opts": { "pick": "first" | "silence" | "random", "prefer": ["mark:girl"] } }
 *   { "choose": "seat:risi" | "silence" | "part of a label" }
 *   { "advance": 2 }                      taps
 *   { "wait": 800 }  { "waitFor": "js expression" }
 *   { "click": "css selector" }  { "key": "Tab" }  { "eval": "js" }
 *   { "jump": [3, "crossing"] }           debug jump to a night and knot
 *   { "reload": true }                    reload the page (storage is kept)
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { keptSet, launch, openGame, root, runStep, serve, serveArgs, slimSet } from './lib.mjs';

const argv = process.argv.slice(2);
const val = (f, d) => (argv.includes(f) ? argv[argv.indexOf(f) + 1] : d);
const outDir = resolve(root, val('--out', 'shots/story'));
const only = val('--only', null)?.split(',') ?? null;
const sizes = val('--sizes', 'desktop,phone').split(',');
const BUDGET = { desktop: { drawCalls: 120, triangles: 400000 }, phone: { drawCalls: 70, triangles: 150000 } };

const all = JSON.parse(readFileSync(resolve(root, 'tools/shots/moments.json'), 'utf8')).filter((m) => m.story);
const moments = only ? all.filter((m) => only.some((o) => m.name.startsWith(o))) : all;
if (moments.length === 0) throw new Error('No story moment matched.');

const kept = keptSet(outDir, argv);
const server = await serve(serveArgs(argv, 4323));
const { browser, gl } = await launch(server.baseUrl);
console.log(`Shooting ${moments.length} story moment(s) at ${server.baseUrl} (WebGL via ${gl})`);
mkdirSync(outDir, { recursive: true });
mkdirSync(kept.pngDir, { recursive: true });
const problems = [];
const stats = {};
try {
  for (const size of sizes) {
    for (const m of moments) {
      const session = await openGame(browser, server.baseUrl, { size, params: { ...(m.params ?? {}), ...(val('--q', null) ? { q: val('--q') } : {}) } });
      const file = `${m.name}.${size}.png`;
      try {
        for (const step of m.story) await runStep(session, step);
        await session.page.evaluate(() => window.__ferry.game.setSpeed(1));
        await new Promise((r) => setTimeout(r, m.settle ?? 1500));
        await session.page.screenshot({ path: resolve(kept.pngDir, file), type: 'png' });
        const s = await session.page.evaluate(() => ({ stats: window.__ferry.stats(), quality: window.__ferry.quality, state: window.__ferry.game.state(), people: window.__ferry.game.people() }));
        stats[m.name] ??= { note: m.note ?? '' };
        stats[m.name][size] = { drawCalls: s.stats.drawCalls, triangles: s.stats.triangles, quality: s.quality, people: s.people, night: s.state.night, phase: s.state.phase, cam: s.state.cam };
        const b = BUDGET[size];
        if (s.stats.drawCalls >= b.drawCalls || s.stats.triangles >= b.triangles) problems.push(`${file}: ${s.stats.drawCalls} calls / ${s.stats.triangles} tris is over the ${size} budget`);
        for (const e of session.log.errors) problems.push(`${file}: ${e}`);
        console.log(`  ${file.padEnd(34)} ${String(s.stats.drawCalls).padStart(3)} calls ${String(s.stats.triangles).padStart(7)} tris  ${s.state.phase} cam=${s.state.cam}`);
      } catch (err) {
        problems.push(`${file}: ${err.message}`);
        console.log(`  ${file.padEnd(34)} FAILED ${err.message}`);
        await session.page.screenshot({ path: resolve(kept.pngDir, file), type: 'png' }).catch(() => {});
      }
      await session.context.close();
    }
  }
  if (kept.slim) {
    const r = await slimSet(browser, kept.pngDir, outDir, { key: kept.key, log: console.log });
    console.log(`Kept set: ${r.files.length} JPEGs, ${(r.bytes / 1e6).toFixed(2)} MB; full PNGs in ${kept.pngDir}`);
  }
} finally {
  await browser.close();
  await server.close();
}
writeFileSync(resolve(outDir, 'story-stats.json'), `${JSON.stringify({ budgets: BUDGET, moments: stats }, null, 2)}\n`);
if (problems.length) {
  console.error(`\n${problems.length} problem(s):\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
