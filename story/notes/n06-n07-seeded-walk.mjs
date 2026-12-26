// Seeded walker for nights 6 and 7 (a night-writer's helper, NOT the official
// checker: that is story/check/walk.mjs, which always starts from state.ink
// defaults). Each walk starts from a random VALID state after night 5, built
// from the route table in story/README.md. Night 7 is walked on top of a real
// walk of night 6, so it reads exactly what night 6 writes.
//
//   node story/notes/n06-n07-seeded-walk.mjs night06 [walks=3000]
//   node story/notes/n06-n07-seeded-walk.mjs night07 [walks=3000]
//
// Reports: dead ends and runtime errors; every written line of the night that
// was never shown in any walk (so each recap and branch variant is proved
// reachable); the play time of a "sensible" player (looks at each person
// once, seats three, rings the bell) next to the official checker's time
// formula; and a table of the state the night wrote, checked against the
// route table.
import * as ink from 'inkjs/full';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const storyDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const name = (process.argv[2] || 'night06').replace(/\.ink$/, '');
const WALKS = Number(process.argv[3] || 3000);
const PHASES = ['recap', 'jetty', 'boarding', 'crossing', 'fog', 'shore', 'dawn', 'lastbeat'];

let rnd = 60706;
// mulberry32: the checker's LCG has short cycles in its low bits, which can starve one choice of three.
const rand = () => { rnd = (rnd + 0x6D2B79F5) | 0; let t = Math.imul(rnd ^ (rnd >>> 15), 1 | rnd); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (a) => a[Math.floor(rand() * a.length)];
const coin = (p = 0.5) => rand() < p;
const words = (t) => t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
const problems = new Map();
const problem = (m) => problems.set(m, (problems.get(m) || 0) + 1);

function compile(n) {
  const src = fs.readFileSync(path.join(storyDir, n + '.ink'), 'utf8');
  const issues = [];
  const fh = { ResolveInkFilename: (f) => path.resolve(storyDir, f), LoadInkFileContents: (f) => fs.readFileSync(f, 'utf8') };
  const opts = new ink.CompilerOptions(n + '.ink', [], true, (m) => issues.push(m), fh);
  const json = new ink.Compiler(src, opts).Compile().ToJson();
  if (issues.length) { console.error('COMPILE', issues); process.exit(1); }
  return { src, json };
}

const stateSrc = fs.readFileSync(path.join(storyDir, 'state.ink'), 'utf8');
const stateVars = [...stateSrc.matchAll(/^VAR (\w+)/gm)].map((m) => m[1]);

// ---- a valid state at the start of night 6 ----------------------------------
function seedBeforeNight6() {
  const v = {};
  v.n01_seat1 = 1; v.n01_seat2 = 2; v.n01_seat3 = 3; v.n01_carried = true;
  v.n01_mark = pick([0, 1, 2, 3]); v.n01_right = v.n01_mark === 3; v.n01_dawn = pick([1, 2]);
  v.n01_fish = coin(); v.n01_kind_to_girl = coin(); v.n01_father_marked = true;
  v.item_banknote = true; v.item_old_page = true; v.clue_note_date = coin();
  v.dauda_bond = Math.floor(rand() * 6); v.dauda_bond_night = v.dauda_bond ? 5 : 0;
  // night 2
  v.n02_dawn = pick([1, 2, 3]); v.n02_carried = coin(0.8);
  if (v.n02_dawn === 1) v.trust_risi = true;
  v.town_shop = v.n02_dawn === 3 ? 1 : 0; v.risi_by_water = v.n02_dawn !== 3; v.item_burned_key = true;
  // night 3
  v.n03_dawn = pick([1, 2, 3]); v.n03_carried = coin(0.8); v.n03_ifeoma_aboard = coin();
  v.town_wedding = v.n03_dawn; if (v.n03_dawn !== 3) v.trust_couple = true; v.item_letter = v.n03_dawn !== 1;
  // night 4
  v.n04_dawn = pick([1, 2, 3, 4]); v.n04_carried = coin(0.8);
  if (v.n04_dawn !== 4) v.trust_gate = true; v.town_nengi = v.n04_dawn === 4 ? 1 : 0; v.item_coins = true;
  // night 5
  v.n05_dawn = pick([1, 2, 3]); v.n05_carried = coin(0.75); v.n05_right = v.n05_carried && coin();
  v.boma_job = 0; v.boma_evidence = 0;
  if (v.n05_dawn === 1) { v.boma_evidence = 2; v.boma_job = 1; v.trust_gate = true; v.item_photos = true; }
  if (v.n05_dawn === 2) { v.boma_evidence = 1; v.trust_gate = true; v.item_gate_log = true; }
  if (v.n05_dawn === 3) v.boma_job = 2;
  v.n05_key_returned = coin(); if (v.n05_key_returned) { v.trust_risi = true; v.item_burned_key = false; }
  v.item_old_ledger = true;
  return v;
}

// ---- one walk ---------------------------------------------------------------
// style: 'sensible' looks at each person once, seats three, rings the bell.
//        'random' picks anything (as the official checker does).
function walk(json, seed, style, shown, cov) {
  const story = new ink.Story(json);
  story.onError = (m) => problem(`runtime: ${m}`);
  for (const [k, val] of Object.entries(seed)) story.variablesState[k] = val;
  const rideMode = Math.floor(rand() * 3), talkMode = Math.floor(rand() * 3);
  const st = { phase: 'recap', phases: [], lines: 0, spoken: 0, spokenWords: 0, secs: 0, choices: 0, by: {} };
  const looked = new Set(); let leftOut = null, skipDauda = coin(0.3);
  let steps = 0;
  for (;;) {
    while (story.canContinue) {
      story.variablesState['ride'] = rideMode === 0 ? 1 : rideMode === 1 ? 0 : (coin() ? 1 : 0);
      const text = story.Continue().trim(); const tags = story.currentTags || [];
      if (++steps > 6000) { problem('loop?'); return null; }
      if (!text) continue;
      const secs0 = st.secs;
      shown.add(text);
      for (const t of tags) if (t.startsWith('phase:')) { st.phase = t.slice(6); st.phases.push(st.phase); }
      const m = text.match(/^([A-Z][A-Z ]*[A-Z]):\s*(.*)$/);
      if (!m) { problem(`no speaker: ${text}`); continue; }
      const n = words(m[2]); st.lines++;
      if (n > 22) problem(`${n} words: ${text}`);
      if (['DIR'].includes(m[1])) st.secs += 2.6;
      else if (['LEDGER', 'SOUND', 'TITLE'].includes(m[1])) st.secs += 2.4 + n * 0.3;
      else { st.spoken++; st.spokenWords += n; st.secs += 1.0 + n * 0.36; }
      for (const t of tags) { if (t === 'beat') st.secs += 1.5; if (t === 'beat:long') st.secs += 3; if (t.startsWith('do:')) st.secs += 7; }
      st.by[st.phase] = (st.by[st.phase] || 0) + st.secs - secs0;
    }
    const cs = story.currentChoices;
    if (!cs.length) break;
    const tagOf = (c) => (c.tags || [])[0] || '';
    let i = Math.floor(rand() * cs.length);
    const si = cs.findIndex((c) => tagOf(c) === 'silence');
    if (si >= 0 && talkMode === 1) i = si;
    if (si >= 0 && talkMode === 0 && i === si) i = (si + 1) % cs.length;
    if (style === 'sensible') {
      const hot = cs.filter((c) => tagOf(c).startsWith('hotspot:'));
      if (hot.length) {
        const people = hot.map((c) => tagOf(c).slice(8)).filter((id) => id !== 'bell' && id !== 'dauda');
        if (leftOut === null) leftOut = pick(people);
        const fresh = hot.filter((c) => { const id = tagOf(c).slice(8); return id !== 'bell' && !looked.has(id) && !(id === 'dauda' && skipDauda); });
        const bell = hot.find((c) => tagOf(c) === 'hotspot:bell');
        const c = fresh.length ? pick(fresh) : bell || pick(hot);
        looked.add(tagOf(c).slice(8)); i = cs.indexOf(c);
      } else if (cs.some((c) => tagOf(c).startsWith('go:'))) {
        const seat = cs.find((c) => tagOf(c).startsWith('seat:'));
        const back = cs.find((c) => tagOf(c).startsWith('go:'));
        i = cs.indexOf(seat && tagOf(seat).slice(5) !== leftOut ? seat : back);
      }
    }
    cov.set(st.phase + ' | ' + cs[i].text, (cov.get(st.phase + ' | ' + cs[i].text) || 0) + 1);
    const tg = tagOf(cs[i]);
    st.choices++; st.secs += tg && tg !== 'silence' ? 5 : 3.5;
    st.by[st.phase] = (st.by[st.phase] || 0) + (tg && tg !== 'silence' ? 5 : 3.5);
    story.ChooseChoiceIndex(i);
  }
  if (st.phase !== 'lastbeat') problem(`dead end in ${st.phase}`);
  if (!/^TITLE:/.test((story.currentText || '').trim())) problem('did not end on a TITLE card');
  for (const p of PHASES) if (!st.phases.includes(p)) problem(`never entered ${p}`);
  const out = {}; for (const k of stateVars) out[k] = story.variablesState[k];
  return { st, out };
}

// ---- run ----------------------------------------------------------------------
const n6 = compile('night06');
const target = name === 'night07' ? compile('night07') : n6;
const shown = new Set(), cov = new Map(), tally = new Map(), stats = { sensible: [], random: [] };
const count = (k) => tally.set(k, (tally.get(k) || 0) + 1);
const S = { NOT_YET: 0, IN_TOWN: 1, RECALLED: 2 };

for (let w = 0; w < WALKS; w++) {
  const style = w % 2 ? 'random' : 'sensible';
  const seed = seedBeforeNight6();
  let before = seed, r;
  if (name === 'night07') {
    const r6 = walk(n6.json, seed, 'sensible', new Set(), new Map());
    if (!r6) continue;
    before = r6.out;
  }
  r = walk(target.json, before, style, shown, cov);
  if (!r) continue;
  stats[style].push(r.st);
  const a = r.out, b = before;
  const proofB = (b.boma_evidence >= 1) + !!b.proof_halima + !!b.proof_wariso + !!b.proof_ledger;
  if (name === 'night06') {
    count(`dawn=${a.n06_dawn} halima_state=${a.halima_state} proof_halima=${a.proof_halima} item_report=${a.item_report} evidence ${b.boma_evidence}->${a.boma_evidence}`);
    count(`config: carried=${a.n06_carried} both=${a.n06_both} saw=${a.n06_saw_each_other}`);
    count(`mark right=${a.n06_right} (carried=${a.n06_carried})`);
    count(`proof_ledger=${a.proof_ledger}`);
    count(`clues: two=${a.clue_two_halimas} file=${a.clue_dry_file} ticket=${a.clue_ticket_date}`);
    if (!a.n06_dawn) problem('n06_dawn not set');
    if (a.n06_dawn === 1 && !(a.proof_halima && a.item_report && a.halima_state === S.RECALLED)) problem('HIDE state wrong');
    if (a.n06_dawn === 2 && !(a.halima_state === S.IN_TOWN && !a.proof_halima && !a.item_report && a.boma_evidence === b.boma_evidence)) problem('WARN state wrong');
    if (a.n06_dawn === 3 && !(a.halima_state === S.IN_TOWN && a.boma_evidence === Math.min(2, b.boma_evidence + 1))) problem('SEND state wrong');
    if (!a.item_ticket || !a.clue_ticket_date) problem('ticket not granted');
    if (a.n06_saw_each_other && !a.n06_both) problem('saw without both');
    if (a.n06_right && a.n06_mark !== 11) problem('right without marking halima2');
    if (a.dauda_bond !== b.dauda_bond + 1) problem('dauda_bond not +1');
    const seats = [a.n06_seat1, a.n06_seat2, a.n06_seat3];
    if (seats.includes(0) || new Set(seats).size !== 3) problem('seats not three different people');
    if (a.n06_carried !== seats.includes(11) || a.n06_both !== (seats.includes(10) && seats.includes(11))) problem('carried/both disagree with seats');
  } else {
    count(`dawn=${a.n07_dawn} town_radio=${a.town_radio} trust_sunny=${a.trust_sunny} proof_halima ${b.proof_halima}->${a.proof_halima} item_transmitter=${a.item_transmitter}`);
    count(`carried=${a.n07_carried} right=${a.n07_right}`);
    count(`kunle seated=${[a.n07_seat1, a.n07_seat2, a.n07_seat3].includes(5)} trust_couple ${b.trust_couple}->${a.trust_couple}`);
    count(`proof_ledger ${b.proof_ledger}->${a.proof_ledger}`);
    count(`clues: dead_air=${a.clue_dead_air} spare=${a.clue_spare_voice} times=${a.clue_sunny_times}`);
    count(`incoming: n06_dawn=${b.n06_dawn} wedding=${b.town_wedding}`);
    if (!a.n07_dawn) problem('n07_dawn not set');
    if (a.n07_dawn === 1 && !(a.town_radio === 1 && a.trust_sunny && a.proof_halima)) problem('WARN_NOW state wrong');
    if (a.n07_dawn === 2 && !(a.town_radio === 0 && !a.trust_sunny && a.proof_halima === b.proof_halima && !a.item_transmitter)) problem('WAIT state wrong');
    if (a.n07_dawn === 3 && !(a.town_radio === 2 && a.trust_sunny && a.item_transmitter && a.proof_halima === b.proof_halima)) problem('TRANSMITTER state wrong');
    if (!a.item_sunny_note || !a.clue_sunny_times) problem('note not granted');
    const seats = [a.n07_seat1, a.n07_seat2, a.n07_seat3];
    if (seats.includes(0) || new Set(seats).size !== 3) problem('seats not three different people');
    if (a.n07_carried !== seats.includes(12)) problem('carried disagrees with seats');
    if (seats.includes(5) && !a.trust_couple) problem('Kunle seated without trust_couple');
    if (!seats.includes(5) && a.trust_couple !== !!b.trust_couple) problem('trust_couple changed without Kunle');
    if (a.n07_right && a.n07_mark !== 12) problem('right without marking sunny');
    if (a.dauda_bond !== b.dauda_bond + 1) problem('dauda_bond not +1');
    for (const k of ['halima_state', 'boma_evidence', 'boma_job', 'n06_dawn', 'town_wedding']) if (a[k] !== b[k]) problem(`night 7 changed ${k}`);
    void proofB;
  }
}

// every written line shown at least once
const written = target.src.split('\n').map((l) => l.trim()).filter((l) => /^[A-Z][A-Z ]*[A-Z]:/.test(l)).map((l) => l.replace(/\s+#.*$/, '').trim());
// Lines that only a state.ink DEFAULT can show (an earlier night's dawn still 0, the wedding still
// "not yet"). No real save reaches them; the official checker, which starts from defaults, does.
const DEFAULT_ONLY = [
  'SUNNY: Gate Nine says the river is normal. Gate Nine always says normal.',
  'SUNNY: The inspector has been to Gate Nine. Nobody will say what she found.',
  'KUNLE: Evening, Tari.',
  'KUNLE: She is fine. I think. I will ask her.',
  'SUNNY: No dedications tonight. Sunny has something else on his mind.',
  'KUNLE: A hired suit is a serious thing. It knows it is going back.',
  'SUNNY: My question. Four steps under at the jetty, and the gate says normal. Normal for who?',
];
const never = [...new Set(written)].filter((l) => !shown.has(l));
for (const l of never) { if (DEFAULT_ONLY.includes(l)) console.log(`  (default-only line, not reachable from a real save: ${l})`); else problem(`written line never shown: ${l}`); }

const agg = (a, f) => { const x = a.map(f); return `min ${Math.min(...x).toFixed(1)}, mean ${(x.reduce((p, q) => p + q, 0) / x.length).toFixed(1)}, max ${Math.max(...x).toFixed(1)}`; };
console.log(`${name}: ${WALKS} seeded walks, ${written.length} written lines, ${cov.size} choices taken`);
for (const style of ['sensible', 'random']) {
  const a = stats[style];
  console.log(`  ${style} per phase (mean min): ` + PHASES.map((p) => `${p} ${(a.reduce((x, s) => x + (s.by[p] || 0), 0) / a.length / 60).toFixed(1)}`).join(', '));
  console.log(`  ${style} player: minutes ${agg(a, (s) => s.secs / 60)} | lines ${agg(a, (s) => s.lines)} | spoken words ${agg(a, (s) => s.spokenWords)} | choices ${agg(a, (s) => s.choices)}`);
}
console.log('state written (count of walks):');
for (const [k, n] of [...tally].sort()) console.log(`  ${String(n).padStart(5)}  ${k}`);
if (problems.size) { console.error(`\nPROBLEMS: ${problems.size}`); for (const [m, n] of problems) console.error(`  [x${n}] ${m}`); process.exit(1); }
console.log('ok: no dead ends, no runtime errors, every written line shown, state matches the route table.');
