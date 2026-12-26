// Seeded walker for night 12 and the epilogue (a night-writer's helper, NOT
// the official checker: that is story/check/walk.mjs, which always starts
// from state.ink defaults, where night 12 can only end in Three Seats or
// The Empty Jetty).
//
//   node story/notes/walk-n12.mjs [walks=6000]
//
// Each walk starts night 12 from a random game state. Five walks in six get a
// VALID state, built by playing the route table of story/README.md for
// nights 1 to 11; the sixth gets a FUZZED one (every variable drawn on its
// own, including combinations no real game can reach), to prove night 12
// cannot dead-end whatever it is handed. When night 12 ends with
// epilogue_open(), the epilogue is walked from the state night 12 left.
//
// It reports: dead ends, runtime errors, lint problems (the official
// checker's rules), every written line and choice of either file never shown
// in any walk, the four endings with the conditions observed for each, the
// epilogue gate, what night 12 wrote to the state, and a resume from a random
// save point of every tenth walk.
import * as ink from 'inkjs/full';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const storyDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WALKS = Number(process.argv[2] || 6000);
const PHASES = ['recap', 'jetty', 'boarding', 'crossing', 'fog', 'shore', 'dawn', 'lastbeat'];
const SPEAKERS = ['TARI', 'DAUDA', 'MAMA RISI', 'GIRL', 'NENGI', 'BOMA', 'HALIMA', 'OTHER HALIMA', 'KUNLE',
  'IFEOMA', 'SUNNY', 'ANNOUNCER', 'ESE', 'WARISO', 'BLESSING', 'OTHER TARI', 'PAPA EBI', 'ZAINAB', 'FELIX', 'TONYE'];
const KINDS = ['DIR', 'LEDGER', 'SOUND', 'TITLE'];
const TAGS = { phase: [1], save: [1], cam: [1, 2], clock: [1], route: [1], act: [2], look: [2], sfx: [1], music: [1],
  radio: [0, 1], clue: [1], item: [1], drop: [1], fare: [1], show: [1], hide: [1], do: [1], beat: [0, 1],
  losable: [0], hand: [1], card: [1] };
const CHOICE_TAGS = ['silence', 'hotspot', 'seat', 'unseat', 'mark', 'dawn', 'ask', 'go'];
const DO = ['cast_off', 'enter_fog', 'leave_fog', 'dock', 'open_ledger', 'close_ledger'];
const ENDING = ['none', 'Morning', 'Everybody Out', 'Three Seats', 'The Empty Jetty'];

let rnd = 12122026;
const rand = () => ((rnd = (rnd * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const pick = (a) => a[Math.floor(rand() * a.length)];
const coin = (p = 0.5) => rand() < p;
const words = (t) => t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

function compile(n) {
  const src = fs.readFileSync(path.join(storyDir, n + '.ink'), 'utf8');
  const issues = [];
  const fh = { ResolveInkFilename: (f) => path.resolve(storyDir, f), LoadInkFileContents: (f) => fs.readFileSync(f, 'utf8') };
  const opts = new ink.CompilerOptions(n + '.ink', [], true, (m) => issues.push(m), fh);
  const json = new ink.Compiler(src, opts).Compile().ToJson();
  if (issues.length) { console.error('COMPILE ' + n, issues); process.exit(1); }
  const paths = []; let knot = null;
  for (const line of src.split('\n')) {
    let m;
    if ((m = line.match(/^\s*={2,}\s*(function\s+)?(\w+)/))) { knot = m[1] ? null : m[2]; if (knot) paths.push(knot); }
    else if ((m = line.match(/^\s*=\s*(\w+)/)) && knot) paths.push(knot + '.' + m[1]);
  }
  return { name: n, src, json, paths };
}

// ---- a valid state at the start of night 12: the route table, nights 1 to 11 --
function seedValid() {
  const v = {};
  v.n01_seat1 = 1; v.n01_seat2 = 2; v.n01_seat3 = 3; v.n01_carried = true;
  v.n01_mark = pick([0, 1, 2, 3]); v.n01_right = v.n01_mark === 3; v.n01_dawn = pick([1, 2]);
  const girl = pick(['cold', 'name', 'quiet']);
  v.n01_fish = coin(0.66); v.n01_kind_to_girl = girl !== 'name'; v.clue_knows_boat = girl === 'cold';
  v.n01_father_marked = true; v.clue_note_date = coin(0.7); v.clue_no_ticket = coin(0.33);
  v.item_banknote = true; v.item_old_page = true;
  v.dauda_bond = Math.floor(rand() * 9); v.dauda_bond_night = v.dauda_bond ? 8 : 0;
  let ev = 0, pH = false, pW = false, pL = false, tR = false, tC = false, tG = false, tS = false, tD = false, goes = false;
  const proof = () => (ev >= 1) + pH + pW + pL;
  const night = (nn) => { v[nn + '_carried'] = coin(0.8); v[nn + '_right'] = v[nn + '_carried'] && coin(); };
  // night 2
  v.n02_dawn = pick([1, 2, 3]); night('n02'); if (v.n02_dawn === 1) tR = true;
  v.town_shop = v.n02_dawn === 3 ? 1 : 0; v.risi_by_water = v.n02_dawn !== 3; v.item_burned_key = true;
  // night 3
  v.n03_dawn = pick([1, 2, 3]); night('n03'); v.n03_ifeoma_aboard = coin(); v.clue_third_step = coin();
  v.town_wedding = v.n03_dawn; if (v.n03_dawn !== 3) tC = true; v.item_letter = v.n03_dawn !== 1;
  // night 4
  v.n04_dawn = pick([1, 2, 3, 4]); night('n04'); if (v.n04_dawn !== 4) tG = true;
  v.town_nengi = v.n04_dawn === 4 ? 2 : 0; v.item_coins = true; v.clue_coins = coin();
  // night 5
  v.n05_dawn = pick([1, 2, 3]); night('n05'); v.boma_job = 0;
  if (v.n05_dawn === 1) { ev = 2; v.boma_job = 1; tG = true; v.item_photos = true; }
  if (v.n05_dawn === 2) { ev = 1; tG = true; v.item_gate_log = true; }
  if (v.n05_dawn === 3) v.boma_job = 2;
  v.n05_key_returned = coin(); if (v.n05_key_returned) { tR = true; v.item_burned_key = false; }
  v.item_old_ledger = true; v.clue_eleven_fares = coin(); v.clue_gate_cracks = coin();
  // night 6
  v.n06_dawn = pick([1, 2, 3]); night('n06'); v.n06_both = coin(); v.n06_saw_each_other = v.n06_both && coin();
  if (v.n06_dawn === 1) { pH = true; v.halima_state = 2; v.item_report = true; }
  if (v.n06_dawn === 2) v.halima_state = 1;
  if (v.n06_dawn === 3) { v.halima_state = 1; ev = Math.min(2, ev + 1); }
  if (coin(0.4)) pL = true; v.item_ticket = true;
  // night 7
  v.n07_dawn = pick([1, 2, 3]); night('n07');
  if (v.n07_dawn === 1) { v.town_radio = 1; tS = true; pH = true; }
  if (v.n07_dawn === 3) { v.town_radio = 2; tS = true; v.item_transmitter = true; }
  if (coin(0.4)) tC = true; if (coin(0.3)) pL = true; v.item_sunny_note = true; v.clue_sunny_times = coin();
  // night 8
  v.n08_dawn = pick([1, 2, 3]); night('n08'); v.item_watch = true;
  if (v.n08_dawn === 1) { pW = true; v.item_recording = true; v.wariso_state = 1; }
  if (v.n08_dawn === 2) { v.wariso_state = 2; v.item_watch = false; if (v.boma_job === 1) v.boma_job = 0; }
  if (v.n08_dawn === 3) v.wariso_state = 3;
  // night 9
  if (v.n07_dawn === 2 && proof() >= 2) tS = true;
  if (coin(0.3)) pL = true;
  v.n09_dawn = pick([1, 2]); night('n09'); if (v.n09_dawn === 2 || v.dauda_bond >= 3) tD = true;
  v.item_cap = true; v.clue_promise = coin();
  // night 10: three seats out of the people worth seating; one dawn action
  if (v.town_wedding === 3) { pH = true; if (v.halima_state === 2) v.halima_state = 3; }
  const pool = ['risi', 'couple', 'nengi', 'sunny', 'wariso', 'boma', 'b2', 'ebi', 'zainab', 'tonye'];
  const seats = []; while (seats.length < 3) { const s = pick(pool); if (!seats.includes(s)) seats.push(s); }
  const S = (s) => seats.includes(s);
  if (S('risi')) tR = true; if (S('couple')) tC = true; if (S('nengi')) tG = true; if (S('sunny')) tS = true;
  if (S('wariso') && v.wariso_state === 2) pW = true; if (S('boma')) ev = Math.min(2, ev + 1);
  if ((S('boma') || S('nengi')) && tG) goes = true;
  v.n10_carried = S('b2'); v.n10_right = v.n10_carried && coin(); v.n10_dawn = pick([1, 2, 3]);
  v.town_boats = v.n10_dawn === 1; v.town_school = v.n10_dawn === 2; v.town_clinic = v.n10_dawn === 3;
  v.item_wristband = true; v.clue_only_light = true;
  if (v.halima_state === 2 && proof() >= 3) v.halima_state = 3;
  // night 11: three questions out of six; one dawn action
  const qs = []; while (qs.length < 3) { const q = pick([1, 2, 3, 4, 5, 6]); if (!qs.includes(q)) qs.push(q); }
  [v.n11_q1, v.n11_q2, v.n11_q3] = qs;
  if (qs.includes(1)) pL = true; if (qs.includes(2) && tG) goes = true; if (qs.includes(3) && v.wariso_state === 2) pW = true;
  v.n11_carried = coin(0.85); v.n11_right = v.n11_carried && coin(); v.n11_dawn = pick([1, 2, 3]); if (v.n11_dawn === 1) tD = true;
  v.clue_lamp_out = true; v.clue_fathers_cap = coin();
  if (v.halima_state === 2 && proof() >= 3) v.halima_state = 3;
  Object.assign(v, { boma_evidence: ev, proof_halima: pH, proof_wariso: pW, proof_ledger: pL, boma_goes_anyway: goes,
    trust_risi: tR, trust_couple: tC, trust_gate: tG, trust_sunny: tS, trust_dauda: tD });
  return v;
}

// ---- a fuzzed state: every variable night 12 reads, drawn on its own --------
const RANGES = { boma_evidence: [0, 1, 2], boma_job: [0, 1, 2], halima_state: [0, 1, 2, 3], town_shop: [0, 1], town_radio: [0, 1, 2],
  town_wedding: [0, 1, 2, 3], town_nengi: [0, 1, 2], wariso_state: [0, 1, 2, 3], dauda_bond: [0, 1, 2, 3, 4, 8],
  n01_mark: [0, 1, 2, 3], n01_dawn: [0, 1, 2], n02_dawn: [0, 1, 2, 3], n04_dawn: [0, 1, 2, 3, 4], n05_dawn: [0, 1, 2, 3],
  n06_dawn: [0, 1, 2, 3], n08_dawn: [0, 1, 2, 3], n09_dawn: [0, 1, 2], n10_dawn: [0, 1, 2, 3], n11_dawn: [0, 1, 2, 3],
  n11_q1: [0, 1, 2, 3, 4, 5, 6], n11_q2: [0, 1, 2, 3, 4, 5, 6], n11_q3: [0, 1, 2, 3, 4, 5, 6] };
function seedFuzz(boolVars) {
  const v = {};
  for (const [k, r] of Object.entries(RANGES)) v[k] = pick(r);
  for (const k of boolVars) v[k] = coin();
  return v;
}

// ---- what state.ink says the ending is, worked out here on its own ----------
function expected(v, leftAlone) {
  if (leftAlone) return 4;
  const P = ((v.boma_evidence || 0) >= 1) + !!v.proof_halima + !!v.proof_wariso + !!v.proof_ledger;
  const T = !!v.trust_risi + !!v.trust_couple + !!v.trust_gate + !!v.trust_sunny + !!v.trust_dauda;
  const gate = (v.boma_job || 0) !== 1 || !!v.boma_goes_anyway || v.halima_state === 1 || v.halima_state === 3;
  return P >= 3 && T >= 3 && gate ? 1 : T >= 3 ? 2 : 3;
}

// ---- one walk ----------------------------------------------------------------
const problems = new Map();
const problem = (m) => problems.set(m, (problems.get(m) || 0) + 1);
const cues = new Map();

function walk(file, seed, opt) {
  const story = new ink.Story(file.json);
  const tagf = `${file.name}: `;
  story.onError = (m) => problem(`${tagf}runtime: ${m}`);
  for (const [k, val] of Object.entries(seed || {})) {
    try { story.variablesState[k] = val; } catch (e) { problem(`seed ${k}: ${e.message}`); }
  }
  if (opt.resume) story.ChoosePathString(opt.resume);
  const st = { phase: opt.resume ? opt.resume.split('.')[0] : 'recap', phases: [], lines: 0, spoken: 0, secs: 0, choices: 0, saves: [], looks: 0, waits: 0, by: {} };
  const rideMode = opt.w % 3, talkMode = Math.floor(opt.w / 3) % 3;
  const snap = () => { const o = {}; for (const k of opt.vars) o[k] = story.variablesState[k]; return o; };
  let steps = 0;
  for (;;) {
    while (story.canContinue) {
      story.variablesState['ride'] = rideMode === 0 ? 1 : rideMode === 1 ? 0 : (coin() ? 1 : 0);
      const text = story.Continue().trim(); const tags = story.currentTags || [];
      if (++steps > 6000) { problem(`${tagf}walk did not end in 6000 lines`); return null; }
      if (!text) { if (tags.length) problem(`${tagf}tags on an empty line: ${tags.join(' ')}`); continue; }
      opt.shown && opt.shown.add(text);
      const m = text.match(/^([A-Z][A-Z ]*[A-Z]):\s*(.*)$/);
      if (!m) { problem(`${tagf}line without a speaker: "${text}"`); continue; }
      const [, who, body] = m; const n = words(body);
      if (!SPEAKERS.includes(who) && !KINDS.includes(who)) problem(`${tagf}unknown speaker "${who}"`);
      if (n > 22) problem(`${tagf}${n} words: "${text}"`);
      if (/[{}|\[\]]/.test(body)) problem(`${tagf}ink punctuation leaked: "${text}"`);
      if (tags.includes('radio') && !['SUNNY', 'ANNOUNCER'].includes(who)) problem(`${tagf}#radio on a line by ${who}`);
      if (tags.includes('losable') && tags.some((t) => /^(clue|item|fare|phase|save|do|card|drop):?/.test(t))) problem(`${tagf}#losable on a line that carries state: "${text}"`);
      if (who === 'SOUND' && !tags.some((t) => t.startsWith('sfx:') || t.startsWith('radio:'))) problem(`${tagf}SOUND line without #sfx: "${text}"`);
      if (/\b(he|she|his|her|him|sir|madam|son|daughter)\b/i.test(body) && /Tari\b/.test(body) && opt.gender) opt.gender.add(text);
      for (const t of tags) {
        const [k, ...args] = t.split(':'); const a = args[0];
        if (!(k in TAGS)) { problem(`${tagf}unknown tag "#${t}"`); continue; }
        if (!TAGS[k].includes(args.length)) problem(`${tagf}tag "#${t}" has ${args.length} argument(s)`);
        if (['act', 'look', 'sfx', 'cam', 'music', 'show', 'hide'].includes(k)) cues.set(t, file.name);
        if (k === 'do' && !DO.includes(a)) problem(`${tagf}unknown engine action "#${t}"`);
        if (k === 'phase') {
          if (PHASES.indexOf(a) < PHASES.indexOf(st.phase)) problem(`${tagf}phase ${a} after ${st.phase}`);
          if (!tags.includes('save:' + a)) problem(`${tagf}#phase:${a} without #save:${a}`);
          st.phase = a; st.phases.push(a);
        }
        if (k === 'save') { if (!file.paths.includes(args.join('.')) && !file.paths.includes(a)) problem(`${tagf}#${t} names no knot or stitch`); st.saves.push({ path: a, vars: snap() }); }
        if (k === 'clue' && story.variablesState['clue_' + a] !== true) problem(`${tagf}#${t} without its variable`);
        if (k === 'item' && story.variablesState['item_' + a] !== true) problem(`${tagf}#${t} without its variable`);
        if (t === 'beat') st.secs += 1.5; if (t === 'beat:long') st.secs += 3; if (k === 'do') st.secs += 7;
      }
      st.lines++;
      if (SPEAKERS.includes(who)) { st.spoken++; st.secs += 1.0 + n * 0.36; } else if (who === 'DIR') st.secs += 2.6; else st.secs += 2.4 + n * 0.3;
      const leg = st.phase === 'crossing' ? 'crossing/' + (st.saves.length ? st.saves[st.saves.length - 1].path.split('.').pop() : '') : st.phase;
      st.by[leg] = st.by[leg] || { secs: 0, lines: 0, t0: 0 }; st.by[leg].lines++; st.by[leg].secs += st.secs - (st.lastSecs || 0); st.lastSecs = st.secs;
    }
    const cs = story.currentChoices;
    if (!cs.length) break;
    const kinds = cs.map((c) => (c.tags || []).map((t) => t.split(':')[0]));
    const tagOf = (c) => (c.tags || [])[0] || '';
    for (const c of cs) {
      for (const t of c.tags || []) if (!CHOICE_TAGS.includes(t.split(':')[0])) problem(`${tagf}unknown choice tag "#${t}" on "${c.text}"`);
      if (words(c.text) > 8) problem(`${tagf}choice label over 8 words: "${c.text}"`);
    }
    const plain = kinds.filter((k) => k.length === 0).length, sil = kinds.filter((k) => k.includes('silence')).length;
    const replies = kinds.filter((k) => k.length === 0 || k.includes('silence')).length;
    if (plain > 0 && sil !== 1) problem(`${tagf}reply set without exactly one silence: ${cs.map((c) => c.text).join(' / ')}`);
    if (sil > 0 && replies !== cs.length) problem(`${tagf}#silence mixed with world choices: ${cs.map((c) => c.text).join(' / ')}`);
    if (plain > 3) problem(`${tagf}more than three replies: ${cs.map((c) => c.text).join(' / ')}`);
    // Look again at the banknote (the only examine knot that is night 12's business).
    const examineNote = () => {
      if (!story.variablesState['left_alone']) st.notedBeforeLeaving = true;
      story.SwitchFlow('ledger'); story.ChoosePathString('examine_banknote');
      let n = 0; while (story.canContinue) { const t = story.Continue().trim(); if (t) n++; }
      if (n > 4) problem('examine_banknote over 4 lines'); story.RemoveFlow('ledger');
    };
    let i = Math.floor(rand() * cs.length);
    const si = kinds.findIndex((k) => k.includes('silence'));
    if (si >= 0 && talkMode === 1) i = si;
    if (si >= 0 && talkMode === 0 && i === si) i = (si + 1) % cs.length;
    const hot = cs.filter((c) => tagOf(c).startsWith('hotspot:') && tagOf(c) !== 'hotspot:bell');
    const find = (t) => cs.find((c) => tagOf(c) === t);
    if (opt.sensible && st.phase === 'jetty' && file.name === 'night12' && (find('go:wait') || find('go:leave') || find('go:back'))) {
      // A player: looks at three or four things, waits a few times, then the note or the bell.
      const bell = find('hotspot:bell'), wait = find('go:wait'), leave = find('go:leave'), back = find('go:back');
      let c;
      if (cs.length === 1) c = cs[0];
      else if (leave && !bell && cs.length === 2) c = coin(opt.leaveP) ? leave : back;            // rope in hand
      else if (leave && wait) c = coin(opt.leaveP) ? leave : wait;                                // after the bell
      else if (hot.length && st.looks < opt.wantLooks) { c = pick(hot); st.looks++; }
      else if (wait && st.waits < opt.wantWaits) { c = wait; st.waits++; }
      else if (opt.noteFirst) { examineNote(); c = wait; }
      else c = bell || wait;
      if (c === find('hotspot:ledger') && opt.noteFirst) examineNote();
      i = cs.indexOf(c);
    } else if (file.name === 'night12' && opt.examine && coin(opt.examine)) examineNote();
    else if (opt.sensible && hot.length && cs.some((c) => tagOf(c).startsWith('go:') || tagOf(c) === 'hotspot:tari')) {
      // the epilogue's hubs: look at one or two things, then move on
      const on = cs.find((c) => tagOf(c).startsWith('go:') || tagOf(c) === 'hotspot:tari');
      i = cs.indexOf(st.looks++ % 3 < 2 ? pick(hot) : on);
    }
    st.choices++; st.secs += kinds[i].length && !kinds[i].includes('silence') ? 5 : 3.5; st.lastSecs = st.lastSecs || 0;
    opt.choiceSeen && opt.choiceSeen.add(cs[i].text.trim());
    story.ChooseChoiceIndex(i);
  }
  if (st.phase !== 'lastbeat') problem(`${tagf}dead end in phase "${st.phase}"`);
  const last = (story.currentText || '').trim();
  if (!/^TITLE:/.test(last)) problem(`${tagf}did not end on a TITLE: "${last}"`);
  if (!opt.resume) for (const p of PHASES) if (!st.phases.includes(p)) problem(`${tagf}never entered phase ${p}`);
  return { st, out: snap(), last, epilogueOpen: story.EvaluateFunction('epilogue_open'), endingNow: story.EvaluateFunction('ending_now') };
}

// ---- run ---------------------------------------------------------------------
const stateSrc = fs.readFileSync(path.join(storyDir, 'state.ink'), 'utf8');
const decl = [...stateSrc.matchAll(/^VAR (\w+) = (\S+)/gm)];
const vars = decl.map((m) => m[1]);
const DEFAULT = Object.fromEntries(decl.map((m) => [m[1], m[2] === 'true' ? true : m[2] === 'false' ? false : /^\d+$/.test(m[2]) ? Number(m[2]) : 0]));
const boolVars = decl.filter((m) => m[2] === 'true' || m[2] === 'false').map((m) => m[1])
  .filter((k) => !['looked_again_note', 'made_promise', 'left_alone', 'n12_stood'].includes(k));
const n12 = compile('night12'), epi = compile('epilogue');
const shown12 = new Set(), shownEp = new Set(), seen12 = new Set(), seenEp = new Set(), gender = new Set();
const ends = new Map(), endWhy = new Map(), wrote = new Map(), viol = new Map();
const V = (m) => viol.set(m, (viol.get(m) || 0) + 1);
const sens12 = [], rand12 = [], sensEp = [], randEp = [];
let epiRuns = 0, resumes = 0, fuzzed = 0;
const gateOpen = { both: 0, noNote: 0, noPromise: 0, neither: 0 };
const MAY_WRITE = new Set(['epilogue_past', 'n12_stood', 'made_promise', 'left_alone', 'ending', 'looked_again_note', 'clue_note_date', 'item_banknote',
  'night', 'ride', 'ride_overall', 'town_water', 'town_crowd', 'town_resort', 'town_nengi']);

for (let w = 0; w < WALKS; w++) {
  const fuzz = w % 6 === 5; if (fuzz) fuzzed++;
  const seed = fuzz ? seedFuzz(boolVars) : seedValid();
  const sensible = w % 2 === 1;
  const opt = { w, vars, sensible, shown: shown12, choiceSeen: seen12, gender, examine: 0.2,
    wantLooks: 2 + Math.floor(rand() * 3), wantWaits: 1 + Math.floor(rand() * 9), noteFirst: coin(0.6), leaveP: 0.25 };
  const r = walk(n12, seed, opt);
  if (!r) continue;
  (sensible ? sens12 : rand12).push(r.st);
  const o = r.out, B = (k) => (k in seed ? seed[k] : DEFAULT[k]);
  // the ending is the one state.ink's rule gives for the incoming scores
  const exp = expected(seed, o.left_alone);
  if (o.ending !== exp) V(`ending is ${ENDING[o.ending]}, the scores say ${ENDING[exp]}`);
  if (o.ending !== r.endingNow) V('ending differs from ending_now() at the end');
  if (r.last !== 'TITLE: ' + ENDING[o.ending]) V(`last card "${r.last}" does not name the ending ${ENDING[o.ending]}`);
  if (o.n12_stood === o.left_alone) V('n12_stood should be true exactly when Tari did not leave alone');
  if (o.left_alone && o.made_promise) V('left alone after the promise');
  if (o.left_alone && r.st.notedBeforeLeaving) V('let go of the rope after looking again at the note');
  if (o.item_banknote !== true) V('item_banknote not true at the end');
  if (r.epilogueOpen !== (o.looked_again_note && o.made_promise && !o.left_alone)) V('epilogue_open() disagrees with its three flags');
  for (const k of vars) if (!MAY_WRITE.has(k) && o[k] !== B(k)) { V(`night 12 changed ${k}`); }
  for (const k of ['n12_stood', 'made_promise', 'left_alone', 'looked_again_note']) wrote.set(`${k}=${o[k]}`, (wrote.get(`${k}=${o[k]}`) || 0) + 1);
  const key = ENDING[o.ending] + (fuzz ? ' (fuzzed state)' : '');
  ends.set(key, (ends.get(key) || 0) + 1);
  if (!fuzz) {
    const P = (seed.boma_evidence >= 1) + !!seed.proof_halima + !!seed.proof_wariso + !!seed.proof_ledger;
    const T = !!seed.trust_risi + !!seed.trust_couple + !!seed.trust_gate + !!seed.trust_sunny + !!seed.trust_dauda;
    const gate = seed.boma_job !== 1 || seed.boma_goes_anyway || seed.halima_state === 1 || seed.halima_state === 3;
    const e = endWhy.get(o.ending) || { n: 0, pMin: 9, pMax: -1, tMin: 9, tMax: -1, gateYes: 0, gateNo: 0, epi: 0 };
    e.n++; e.pMin = Math.min(e.pMin, P); e.pMax = Math.max(e.pMax, P); e.tMin = Math.min(e.tMin, T); e.tMax = Math.max(e.tMax, T);
    gate ? e.gateYes++ : e.gateNo++; if (r.epilogueOpen) e.epi++;
    endWhy.set(o.ending, e);
  }
  if (!o.left_alone) {
    if (o.looked_again_note && o.made_promise) gateOpen.both++; else if (o.made_promise) gateOpen.noNote++;
    else if (o.looked_again_note) gateOpen.noPromise++; else gateOpen.neither++;
  }
  // resume from a random save point of every tenth walk: same ending, no dead end
  if (w % 10 === 0 && r.st.saves.length) {
    const s = pick(r.st.saves);
    const r2 = walk(n12, s.vars, { w, vars, resume: s.path, examine: 0 });
    resumes++;
    if (r2 && s.path !== 'recap' && s.path !== 'jetty' && r2.out.ending !== o.ending) V(`resume at ${s.path} gave ${ENDING[r2.out.ending]}, the walk gave ${ENDING[o.ending]}`);
    if (r2 && r2.out.left_alone !== o.left_alone && s.path !== 'recap' && s.path !== 'jetty') V(`resume at ${s.path} changed left_alone`);
  }
  // the true last scene, from the state night 12 left
  if (r.epilogueOpen) {
    const seed2 = { ...o }; delete seed2.ride; delete seed2.ride_overall;
    const e = walk(epi, seed2, { w, vars, sensible, shown: shownEp, choiceSeen: seenEp, gender });
    if (!e) continue;
    epiRuns++; (sensible ? sensEp : randEp).push(e.st);
    if (e.last !== 'TITLE: The Last Ferry') V(`epilogue ended on "${e.last}"`);
    for (const k of vars) if (!['night', 'ride', 'ride_overall', 'town_water', 'town_crowd', 'town_resort', 'town_nengi', 'epilogue_past'].includes(k) && e.out[k] !== o[k]) V(`the epilogue changed ${k}`);
    if (w % 10 === 0 && e.st.saves.length) { const s = pick(e.st.saves); walk(epi, s.vars, { w, vars, resume: s.path }); resumes++; }
  }
}

// ---- report --------------------------------------------------------------------
const writtenOf = (f) => [...new Set(f.src.split('\n').map((l) => l.trim().replace(/^-\s+/, '')).filter((l) => /^[A-Z][A-Z ]*[A-Z]:/.test(l)).map((l) => l.replace(/\s+#.*$/, '').trim()))];
const labelsOf = (f) => [...new Set([...f.src.matchAll(/^\s*[*+]+\s*(?:\{[^}]*\}\s*)*\[([^\]#]+?)\s*(?:#[^\]]*)?\]/gm)].map((m) => m[1].trim()))];
const agg = (arr, f) => { if (!arr.length) return 'none'; const a = arr.map(f); return `min ${Math.min(...a).toFixed(1)}, mean ${(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1)}, max ${Math.max(...a).toFixed(1)}`; };
let bad = false;
console.log(`night 12: ${WALKS} walks (${WALKS - fuzzed} from valid route-table states, ${fuzzed} from fuzzed states); half random, half "sensible player"`);
console.log(`  sensible player  lines: ${agg(sens12, (s) => s.lines)} | spoken: ${agg(sens12, (s) => s.spoken)} | choices: ${agg(sens12, (s) => s.choices)}`);
console.log(`  sensible player  story minutes: ${agg(sens12, (s) => s.secs / 60)}`);
console.log(`  random walker    story minutes: ${agg(rand12, (s) => s.secs / 60)}`);
{ const legs = {}; const ws = sens12.filter((s) => s.phases.length === 8 && s.lines > 120);
  for (const s of ws) for (const [k, d] of Object.entries(s.by)) { legs[k] = legs[k] || { secs: 0, lines: 0 }; legs[k].secs += d.secs; legs[k].lines += d.lines; }
  console.log('  sensible player, by leg (mean lines / minutes, walks that did not leave alone): ' + Object.entries(legs).map(([k, d]) => `${k} ${(d.lines / ws.length).toFixed(0)}/${(d.secs / ws.length / 60).toFixed(1)}`).join(', ')); }
console.log('  endings reached:');
for (const [k, n] of [...ends].sort()) console.log(`    ${k.padEnd(34)} ${n}`);
console.log('  conditions seen for each ending (valid states only):');
for (const [e, d] of [...endWhy].sort()) console.log(`    ${ENDING[e].padEnd(16)} n=${d.n}  proof ${d.pMin}..${d.pMax}  trust ${d.tMin}..${d.tMax}  gate reachable: yes ${d.gateYes}, no ${d.gateNo}  epilogue open: ${d.epi}`);
console.log(`  true last scene (walks that did not leave alone): note+promise ${gateOpen.both} (open) | promise only ${gateOpen.noNote} | note only ${gateOpen.noPromise} | neither ${gateOpen.neither}`);
console.log(`  what night 12 wrote: ${[...wrote].sort().map(([k, n]) => `${k} x${n}`).join(', ')}`);
console.log(`  resumes from a save point: ${resumes}`);
for (const [f, shown, seen] of [[n12, shown12, seen12], [epi, shownEp, seenEp]]) {
  const written = writtenOf(f), never = written.filter((l) => !shown.has(l));
  const labels = labelsOf(f), neverC = labels.filter((l) => !seen.has(l));
  console.log(`  ${f.name}: written lines ${written.length}, never shown ${never.length}; choice labels ${labels.length}, never taken ${neverC.length}`);
  for (const l of never) console.log('    NEVER SHOWN: ' + l);
  for (const l of neverC) console.log('    NEVER TAKEN: ' + l);
  if (never.length || neverC.length) bad = true;
}
console.log(`epilogue: ${epiRuns} walks, each from the state its night 12 left`);
console.log(`  sensible player  lines: ${agg(sensEp, (s) => s.lines)} | spoken: ${agg(sensEp, (s) => s.spoken)} | story minutes: ${agg(sensEp, (s) => s.secs / 60)}`);
console.log(`  random walker    story minutes: ${agg(randEp, (s) => s.secs / 60)}`);
console.log(`  lines that put a gendered word beside "Tari" (read each one): ${gender.size}`);
for (const g of gender) console.log('    ' + g);
console.log(`  state checks: ${viol.size ? 'VIOLATIONS' : 'no violations'}`);
for (const [m, n] of viol) console.log(`    [x${n}] ${m}`);
if (process.argv.includes('--cues')) { console.log('cues used:'); for (const [c, f] of [...cues].sort()) console.log(`  #${c}  (${f})`); }
if (problems.size) { console.log(`PROBLEMS: ${problems.size}`); for (const [m, n] of problems) console.log(`  [x${n}] ${m}`); }
if (problems.size || viol.size || bad) process.exit(1);
console.log('ok: no dead ends, no runtime errors, every written line and choice of both files shown from some state, all four endings and the epilogue reached, state as state.ink says.');
