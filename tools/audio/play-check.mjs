#!/usr/bin/env node
/**
 * Plays nights of the REAL built page in headless Chrome and reports, from the
 * page's own hook (`window.__ferry.game.audio()`) and the network log, whether
 * the recorded voices play:
 *
 *   node tools/audio/play-check.mjs --nights 1,6 --port 4441 --dist /tmp/ferry-dist
 *   node tools/audio/play-check.mjs --nights 13 --no-build --dist /tmp/ferry-dist --speed 4
 *
 * For each night it checks and prints:
 *   - nothing of the sound (no .mp3, no running sound) before the first input,
 *     and the bytes of that first download;
 *   - every spoken line, by speaker: given a recording, started as one, or
 *     left to the murmur (and why: lost to spray, or no file);
 *   - the murmurs the engine really played against the lines that had no
 *     recording (so none sounded under a recorded line);
 *   - with the story at its real speed (the first --real seconds), that a
 *     timed line stays up at least as long as its recording;
 *   - recordings fetched ahead of their line or late, voice bytes of the night;
 *   - console errors, failed requests, HTTP errors.
 *
 * The story is in timed mode and Story mode (the boat keeps a smooth ride by
 * itself); choices are taken first-not-yet-taken, as tools/shots/play.mjs does.
 * Nobody hears anything here: it proves the files are fetched, decoded and
 * started on the voice bus, not what they sound like.
 * Writes play-check.json into --out (default: the dist folder's parent).
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname, basename } from 'node:path';
import { launch, openGame, serve, serveArgs } from '../shots/lib.mjs';

const argv = process.argv.slice(2);
const val = (f, d) => (argv.includes(f) ? argv[argv.indexOf(f) + 1] : d);
const nights = String(val('--nights', '1')).split(',').map(Number);
const speed = Number(val('--speed', 4));
const realSeconds = Number(val('--real', 75));
const maxMinutes = Number(val('--minutes', 25));
const args = serveArgs(argv, 4441);
const out = resolve(val('--out', args.dist ? dirname(resolve(args.dist)) : '.'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const server = await serve(args);
const { browser, gl } = await launch(server.baseUrl);
console.log(`play-check at ${server.baseUrl} (WebGL via ${gl}); story ${speed}x after ${realSeconds}s at 1x`);
const report = { url: server.baseUrl, speed, nights: {} };
let failed = false;
const fail = (msg) => { failed = true; console.log(`  FAIL ${msg}`); };

try {
  for (const night of nights) {
    console.log(`\nNight ${night === 13 ? 'epilogue' : night}`);
    const session = await openGame(browser, server.baseUrl, { params: { mem: 1 } });
    const { page, log } = session;
    // Every response, with its size, and whether it came before the first input.
    const net = [];
    let phase = 'before';
    page.on('response', async (r) => {
      const entry = { url: r.url(), status: r.status(), bytes: 0, phase };
      net.push(entry);
      try { entry.bytes = (await r.buffer()).length; } catch { /* a redirect or an aborted fetch */ }
    });
    // The first download was mostly over before the listener above: measure it by loading the page again.
    await session.reload();
    await sleep(4000);
    const idle = await page.evaluate(() => { const a = window.__ferry.game.audio(); return { state: a.state, voiceFetch: a.voiceFetch, samples: a.samples.bytes, spoken: a.spoken }; });
    const first = { requests: net.length, bytes: net.reduce((a, e) => a + e.bytes, 0), audio: net.filter((e) => /\.(mp3|ogg|m4a|wav)(\?|$)/.test(e.url)).map((e) => basename(e.url)) };
    console.log(`  before any input: ${first.requests} requests, ${(first.bytes / 1048576).toFixed(2)} MB, ${first.audio.length} sound files, sound state "${idle.state}", voice bytes ${idle.voiceFetch.bytes}`);
    const kinds = {};
    for (const e of net) { const k = /\/story\//.test(e.url) ? 'story' : (/\.([a-z0-9]+)(\?|$)/.exec(e.url)?.[1] ?? 'page'); kinds[k] = (kinds[k] ?? 0) + e.bytes; }
    first.byKind = kinds;
    console.log(`  first download by kind (bytes): ${Object.entries(kinds).map(([k, v]) => `${k} ${v}`).join(', ')}`);
    if (first.audio.length) fail(`sound files fetched before the first input: ${first.audio.slice(0, 5).join(', ')}`);
    if (idle.state === 'running') fail('sound was running before the first input');
    if (first.bytes > 8 * 1048576) fail(`first download is ${(first.bytes / 1048576).toFixed(2)} MB (limit 8)`);

    // Watch each spoken line: when it was shown, when it went, at what speed.
    await page.evaluate(() => {
      const g = window.__ferry.game.game;
      const w = (window.__voiceCheck = { shown: [], speed: 1, taken: {} });
      g.events.on('line', (p) => { if (p.line.kind === 'speech') w.shown.push({ who: p.line.speakerId, text: p.line.text, lost: p.line.lost, mode: p.mode, at: performance.now(), gone: 0, speed: w.speed }); });
      g.events.on('lineDone', () => { const last = w.shown[w.shown.length - 1]; if (last && !last.gone) last.gone = performance.now(); });
    });
    // The first input: a real click, then New game.
    phase = 'play';
    await page.mouse.click(8, 8);
    await page.evaluate(() => window.__ferry.game.newGame(0));
    await page.evaluate(() => window.__ferry.game.game.applySettings({ lineAdvance: 'timed', storyMode: true }));
    if (night !== 1) await page.evaluate((n) => window.__ferry.game.jump(n), night);
    const t0 = Date.now();
    let fast = false, mark = '', markAt = Date.now(), ended = null;
    for (;;) {
      if (!fast && Date.now() - t0 > realSeconds * 1000) {
        fast = true;
        await page.evaluate((n) => { window.__voiceCheck.speed = n; window.__ferry.game.setSpeed(n); }, speed);
      }
      const s = await page.evaluate(() => {
        const h = window.__ferry.game, g = h.game, w = window.__voiceCheck;
        const set = g.currentChoices;
        if (g.held && !g.paused && !set) { w.heldFor = (w.heldFor ?? 0) + 1; if (w.heldFor > 8) { h.ui.closeLedger(); w.heldFor = 0; } }
        if (set && !g.paused) {
          // The first thing not yet taken; once everything has been, the bell; else the least taken.
          const key = (x) => `${g.night}:${x.kind}:${x.id}:${x.label}`;
          const list = set.choices;
          const open = list.filter((x) => !(x.kind === 'hotspot' && x.id === 'bell'));
          const bell = list.find((x) => x.kind === 'hotspot' && x.id === 'bell');
          const least = open.reduce((a, x) => (a === undefined || (w.taken[key(x)] ?? 0) < (w.taken[key(a)] ?? 0) ? x : a), undefined);
          const c = least && (w.taken[key(least)] ?? 0) === 0 ? least : (bell ?? least ?? list[0]);
          if (c && g.choose(c.index)) w.taken[key(c)] = (w.taken[key(c)] ?? 0) + 1;
        }
        const st = h.state();
        return { screen: st.screen, night: st.night, phase: st.phase, log: st.logLength, line: st.line ? st.line.text : '', choices: st.choices ? st.choices.kind : '' };
      });
      if (['nextcard', 'ending', 'credits', 'menu'].includes(s.screen)) { ended = s.screen; break; }
      const now = `${s.phase}|${s.log}|${s.line}|${s.choices}`;
      if (now !== mark) { mark = now; markAt = Date.now(); }
      else if (Date.now() - markAt > 120000) { fail(`stuck in ${s.phase} at "${s.line}" (${s.choices})`); break; }
      if (Date.now() - t0 > maxMinutes * 60000) { fail(`not finished after ${maxMinutes} minutes (in ${s.phase})`); break; }
      await sleep(200);
    }
    await sleep(1500);
    const a = await page.evaluate(() => window.__ferry.game.audio());
    const shown = await page.evaluate(() => window.__voiceCheck.shown);
    const lines = a.heard.lines;
    const by = {};
    for (const l of lines) {
      const r = (by[l.who] ??= { lines: 0, recording: 0, murmur: 0, lost: 0, radio: 0 });
      r.lines++;
      if (l.lost) r.lost++;
      else if (l.source === 'recording') r.recording++;
      else r.murmur++;
      if (l.radio) r.radio++;
    }
    const noFile = lines.filter((l) => !l.lost && l.source !== 'recording');
    const lost = lines.filter((l) => l.lost).length;
    // Real speed: a timed line must stay up at least as long as its recording (less a little for timer grain).
    const real = [];
    if (shown.length !== lines.length) fail(`the page showed ${shown.length} spoken lines but the sound was given ${lines.length}`);
    for (let i = 0; i < shown.length && i < lines.length; i++) {
      const sh = shown[i], li = lines[i];
      if (sh.speed !== 1 || !sh.gone || sh.lost || li.source !== 'recording' || !(li.seconds > 0)) continue;
      real.push({ who: li.who, id: li.id, recording: li.seconds, shownFor: (sh.gone - sh.at) / 1000 });
    }
    const short = real.filter((r) => r.shownFor < r.recording - 0.05);
    const voiceNet = net.filter((e) => e.phase === 'play' && /\/h-[0-9a-f]{8}-[^/]*\.mp3/.test(e.url));
    const sfxNet = net.filter((e) => e.phase === 'play' && /\.(mp3|ogg|m4a|wav)(\?|$)/.test(e.url) && !voiceNet.includes(e));
    // Two direct questions to the page's own sound port, with a line that has just played as a recording:
    // said again as "lost to the spray" it must not start its recording; and a line with no file must fall back to the murmur.
    const probe = await page.evaluate(async () => {
      const h = window.__ferry.game, port = h.game.audio;
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const known = h.audio().heard.lines.filter((l) => l.source === 'recording' && !l.radio && l.seconds > 0).pop();
      if (!known) return null;
      const line = { speakerId: known.who, text: 'A line the spray takes.', lineId: known.id, radio: false, durationMs: 1300 };
      const a0 = h.audio();
      const again = port.speak({ ...line, lost: false });
      await wait(900);
      const a1 = h.audio();
      port.stopSpeech();
      const lost = port.speak({ ...line, lost: true });
      await wait(900);
      const a2 = h.audio();
      port.stopSpeech();
      const none = port.speak({ ...line, lineId: 'h-00000000', lost: false });
      await wait(900);
      const a3 = h.audio();
      port.stopSpeech();
      const d = (x, y) => ({ played: y.voiceFetch.played - x.voiceFetch.played, murmur: y.spoken.murmur - x.spoken.murmur, lost: y.spoken.lost - x.spoken.lost });
      return { line: `${known.who}/${known.id}`, again: { promised: !!again, ...d(a0, a1) }, lost: { promised: !!lost, ...d(a1, a2) }, noFile: { promised: !!none, ...d(a2, a3) } };
    });
    if (!probe) fail('no recorded passenger line to probe with');
    else {
      console.log(`  probe ${probe.line}: said again -> recordings started +${probe.again.played}, murmurs +${probe.again.murmur}; lost to spray -> recordings +${probe.lost.played}, murmur trace +${probe.lost.murmur}; no file -> recordings +${probe.noFile.played}, murmurs +${probe.noFile.murmur}`);
      if (!(probe.again.played === 1 && probe.again.murmur === 0)) fail('a recorded line said again did not play as a recording alone');
      if (!(probe.lost.played === 0 && probe.lost.murmur === 1 && !probe.lost.promised)) fail('a line lost to spray started its recording');
      if (!(probe.noFile.played === 0 && probe.noFile.murmur === 1)) fail('a line with no file did not fall back to the murmur');
    }
    const res = {
      probe, ended, seconds: Math.round((Date.now() - t0) / 1000), spokenLines: lines.length, bySpeaker: by,
      engine: { spoken: a.spoken, voiceFetch: a.voiceFetch, recordingsInBuild: a.recordings, state: a.state },
      linesWithoutRecording: noFile.map((l) => `${l.who}/${l.id}`), lostToSpray: lost,
      realSpeed: { lines: real.length, shorterThanRecording: short },
      network: { firstDownload: first, voiceFiles: voiceNet.length, voiceBytes: voiceNet.reduce((x, e) => x + e.bytes, 0), sfxFiles: sfxNet.length, sfxBytes: sfxNet.reduce((x, e) => x + e.bytes, 0), badStatus: net.filter((e) => e.status >= 400).map((e) => `${e.status} ${e.url}`) },
      errors: log.errors.slice(), warnings: log.warnings.filter((w) => /audio|record|voice/i.test(w)),
    };
    report.nights[night] = res;
    console.table(by);
    console.log(`  ended on "${ended}" after ${res.seconds}s; ${lines.length} spoken lines: ${lines.filter((l) => !l.lost && l.source === 'recording').length} given a recording, ${noFile.length} with no recording, ${lost} lost to spray`);
    console.log(`  engine: recordings started ${a.voiceFetch.played}; counted at start of line: recording ${a.spoken.recording}, murmur ${a.spoken.murmur}, silent ${a.spoken.silent}, radio ${a.spoken.radio}, lost ${a.spoken.lost}`);
    console.log(`  fetched ahead ${a.voiceFetch.ahead}, late ${a.voiceFetch.late}; voice files ${voiceNet.length}, ${(res.network.voiceBytes / 1048576).toFixed(2)} MB; other sound files ${sfxNet.length}, ${(res.network.sfxBytes / 1048576).toFixed(2)} MB`);
    console.log(`  at real speed: ${real.length} recorded lines, ${short.length} taken off before the recording ended`);
    // A murmur may sound only for a line with no recording or a line lost to spray.
    if (a.spoken.murmur > noFile.length + lost) fail(`${a.spoken.murmur} murmurs played but only ${noFile.length + lost} lines had no recording or were lost`);
    if (noFile.length) console.log(`  no recording: ${noFile.slice(0, 12).map((l) => `${l.who}/${l.id}`).join(', ')}`);
    if (short.length) fail(`timed lines shorter than their recording: ${JSON.stringify(short.slice(0, 5))}`);
    if (a.voiceFetch.played === 0) fail('no recording was started');
    if (!ended) fail('the night did not end');
    if (log.errors.length) fail(`${log.errors.length} errors: ${log.errors.slice(0, 5).join(' | ')}`);
    if (res.warnings.length) console.log(`  sound warnings: ${res.warnings.slice(0, 5).join(' | ')}`);
    await session.context.close();
  }
} finally {
  await browser.close();
  await server.close();
}
mkdirSync(out, { recursive: true });
writeFileSync(resolve(out, 'play-check.json'), JSON.stringify(report, null, 1));
console.log(`\n${failed ? 'FAILED' : 'ok'}: ${resolve(out, 'play-check.json')}`);
process.exit(failed ? 1 : 0);
