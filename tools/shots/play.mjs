#!/usr/bin/env node
/**
 * Plays the REAL game page headless (system Chrome, WebGL on) and checks it.
 *
 *   npm run play                       night 1 twice, the reload test, then nights 2..12 and the epilogue
 *   npm run play -- --nights 3         stop the long run after night 3
 *   npm run play -- --only night1      just the two night-1 runs and the reload test
 *   npm run play -- --speed 30 --no-build --url http://localhost:5173/
 *   npm run play -- --out review/phase3   where play-report.json goes (default shots/story)
 *
 * What is checked:
 *   - night 1 from New game to the night-2 title card, twice: talkative
 *     (first reply every time) and silent in Story mode (ride quality
 *     switched off, autopilot);
 *   - no console errors, no page errors, no failed or 4xx/5xx requests;
 *   - the story's sound cues reached the sound port, and none was unknown;
 *   - a save exists after every phase (the save's scene/time moves on);
 *   - a reload in the middle of the crossing, then Continue, comes back to
 *     the same line (or the save point just before it);
 *   - then nights 2, 3 ... in Story mode with random choices: which nights
 *     reach their end, and every cam / act / look / show / hotspot / sfx id
 *     the picture or the sound had no answer to, per night.
 *
 * Exit code 1 if a night-1 check fails. Later nights only report.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { launch, openGame, root, serve } from './lib.mjs';

const argv = process.argv.slice(2);
const val = (f, d) => (argv.includes(f) ? argv[argv.indexOf(f) + 1] : d);
const speed = Number(val('--speed', 20));
const lastNight = Number(val('--nights', 13));
const only = val('--only', null);
const outDir = resolve(root, val('--out', 'shots/story'));
const PHASES = ['jetty', 'boarding', 'crossing', 'fog', 'shore', 'dawn', 'lastbeat'];

const server = await serve({ url: val('--url', null), build: !argv.includes('--no-build'), port: 4325 });
const { browser, gl } = await launch(server.baseUrl);
console.log(`Playing at ${server.baseUrl} (WebGL via ${gl}), story ${speed}x`);

const failures = [];
const report = { url: server.baseUrl, speed, night1: {}, reload: null, nights: {}, failures };
const fail = (msg) => {
  failures.push(msg);
  console.log(`  FAIL ${msg}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const G = (page, fn, ...a) => page.evaluate(fn, ...a);
const state = (page) => G(page, () => window.__ferry.game.state());
const unknown = (page) => G(page, () => window.__ferry.game.unknown());
const saveMeta = (page) =>
  G(page, () => {
    const g = window.__ferry.game;
    g.saves.flush();
    const c = g.saves.getContinue();
    return c ? { id: c.id, night: c.night, scene: c.scene, updatedAt: c.updatedAt, playtimeMs: c.playtimeMs, thumb: c.thumbnail ? c.thumbnail.length : 0 } : null;
  });
const diff = (now, before) => Object.fromEntries(Object.entries(now).map(([k, v]) => [k, Array.isArray(v) ? v.filter((x) => !(before[k] ?? []).includes(x)) : v]));
const ENDED = ['nextcard', 'ending', 'credits'];

/** Watch the game from inside the page: phases entered, and whether a save was really written at each save point. */
const track = (page) =>
  G(page, () => {
    const g = window.__ferry.game;
    const t = (window.__track = { phases: [], saves: [] });
    g.game.events.on('phase', ({ phase }) => t.phases.push(`${g.game.night}:${phase}`));
    g.game.events.on('savePoint', ({ path }) => {
      const at = Date.now();
      // The autosave is written a moment later by itself; ask for it now and look at what is stored.
      setTimeout(() => {
        g.saves.flush();
        const c = g.saves.getContinue();
        t.saves.push({ night: g.game.night, path, scene: c ? c.scene : null, savedNight: c ? c.night : null, fresh: !!c && c.updatedAt >= at - 50 });
      }, 0);
    });
  });
const tracked = (page) => G(page, () => window.__track);

/** Play the open night to its next-night card. */
async function playNight(page, night, { pick, prefer = [], seed = 1 }) {
  const out = { night, completed: false, phases: [], saves: [], picks: 0, seconds: 0 };
  const t0 = Date.now();
  let mark = '';
  let markAt = Date.now();
  for (;;) {
    const r = await G(page, (o) => window.__ferry.game.runTo({ screen: 'nextcard' }, { ...o, timeoutMs: 2000 }), { pick, prefer, seed: seed + out.picks });
    out.picks += r.picks;
    const s = r.state;
    if (r.ok || ENDED.includes(s.screen)) break;
    if (s.screen !== 'playing') {
      out.endedOn = s.screen;
      break;
    }
    const now = `${s.phase}|${s.logLength}|${s.route}|${s.line ? s.line.text : ''}|${s.choices ? s.choices.kind : ''}`;
    if (now !== mark) {
      mark = now;
      markAt = Date.now();
    } else if (Date.now() - markAt > 90000) {
      out.stuckAt = { phase: s.phase, line: s.line, choices: s.choices, cam: s.cam, route: s.route, held: s.held };
      break;
    }
  }
  const s = await state(page);
  const t = await tracked(page);
  out.phases = t.phases.filter((p) => p.startsWith(`${night}:`)).map((p) => p.split(':')[1]);
  out.phases = out.phases.filter((p, i) => p !== out.phases[i - 1]);
  out.saves = t.saves.filter((x) => x.night === night);
  out.screen = s.screen;
  out.nextCard = s.nextCard;
  out.completed = ENDED.includes(s.screen);
  out.seconds = Math.round((Date.now() - t0) / 1000);
  return out;
}

async function fresh(params = {}) {
  const session = await openGame(browser, server.baseUrl, { params });
  await track(session.page);
  await G(session.page, (n) => window.__ferry.game.setSpeed(n), speed);
  return session;
}

try {
  // ---------------------------------------------------------------- night 1, twice
  const runs = [
    { name: 'talkative', pick: 'first', prefer: ['mark:girl', 'dawn:keep'], settings: { lineAdvance: 'tap' } },
    { name: 'silent-story-mode', pick: 'silence', prefer: [], settings: { lineAdvance: 'tap', storyMode: true } },
  ];
  for (const run of runs) {
    console.log(`\nNight 1, ${run.name}`);
    const session = await fresh();
    const { page, log } = session;
    await G(page, () => window.__ferry.game.newGame(0));
    const applied = await G(page, (s) => window.__ferry.game.game.applySettings(s), run.settings);
    const res = await playNight(page, 1, { pick: run.pick, prefer: run.prefer });
    const u = await unknown(page);
    const audio = await G(page, () => window.__ferry.game.audio());
    res.unknown = u;
    res.audio = { state: audio.state, heard: audio.heard };
    res.savePoints = await G(page, () => window.__ferry.game.savePoints());
    res.lines = await G(page, () => window.__ferry.game.lines().length);
    res.storyMode = applied.storyMode ?? null;
    res.errors = log.errors.slice();
    report.night1[run.name] = res;
    const sfxFired = Object.values(audio.heard.sfx).reduce((a, b) => a + b, 0);
    console.log(`  phases ${res.phases.join(' > ')} | ${res.picks} choices | ${res.lines} lines | ${sfxFired} sfx (${Object.keys(audio.heard.sfx).length} ids), ${audio.heard.speak} spoken, radio ${audio.heard.radio} | ${res.savePoints.length} save points | ${res.seconds}s`);
    if (!res.completed) fail(`${run.name}: night 1 did not reach the next-night card (${JSON.stringify(res.stuckAt ?? res.screen)})`);
    else if (!(res.nextCard && res.nextCard.nextNight === 2)) fail(`${run.name}: the card after night 1 is not night 2 (${JSON.stringify(res.nextCard)})`);
    else console.log(`  reached the card: next is night ${res.nextCard.nextNight}, "${res.nextCard.nextTitle}"`);
    for (const p of PHASES) {
      if (!res.phases.includes(p)) fail(`${run.name}: phase ${p} never came`);
      const saved = res.saves.find((x) => x.path === p || x.path.startsWith(`${p}.`));
      if (!saved) fail(`${run.name}: no save point at ${p}`);
      else if (!(saved.fresh && saved.savedNight === 1)) fail(`${run.name}: the save at ${p} was not written (${JSON.stringify(saved)})`);
    }
    if (log.errors.length) fail(`${run.name}: ${log.errors.length} console/request error(s): ${log.errors.slice(0, 4).join(' | ')}`);
    if (sfxFired === 0) fail(`${run.name}: no sound cue reached the sound port`);
    if (audio.heard.speak === 0) fail(`${run.name}: no spoken line reached the sound port`);
    if (u.sfx.length) fail(`${run.name}: unknown sfx ids ${u.sfx.join(', ')}`);
    for (const k of ['cams', 'acts', 'looks', 'shows', 'hotspots']) if (u[k].length) fail(`${run.name}: night 1 uses ${k} with no answer: ${u[k].join(', ')}`);
    await session.context.close();
  }

  // ---------------------------------------------------------------- reload in mid-crossing
  {
    console.log('\nReload in mid-crossing, then Continue');
    const session = await fresh();
    const { page, log } = session;
    await G(page, () => window.__ferry.game.newGame(0));
    await G(page, () => window.__ferry.game.game.applySettings({ lineAdvance: 'tap' }));
    const r = await G(page, () => window.__ferry.game.runTo({ phase: 'crossing', text: 'Listen to that' }, { pick: 'first' }));
    if (!r.ok) fail(`reload: could not reach the crossing line (${r.why})`);
    await G(page, () => window.__ferry.game.setSpeed(1));
    await sleep(2600);
    const before = await state(page);
    const linesBefore = await G(page, () => window.__ferry.game.lines().slice(-6));
    const meta = await saveMeta(page);
    await session.reload();
    const menu = await state(page);
    const cont = await G(page, () => {
      const c = window.__ferry.game.saves.getContinue();
      return c ? { night: c.night, scene: c.scene, thumb: c.thumbnail ? c.thumbnail.length : 0 } : null;
    });
    await G(page, () => window.__ferry.game.continue());
    await sleep(1500);
    // The save keeps the last save point: tap forward (no choices) until the same line shows again.
    let after = await state(page);
    let taps = 0;
    while (!(after.line && before.line && after.line.text === before.line.text) && taps < 12 && !after.choices) {
      await G(page, () => window.__ferry.game.advance());
      await sleep(350);
      after = await state(page);
      taps++;
    }
    const same = !!(after.line && before.line && after.line.text === before.line.text);
    report.reload = { before: { phase: before.phase, line: before.line?.text, route: before.route, seats: before.seats }, saved: meta, menuScreen: menu.screen, continueCard: cont, after: { phase: after.phase, line: after.line?.text, route: after.route, seats: after.seats }, tapsToSameLine: taps, same, linesBefore, errors: log.errors.slice() };
    console.log(`  before: "${before.line?.text}" (${before.phase}, route ${before.route})`);
    console.log(`  after : "${after.line?.text}" (${after.phase}, route ${after.route}) after ${taps} tap(s); thumbnail ${cont?.thumb ?? 0} chars`);
    if (menu.screen !== 'menu') fail(`reload: the page did not come back to the start screen (${menu.screen})`);
    if (!cont) fail('reload: no save to continue');
    if (!same) fail('reload: Continue did not come back to the same line');
    if (after.phase !== before.phase) fail(`reload: phase ${after.phase} after, ${before.phase} before`);
    if (JSON.stringify(after.seats) !== JSON.stringify(before.seats)) fail('reload: the seats changed');
    if (cont && cont.thumb > 27400) fail(`reload: the thumbnail is ${cont.thumb} chars (over 20 KB)`);
    if (log.errors.length) fail(`reload: ${log.errors.slice(0, 4).join(' | ')}`);
    await session.context.close();
  }

  // ---------------------------------------------------------------- the later nights
  if (only !== 'night1') {
    console.log('\nNights 1.. in Story mode, random choices');
    const session = await fresh();
    const { page, log } = session;
    await G(page, () => window.__ferry.game.newGame(0));
    await G(page, () => window.__ferry.game.game.applySettings({ lineAdvance: 'tap', storyMode: true }));
    let seenUnknown = { cams: [], acts: [], looks: [], shows: [], hotspots: [], sfx: [], sfxGuessed: [] };
    let errorsSeen = 0;
    for (let night = 1; night <= lastNight; night++) {
      const s = await state(page);
      if (s.screen !== 'playing' || s.night !== night) {
        report.nights[night] = { completed: false, why: `not started: screen ${s.screen}, night ${s.night}` };
        console.log(`  night ${night}: not started (${s.screen}, night ${s.night})`);
        break;
      }
      const res = await playNight(page, night, { pick: 'random', seed: 100 + night });
      const u = await unknown(page);
      res.unknown = diff(u, seenUnknown);
      seenUnknown = u;
      res.errors = log.errors.slice(errorsSeen);
      errorsSeen = log.errors.length;
      res.stats = await G(page, () => ({ ...window.__ferry.stats(), people: window.__ferry.game.people().length }));
      report.nights[night] = res;
      const list = Object.entries(res.unknown).filter(([, v]) => v.length).map(([k, v]) => `${k}: ${v.join(', ')}`).join(' | ');
      console.log(`  night ${String(night).padStart(2)}: ${res.completed ? 'completed' : 'STOPPED'} in ${res.seconds}s, ${res.picks} choices, phases ${res.phases.join('>')}${res.errors.length ? `, ${res.errors.length} error(s): ${res.errors.slice(0, 2).join(' | ')}` : ''}`);
      if (list) console.log(`            no answer yet for ${list}`);
      if (!res.completed) {
        console.log(`            stuck at ${JSON.stringify(res.stuckAt ?? res.screen)}`);
        break;
      }
      if (!res.nextCard || res.nextCard.nextNight === null || !res.nextCard.available) {
        console.log(`            the story ends here (${res.screen}, card ${JSON.stringify(res.nextCard)})`);
        break;
      }
      const went = await G(page, () => window.__ferry.game.game.beginNextNight());
      if (!went) {
        console.log('            the next night would not open');
        break;
      }
      await sleep(400);
    }
    await session.context.close();
  }
  // ---------------------------------------------------------------- the epilogue
  if (only !== 'night1' && lastNight >= 13 && !(report.nights[13] && report.nights[13].completed)) {
    // A random run seldom earns the epilogue: open it with the debug jump (the story values stay as they are).
    console.log('\nThe epilogue (opened with the debug jump)');
    const session = await fresh();
    const { page, log } = session;
    await G(page, () => window.__ferry.game.newGame(0));
    await G(page, () => window.__ferry.game.game.applySettings({ lineAdvance: 'tap', storyMode: true }));
    const went = await G(page, () => window.__ferry.game.jump(13));
    if (!went) console.log('  would not open');
    else {
      const res = await playNight(page, 13, { pick: 'random', seed: 113 });
      res.unknown = await unknown(page);
      res.errors = log.errors.slice();
      res.viaJump = true;
      report.nights[13] = res;
      const list = Object.entries(res.unknown).filter(([, v]) => v.length).map(([k, v]) => `${k}: ${v.join(', ')}`).join(' | ');
      console.log(`  epilogue: ${res.completed ? 'completed' : 'STOPPED'} in ${res.seconds}s, ${res.picks} choices, phases ${res.phases.join('>')}${res.errors.length ? `, ${res.errors.length} error(s): ${res.errors.slice(0, 2).join(' | ')}` : ''}`);
      if (list) console.log(`            no answer yet for ${list}`);
      if (!res.completed) console.log(`            stuck at ${JSON.stringify(res.stuckAt ?? res.screen)}`);
    }
    await session.context.close();
  }
} finally {
  await browser.close();
  await server.close();
}

mkdirSync(outDir, { recursive: true });
writeFileSync(resolve(outDir, 'play-report.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(`\nReport: ${resolve(outDir, 'play-report.json')}`);
if (failures.length) {
  console.error(`\n${failures.length} failure(s):\n  ${failures.join('\n  ')}`);
  process.exitCode = 1;
} else console.log('All night-1 checks passed.');
