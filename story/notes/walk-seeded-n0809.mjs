// COPY of ../check/walk.mjs made by the night 8/9 writer, with three additions:
//   1. the ledger examine knots are read through ledger.ink's INCLUDEs (check/walk.mjs
//      reads ledger.ink only, so it cannot see story/ledger/nNN.ink);
//   2. --seed: before each walk, set a random VALID combination of the state earlier
//      nights leave behind (nights 1..N-1), so every recap and branch variant is walked;
//   3. line coverage: every written line of the night must be shown in some walk.
// Usage, from the repo root:  node story/notes/walk-seeded-n0809.mjs night08 900 [--seed]
// Story checker for night writers. Read-only: compiles one night in memory
// and random-walks it. Usage, from the repo root:
//     node story/check/walk.mjs night01 [walks=400]
// Exit code 0 = clean. See story/README.md, "Checklist".
import * as ink from 'inkjs/full';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const storyDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const name = (process.argv[2] || 'night01').replace(/\.ink$/, '');
const WALKS = Number(process.argv[3] || 400);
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
const fh = { ResolveInkFilename: (f) => path.resolve(storyDir, f), LoadInkFileContents: (f) => {
  let t = fs.readFileSync(f, 'utf8');
  // ledger.ink has its INCLUDE lines after its last knot. inkjs parses them as part of that knot and
  // silently drops every knot of the included files. Until ledger.ink is fixed (move the INCLUDE lines
  // above the first knot), this copy hoists them while loading, changing nothing on disk.
  if (path.basename(f) === 'ledger.ink' && !process.argv.includes('--no-hoist')) {
    const inc = t.split('\n').filter((l) => /^INCLUDE\s/.test(l));
    const firstKnot = t.search(/^===/m);
    if (inc.length && t.indexOf(inc[0]) > firstKnot) { hoisted = true; t = inc.join('\n') + '\n' + t.split('\n').filter((l) => !/^INCLUDE\s/.test(l)).join('\n'); }
  }
  return t; } };
let hoisted = false;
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
let ledgerSrc = fs.readFileSync(path.join(storyDir, 'ledger.ink'), 'utf8');
for (const m of [...ledgerSrc.matchAll(/^INCLUDE\s+(\S+)/gm)]) ledgerSrc += '\n' + fs.readFileSync(path.join(storyDir, m[1]), 'utf8');
const SEED = process.argv.includes('--seed');
const NIGHT = Number((name.match(/night(\d\d)/) || [0, 0])[1]);
const emitted = new Set();
const MINE = ['watch', 'recording', 'cap'];   // objects first granted on nights 8 and 9
const othersMissing = new Set();
const DIRECT = process.argv.includes('--direct');   // a player who does not dither on the jetty (for honest minutes)
const pick = (...a) => a[Math.floor(rand() * a.length)];
const coin = (p = 0.5) => rand() < p;
// A random but self-consistent history of nights 1..upTo, following state.ink and the README route table.
function seed(v, upTo) {
  const C = (n) => v[n] !== undefined ? v[n] : (() => { throw new Error('no const ' + n); })();
  const set = (k, val) => { if (!stateVars.has(k)) throw new Error('no var ' + k); v[k] = val; };
  const K = { NOBODY: 0, RISI: 1, DAUDA: 2, GIRL: 3, NENGI: 4, KUNLE: 5, KUNLE2: 6, IFEOMA: 7, ESE: 8, BOMA: 9, HALIMA: 10, HALIMA2: 11, SUNNY: 12, WARISO: 13, EBI: 17, ZAINAB: 18, FELIX: 19, TONYE: 20 };
  const seats = (n, must, pool, carriedId) => {
    const p = [...pool]; const out = [];
    const carried = carriedId ? coin(0.7) : false;
    if (carried) out.push(carriedId);
    for (const m of must) out.push(m);
    while (out.length < 3 && p.length) out.push(p.splice(Math.floor(rand() * p.length), 1)[0]);
    const nn = String(n).padStart(2, '0');
    set(`n${nn}_seat1`, out[0] || 0); set(`n${nn}_seat2`, out[1] || 0); set(`n${nn}_seat3`, out[2] || 0);
    set(`n${nn}_carried`, carried);
    const mark = coin(0.25) ? 0 : pick(...out);
    set(`n${nn}_mark`, mark); set(`n${nn}_right`, carried && mark === carriedId);
    return out;
  };
  let bond = 0; const bondNight = () => { if (coin(0.6)) bond++; };
  if (upTo >= 1) { seats(1, [K.RISI, K.DAUDA, K.GIRL], [], 0); set('n01_carried', true); set('n01_right', v.n01_mark === K.GIRL);
    set('n01_dawn', pick(1, 2)); set('n01_fish', coin()); set('n01_kind_to_girl', coin()); set('n01_father_marked', true);
    set('item_banknote', true); set('item_old_page', true); set('clue_note_date', coin()); set('clue_no_ticket', coin()); set('clue_knows_boat', coin()); bondNight(); }
  if (upTo >= 2) { seats(2, [], [K.DAUDA, K.EBI, K.ZAINAB, K.TONYE], K.RISI); const d = pick(1, 2, 3); set('n02_dawn', d);
    set('town_shop', d === 3 ? 1 : 0); set('risi_by_water', d !== 3); if (d === 1) set('trust_risi', true); set('item_burned_key', true); bondNight(); }
  if (upTo >= 3) { const s3 = seats(3, [], [K.IFEOMA, K.EBI, K.ZAINAB, K.FELIX], K.KUNLE2); const d = pick(1, 2, 3); set('n03_dawn', d);
    set('town_wedding', d); if (d !== 3) set('trust_couple', true); set('item_letter', d !== 1); set('n03_ifeoma_aboard', s3.includes(K.IFEOMA)); bondNight(); }
  if (upTo >= 4) { seats(4, [], [K.EBI, K.ZAINAB, K.TONYE, K.DAUDA], K.ESE); const d = pick(1, 2, 3, 4); set('n04_dawn', d);
    if (d !== 4) set('trust_gate', true); else set('town_nengi', 1); set('item_coins', true); bondNight(); }
  if (upTo >= 5) { seats(5, [], [K.RISI, K.EBI, K.FELIX, K.TONYE], K.BOMA); const d = pick(1, 2, 3); set('n05_dawn', d);
    if (d === 1) { set('boma_evidence', 2); set('boma_job', 1); set('trust_gate', true); set('item_photos', true); }
    if (d === 2) { set('boma_evidence', 1); set('trust_gate', true); set('item_gate_log', true); }
    if (d === 3) set('boma_job', 2);
    set('item_old_ledger', true);
    if (coin(0.4)) { set('n05_key_returned', true); set('trust_risi', true); set('item_burned_key', false); } bondNight(); }
  if (upTo >= 6) { seats(6, [], [K.HALIMA, K.ZAINAB, K.EBI, K.TONYE], K.HALIMA2); const d = pick(1, 2, 3); set('n06_dawn', d);
    if (d === 1) { set('proof_halima', true); set('item_report', true); set('halima_state', 2); } else set('halima_state', 1);
    if (d === 3) set('boma_evidence', Math.min(2, v.boma_evidence + 1));
    set('item_ticket', true); if (coin(0.4)) set('proof_ledger', true); bondNight(); }
  if (upTo >= 7) { const s7 = seats(7, [], [K.KUNLE, K.EBI, K.ZAINAB, K.FELIX], K.SUNNY); const d = pick(1, 2, 3); set('n07_dawn', d);
    if (d === 1) { set('town_radio', 1); set('trust_sunny', true); set('proof_halima', true); }
    if (d === 3) { set('town_radio', 2); set('trust_sunny', true); set('item_transmitter', true); }
    if (s7.includes(K.KUNLE)) set('trust_couple', true);
    set('item_sunny_note', true); if (coin(0.4)) set('proof_ledger', true); bondNight(); }
  if (upTo >= 8) { seats(8, [], [K.FELIX, K.EBI, K.ZAINAB], K.WARISO); const d = pick(1, 2, 3); set('n08_dawn', d); set('wariso_state', d);
    set('item_watch', d !== 2); if (d === 1) { set('proof_wariso', true); set('item_recording', true); }
    if (d === 2 && v.boma_job === 1) set('boma_job', 0);
    set('clue_one_shoe', coin()); set('clue_balcony', true); set('clue_small_one', true); bondNight(); }
  set('dauda_bond', bond); set('dauda_bond_night', bond ? upTo : 0);
}
const stateSrc = fs.readFileSync(path.join(storyDir, 'state.ink'), 'utf8');
const nightPaths = paths(src);
const ledgerPaths = paths(ledgerSrc);
for (const p of PHASES) if (!nightPaths.includes(p)) problem(`missing phase knot: ${p}`);
const itemVars = [...stateSrc.matchAll(/^VAR (item_\w+)/gm)].map((m) => m[1]);
const stateVars = new Set([...stateSrc.matchAll(/^VAR (\w+)/gm)].map((m) => m[1]));
for (const m of src.matchAll(/^\s*VAR\s+(\w+)/gm)) problem(`VAR declared outside state.ink: ${m[1]}`);

// ---- walk ----------------------------------------------------------------
const visited = new Set(), choiceSeen = new Map(), cues = new Map();
const stats = [];
let rnd = 12345;
const rand = () => ((rnd = (rnd * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const words = (t) => t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

function checkLine(text, tags, st, where) {
  emitted.add(text.trim());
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
  // 4. nobody speaks on the water unless they were given a seat
  const IDS = { 'DAUDA': 2, 'WARISO': 13, 'PAPA EBI': 17, 'ZAINAB': 18, 'FELIX': 19, 'TONYE': 20 };
  if (where === 'main' && (st.phase === 'crossing' || st.phase === 'fog') && who in IDS && NIGHT >= 2) {
    const v = st.story.variablesState, nn = String(NIGHT).padStart(2, '0');
    if (![v['n' + nn + '_seat1'], v['n' + nn + '_seat2'], v['n' + nn + '_seat3']].includes(IDS[who])) problem(`${who} speaks in ${st.phase} without a seat: "${line}"`);
  }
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
  if (SEED && !ledgerPaths.includes('examine_' + item) && !MINE.includes(item)) { othersMissing.add(item); return; }
  if (!ledgerPaths.includes('examine_' + item)) { problem(`item_${item} is held but ledger.ink has no examine_${item}`); return; }
  s.SwitchFlow('ledger');
  s.ChoosePathString('examine_' + item);
  let n = 0;
  while (s.canContinue) { const t = s.Continue(); checkLine(t, s.currentTags || [], st, 'ledger'); n++; }
  if (s.currentChoices.length) problem(`examine_${item} offers choices`);
  if (n > 4) problem(`examine_${item} runs to ${n} lines (max 4)`);
  s.RemoveFlow('ledger');
}

for (let w = 0; w < WALKS; w++) {
  const story = new ink.Story(json);
  const st = { story, phase: PHASES[0], phases: [], lines: 0, words: 0, spoken: 0, spokenWords: 0, dir: 0, secs: 0, choices: 0, soft: new Set() };
  story.onError = (m) => problem(`runtime: ${m}`);
  if (SEED && NIGHT > 1) seed(story.variablesState, NIGHT - 1);
  // Walk styles: all smooth, all rough, mixed; talkative, silent, mixed.
  const rideMode = w % 3, talkMode = Math.floor(w / 3) % 3;
  let steps = 0, ended = false;
  for (;;) {
    while (story.canContinue) {
      story.variablesState['ride'] = rideMode === 0 ? 1 : rideMode === 1 ? 0 : (rand() < 0.5 ? 1 : 0);
      const text = story.Continue();
      checkLine(text, story.currentTags || [], st, 'main');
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
    const si = kinds.findIndex((k) => k.includes('silence'));
    if (si >= 0 && talkMode === 1) pick = si;
    if (si >= 0 && talkMode === 0 && pick === si) pick = (si + 1) % cs.length;
    if (DIRECT) {
      const tag = (i) => (cs[i].tags || []).join(' ');
      const bell = cs.findIndex((c, i) => /hotspot:bell/.test(tag(i)));
      const seat = cs.findIndex((c, i) => /^seat:/.test(tag(i)));
      const back = cs.findIndex((c, i) => /^go:back/.test(tag(i)));
      if (bell >= 0) pick = bell;
      else if (seat >= 0 || back >= 0) pick = seat >= 0 && rand() < 0.75 ? seat : back;
    }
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
  stats.push(st);
}
// ledger knots are visited in a separate flow that is removed; count them by item reachability instead
const heldEver = new Set();
{
  const story = new ink.Story(json);
  for (const p of ledgerPaths) {
    try { story.SwitchFlow('probe'); story.ChoosePathString(p); let n = 0; while (story.canContinue && n++ < 50) story.Continue(); story.RemoveFlow('probe'); heldEver.add(p); }
    catch (e) { problem(`ledger knot ${p} fails: ${e.message}`); }
  }
}
for (const l of (src + '\n' + ledgerSrc).split('\n')) {
  const m = l.match(/^\s*([A-Z][A-Z ]*[A-Z]:.*?)\s*(#.*)?$/);
  if (!m || /^\s*\/\//.test(l)) continue;
  const body = m[1].trim();
  if (SEED && src.includes(l) && !emitted.has(body)) problem(`written line never shown in ${WALKS} walks: ${body}`);
}
if (hoisted) console.log('NOTE: ledger.ink INCLUDEs hoisted above its first knot in memory (see header of this file)');
if (othersMissing.size) console.log('NOTE: held objects from other nights with no examine knot yet (skipped): ' + [...othersMissing].sort().join(', '));
if (DIRECT) console.log('NOTE: --direct: rings the bell as soon as three are seated; coverage problems below are expected, read the minutes only');
console.log(SEED ? 'incoming state: SEEDED (random valid history of earlier nights)' : 'incoming state: defaults');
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
const soft = new Set(stats.flatMap((s) => [...s.soft]));
if (soft.size) { console.log(`lines of 21 or 22 words (allowed, but trim if you can):`); for (const s of soft) console.log('  ' + s); }
if (process.argv.includes('--cues')) { console.log('cues used:'); for (const c of [...cues.keys()].sort()) console.log('  #' + c); }
if (problems.size) {
  console.error(`\nPROBLEMS: ${problems.size}`);
  for (const [m, n] of problems) console.error(`  [x${n}] ${m}`);
  process.exit(1);
}
console.log(`ok: no dead ends, every knot, stitch and choice reached, no line over ${HARD_WORDS} words.`);
