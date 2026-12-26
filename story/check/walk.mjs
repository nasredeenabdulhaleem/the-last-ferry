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
const fh = { ResolveInkFilename: (f) => path.resolve(storyDir, f), LoadInkFileContents: (f) => fs.readFileSync(f, 'utf8') };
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
const ledgerDir = path.join(storyDir, 'ledger');
const ledgerSrc = [fs.readFileSync(path.join(storyDir, 'ledger.ink'), 'utf8'),
  ...(fs.existsSync(ledgerDir) ? fs.readdirSync(ledgerDir).filter((f) => f.endsWith('.ink')).sort()
    .map((f) => fs.readFileSync(path.join(ledgerDir, f), 'utf8')) : [])].join('\n');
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
