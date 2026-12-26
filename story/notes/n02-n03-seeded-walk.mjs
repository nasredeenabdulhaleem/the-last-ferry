// Night-writer helper for nights 2 and 3. NOT part of the contract and not
// the official checker: it runs story/check/walk.mjs unchanged in logic,
// from a patched in-memory copy, with four additions:
//   1. incoming state: before each walk it sets a random VALID combination
//      of the earlier nights' variables (as the engine would from a save);
//   2. post-conditions: after each walk it checks the night left the state
//      that state.ink and the README route table say it must;
//   3. line coverage: every written line of the night must have been shown
//      in at least one walk (so every recap and branch variant is reached);
//   4. it also reads story/ledger/nNN.ink when looking for examine_ knots
//      (walk.mjs reads only ledger.ink, which now INCLUDEs those files), and
//      compiles with ledger.ink's INCLUDE lines hoisted above its first knot
//      (where they sit now, inkjs drops them silently).
// Usage, from the repo root:
//     node story/notes/n02-n03-seeded-walk.mjs night03 [walks=900] [--noseed] [--player]
//   --noseed  keep default incoming state (only additions 2 to 4)
//   --player  at the jetty, behave like a person: look at people once, seat
//             three, ring the bell (for honest play-time numbers; it never
//             takes a seat back, so "choice never taken" is expected there)
//   SEED=n    environment variable: start the walker's random numbers elsewhere
// Writes nothing inside the repo. The patched copy goes to the OS temp dir.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const storyDir = path.resolve(here, '..');
const name = (process.argv[2] || 'night02').replace(/\.ink$/, '');
const NOSEED = process.argv.includes('--noseed');
const PLAYER = process.argv.includes('--player');

// ---- people (state.ink section 3) -----------------------------------------
const RISI = 1, DAUDA = 2, GIRL = 3, KUNLE2 = 6, IFEOMA = 7, EBI = 17, ZAINAB = 18, FELIX = 19, TONYE = 20;

function seedNight1(v, rand, pick) {
  v.n01_seat1 = RISI; v.n01_seat2 = DAUDA; v.n01_seat3 = GIRL; v.n01_carried = true;
  v.n01_mark = pick([0, RISI, DAUDA, GIRL]); v.n01_right = v.n01_mark === GIRL;
  v.n01_dawn = pick([1, 2]);
  v.n01_fish = rand() < 0.5; v.n01_kind_to_girl = rand() < 0.5; v.n01_father_marked = true;
  v.item_banknote = true; v.item_old_page = true;
  v.clue_note_date = rand() < 0.5; v.clue_no_ticket = rand() < 0.5; v.clue_knows_boat = rand() < 0.5;
  v.dauda_bond = 1; v.dauda_bond_night = 1;
}
function seedNight2(v, rand, pick) {
  const four = [RISI, EBI, ZAINAB, FELIX];
  four.splice(Math.floor(rand() * 4), 1);
  [v.n02_seat1, v.n02_seat2, v.n02_seat3] = four;
  v.n02_carried = four.includes(RISI);
  v.n02_mark = pick([0, ...four]); v.n02_right = v.n02_mark === RISI;
  v.n02_dawn = pick([1, 2, 3]);
  v.town_shop = v.n02_dawn === 3 ? 1 : 0;
  v.risi_by_water = v.n02_dawn !== 3;
  v.trust_risi = v.n02_dawn === 1;
  v.item_burned_key = true; v.clue_burned_key = true; v.clue_shop_lit = true; v.clue_smoke_smell = true;
  v.dauda_bond = 2; v.dauda_bond_night = 2;
}
const SEED = (story, rand) => {
  if (NOSEED) return;
  const v = story.variablesState;
  const pick = (a) => a[Math.floor(rand() * a.length)];
  if (name >= 'night02') seedNight1(v, rand, pick);
  if (name >= 'night03') seedNight2(v, rand, pick);
};

// ---- what the night must leave behind ---------------------------------------
const POST = (story, problem, before) => {
  const v = story.variablesState;
  const need = (ok, m) => { if (!ok) problem('POST: ' + m); };
  if (name === 'night02') {
    const s = [v.n02_seat1, v.n02_seat2, v.n02_seat3];
    need(s.every((x) => x !== 0) && new Set(s).size === 3, 'n02 seats are not three different people');
    need(v.n02_carried === s.includes(RISI), 'n02_carried does not match the seats');
    need(v.n02_mark === 0 || s.includes(v.n02_mark), 'n02_mark is somebody who was not aboard');
    need(v.n02_right === (v.n02_mark === RISI), 'n02_right is wrong');
    need([1, 2, 3].includes(v.n02_dawn), 'n02_dawn not 1..3');
    need(v.town_shop === (v.n02_dawn === 3 ? 1 : 0), 'town_shop does not follow n02_dawn');
    need(v.risi_by_water === (v.n02_dawn !== 3), 'risi_by_water does not follow n02_dawn');
    need(v.trust_risi === (v.n02_dawn === 1), 'trust_risi does not follow n02_dawn');
    need(v.item_burned_key === true, 'item_burned_key not granted');
    need(v.clue_smoke_smell && v.clue_shop_lit && v.clue_burned_key, 'a night-2 clue that should always be found is not set');
    need(v.dauda_bond === before.dauda_bond + 1, 'dauda_bond did not go up by exactly one');
    need(v.n02_right || !v.trust_risi || true, '');
  }
  if (name === 'night03') {
    const s = [v.n03_seat1, v.n03_seat2, v.n03_seat3];
    need(s.every((x) => x !== 0) && new Set(s).size === 3, 'n03 seats are not three different people');
    need(v.n03_carried === s.includes(KUNLE2), 'n03_carried does not match the seats');
    need(v.n03_ifeoma_aboard === s.includes(IFEOMA), 'n03_ifeoma_aboard does not match the seats');
    need(!s.includes(IFEOMA) || v.n03_seat1 === IFEOMA, 'Ifeoma is aboard but not in seat 1 (bow)');
    need(!s.includes(KUNLE2) || v.n03_seat3 === KUNLE2, 'Kunle is aboard but not in seat 3 (stern)');
    need(v.n03_mark === 0 || s.includes(v.n03_mark), 'n03_mark is somebody who was not aboard');
    need(v.n03_right === (v.n03_mark === KUNLE2), 'n03_right is wrong');
    need([1, 2, 3].includes(v.n03_dawn), 'n03_dawn not 1..3');
    need(v.town_wedding === v.n03_dawn, 'town_wedding does not follow n03_dawn');
    need(v.trust_couple === (v.n03_dawn !== 3), 'trust_couple does not follow n03_dawn');
    need(v.item_letter === (v.n03_dawn !== 1), 'item_letter does not follow n03_dawn');
    need(v.clue_muddy_suit && v.clue_third_step, 'a night-3 clue that should always be found is not set');
    need(v.dauda_bond === before.dauda_bond + 1, 'dauda_bond did not go up by exactly one');
    // nothing from earlier nights may be disturbed
    for (const k of ['trust_risi', 'risi_by_water', 'town_shop', 'n02_dawn', 'item_burned_key']) need(v[k] === before[k], `night 3 changed ${k}`);
  }
};

// ---- a person at the jetty (for play-time numbers only) -------------------------
const PLAY = (cs, kinds, pick, st, rand) => {
  const tag = (i, k) => (cs[i].tags || []).find((t) => t.startsWith(k + ':'));
  const idx = cs.map((_, i) => i);
  const seat = idx.find((i) => tag(i, 'seat')), back = idx.find((i) => tag(i, 'go'));
  if (back !== undefined && (seat !== undefined || idx.some((i) => tag(i, 'unseat')))) return seat !== undefined && rand() < 0.75 ? seat : back;
  if (back !== undefined) return back;
  const spots = idx.filter((i) => tag(i, 'hotspot'));
  if (!spots.length) return pick;
  st.hub = st.hub || new Set();
  const bell = spots.find((i) => tag(i, 'hotspot') === 'hotspot:bell');
  const fresh = spots.filter((i) => i !== bell && !st.hub.has(cs[i].text));
  if (bell !== undefined && (!fresh.length || rand() < 0.3)) return bell;
  const from = fresh.length ? fresh : spots.filter((i) => i !== bell);
  const p = from[Math.floor(rand() * from.length)];
  st.hub.add(cs[p].text);
  return p;
};

// ---- patch walk.mjs in memory -------------------------------------------------
let src = fs.readFileSync(path.join(storyDir, 'check', 'walk.mjs'), 'utf8');
const swap = (a, b) => { if (!src.includes(a)) throw new Error('walk.mjs changed; cannot patch: ' + a); src = src.replace(a, b); };
swap(`import * as ink from 'inkjs/full';`, `import * as ink from ${JSON.stringify(import.meta.resolve('inkjs/full'))};`);
swap(`const storyDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');`, `const storyDir = ${JSON.stringify(storyDir)};`);
swap(`const ledgerSrc = fs.readFileSync(path.join(storyDir, 'ledger.ink'), 'utf8');`,
  `const ledgerSrc = fs.readFileSync(path.join(storyDir, 'ledger.ink'), 'utf8') + '\\n' + fs.readdirSync(path.join(storyDir, 'ledger')).map((f) => fs.readFileSync(path.join(storyDir, 'ledger', f), 'utf8')).join('\\n');`);
// ledger.ink has its INCLUDE lines after its knots, and inkjs silently drops
// includes placed there (no examine_ knot from ledger/nNN.ink exists in the
// compiled story). Compile with them hoisted above the first knot, in memory,
// which is the fix ledger.ink itself needs.
swap(`LoadInkFileContents: (f) => fs.readFileSync(f, 'utf8')`,
  `LoadInkFileContents: (f) => { let t = fs.readFileSync(f, 'utf8'); if (path.basename(f) === 'ledger.ink') { const inc = t.match(/^INCLUDE .*$/gm) || []; t = t.replace(/^INCLUDE .*$/gm, ''); const i = t.search(/^===/m); t = t.slice(0, i) + inc.join('\\n') + '\\n' + t.slice(i); } return t; }`);
swap(`let rnd = 12345;`, `let rnd = Number(process.env.SEED || 12345);`);
swap(`  story.onError = (m) => problem(\`runtime: \${m}\`);`,
  `  story.onError = (m) => problem(\`runtime: \${m}\`);\n  globalThis.__seed(story, rand);\n  const __before = Object.fromEntries([...stateVars].map((k) => [k, story.variablesState[k]]));`);
swap(`      checkLine(text, story.currentTags || [], st, 'main');`,
  `      checkLine(text, story.currentTags || [], st, 'main'); globalThis.__seen.add(text.trim().replace(/\\s+/g, ' ') + ' @' + st.phase); globalThis.__seen.add(text.trim().replace(/\\s+/g, ' ')); (st.ph = st.ph || {})[st.phase] = st.secs;`);
swap(`    const key = st.phase + ' | ' + cs[pick].text;`,
  `    if (globalThis.__player) pick = globalThis.__play(cs, kinds, pick, st, rand);\n    const key = st.phase + ' | ' + cs[pick].text;`);
swap(`  stats.push(st);`, `  if (ended) globalThis.__post(story, problem, __before);\n  { let last = 0; for (const p of PHASES) { const s = (st.ph || {})[p] ?? last; (globalThis.__phase[p] = globalThis.__phase[p] || []).push(s - last); last = s; } }\n  stats.push(st);`);
swap(`const unreached = nightPaths.filter((p) => !visited.has(p));`,
  `for (const l of src.split('\\n')) { const m = l.match(/^\\s*([A-Z][A-Z ]*[A-Z]:.*?)\\s*(#.*)?$/); if (m && !globalThis.__seen.has(m[1].trim().replace(/\\s+/g, ' '))) problem('line never shown in any walk: ' + m[1].trim()); }\nconst unreached = nightPaths.filter((p) => !visited.has(p));`);

globalThis.__seed = SEED; globalThis.__post = POST; globalThis.__play = PLAY; globalThis.__player = PLAYER; globalThis.__seen = new Set(); globalThis.__phase = {};
process.on('exit', () => { console.log('mean minutes per phase: ' + Object.entries(globalThis.__phase).map(([p, a]) => p + ' ' + (a.reduce((x, y) => x + y, 0) / a.length / 60).toFixed(1)).join(', ')); });
const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ferry-walk-')), 'walk-seeded.mjs');
fs.writeFileSync(out, src);
console.log(`seeded-walk: ${name}, incoming state ${NOSEED ? 'DEFAULT' : 'RANDOM VALID'}, jetty ${PLAYER ? 'PLAYER-LIKE' : 'RANDOM'}; + post-conditions, line coverage, ledger/*.ink`);
await import(pathToFileURL(out).href);
