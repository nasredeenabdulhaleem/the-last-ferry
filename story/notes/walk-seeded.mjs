// Seeded walker for nights 10 and 11 (a night-writer's helper, NOT the official
// checker: that is story/check/walk.mjs, which always starts from state.ink
// defaults). This one starts each walk from a random VALID game state, built
// by playing the route table of story/README.md for nights 1 to 9, and for
// night 11 by really walking night 10 first and carrying its variables over.
//
//   node story/notes/walk-seeded.mjs night10 [walks=3000]
//   node story/notes/walk-seeded.mjs night11 [walks=3000]
//
// It reports: dead ends, runtime errors, lint problems (same rules as the
// official checker), every written line of the night that was NEVER shown in
// any walk (so each recap and branch variant is proved reachable), the
// play-time of a "sensible" player (looks at most people once, does not seat
// and unseat for fun), and for night 10/11 a table of the state it wrote.
import * as ink from 'inkjs/full';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const storyDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const name = (process.argv[2] || 'night10').replace(/\.ink$/, '');
const WALKS = Number(process.argv[3] || 3000);
const PHASES = ['recap', 'jetty', 'boarding', 'crossing', 'fog', 'shore', 'dawn', 'lastbeat'];
const SPEAKERS = ['TARI', 'DAUDA', 'MAMA RISI', 'GIRL', 'NENGI', 'BOMA', 'HALIMA', 'OTHER HALIMA', 'KUNLE',
  'IFEOMA', 'SUNNY', 'ANNOUNCER', 'ESE', 'WARISO', 'BLESSING', 'OTHER TARI', 'PAPA EBI', 'ZAINAB', 'FELIX', 'TONYE'];
const KINDS = ['DIR', 'LEDGER', 'SOUND', 'TITLE'];

// mulberry32: the checker's small LCG correlates the seed with the walk index.
let rnd = 20261226;
const rand = () => { rnd = (rnd + 0x6D2B79F5) | 0; let t = Math.imul(rnd ^ (rnd >>> 15), 1 | rnd); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (a) => a[Math.floor(rand() * a.length)];
const coin = (p = 0.5) => rand() < p;
const words = (t) => t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

function compile(n) {
  const src = fs.readFileSync(path.join(storyDir, n + '.ink'), 'utf8');
  const issues = [];
  const fh = { ResolveInkFilename: (f) => path.resolve(storyDir, f), LoadInkFileContents: (f) => fs.readFileSync(f, 'utf8') };
  const opts = new ink.CompilerOptions(n + '.ink', [], true, (m) => issues.push(m), fh);
  const json = new ink.Compiler(src, opts).Compile().ToJson();
  if (issues.length) { console.error('COMPILE', issues); process.exit(1); }
  return { src, json };
}

// ---- a valid state at the start of night 10 --------------------------------
function seedBeforeNight10() {
  const v = {};
  const C = { RISI: 1, DAUDA: 2, GIRL: 3 };
  v.n01_seat1 = C.RISI; v.n01_seat2 = C.DAUDA; v.n01_seat3 = C.GIRL; v.n01_carried = true;
  v.n01_mark = pick([0, 1, 2, 3]); v.n01_right = v.n01_mark === 3; v.n01_dawn = pick([1, 2]);
  v.n01_fish = coin(); v.n01_kind_to_girl = coin(); v.n01_father_marked = true;
  v.item_banknote = true; v.item_old_page = true;
  v.dauda_bond = Math.floor(rand() * 9); v.dauda_bond_night = v.dauda_bond ? 8 : 0;
  let ev = 0, pH = false, pW = false, pL = false, tR = false, tC = false, tG = false, tS = false, tD = false;
  const proof = () => (ev >= 1) + pH + pW + pL;
  // night 2
  v.n02_dawn = pick([1, 2, 3]); v.n02_carried = coin(0.8); v.n02_right = v.n02_carried && coin();
  if (v.n02_dawn === 1) tR = true;
  v.town_shop = v.n02_dawn === 3 ? 1 : 0; v.risi_by_water = v.n02_dawn !== 3; v.item_burned_key = true;
  // night 3
  v.n03_dawn = pick([1, 2, 3]); v.n03_carried = coin(0.8); v.n03_right = v.n03_carried && coin(); v.n03_ifeoma_aboard = coin();
  v.town_wedding = v.n03_dawn; if (v.n03_dawn !== 3) tC = true; v.item_letter = v.n03_dawn !== 1;
  // night 4
  v.n04_dawn = pick([1, 2, 3, 4]); v.n04_carried = coin(0.8); v.n04_right = v.n04_carried && coin();
  if (v.n04_dawn !== 4) tG = true; v.town_nengi = v.n04_dawn === 4 ? pick([1, 2]) : 0; v.item_coins = true;
  // night 5
  v.n05_dawn = pick([1, 2, 3]); v.n05_carried = coin(0.8); v.n05_right = v.n05_carried && coin(); v.boma_job = 0;
  if (v.n05_dawn === 1) { ev = 2; v.boma_job = 1; tG = true; v.item_photos = true; }
  if (v.n05_dawn === 2) { ev = 1; tG = true; v.item_gate_log = true; }
  if (v.n05_dawn === 3) v.boma_job = 2;
  v.n05_key_returned = coin(); if (v.n05_key_returned) { tR = true; v.item_burned_key = false; }
  v.item_old_ledger = true;
  // night 6
  v.n06_dawn = pick([1, 2, 3]); v.n06_carried = coin(0.8); v.n06_right = v.n06_carried && coin();
  v.n06_both = coin(); v.n06_saw_each_other = v.n06_both && coin();
  if (v.n06_dawn === 1) { pH = true; v.halima_state = 2; v.item_report = true; }
  if (v.n06_dawn === 2) v.halima_state = 1;
  if (v.n06_dawn === 3) { v.halima_state = 1; ev = Math.min(2, ev + 1); }
  if (coin(0.4)) pL = true; v.item_ticket = true;
  // night 7
  v.n07_dawn = pick([1, 2, 3]); v.n07_carried = coin(0.8); v.n07_right = v.n07_carried && coin();
  if (v.n07_dawn === 1) { v.town_radio = 1; tS = true; pH = true; }
  if (v.n07_dawn === 2) v.town_radio = 0;
  if (v.n07_dawn === 3) { v.town_radio = 2; tS = true; v.item_transmitter = true; }
  if (coin(0.4)) tC = true; if (coin(0.3)) pL = true; v.item_sunny_note = coin(0.9);
  // night 8
  v.n08_dawn = pick([1, 2, 3]); v.n08_carried = coin(0.8); v.n08_right = v.n08_carried && coin(); v.item_watch = true;
  if (v.n08_dawn === 1) { pW = true; v.item_recording = true; v.wariso_state = 1; }
  if (v.n08_dawn === 2) { v.wariso_state = 2; v.item_watch = false; if (v.boma_job === 1) v.boma_job = 0; }
  if (v.n08_dawn === 3) v.wariso_state = 3;
  // night 9
  if (v.n07_dawn === 2 && proof() >= 2) tS = true;
  if (coin(0.3)) pL = true;
  v.n09_dawn = pick([1, 2]); v.n09_carried = coin(0.8); v.n09_right = v.n09_carried && coin();
  if (v.n09_dawn === 2 || v.dauda_bond >= 3) tD = true;
  v.item_cap = true; v.clue_bandages = coin(); v.clue_wet_cap = coin(); v.clue_promise = coin();
  Object.assign(v, { boma_evidence: ev, proof_halima: pH, proof_wariso: pW, proof_ledger: pL,
    trust_risi: tR, trust_couple: tC, trust_gate: tG, trust_sunny: tS, trust_dauda: tD });
  return v;
}

// ---- one walk ----------------------------------------------------------------
const problems = new Map();
const problem = (m) => problems.set(m, (problems.get(m) || 0) + 1);

function walk(json, seed, opt) {
  const story = new ink.Story(json);
  story.onError = (m) => problem(`runtime: ${m}`);
  for (const [k, val] of Object.entries(seed || {})) {
    try { story.variablesState[k] = val; } catch (e) { problem(`seed ${k}: ${e.message}`); }
  }
  const st = { phase: 'recap', phases: [], lines: 0, spoken: 0, secs: 0, choices: 0, shown: opt.shown, looked: new Set() };
  const rideMode = opt.w % 3, talkMode = Math.floor(opt.w / 3) % 3;
  let steps = 0;
  for (;;) {
    while (story.canContinue) {
      story.variablesState['ride'] = rideMode === 0 ? 1 : rideMode === 1 ? 0 : (coin() ? 1 : 0);
      const text = story.Continue().trim(); const tags = story.currentTags || [];
      if (++steps > 6000) { problem('walk did not end in 6000 lines'); return null; }
      if (!text) { if (tags.length) problem(`tags on an empty line: ${tags.join(' ')}`); continue; }
      st.shown && st.shown.add(text);
      const m = text.match(/^([A-Z][A-Z ]*[A-Z]):\s*(.*)$/);
      if (!m) { problem(`line without a speaker: "${text}"`); continue; }
      const [, who, body] = m; const n = words(body);
      if (!SPEAKERS.includes(who) && !KINDS.includes(who)) problem(`unknown speaker "${who}"`);
      if (n > 22) problem(`${n} words: "${text}"`);
      for (const t of tags) {
        const [k, a] = t.split(':');
        if (k === 'phase') { if (PHASES.indexOf(a) < PHASES.indexOf(st.phase)) problem(`phase ${a} after ${st.phase}`); st.phase = a; st.phases.push(a); }
        if (k === 'clue' && story.variablesState['clue_' + a] !== true) problem(`#${t} without its variable`);
        if (k === 'item' && story.variablesState['item_' + a] !== true) problem(`#${t} without its variable`);
        if (t === 'beat') st.secs += 1.5; if (t === 'beat:long') st.secs += 3; if (k === 'do') st.secs += 7;
      }
      st.lines++;
      if (SPEAKERS.includes(who)) { st.spoken++; st.secs += 1.0 + n * 0.36; } else if (who === 'DIR') st.secs += 2.6; else st.secs += 2.4 + n * 0.3;
    }
    const cs = story.currentChoices;
    if (!cs.length) break;
    const kinds = cs.map((c) => (c.tags || []).map((t) => t.split(':')[0]));
    const plain = kinds.filter((k) => k.length === 0).length, sil = kinds.filter((k) => k.includes('silence')).length;
    if (plain > 0 && sil !== 1) problem(`reply set without exactly one silence: ${cs.map((c) => c.text).join(' / ')}`);
    if (plain > 3) problem(`more than three replies: ${cs.map((c) => c.text).join(' / ')}`);
    for (const c of cs) if (words(c.text) > 8) problem(`choice label over 8 words: "${c.text}"`);
    // examine something held, in a side flow, if its knot exists
    if (coin(0.3)) {
      const held = opt.items.filter((i) => story.variablesState[i] === true && opt.examine.has('examine_' + i.slice(5)));
      if (held.length) {
        const it = pick(held).slice(5);
        story.SwitchFlow('ledger');
        try {
          story.ChoosePathString('examine_' + it);
          let n = 0; while (story.canContinue) { const t = story.Continue().trim(); if (t) { st.shown && st.shown.add(t); n++; } }
          if (n > 4) problem(`examine_${it} over 4 lines`); if (story.currentChoices.length) problem(`examine_${it} offers choices`);
        } catch (e) { opt.foreign.add(`examine_${it}: ${String(e.message).slice(0, 80)}`); }
        story.RemoveFlow('ledger');
      }
    }
    let i = Math.floor(rand() * cs.length);
    const si = kinds.findIndex((k) => k.includes('silence'));
    if (si >= 0 && talkMode === 1) i = si;
    if (si >= 0 && talkMode === 0 && i === si) i = (si + 1) % cs.length;
    if (opt.sensible) {
      const tagOf = (c) => (c.tags || [])[0] || '';
      const hot = cs.filter((c) => tagOf(c).startsWith('hotspot:'));
      if (hot.length) {
        const bell = cs.find((c) => tagOf(c) === 'hotspot:bell');
        const fresh = hot.filter((c) => c !== bell && !st.looked.has(tagOf(c)));
        let c;
        if (bell && (fresh.length === 0 || coin(0.35))) c = bell;
        else if (fresh.length && (!bell || coin(0.8))) c = pick(fresh);
        else c = pick(hot.filter((x) => x !== bell));
        st.looked.add(tagOf(c)); i = cs.indexOf(c);
      } else if (cs.some((c) => /^(seat|unseat|go):/.test(tagOf(c)))) {
        const seat = cs.filter((c) => tagOf(c).startsWith('seat:')), back = cs.find((c) => tagOf(c).startsWith('go:'));
        const c = seat.length && coin(0.55) ? pick(seat) : (back || pick(cs));
        i = cs.indexOf(c);
      }
    }
    st.choices++; st.secs += kinds[i].length && !kinds[i].includes('silence') ? 5 : 3.5;
    opt.choiceSeen && opt.choiceSeen.add(st.phase + ' | ' + cs[i].text);
    story.ChooseChoiceIndex(i);
  }
  if (st.phase !== 'lastbeat') problem(`dead end in phase "${st.phase}"`);
  if (!/^TITLE:/.test((story.currentText || '').trim())) problem(`did not end on a TITLE: "${(story.currentText || '').trim()}"`);
  for (const p of PHASES) if (!st.phases.includes(p)) problem(`never entered phase ${p}`);
  const out = {};
  for (const k of opt.vars) out[k] = story.variablesState[k];
  return { st, out };
}

// ---- run ---------------------------------------------------------------------
const stateSrc = fs.readFileSync(path.join(storyDir, 'state.ink'), 'utf8');
const vars = [...stateSrc.matchAll(/^VAR (\w+)/gm)].map((m) => m[1]);
const items = vars.filter((v) => v.startsWith('item_'));
let ledgerAll = fs.readFileSync(path.join(storyDir, 'ledger.ink'), 'utf8');
for (const f of fs.readdirSync(path.join(storyDir, 'ledger'))) ledgerAll += '\n' + fs.readFileSync(path.join(storyDir, 'ledger', f), 'utf8');
const examine = new Set([...ledgerAll.matchAll(/^===\s*(examine_\w+)/gm)].map((m) => m[1]));

const n10 = compile('night10');
const target = name === 'night10' ? n10 : compile(name);
const shown = new Set(), choiceSeen = new Set(), foreign = new Set();
const all = [], sens = [];
const tally = new Map();
const count = (k) => tally.set(k, (tally.get(k) || 0) + 1);
const violations = new Map();
const viol = (m) => violations.set(m, (violations.get(m) || 0) + 1);

for (let w = 0; w < WALKS; w++) {
  let seed = seedBeforeNight10();
  const sensible = w % 2 === 1;
  if (name === 'night11') {
    const r = walk(n10.json, seed, { w, vars, items, examine, sensible: true, foreign });
    if (!r) continue; seed = r.out; delete seed.ride; delete seed.ride_overall;
  }
  const before = { ...seed };
  const r = walk(target.json, seed, { w, vars, items, examine, sensible, shown, choiceSeen, foreign });
  if (!r) continue;
  (sensible ? sens : all).push(r.st);
  const o = r.out, B = (k) => before[k] ?? (typeof o[k] === 'boolean' ? false : 0);
  // points never go down
  for (const k of ['trust_risi', 'trust_couple', 'trust_gate', 'trust_sunny', 'trust_dauda', 'proof_halima', 'proof_wariso', 'proof_ledger', 'boma_goes_anyway'])
    if (B(k) && !o[k]) viol(`${k} went from true to false`);
  if (o.boma_evidence < B('boma_evidence') || o.boma_evidence > 2) viol('boma_evidence went down or past 2');
  const has = (p, id) => [o[p + '_seat1'], o[p + '_seat2'], o[p + '_seat3']].includes(id);
  const proofN = (s) => (s.boma_evidence >= 1) + !!s.proof_halima + !!s.proof_wariso + !!s.proof_ledger;
  if (name === 'night10') {
    const S = (id) => has('n10', id);
    const exp = {
      trust_risi: !!B('trust_risi') || S(1),
      trust_couple: !!B('trust_couple') || S(5) || S(7),
      trust_gate: !!B('trust_gate') || S(4),
      trust_sunny: !!B('trust_sunny') || S(12),
      trust_dauda: !!B('trust_dauda'),
      proof_ledger: !!B('proof_ledger'),
      proof_halima: !!B('proof_halima') || B('town_wedding') === 3,
      proof_wariso: !!B('proof_wariso') || (S(13) && B('wariso_state') === 2),
      boma_evidence: Math.min(2, B('boma_evidence') + (S(9) ? 1 : 0)),
      n10_carried: S(15),
    };
    exp.boma_goes_anyway = !!B('boma_goes_anyway') || ((S(9) || S(4)) && exp.trust_gate);
    let hal = B('halima_state'); if (B('town_wedding') === 3 && hal === 2) hal = 3;
    if (hal === 2 && proofN({ ...o }) >= 3) hal = 3;
    exp.halima_state = hal;
    exp.n10_right = o.n10_mark === 15;
    for (const [k, val] of Object.entries(exp)) if (o[k] !== val) viol(`night 10: ${k} is ${o[k]}, route table says ${val}`);
    if (![1, 2, 3].includes(o.n10_dawn)) viol('n10_dawn not 1..3');
    if (o.town_boats !== (o.n10_dawn === 1) || o.town_school !== (o.n10_dawn === 2) || o.town_clinic !== (o.n10_dawn === 3)) viol('night 10 town light does not match n10_dawn');
    if (o.n10_mark && !S(o.n10_mark)) viol('n10_mark is somebody who was not aboard');
    if (S(14)) viol("tonight's Blessing got a seat");
    if (o.item_wristband !== true || o.clue_only_light !== true) viol('wristband or only_light not granted');
    count(`dawn ${o.n10_dawn}`); count(`carried ${o.n10_carried}`); count(`radio ${B('town_radio')}`); count(`wedding ${B('town_wedding')}`);
  }
  if (name === 'night11') {
    const qs = [o.n11_q1, o.n11_q2, o.n11_q3];
    if (qs.some((q) => q < 1 || q > 6) || new Set(qs).size !== 3) viol(`night 11: questions are ${qs}`);
    const Q = (q) => qs.includes(q);
    const exp = {
      proof_ledger: !!B('proof_ledger') || Q(1),
      boma_goes_anyway: !!B('boma_goes_anyway') || (Q(2) && !!B('trust_gate')),
      proof_wariso: !!B('proof_wariso') || (Q(3) && B('wariso_state') === 2),
      trust_dauda: !!B('trust_dauda') || o.n11_dawn === 1,
      trust_risi: !!B('trust_risi'), trust_couple: !!B('trust_couple'), trust_gate: !!B('trust_gate'), trust_sunny: !!B('trust_sunny'),
      proof_halima: !!B('proof_halima'), boma_evidence: B('boma_evidence'),
      n11_carried: has('n11', 16), n11_right: o.n11_mark === 16,
    };
    let hal = B('halima_state'); if (hal === 2 && proofN(o) >= 3) hal = 3; exp.halima_state = hal;
    for (const [k, val] of Object.entries(exp)) if (o[k] !== val) viol(`night 11: ${k} is ${o[k]}, route table says ${val}`);
    if (![1, 2, 3].includes(o.n11_dawn)) viol('n11_dawn not 1..3');
    if (has('n11', 16) && o.n11_seat3 !== 16) viol('TARI2 is aboard but not in seat 3');
    if (o.n11_mark && !has('n11', o.n11_mark)) viol('n11_mark is somebody who was not aboard');
    if (o.clue_lamp_out !== true) viol('clue_lamp_out not set');
    count(`dawn ${o.n11_dawn}`); count(`carried ${o.n11_carried}`); count(`radio ${B('town_radio')}`); count(`n10 dawn ${B('n10_dawn')}`);
    for (const q of qs) count(`asked Q${q}`);
  }
}

// written lines of the night never shown
const written = target.src.split('\n').map((l) => l.trim()).filter((l) => /^[A-Z][A-Z ]*[A-Z]:/.test(l)).map((l) => l.replace(/\s+#.*$/, '').trim());
const never = [...new Set(written)].filter((l) => !shown.has(l));
const labels = [...target.src.matchAll(/^\s*[*+]+\s*(?:\{[^}]*\}\s*)*\[([^\]#]+?)\s*(?:#[^\]]*)?\]/gm)].map((m) => m[1].trim());
const neverChoice = [...new Set(labels)].filter((l) => ![...choiceSeen].some((k) => k.endsWith('| ' + l)));

const agg = (arr, f) => { const a = arr.map(f); return `min ${Math.min(...a).toFixed(1)}, mean ${(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1)}, max ${Math.max(...a).toFixed(1)}`; };
console.log(`${name}: ${WALKS} walks from random valid incoming state (half random, half "sensible player")`);
console.log(`  sensible player  lines: ${agg(sens, (s) => s.lines)} | spoken: ${agg(sens, (s) => s.spoken)} | choices: ${agg(sens, (s) => s.choices)}`);
console.log(`  sensible player  story minutes: ${agg(sens, (s) => s.secs / 60)}`);
console.log(`  random walker    story minutes: ${agg(all, (s) => s.secs / 60)}`);
console.log(`  spread: ${[...tally].sort().map(([k, n]) => `${k}=${n}`).join(', ')}`);
console.log(`  written lines: ${new Set(written).size}; never shown: ${never.length}`);
for (const l of never) console.log('    NEVER SHOWN: ' + l);
console.log(`  choice labels: ${new Set(labels).size}; never taken: ${neverChoice.length}`);
for (const l of neverChoice) console.log('    NEVER TAKEN: ' + l);
console.log(`  state against the route table: ${violations.size ? 'VIOLATIONS' : 'no violations'}`);
for (const [m, n] of violations) console.log(`    [x${n}] ${m}`);
if (foreign.size) console.log(`  NOTE: ${foreign.size} examine knots are missing from the compiled story (ledger.ink's INCLUDE lines come after a knot, and inkjs drops them): ${[...foreign].map((f) => f.split(':')[0]).sort().join(', ')}`);
if (problems.size) { console.log(`PROBLEMS: ${problems.size}`); for (const [m, n] of problems) console.log(`  [x${n}] ${m}`); }
if (problems.size || violations.size || never.length || neverChoice.length) process.exit(1);
console.log('ok: no dead ends, no runtime errors, every written line and choice shown from some valid state, state matches the route table.');
