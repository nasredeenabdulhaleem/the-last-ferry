// Seeded walker for nights 4 and 5 (a copy of ../check/walk.mjs, plus):
//   * before each walk it sets a random VALID combination of the earlier
//     nights' variables (what nights 1..N-1 can leave behind per state.ink);
//   * half the walks play the jetty like a person (look at everybody once,
//     seat three, ring the bell), which gives an honest play time;
//   * it checks the night's outcome against state.ink and the route table;
//   * it lists every written line that no walk ever showed.
// Usage, from the repo root:
//     node story/notes/n04-n05-seeded-walk.mjs night04 [walks=3000]
// Read-only. Exit code 0 = clean.
import * as ink from 'inkjs/full';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const storyDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const name = (process.argv[2] || 'night01').replace(/\.ink$/, '');
const WALKS = Number(process.argv[3] || 3000);
const NN = Number((name.match(/night(\d\d)/) || [])[1] || 0);
const HARD_WORDS = 22, SOFT_WORDS = 20, CHOICE_WORDS = 8;

const SPEAKERS = ['TARI', 'DAUDA', 'MAMA RISI', 'GIRL', 'NENGI', 'BOMA', 'HALIMA', 'OTHER HALIMA', 'KUNLE',
  'IFEOMA', 'SUNNY', 'ANNOUNCER', 'ESE', 'WARISO', 'BLESSING', 'OTHER TARI', 'PAPA EBI', 'ZAINAB', 'FELIX', 'TONYE'];
const KINDS = ['DIR', 'LEDGER', 'SOUND', 'TITLE'];
const PHASES = ['recap', 'jetty', 'boarding', 'crossing', 'fog', 'shore', 'dawn', 'lastbeat'];
const TAGS = { // tag -> allowed number of arguments
  phase: [1], save: [1], cam: [1, 2], clock: [1], route: [1], act: [2], look: [2], sfx: [1], music: [1],
  radio: [0, 1], clue: [1], item: [1], drop: [1], fare: [1], show: [1], hide: [1], do: [1], beat: [0, 1],
  losable: [0], hand: [1], card: [1],
};
const CHOICE_TAGS = ['silence', 'hotspot', 'seat', 'unseat', 'mark', 'dawn', 'ask', 'go'];
const DO = ['cast_off', 'enter_fog', 'leave_fog', 'dock', 'open_ledger', 'close_ledger'];

const problems = new Map();
const problem = (m) => problems.set(m, (problems.get(m) || 0) + 1);

// ---- compile -----------------------------------------------------------
const file = path.join(storyDir, name + '.ink');
const src = fs.readFileSync(file, 'utf8');
const issues = [];
// ledger.ink puts its INCLUDE lines below a knot, and ink then loses every knot of the
// included ledger/nNN.ink files (they compile, but ChoosePathString cannot find them).
// Unless --as-is is given, this helper compiles against a corrected copy held in memory
// (the same lines, moved above the first knot) so that the examine knots can be tested.
const AS_IS = process.argv.includes('--as-is');
const hoist = (t) => { const L = t.split('\n'), inc = L.filter((l) => /^INCLUDE /.test(l)), rest = L.filter((l) => !/^INCLUDE /.test(l));
  const i = rest.findIndex((l) => /^===/.test(l)); return [...rest.slice(0, i), ...inc, '', ...rest.slice(i)].join('\n'); };
const fh = { ResolveInkFilename: (f) => path.resolve(storyDir, f),
  LoadInkFileContents: (f) => { const t = fs.readFileSync(f, 'utf8'); return !AS_IS && path.basename(f) === 'ledger.ink' ? hoist(t) : t; } };
const opts = new ink.CompilerOptions(name + '.ink', [], true, (m, t) => issues.push(m), fh);
let json;
try {
  const compiled = new ink.Compiler(src, opts).Compile();
  json = compiled && compiled.ToJson();
} catch (e) { issues.push(String(e.message || e)); }
if (issues.length || !json) {
  console.error(`COMPILE: ${issues.length} error(s)/warning(s)`);
  for (const i of issues) console.error('  ' + i);
  process.exit(1);
}
console.log(`compile: ${name}.ink ok, 0 errors, 0 warnings (${(json.length / 1024).toFixed(1)} KiB json)`);

// ---- static: knots and stitches in this night and in ledger.ink ----------
function paths(text) {
  const out = []; let knot = null;
  for (const line of text.split('\n')) {
    let m;
    if ((m = line.match(/^\s*={2,}\s*(function\s+)?(\w+)/))) { knot = m[1] ? null : m[2]; if (knot) out.push(knot); }
    else if ((m = line.match(/^\s*=\s*(\w+)/)) && knot) out.push(knot + '.' + m[1]);
  }
  return out;
}
// unlike ../check/walk.mjs, follow ledger.ink's INCLUDEs into ledger/nNN.ink
let ledgerSrc = fs.readFileSync(path.join(storyDir, 'ledger.ink'), 'utf8');
for (const m of ledgerSrc.matchAll(/^INCLUDE\s+(\S+)/gm)) ledgerSrc += '\n' + fs.readFileSync(path.join(storyDir, m[1]), 'utf8');
const stateSrc = fs.readFileSync(path.join(storyDir, 'state.ink'), 'utf8');
const nightPaths = paths(src);
const ledgerPaths = paths(ledgerSrc);
for (const p of PHASES) if (!nightPaths.includes(p)) problem(`missing phase knot: ${p}`);
const itemVars = [...stateSrc.matchAll(/^VAR (item_\w+)/gm)].map((m) => m[1]);
const stateVars = new Set([...stateSrc.matchAll(/^VAR (\w+)/gm)].map((m) => m[1]));
for (const m of src.matchAll(/^\s*VAR\s+(\w+)/gm)) problem(`VAR declared outside state.ink: ${m[1]}`);

// ---- walk ----------------------------------------------------------------
const visited = new Set(), choiceSeen = new Map(), cues = new Map();
const emitted = new Set(), combos = new Map(), directMins = [], missingKnots = new Set(), lostKnots = new Set();
const pickOf = (a) => a[Math.floor(rand() * a.length)];
const coin = (p = 0.5) => rand() < p;
// A random valid state as nights 1..upTo can leave it (state.ink, README table).
function seed(v, upTo) {
  const S = {};
  // night 1
  S.n01_seat1 = 1; S.n01_seat2 = 2; S.n01_seat3 = 3; S.n01_carried = true;
  S.n01_mark = pickOf([0, 1, 2, 3]); S.n01_right = S.n01_mark === 3;
  S.n01_dawn = pickOf([1, 2]); S.n01_fish = coin(); S.n01_kind_to_girl = coin(); S.n01_father_marked = true;
  S.item_banknote = true; S.item_old_page = true;
  S.clue_note_date = coin(); S.clue_no_ticket = coin(); S.clue_knows_boat = coin();
  S.dauda_bond = 1;
  // night 2
  S.n02_dawn = pickOf([1, 2, 3]); S.n02_carried = coin(0.75);
  S.n02_mark = pickOf([0, 1, 17, 18]); S.n02_right = S.n02_carried && S.n02_mark === 1;
  S.town_shop = S.n02_dawn === 3 ? 1 : 0; S.risi_by_water = S.n02_dawn !== 3; S.trust_risi = S.n02_dawn === 1;
  S.item_burned_key = coin(0.8);
  S.clue_smoke_smell = coin(); S.clue_shop_lit = coin(); S.clue_burned_key = S.item_burned_key && coin();
  S.dauda_bond += coin() ? 1 : 0;
  // night 3
  S.n03_dawn = pickOf([1, 2, 3]); S.n03_carried = coin(0.75); S.n03_ifeoma_aboard = coin();
  S.n03_mark = pickOf([0, 6, 7, 19]); S.n03_right = S.n03_carried && S.n03_mark === 6;
  S.town_wedding = S.n03_dawn; S.trust_couple = S.n03_dawn !== 3;
  S.item_letter = S.n03_dawn !== 1 && coin(0.7);
  S.clue_muddy_suit = coin(); S.clue_third_step = S.n03_carried && coin(); S.clue_packed_bag = coin();
  S.dauda_bond += coin() ? 1 : 0;
  S.dauda_bond_night = pickOf([1, 2, 3]);
  if (upTo >= 4) {
    S.n04_dawn = pickOf([1, 2, 3, 4]); S.n04_carried = coin(0.75);
    S.n04_mark = pickOf([0, 4, 8, 17, 18, 19]); S.n04_right = S.n04_carried && S.n04_mark === 8;
    S.trust_gate = S.n04_dawn !== 4; S.town_nengi = S.n04_dawn === 4 ? 1 : 0;
    S.item_coins = true; S.clue_coins = coin(); S.clue_wet_sleeves = coin(); S.clue_yellow_boots = coin();
    if (coin()) { S.dauda_bond += 1; S.dauda_bond_night = 4; }
  }
  for (const k of Object.keys(S)) { if (!stateVars.has(k)) throw new Error('seed names unknown variable ' + k); v[k] = S[k]; }
  return S;
}
// What the night must leave behind (state.ink section 8 and the route table).
function outcome(v, S) {
  const bad = (m) => problem('outcome: ' + m);
  const seats = [v[`n0${NN}_seat1`], v[`n0${NN}_seat2`], v[`n0${NN}_seat3`]];
  if (seats.includes(0) || new Set(seats).size !== 3) bad(`seats not three different people: ${seats}`);
  for (const k of ['trust_risi', 'trust_couple', 'trust_gate']) if (S[k] && !v[k]) bad(`${k} was taken away`);
  if (NN === 4) {
    const d = v.n04_dawn;
    if (!seats.every((x) => [8, 17, 18, 19].includes(x) || (x === 5 && ![1, 2].includes(S.town_wedding)))) bad(`unexpected person in a seat: ${seats}`);
    if (v.n04_carried !== seats.includes(8)) bad('n04_carried does not match the seats');
    if (v.n04_right !== (v.n04_mark === 8)) bad('n04_right does not match the mark');
    if (v.n04_mark !== 0 && v.n04_mark !== 4 && !seats.includes(v.n04_mark)) bad('marked somebody not aboard');
    if (v.trust_gate !== (d !== 4)) bad(`trust_gate ${v.trust_gate} after dawn ${d}`);
    if (v.town_nengi !== (d === 4 ? 1 : 0)) bad(`town_nengi ${v.town_nengi} after dawn ${d}`);
    if (!v.item_coins) bad('item_coins not granted');
    if (v.town_wedding !== S.town_wedding || v.town_shop !== S.town_shop) bad('an earlier town value changed');
    if (v.dauda_bond > S.dauda_bond + 1) bad('dauda_bond rose by more than one');
  }
  if (NN === 5) {
    const d = v.n05_dawn;
    if (!seats.every((x) => [9, 1, 20, 19].includes(x))) bad(`unexpected person in a seat: ${seats}`);
    if (v.n05_carried !== seats.includes(9)) bad('n05_carried does not match the seats');
    if (v.n05_right !== (v.n05_mark === 9)) bad('n05_right does not match the mark');
    if (v.n05_mark !== 0 && !seats.includes(v.n05_mark)) bad('marked somebody not aboard');
    if (v.boma_evidence !== ({ 1: 2, 2: 1, 3: 0 })[d]) bad(`boma_evidence ${v.boma_evidence} after dawn ${d}`);
    if (v.boma_job !== ({ 1: 1, 2: 0, 3: 2 })[d]) bad(`boma_job ${v.boma_job} after dawn ${d}`);
    if (v.trust_gate !== (S.trust_gate || d === 1 || d === 2)) bad(`trust_gate ${v.trust_gate} after dawn ${d}`);
    if (v.item_photos !== (d === 1)) bad('item_photos wrong');
    if (v.item_gate_log !== (d === 2)) bad('item_gate_log wrong');
    if (!v.item_old_ledger) bad('item_old_ledger not granted');
    if (!v.clue_eleven_fares) bad('clue_eleven_fares not set');
    if (v.n05_key_returned) {
      if (!S.item_burned_key) bad('key returned that was never held');
      if (v.item_burned_key) bad('key returned but still in the ledger');
      if (!v.trust_risi) bad('key returned without trust_risi');
    } else if (v.item_burned_key !== S.item_burned_key || v.trust_risi !== S.trust_risi) bad('key or trust_risi changed without the return');
    if (v.town_nengi !== S.town_nengi || v.n04_dawn !== S.n04_dawn) bad('a night-4 value changed');
    if (v.dauda_bond > S.dauda_bond + 1) bad('dauda_bond rose by more than one');
  }
  const key = NN === 4 ? `wedding ${S.town_wedding} shop ${S.town_shop} | carried ${v.n04_carried} dawn ${v.n04_dawn}`
    : `n4dawn ${S.n04_dawn} shop ${S.town_shop} key ${S.item_burned_key ? 1 : 0} | carried ${v.n05_carried} dawn ${v.n05_dawn} returned ${v.n05_key_returned ? 1 : 0}`;
  combos.set(key, (combos.get(key) || 0) + 1);
}
const stats = [];
let rnd = 12345;
const rand = () => ((rnd = (rnd * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const words = (t) => t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

function checkLine(text, tags, st, where) {
  for (const t of tags) {
    const [k, ...args] = t.split(':');
    if (!(k in TAGS)) { problem(`unknown tag "#${t}"`); continue; }
    if (!TAGS[k].includes(args.length)) problem(`tag "#${t}" has ${args.length} argument(s)`);
    if (['act', 'look', 'sfx', 'cam', 'music', 'show', 'hide'].includes(k)) cues.set(t, (cues.get(t) || 0) + 1);
    if (k === 'do' && !DO.includes(args[0])) problem(`unknown engine action "#${t}"`);
    if (k === 'clue' && st.story.variablesState['clue_' + args[0]] !== true) problem(`#${t} without clue_${args[0]} = true first`);
    if (k === 'item' && st.story.variablesState['item_' + args[0]] !== true) problem(`#${t} without item_${args[0]} = true first`);
    if (k === 'phase') {
      if (!PHASES.includes(args[0])) problem(`unknown phase ${args[0]}`);
      if (PHASES.indexOf(args[0]) < PHASES.indexOf(st.phase)) problem(`phase ${args[0]} after ${st.phase}`);
      if (!tags.includes('save:' + args[0])) problem(`#phase:${args[0]} without #save:${args[0]} on the same line`);
      st.phase = args[0]; st.phases.push(args[0]);
    }
    if (k === 'save' && !nightPaths.includes(args[0])) problem(`#${t} names no knot or stitch`);
  }
  const line = text.trim();
  if (!line) { if (tags.length) problem(`tags on an empty line: ${tags.join(' ')}`); return; }
  const m = line.match(/^([A-Z][A-Z ]*[A-Z]):\s*(.*)$/);
  if (!m) { problem(`line without a speaker or kind: "${line}"`); return; }
  const [, who, body] = m;
  if (!SPEAKERS.includes(who) && !KINDS.includes(who)) problem(`unknown speaker "${who}"`);
  if (!body) problem(`empty line for ${who}`);
  const n = words(body);
  if (n > HARD_WORDS) problem(`${n} words (max ${HARD_WORDS}): "${line}"`);
  else if (n > SOFT_WORDS) st.soft.add(`${n} words: "${line}"`);
  if (/[{}|\[\]]/.test(body)) problem(`ink punctuation leaked into text: "${line}"`);
  if (tags.includes('losable') && tags.some((t) => /^(clue|item|fare|phase|save|do|card|drop):?/.test(t)))
    problem(`#losable on a line that carries state: "${line}"`);
  if (tags.includes('radio') && !['SUNNY', 'ANNOUNCER'].includes(who)) problem(`#radio on a line by ${who}`);
  const spoken = SPEAKERS.includes(who);
  st.lines++; st.words += n;
  if (spoken) { st.spoken++; st.spokenWords += n; st.secs += 1.0 + n * 0.36; }
  else if (who === 'DIR') { st.dir++; st.secs += 2.6; }
  else { st.secs += 2.4 + n * 0.3; }
  for (const t of tags) {
    if (t === 'beat') st.secs += 1.5; if (t === 'beat:long') st.secs += 3;
    if (t.startsWith('do:')) st.secs += 7;
  }
}

function examine(st) {
  const s = st.story, v = s.variablesState;
  const held = itemVars.filter((i) => v[i] === true);
  if (!held.length) return;
  const item = held[Math.floor(rand() * held.length)].slice(5);
  // objects of other nights: their examine knots belong to other writers and may not exist yet
  if (!ledgerPaths.includes('examine_' + item)) { missingKnots.add('examine_' + item); return; }
  if (AS_IS && !['banknote', 'old_page'].includes(item)) { lostKnots.add('examine_' + item); return; }
  const secsBefore = st.secs; // looking in the ledger is the player's own time: keep it out of the play time
  s.SwitchFlow('ledger');
  s.ChoosePathString('examine_' + item);
  let n = 0;
  while (s.canContinue) { const t = s.Continue(); checkLine(t, s.currentTags || [], st, 'ledger'); emitted.add(t.trim()); n++; }
  if (s.currentChoices.length) problem(`examine_${item} offers choices`);
  if (n > 4) problem(`examine_${item} runs to ${n} lines (max 4)`);
  s.RemoveFlow('ledger');
  st.secs = secsBefore;
}

for (let w = 0; w < WALKS; w++) {
  const story = new ink.Story(json);
  // one walk in twenty starts from state.ink's defaults, as ../check/walk.mjs does
  const seeded = w % 20 === 19 ? Object.fromEntries([...stateVars].map((k) => [k, story.variablesState[k]])) : seed(story.variablesState, NN - 1);
  const direct = w % 2 === 0, done = new Set();
  const st = { story, phase: PHASES[0], phases: [], lines: 0, words: 0, spoken: 0, spokenWords: 0, dir: 0, secs: 0, choices: 0, soft: new Set() };
  story.onError = (m) => problem(`runtime: ${m}`);
  // Walk styles: all smooth, all rough, mixed; talkative, silent, mixed.
  const rideMode = w % 3, talkMode = Math.floor(w / 3) % 3;
  let steps = 0, ended = false;
  for (;;) {
    while (story.canContinue) {
      story.variablesState['ride'] = rideMode === 0 ? 1 : rideMode === 1 ? 0 : (rand() < 0.5 ? 1 : 0);
      const text = story.Continue();
      checkLine(text, story.currentTags || [], st, 'main');
      emitted.add(text.trim());
      if (++steps > 5000) { problem('walk did not end in 5000 lines (loop?)'); break; }
    }
    if (steps > 5000) break;
    const cs = story.currentChoices;
    if (!cs.length) { ended = true; break; }
    // choice-set rules
    const kinds = cs.map((c) => (c.tags || []).map((t) => t.split(':')[0]));
    for (const c of cs) {
      for (const t of c.tags || []) if (!CHOICE_TAGS.includes(t.split(':')[0])) problem(`unknown choice tag "#${t}" on "${c.text}"`);
      if (words(c.text) > CHOICE_WORDS) problem(`choice label over ${CHOICE_WORDS} words: "${c.text}"`);
      if (!c.text.trim()) problem('choice with no label');
    }
    const replies = kinds.filter((k) => k.length === 0 || k.includes('silence')).length;
    const silences = kinds.filter((k) => k.includes('silence')).length;
    const plain = kinds.filter((k) => k.length === 0).length;
    if (plain > 0 && silences !== 1) problem(`reply choices without exactly one #silence: ${cs.map((c) => c.text).join(' / ')}`);
    if (silences > 0 && replies !== cs.length) problem(`#silence mixed with world choices: ${cs.map((c) => c.text).join(' / ')}`);
    if (plain > 3) problem(`more than three replies: ${cs.map((c) => c.text).join(' / ')}`);
    if (rand() < 0.35) examine(st);
    let pick = Math.floor(rand() * cs.length);
    if (direct && kinds.some((k) => k.includes('hotspot'))) {
      // look at everybody once, then ring the bell
      const fresh = cs.map((c, i) => i).filter((i) => !done.has(cs[i].text) && !/bell/i.test(cs[i].text));
      const bell = cs.findIndex((c) => /bell/i.test(c.text));
      pick = fresh.length ? fresh[Math.floor(rand() * fresh.length)] : bell >= 0 ? bell : pick;
      done.add(cs[pick].text);
    } else if (direct && kinds.some((k) => k.includes('go'))) {
      const seat = kinds.findIndex((k) => k.includes('seat'));
      const back = kinds.findIndex((k) => k.includes('go'));
      const other = kinds.findIndex((k) => k.includes('ask'));
      pick = other >= 0 && rand() < 0.5 ? other : seat >= 0 && rand() < 0.7 ? seat : back;
    }
    const si = kinds.findIndex((k) => k.includes('silence'));
    if (si >= 0 && talkMode === 1) pick = si;
    if (si >= 0 && talkMode === 0 && pick === si) pick = (si + 1) % cs.length;
    const key = st.phase + ' | ' + cs[pick].text;
    for (const c of cs) { const k = st.phase + ' | ' + c.text; if (!choiceSeen.has(k)) choiceSeen.set(k, 0); }
    choiceSeen.set(key, choiceSeen.get(key) + 1);
    st.choices++; st.secs += kinds[pick].length && !kinds[pick].includes('silence') ? 5 : 3.5;
    story.ChooseChoiceIndex(pick);
  }
  if (ended) {
    if (st.phase !== 'lastbeat') problem(`walk stopped in phase "${st.phase}" (dead end)`);
    if (!/^TITLE:/.test((story.currentText || '').trim())) problem(`walk did not end on a TITLE card: "${(story.currentText || '').trim()}"`);
    for (const p of PHASES) if (!st.phases.includes(p)) problem(`walk never entered phase ${p}`);
  }
  for (const p of [...nightPaths, ...ledgerPaths]) if (story.state.VisitCountAtPathString(p) > 0) visited.add(p);
  const vs = story.variablesState;
  for (const v of stateVars) { const t = typeof vs[v]; if (t !== 'number' && t !== 'boolean') problem(`variable ${v} is a ${t}`); }
  const nn = name.match(/night(\d\d)/);
  if (nn && nn[1] !== '12') { if (!vs[`n${nn[1]}_dawn`]) problem(`n${nn[1]}_dawn not set by the end`); }
  if (ended) {
    outcome(vs, seeded); if (direct) directMins.push(st.secs / 60);
    // the night's own objects, examined once the night is over (no choice point may follow the grant)
    for (const i of AS_IS ? [] : itemVars.filter((i) => vs[i] === true && ledgerPaths.includes('examine_' + i.slice(5)))) {
      for (let k = 0; k < 2; k++) {
        story.SwitchFlow('ledger'); story.ChoosePathString('examine_' + i.slice(5));
        while (story.canContinue) { const t = story.Continue(); checkLine(t, story.currentTags || [], st, 'ledger'); emitted.add(t.trim()); }
        story.RemoveFlow('ledger');
      }
    }
  }
  stats.push(st);
}
// ledger knots are visited in a separate flow that is removed; count them by item reachability instead
const heldEver = new Set();
{
  const story = new ink.Story(json);
  for (const p of AS_IS ? paths(fs.readFileSync(path.join(storyDir, 'ledger.ink'), 'utf8')) : ledgerPaths) {
    try { story.SwitchFlow('probe'); story.ChoosePathString(p); let n = 0; while (story.canContinue && n++ < 50) story.Continue(); story.RemoveFlow('probe'); heldEver.add(p); }
    catch (e) { problem(`ledger knot ${p} fails: ${e.message}`); }
  }
}
// every written line of this night (and its ledger file) must have been shown by some walk
const written = (text) => text.split('\n').map((l) => l.trim()).filter((l) => /^[A-Z][A-Z ]*[A-Z]:/.test(l) && !l.includes('{'))
  .map((l) => l.replace(/\s+#.*$/, '').trim());
const mine = [...written(src), ...written(fs.readFileSync(path.join(storyDir, 'ledger', `n0${NN}.ink`), 'utf8'))];
for (const l of new Set(AS_IS ? written(src) : mine)) if (!emitted.has(l)) problem(`written line never shown in ${WALKS} seeded walks: ${l}`);
const unreached = nightPaths.filter((p) => !visited.has(p));
for (const p of unreached) problem(`never reached in ${WALKS} walks: ${p}`);
for (const [k, n] of choiceSeen) if (n === 0) problem(`choice never taken in ${WALKS} walks: ${k}`);

// ---- report ----------------------------------------------------------------
const agg = (f) => { const a = stats.map(f); return { min: Math.min(...a), avg: a.reduce((x, y) => x + y, 0) / a.length, max: Math.max(...a) }; };
const fmt = (o, d = 0) => `min ${o.min.toFixed(d)}, mean ${o.avg.toFixed(d)}, max ${o.max.toFixed(d)}`;
const total = src.split('\n').filter((l) => /^\s*[A-Z][A-Z ]*[A-Z]:/.test(l));
const srcWords = total.reduce((n, l) => n + words(l.replace(/#.*$/, '').replace(/^\s*[A-Z ]+:/, '')), 0);
console.log(`source: ${total.length} written lines, ${srcWords} words; ${nightPaths.length} knots and stitches; ${choiceSeen.size} choices`);
console.log(`walks: ${WALKS}`);
console.log(`  lines per play:        ${fmt(agg((s) => s.lines))}`);
console.log(`  spoken lines per play: ${fmt(agg((s) => s.spoken))}`);
console.log(`  spoken words per play: ${fmt(agg((s) => s.spokenWords))}`);
console.log(`  choices per play:      ${fmt(agg((s) => s.choices))}`);
console.log(`  story minutes (talk, acting, beats, choices; no free steering): ${fmt(agg((s) => s.secs / 60), 1)}`);
{ const a = directMins; console.log(`  played like a person (everybody looked at once, three seated): ${a.length} walks, minutes min ${Math.min(...a).toFixed(1)}, mean ${(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1)}, max ${Math.max(...a).toFixed(1)}`); }
console.log(`incoming state x outcome combinations seen: ${combos.size}`);
console.log(AS_IS ? `compiled against ledger.ink AS IT IS: knots in ledger/nNN.ink cannot be run (${[...lostKnots].join(', ') || 'none held'})`
  : 'compiled against ledger.ink with its INCLUDE lines moved above the first knot (in memory only; see header)');
if (missingKnots.size) console.log(`note: held objects whose examine knot is not written yet (other nights): ${[...missingKnots].join(', ')}`);
if (process.argv.includes('--combos')) for (const [k, n] of [...combos].sort()) console.log(`  ${k}: ${n}`);
const soft = new Set(stats.flatMap((s) => [...s.soft]));
if (soft.size) { console.log(`lines of 21 or 22 words (allowed, but trim if you can):`); for (const s of soft) console.log('  ' + s); }
if (process.argv.includes('--cues')) { console.log('cues used:'); for (const c of [...cues.keys()].sort()) console.log('  #' + c); }
if (problems.size) {
  console.error(`\nPROBLEMS: ${problems.size}`);
  for (const [m, n] of problems) console.error(`  [x${n}] ${m}`);
  process.exit(1);
}
console.log(`ok: no dead ends, every knot, stitch and choice reached, no line over ${HARD_WORDS} words.`);
