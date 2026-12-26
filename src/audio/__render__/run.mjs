#!/usr/bin/env node
/**
 * The render check: measures the game's sounds without playing them.
 *
 *   node src/audio/__render__/run.mjs               print the table, check the numbers
 *   node src/audio/__render__/run.mjs --json        print the raw numbers as JSON
 *   node src/audio/__render__/run.mjs --wav <dir>   also save every sound as a WAV file to listen to
 *
 * It serves the repository with Vite, opens harness.html in the Chrome already
 * on this machine (CHROME_PATH to override), lets it render every key sound
 * through an OfflineAudioContext, and reads back level, length and brightness.
 * It exits with an error if a sound is silent, clips, contains bad numbers, or
 * has lost its character (the bell must ring for seconds on uneven partials,
 * the whistle must be bright, the engine must be low...).
 *
 * This is arithmetic, not listening. Whether it sounds right is for ears.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const args = process.argv.slice(2);
const asJson = args.includes('--json');
const wavDir = args.includes('--wav') ? resolve(args[args.indexOf('--wav') + 1] ?? 'audio-renders') : null;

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

const server = await createServer({ root, logLevel: 'error', server: { port: 0, host: '127.0.0.1' } });
await server.listen();
const address = server.httpServer.address();
const base = `http://127.0.0.1:${address.port}/`;
const browser = await puppeteer.launch({
  executablePath: findChrome(),
  headless: true,
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
});

// Every `# sfx:<id>` the story uses so far, to check each one has a sound.
const storyDir = resolve(root, 'story');
const storySfxIds = existsSync(storyDir)
  ? [...new Set(readdirSync(storyDir).filter((f) => f.endsWith('.ink')).flatMap((f) => [...readFileSync(resolve(storyDir, f), 'utf8').matchAll(/#\s*sfx:([a-z0-9_]+)/g)].map((m) => m[1])))].sort()
  : [];

let rows;
let live;
/** The same renders with the sound files of assets/audio/sfx/ in place of the synthesized sounds (null if there are no files). */
let sampled = null;
let sampleFiles = 0;
let sampleProblems = [];
const pageErrors = [];
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warn') pageErrors.push(m.text());
  });
  await page.goto(`${base}src/audio/__render__/harness.html?render=1${wavDir ? '&wav=1' : ''}`);
  await page.waitForFunction('window.__renderResults || window.__renderError', { timeout: 900000 });
  const error = await page.evaluate('window.__renderError');
  if (error) throw new Error(`render failed in the page: ${error}`);
  rows = await page.evaluate('window.__renderResults');
  {
    const samplePage = await browser.newPage();
    samplePage.on('pageerror', (e) => pageErrors.push(`with files: ${e}`));
    samplePage.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warn') pageErrors.push(`with files: ${m.text()}`);
    });
    await samplePage.goto(`${base}src/audio/__render__/harness.html?render=1&samples=1`);
    await samplePage.waitForFunction('window.__renderResults || window.__renderError', { timeout: 900000 });
    const sampleError = await samplePage.evaluate('window.__renderError');
    if (sampleError) throw new Error(`render with sound files failed in the page: ${sampleError}`);
    sampleFiles = await samplePage.evaluate('window.__sampleFiles');
    sampleProblems = await samplePage.evaluate('window.__sampleProblems');
    if (sampleFiles > 0) sampled = await samplePage.evaluate('window.__renderResults');
    await samplePage.close();
  }
  const livePage = await browser.newPage();
  livePage.on('pageerror', (e) => pageErrors.push(`live: ${e}`));
  livePage.on('console', (m) => {
    if (m.type() === 'error' || (m.type() === 'warn' && !m.text().includes('no sound yet'))) pageErrors.push(`live: ${m.text()}`);
  });
  await livePage.goto(`${base}src/audio/__render__/harness.html?live=1&sfx=${storySfxIds.join(',')}`);
  await livePage.waitForFunction('window.__liveResult || window.__renderError', { timeout: 60000 });
  const liveError = await livePage.evaluate('window.__renderError');
  if (liveError) throw new Error(`live check failed in the page: ${liveError}`);
  live = await livePage.evaluate('window.__liveResult');
  if (wavDir) {
    mkdirSync(wavDir, { recursive: true });
    for (const row of rows) {
      const b64 = await page.evaluate((name) => window.__renderWav(name), row.name);
      if (!b64) continue;
      const file = row.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70);
      writeFileSync(resolve(wavDir, `${file}.wav`), Buffer.from(b64, 'base64'));
    }
  }
} finally {
  await browser.close();
  await server.close();
}

// ---------------------------------------------------------------- checks

const problems = [];
const by = (name) => {
  const row = rows.find((r) => r.name.startsWith(name));
  if (!row) problems.push(`missing render "${name}"`);
  return row;
};
const check = (ok, message) => {
  if (!ok) problems.push(message);
};

for (const row of rows) {
  check(!row.bad, `${row.name}: contains NaN or infinite samples`);
  check(row.peak < 1, `${row.name}: clips (peak ${row.peak.toFixed(3)})`);
  if (!row.name.startsWith('radio: dead')) {
    check(row.rms > 2e-4, `${row.name}: silent (rms ${row.rms.toExponential(2)})`);
  }
}

const bell = by('cue bell');
if (bell?.extra) {
  const ratios = String(bell.extra.ratios).split(' ').map(Number);
  const inharmonic = ratios.filter((r) => Math.abs(r - Math.round(r)) > 0.04 && Math.abs(r * 2 - Math.round(r * 2)) > 0.04);
  check(ratios.length >= 5, `bell: only ${ratios.length} partials found`);
  check(inharmonic.length >= 2, `bell: partials look harmonic (${bell.extra.ratios})`);
  check(bell.extra['rms@2s'] < bell.extra['rms@0.1s'] * 0.6, 'bell: does not decay');
  check(bell.extra['rms@4s'] > 1e-4, 'bell: gone before 4 s');
  check(bell.active > 4, `bell: rings for only ${bell.active.toFixed(1)} s`);
}
const idle = by('engine idle');
const full = by('engine full ahead');
if (idle && full) {
  check(idle.centroidHz < 500, `engine idle: not low (centroid ${idle.centroidHz.toFixed(0)} Hz)`);
  check(full.centroidHz > idle.centroidHz, 'engine: no brighter at full ahead than at idle');
  check(full.rms > idle.rms, 'engine: no louder at full ahead than at idle');
}
const whistle = by('motif nengi (whistle)');
const girl = by('motif girl');
if (whistle && girl) {
  check(whistle.centroidHz > 1000, `tin whistle: not bright (centroid ${whistle.centroidHz.toFixed(0)} Hz)`);
  check(girl.centroidHz < whistle.centroidHz * 0.8, "the Girl's phrase is as bright as Nengi's whistle");
}
const farWhistle = by('motif nengi, far');
if (whistle && farWhistle) check(farWhistle.rms < whistle.rms * 0.5, 'far whistle is not clearly quieter than the near one');
const drizzle = by('rain drizzle');
const storm = by('rain storm');
if (drizzle && storm) check(storm.rms > drizzle.rms * 1.5, 'storm rain is not clearly louder than drizzle');
const still = by('water, still boat');
const fast = by('water, full speed');
if (still && fast) check(fast.rms > still.rms * 1.3, 'water is not louder at speed in a swell');
const genNear = by('generators, at the old jetty');
const genFar = by('generators, mid-lagoon');
if (genNear && genFar) check(genFar.rms < genNear.rms * 0.5, 'generators do not fade with distance');
const s1 = by('score only, night 1 ');
const s6 = by('score only, night 6');
const s12 = by('score only, night 12');
if (s1 && s6 && s12) check(s1.rms < s6.rms && s6.rms < s12.rms, 'the score does not grow from night 1 to 6 to 12');
const clear = by('at the old jetty, night 1');
const fog = by('same place and sounds, fog depth 1');
if (clear && fog) {
  check(fog.centroidHz < clear.centroidHz * 0.7, `fog does not dull the sound (${clear.centroidHz.toFixed(0)} -> ${fog.centroidHz.toFixed(0)} Hz)`);
  check(fog.width < clear.width * 0.6, `fog does not narrow the stereo picture (${clear.width.toFixed(2)} -> ${fog.width.toFixed(2)})`);
  check(fog.high < clear.high, 'fog does not drain the high frequencies');
}
const dead = by('radio: dead');
const radio = by('radio: bed');
if (dead && radio) {
  check(dead.rms < radio.rms * 0.05, `a dead radio is still audible (rms ${dead.rms.toExponential(2)})`);
  check(radio.low < 0.2, 'radio has too much bass to sound like a small speaker');
}
// With the sound files in place of the synthesized sounds: nothing may be silent or clip, and the mix must still
// answer to the game the same way. (What a file sounds like is for ears.)
if (sampled) {
  const sby = (name) => sampled.find((r) => r.name.startsWith(name));
  for (const row of sampled) {
    check(!row.bad, `with files, ${row.name}: contains NaN or infinite samples`);
    check(row.peak < 1, `with files, ${row.name}: clips (peak ${row.peak.toFixed(3)})`);
    if (!row.name.startsWith('radio: dead')) check(row.rms > 2e-4, `with files, ${row.name}: silent (rms ${row.rms.toExponential(2)})`);
  }
  const rel = (a, b, k, what) => {
    const x = sby(a);
    const y = sby(b);
    if (x && y) check(y.rms > x.rms * k, `with files: ${what} (${x.rms.toFixed(4)} -> ${y.rms.toFixed(4)})`);
  };
  rel('engine idle', 'engine full ahead', 1, 'engine no louder at full ahead than at idle');
  rel('rain drizzle', 'rain storm', 1.5, 'storm rain is not clearly louder than drizzle');
  rel('water, still boat', 'water, full speed', 1.3, 'water is not louder at speed in a swell');
  rel('generators, mid-lagoon', 'generators, at the old jetty', 2, 'generators do not fade with distance');
  const sClear = sby('at the old jetty, night 1');
  const sFog = sby('same place and sounds, fog depth 1');
  if (sClear && sFog) {
    check(sFog.centroidHz < sClear.centroidHz * 0.7, `with files: fog does not dull the sound (${sClear.centroidHz.toFixed(0)} -> ${sFog.centroidHz.toFixed(0)} Hz)`);
    check(sFog.width < sClear.width * 0.6, `with files: fog does not narrow the stereo picture (${sClear.width.toFixed(2)} -> ${sFog.width.toFixed(2)})`);
  }
  // A file should sit near the level of the sound it replaces (within 12 dB), or the mix has moved.
  for (const row of sampled) {
    const before = rows.find((r) => r.name === row.name);
    if (!before || before.rms < 2e-4 || !/^(cue |engine|water|rain|frogs|generators)/.test(row.name)) continue;
    const db = 20 * Math.log10(row.rms / before.rms);
    if (Math.abs(db) > 12) problems.push(`with files, ${row.name}: ${db > 0 ? '+' : ''}${db.toFixed(1)} dB against the synthesized sound`);
  }
}
for (const p of sampleProblems) problems.push(`sound file ignored: ${p}`);

// The live engine.
check(live.stateBefore === 'locked', `live: state before the first touch was ${live.stateBefore}`);
check(live.earlyDuration > 0.5, 'live: speak() before unlock returned no duration');
check(live.unlocked === true, 'live: unlock() did not start sound');
check(live.states.join(' ') === 'running suspended running disposed', `live: states were "${live.states.join(' ')}"`);
check(live.lineSource === 'murmur', `live: a line with no recording played as "${live.lineSource}"`);
check(live.lineId === 'n01-risi-fish', `live: line id from tag was "${live.lineId}"`);
check(live.voicesMid > 0, 'live: no voices sounding mid-run');
check(live.voicesMid <= 24, `live: ${live.voicesMid} voices at once`);
check(['engine', 'water', 'rain'].every((l) => live.layersMid.includes(l)), `live: layers were ${live.layersMid}`);
check(live.signalInFog === 'dead', `live: radio signal in the fog was ${live.signalInFog}`);
check(live.pausedState === 'suspended' && live.resumedState === 'running', `live: pause/resume gave ${live.pausedState}/${live.resumedState}`);
check(live.finalState === 'disposed', 'live: dispose did not finish');
for (const text of ['[bell]', '[radio clicks on]', '[radio breaking up]', '[radio dies]', '[radio crackles back]', '[rain begins]', '[a tin whistle tune]', '[sound goes close and quiet]']) {
  check(live.captions.includes(text), `live: caption ${text} never arrived`);
}
check(live.unmappedSfx.length === 0, `story sfx ids with no sound: ${live.unmappedSfx.join(', ')}`);
const guessedNote = live.guessedSfx.length ? `stand-ins (no sound of their own yet): ${live.guessedSfx.join(', ')}` : 'every one has a sound of its own';
for (const e of pageErrors) problems.push(`page: ${e}`);

// ---------------------------------------------------------------- output

if (asJson) {
  console.log(JSON.stringify({ rows, sampled, sampleFiles, live, problems }, null, 2));
} else {
  const pad = (s, n) => String(s).padEnd(n);
  const num = (v, n, d) => v.toFixed(d).padStart(n);
  let group = '';
  console.log(`${pad('sound', 74)} ${'sec'.padStart(5)} ${'active'.padStart(6)} ${'peak'.padStart(6)} ${'rms'.padStart(7)} ${'centroid'.padStart(8)} ${'width'.padStart(5)} ${'<300Hz'.padStart(6)} ${'>2kHz'.padStart(6)}`);
  for (const r of rows) {
    if (r.group !== group) {
      group = r.group;
      console.log(`-- ${group}`);
    }
    console.log(
      `${pad(r.name.slice(0, 74), 74)} ${num(r.seconds, 5, 1)} ${num(r.active, 6, 2)} ${num(r.peak, 6, 3)} ${num(r.rms, 7, 4)} ${num(r.centroidHz, 8, 0)} ${num(r.width, 5, 2)} ${num(r.low, 6, 2)} ${num(r.high, 6, 2)}`,
    );
    if (r.extra) for (const [k, v] of Object.entries(r.extra)) console.log(`     ${k}: ${typeof v === 'number' ? v.toFixed(4) : v}`);
  }
  if (sampled) {
    console.log(`\n-- with the ${sampleFiles} sound files of assets/audio/sfx/ (only the sounds a file changes)`);
    console.log(`${pad('sound', 74)} ${'rms'.padStart(7)} ${'was'.padStart(7)} ${'dB'.padStart(6)} ${'centroid'.padStart(8)} ${'was'.padStart(6)} ${'width'.padStart(5)}`);
    for (const r of sampled) {
      const b = rows.find((x) => x.name === r.name);
      if (!b || (Math.abs(b.rms - r.rms) < 1e-6 && Math.abs(b.centroidHz - r.centroidHz) < 1)) continue;
      console.log(`${pad(r.name.slice(0, 74), 74)} ${num(r.rms, 7, 4)} ${num(b.rms, 7, 4)} ${num(20 * Math.log10(r.rms / Math.max(1e-9, b.rms)), 6, 1)} ${num(r.centroidHz, 8, 0)} ${num(b.centroidHz, 6, 0)} ${num(r.width, 5, 2)}`);
    }
  } else {
    console.log('\n-- no sound files in assets/audio/sfx/: everything is synthesized');
  }
  console.log('\n-- live engine (real AudioContext in headless Chrome)');
  console.log(`     states: locked -> ${live.states.join(' -> ')}`);
  console.log(`     mid-run: ${live.voicesMid} one-shot voices, ${live.nodesMid} audio nodes, layers: ${live.layersMid.join(', ')}; later ${live.nodesLate} nodes`);
  console.log(`     captions: ${live.captions.join(' ')}`);
  console.log(`     story sfx ids checked: ${storySfxIds.length}; ${guessedNote}`);
  if (wavDir) console.log(`\nWAV files written to ${wavDir}`);
  console.log(problems.length ? `\n${problems.length} problem(s):\n  ${problems.join('\n  ')}` : `\nAll checks passed (${rows.length} sounds). Nobody has listened to any of this.`);
}
process.exit(problems.length ? 1 : 0);
