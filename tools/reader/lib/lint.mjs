// The writing contract (story/README.md), checked on the text of a night file
// without playing it. What can only be seen in play (a clue shown before its
// variable is set, a resume that reads differently) is checked in play.mjs.
//
//   lintNight(world, n) -> [{ sev: 'error' | 'warn' | 'info', code, line, msg }]
import { words, nightName, NIGHTS } from './vocab.mjs';
import { staticChoices } from './game.mjs';

const MUTATORS = ['take_seat', 'leave_seat', 'bond_dauda', 'add_evidence', 'halima_may_return', 'begin_night'];
const ENGINE_ONLY = ['ride', 'ride_overall'];
const NEVER_ASSIGN = ['night', 'story_schema', 'town_water', 'town_crowd', 'dauda_bond', 'dauda_bond_night'];

// Cuts // and /* */ comments, keeping line numbers.
function stripComments(src) {
  let out = '', block = false;
  for (const line of src.split('\n')) {
    let s = '';
    for (let i = 0; i < line.length; i++) {
      if (block) { if (line.startsWith('*/', i)) { block = false; i++; } continue; }
      if (line.startsWith('/*', i)) { block = true; i++; continue; }
      if (line.startsWith('//', i)) break;
      s += line[i];
    }
    out += s + '\n';
  }
  return out.split('\n').slice(0, -1);
}

// "WHO: words # tag # tag -> divert" -> { who, body, tags }
export function parseTextLine(text) {
  const t = text.replace(/\s*->\s*[\w.]+\s*$/, '').replace(/<>\s*$/, '');
  const hash = t.indexOf('#');
  const head = (hash >= 0 ? t.slice(0, hash) : t).trim();
  const tags = hash >= 0 ? t.slice(hash + 1).split('#').map((x) => x.trim()).filter(Boolean) : [];
  const m = head.match(/^([A-Z][A-Z ]*[A-Z]):\s*(.*)$/);
  return { who: m ? m[1] : null, body: m ? m[2] : head, tags, head };
}

export function lintNight(world, n) {
  const name = nightName(n), file = name + '.ink';
  const { vocab, state, bible } = world;
  const out = [];
  const add = (sev, code, line, msg) => out.push({ sev, code, line, msg, file });
  const src = world.read(file);
  const lines = stripComments(src);
  const isEpilogue = n === NIGHTS + 1;
  const nn = String(n).padStart(2, '0');
  const PH = vocab.PHASES;
  const ledgerText = world.ledgerSrc();
  // what the compiler really kept, when the night compiles (see lintShared: inkjs drops some INCLUDEs)
  const compiledNight = world.compile(name);
  const ledgerKnots = compiledNight.status === 'ok' ? world.knotsIn(compiledNight) : new Set([...ledgerText.matchAll(/^===\s*(\w+)/gm)].map((m) => m[1]));

  // ---- structure: knots, stitches, functions --------------------------------
  const knots = [];      // { name, line, isFunction, params, stitches: [{name,line}], end }
  let cur = null;
  for (let i = 0; i < lines.length; i++) {
    let m;
    if ((m = lines[i].match(/^\s*={2,}\s*(function\s+)?(\w+)\s*(?:\(([^)]*)\))?/))) {
      if (cur) cur.end = i;
      cur = { name: m[2], line: i + 1, isFunction: !!m[1], params: (m[3] || '').split(',').map((p) => p.replace(/\bref\b/, '').trim()).filter(Boolean), stitches: [], start: i + 1, end: lines.length };
      knots.push(cur);
    } else if (cur && (m = lines[i].match(/^\s*=\s*(\w+)/))) cur.stitches.push({ name: m[1], line: i + 1 });
  }
  const story = knots.filter((k) => !k.isFunction);
  const knotAt = (i) => { let k = null; for (const x of knots) if (x.line - 1 <= i) k = x; return k; };
  const pathNames = new Set(); for (const k of story) { pathNames.add(k.name); for (const s of k.stitches) pathNames.add(k.name + '.' + s.name); }

  // ---- the top of the file ------------------------------------------------------
  const top = lines.slice(0, knots.length ? knots[0].line - 1 : lines.length).map((l, i) => [l.trim(), i + 1]).filter(([l]) => l);
  const want = ['INCLUDE state.ink', 'INCLUDE ledger.ink', `~ begin_night(${n})`, isEpilogue ? null : '-> recap'].filter(Boolean);
  const got = top.map(([l]) => l.replace(/\s+/g, ' '));
  if (!isEpilogue || got.length) {
    for (let i = 0; i < want.length; i++) {
      if (got[i] !== want[i]) { add('error', 'header', top[i] ? top[i][1] : 1, `the file must begin "${want.join('" / "')}"; line ${i + 1} of that is "${got[i] || '(nothing)'}"`); break; }
    }
    if (!isEpilogue && got.length > want.length) add('error', 'header', top[want.length][1], `nothing may come between "-> recap" and the recap knot: "${got[want.length]}"`);
  }
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^\s*(VAR|CONST|LIST|EXTERNAL)\s+(\w+)/);
    if (m) add(m[1] === 'CONST' ? 'warn' : 'error', 'declares', i + 1, `${m[1]} ${m[2]} declared in a night file: every named value lives in state.ink`);
  }

  // ---- the eight knots -----------------------------------------------------------
  if (!isEpilogue) {
    const names = story.map((k) => k.name);
    for (const p of PH) if (!names.includes(p)) add('error', 'knots', 1, `missing phase knot "=== ${p} ==="`);
    for (const k of story) if (!PH.includes(k.name)) add('error', 'knots', k.line, `extra knot "${k.name}": the engine knows only ${PH.join(', ')} (stitches inside a knot are free)`);
    const present = names.filter((x) => PH.includes(x));
    const sorted = [...present].sort((a, b) => PH.indexOf(a) - PH.indexOf(b));
    if (present.join() !== sorted.join()) add('error', 'knots', story[0] ? story[0].line : 1, `phase knots are out of order: ${present.join(', ')}`);
    if (new Set(present).size !== present.length) add('error', 'knots', 1, `a phase knot is written twice: ${present.join(', ')}`);
  }

  // ---- walk the lines ------------------------------------------------------------
  const temps = new Set();
  for (const l of lines) { const m = l.match(/^\s*~\s*temp\s+(\w+)/); if (m) temps.add(m[1]); }
  const textLines = [];   // { i, knot, who, body, tags }
  const assigned = [];    // { i, knot, name, op, rhs }
  const called = [];      // { i, knot, fn }
  let brace = 0;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i], t = raw.trim();
    const k = knotAt(i);
    const braceBefore = brace;
    brace += (raw.match(/\{/g) || []).length - (raw.match(/\}/g) || []).length;
    if (brace < 0) brace = 0;
    if (!t) continue;
    if (/^={1,}/.test(t) || /^(INCLUDE|VAR|CONST|LIST|EXTERNAL|TODO)\b/.test(t)) continue;
    for (const m of t.matchAll(/\b(\w+)\s*\(/g)) if (state.functions.has(m[1]) || MUTATORS.includes(m[1])) called.push({ i, knot: k, fn: m[1] });
    if (t.startsWith('~')) {
      const m = t.match(/^~\s*(temp\s+)?(\w+)\s*(=(?!=)|\+=|-=|\+\+|--)\s*(.*)$/);
      if (m && !m[1]) assigned.push({ i, knot: k, name: m[2], op: m[3], rhs: m[4].trim() });
      continue;
    }
    if (t.startsWith('#')) { add('error', 'tags-only-line', i + 1, `a line that is only tags: "${t}". A tag rides on a text line.`); continue; }
    if (/^[*+]/.test(t)) continue;                       // choices: below
    if (/^(->|<-|\}|\{)/.test(t)) continue;                // diverts, blocks, inline logic
    let body = t;
    if (t.startsWith('-')) {
      body = t.replace(/^(-(?!>)\s*)+/, '').replace(/^\(\w+\)\s*/, '');
      if (!body || /^(->|<-|\{|~)/.test(body) || /:\s*$/.test(body.replace(/#.*$/, '')) && !/^[A-Z][A-Z ]*[A-Z]:\s*\S/.test(body)) continue;
      if (braceBefore > 0 && /^[^#]*:\s*(->.*)?$/.test(body) && !/^[A-Z][A-Z ]*[A-Z]:/.test(body)) continue;   // "- cond: -> x"
    }
    const p = parseTextLine(body);
    textLines.push({ i, knot: k, ...p, raw: body });
  }

  // ---- every text line ---------------------------------------------------------
  const stateTag = /^(clue|item|fare|phase|save|do|card|drop):?/;
  for (const L of textLines) {
    const ln = L.i + 1;
    if (L.knot && L.knot.isFunction) { add('error', 'function-text', ln, `a function prints text: "${L.raw}" (functions print nothing)`); continue; }
    if (!L.who) { add('error', 'no-speaker', ln, `line without a speaker or kind in capitals: "${L.raw}"`); continue; }
    const spoken = vocab.SPEAKERS.includes(L.who);
    if (!spoken && !vocab.KINDS.includes(L.who)) add('error', 'unknown-speaker', ln, `unknown speaker "${L.who}:" (known: story/check/walk.mjs SPEAKERS)`);
    const dynamic = /[{}]/.test(L.body);
    if (!L.body.trim()) add('error', 'empty-line', ln, `${L.who}: has no text`);
    if (!dynamic) {
      const nw = words(L.body);
      if (nw > vocab.HARD_WORDS) add('error', 'line-too-long', ln, `${nw} words (max ${vocab.HARD_WORDS}): "${L.who}: ${L.body}"`);
      else if (nw > vocab.SOFT_WORDS) add('warn', 'line-long', ln, `${nw} words (over ${vocab.SOFT_WORDS}; trim if you can): "${L.who}: ${L.body}"`);
      if (/[|\[\]]/.test(L.body)) add('error', 'ink-leak', ln, `ink punctuation in text: "${L.body}"`);
    }
    for (const t of L.tags) {
      if (/[{}]/.test(t)) continue;
      const [k, ...args] = t.split(':');
      if (!(k in vocab.TAGS)) { add('error', 'unknown-tag', ln, `unknown tag "#${t}"${vocab.CHOICE_TAGS.includes(k) ? ' (a choice tag, on a line)' : ''}`); continue; }
      if (!vocab.TAGS[k].includes(args.length)) add('error', 'tag-arguments', ln, `tag "#${t}" has ${args.length} argument(s), expected ${vocab.TAGS[k].join(' or ')}`);
      if (args.some((a) => !a)) add('error', 'tag-arguments', ln, `tag "#${t}" has an empty argument`);
      if (k === 'do' && !vocab.DO.includes(args[0])) add('error', 'unknown-do', ln, `unknown engine action "#${t}" (known: ${vocab.DO.join(', ')})`);
      if (k === 'radio' && args.length && !['on', 'cut', 'static', 'off'].includes(args[0])) add('error', 'tag-arguments', ln, `unknown radio state "#${t}"`);
      if (k === 'card' && !['night', 'next'].includes(args[0])) add('error', 'tag-arguments', ln, `unknown card "#${t}"`);
      if (k === 'beat' && args.length && args[0] !== 'long') add('error', 'tag-arguments', ln, `unknown beat "#${t}"`);
      if (k === 'route' && !(/^\d+$/.test(args[0] || '') && Number(args[0]) <= 100)) add('error', 'tag-arguments', ln, `#${t} is not 0 to 100`);
      if (k === 'clock' && !/^([01]\d|2[0-3])[0-5]\d$/.test(args[0] || '')) add('error', 'tag-arguments', ln, `#${t} is not a time (hhmm)`);
      if (k === 'phase' && !PH.includes(args[0])) add('error', 'phase', ln, `unknown phase "#${t}"`);
      if (k === 'phase' && !isEpilogue && L.knot && args[0] !== L.knot.name) add('error', 'phase', ln, `#${t} inside the knot "${L.knot.name}"`);
      if (k === 'phase' && !L.tags.includes('save:' + args[0])) add('error', 'phase', ln, `#${t} without #save:${args[0]} on the same line`);
      if (k === 'save' && !pathNames.has(args[0])) add('error', 'save', ln, `#${t} names no knot or stitch in this file`);
      if (k === 'clue') {
        if (!state.vars.has('clue_' + args[0])) add('error', 'clue-var', ln, `#${t}: state.ink has no clue_${args[0]}`);
        else if (!new RegExp(`~\\s*clue_${args[0]}\\s*=\\s*true`).test(src + ledgerText)) add('error', 'clue-var', ln, `#${t}: nothing sets clue_${args[0]} = true`);
      }
      if (k === 'item' || k === 'drop') {
        if (!state.vars.has('item_' + args[0])) add('error', 'item-var', ln, `#${t}: state.ink has no item_${args[0]}`);
        else if (k === 'item' && !new RegExp(`~\\s*item_${args[0]}\\s*=\\s*true`).test(src)) add('error', 'item-var', ln, `#${t}: this night never sets item_${args[0]} = true`);
        else if (k === 'drop' && !new RegExp(`~\\s*item_${args[0]}\\s*=\\s*false`).test(src)) add('error', 'item-var', ln, `#${t}: this night never sets item_${args[0]} = false`);
      }
      if (k === 'fare' && !state.people.has(args[0])) add('warn', 'unknown-person', ln, `#${t} names nobody in state.ink section 3 (the ledger page is drawn by fare id)`);
      if (k === 'hand' && args[0] !== 'preye') add('warn', 'hand', ln, `#${t}: the contract knows only #hand:preye`);
    }
    if (L.tags.includes('losable') && L.tags.some((t) => stateTag.test(t))) add('error', 'losable-state', ln, `#losable on a line that carries state: "${L.raw}"`);
    if (L.tags.includes('radio') && !['SUNNY', 'ANNOUNCER'].includes(L.who)) add('error', 'radio-speaker', ln, `#radio on a line by ${L.who}`);
    const card = L.tags.find((t) => t.startsWith('card:'));
    if (L.who === 'TITLE') {
      if (!card) add('error', 'title-card', ln, `TITLE without #card:night or #card:next`);
      const titles = card === 'card:night' ? world.titlesFor(n) : card === 'card:next' ? world.titlesFor(n + 1) : [];
      if (titles.length && !/[{}]/.test(L.body) && !titles.includes(L.body.trim())) add('error', 'title-card', ln, `TITLE "${L.body.trim()}" (#${card}) should be "${titles.join('" or "')}" (docs/story.md)`);
    } else if (card) add('error', 'title-card', ln, `#${card} on a line that is not a TITLE`);
    if (L.who === 'SOUND' && !L.tags.some((t) => /^(sfx|radio)/.test(t))) add('warn', 'sound', ln, `SOUND line without its #sfx: "${L.raw}"`);
  }

  // ---- phase and save at the head of each knot -----------------------------------
  if (!isEpilogue) {
    for (const k of story) {
      if (!PH.includes(k.name)) continue;
      const first = textLines.find((L) => L.knot === k);
      if (!first) { add('error', 'phase', k.line, `knot "${k.name}" has no line of text; it needs at least one, carrying #phase:${k.name} #save:${k.name}`); continue; }
      if (!first.tags.includes('phase:' + k.name) || !first.tags.includes('save:' + k.name))
        add('error', 'phase', first.i + 1, `the first line of "${k.name}" must carry #phase:${k.name} #save:${k.name}: "${first.raw}"`);
    }
  }
  // a save must sit at the head of the knot or stitch it names
  for (const L of textLines) {
    const save = L.tags.find((t) => t.startsWith('save:'));
    if (!save || !pathNames.has(save.slice(5)) || !L.knot) continue;
    // Which line a resume comes back to depends on the branches at the head of
    // the knot, so that is checked in play. Here: the save names its own knot.
    const [kn] = save.slice(5).split('.');
    if (kn !== L.knot.name) add('error', 'save', L.i + 1, `#${save} sits in the knot "${L.knot.name}": a resume would jump to another part of the night`);
  }

  // ---- assignments -----------------------------------------------------------------
  const litType = (rhs) => (/^(true|false)$/.test(rhs) ? 'bool' : /^-?\d+$/.test(rhs) ? 'int' : state.consts.has(rhs) ? 'int' : null);
  for (const a of assigned) {
    const ln = a.i + 1, k = a.knot;
    if (k && k.isFunction && (k.params.includes(a.name) || temps.has(a.name))) continue;
    if (temps.has(a.name)) continue;
    const v = state.vars.get(a.name);
    if (!v) { add('error', 'unknown-variable', ln, `assigns "${a.name}", which state.ink does not declare`); continue; }
    if (ENGINE_ONLY.includes(a.name)) add('error', 'engine-variable', ln, `the story writes ${a.name}; only the engine may`);
    if (NEVER_ASSIGN.includes(a.name)) add('error', 'engine-variable', ln, `a night writes ${a.name} directly (begin_night() and bond_dauda() own it)`);
    const m = a.name.match(/^n(\d\d)_/);
    if (m && Number(m[1]) !== n) add('error', 'wrong-night-write', ln, `night ${n} writes ${a.name}, which belongs to night ${Number(m[1])}`);
    if (a.name === 'ending' && n !== NIGHTS) add('error', 'wrong-night-write', ln, `ending is set outside night 12`);
    if (/^(trust|proof|clue)_/.test(a.name) && a.op === '=' && a.rhs !== 'true') add('error', 'score-flag', ln, `${a.name} = ${a.rhs}: a ${a.name.split('_')[0]} flag only ever goes to true`);
    if (a.name === 'boma_evidence' && (a.op === '-=' || a.op === '--')) add('error', 'score-flag', ln, `boma_evidence only goes up`);
    if (a.op === '=') {
      const t = litType(a.rhs);
      if (t && t !== v.type) add('error', 'value-type', ln, `${a.name} is ${v.type === 'bool' ? 'a bool' : 'an int'} but is given ${a.rhs}`);
      const val = state.consts.has(a.rhs) ? state.consts.get(a.rhs) : /^-?\d+$/.test(a.rhs) ? Number(a.rhs) : null;
      if (val !== null && v.type === 'int') {
        if (v.range && (val < v.range[0] || val > v.range[1])) add('error', 'value-domain', ln, `${a.name} = ${a.rhs}, outside ${v.range[0]} to ${v.range[1]}`);
        else if (v.domain && !v.domain.has(val)) add('error', 'value-domain', ln, `${a.name} = ${a.rhs} (${val}) is not one of its values in state.ink`);
      }
    }
    if (!isEpilogue && k && k.name === 'recap') add('error', 'recap-sets-state', ln, `recap sets ${a.name}; the recap may be skipped, so it sets nothing (put it at the top of jetty)`);
  }
  for (const c of called) {
    if (!isEpilogue && c.knot && c.knot.name === 'recap' && MUTATORS.includes(c.fn)) add('error', 'recap-sets-state', c.i + 1, `recap calls ${c.fn}(), which changes state; the recap may be skipped`);
    if (c.fn === 'begin_night' && c.knot) add('error', 'header', c.i + 1, `begin_night() is called inside a knot; it belongs once at the top of the file`);
  }
  if (!isEpilogue) {
    const inKnot = (kn, re) => assigned.some((a) => a.knot && a.knot.name === kn && re.test(a.name));
    if (state.vars.has(`n${nn}_dawn`) && !inKnot('dawn', new RegExp(`^n${nn}_dawn$`))) add('error', 'dawn-not-set', 1, `the dawn knot never sets n${nn}_dawn`);
    if (state.vars.has(`n${nn}_mark`) && n < NIGHTS && !inKnot('fog', new RegExp(`^n${nn}_mark$`))) add('warn', 'mark-not-set', 1, `the fog knot never sets n${nn}_mark`);
  }

  // ---- items need their examine knot ------------------------------------------------
  const granted = new Set(assigned.filter((a) => a.name.startsWith('item_') && a.rhs === 'true').map((a) => a.name.slice(5)));
  for (const L of textLines) for (const t of L.tags) if (t.startsWith('item:')) granted.add(t.slice(5));
  for (const item of granted) {
    if (!ledgerKnots.has('examine_' + item)) {
      const at = assigned.find((a) => a.name === 'item_' + item);
      const written = new RegExp(`^===\\s*examine_${item}\\b`, 'm').test(ledgerText);
      add('error', 'no-examine-knot', at ? at.i + 1 : 1, written
        ? `item_${item} can be granted here; examine_${item} is written in the ledger files but is NOT in the compiled story (see the ledger section above)`
        : `item_${item} can be granted here but the ledger files have no "=== examine_${item} ==="`);
    }
  }

  // ---- choices ----------------------------------------------------------------------
  const choices = staticChoices(lines.join('\n'));
  for (const c of choices) {
    const ln = c.line;
    if (c.bare) { add('error', 'choice-brackets', ln, `a choice without square brackets: the whole label goes in [ ], so ink never prints it`); continue; }
    if (c.before) add('error', 'choice-brackets', ln, `text before the bracket ("${c.before}"): the whole label goes in [ ]`);
    if (c.after && !/^->/.test(c.after)) add('error', 'choice-brackets', ln, `text after the bracket ("${c.after}"): write Tari's line underneath, in full`);
    if (c.dynamic) continue;
    if (!c.label) add('error', 'choice-label', ln, `a choice with no label`);
    if (words(c.label) > vocab.CHOICE_WORDS) add('error', 'choice-too-long', ln, `choice label over ${vocab.CHOICE_WORDS} words: "${c.label}"`);
    for (const t of c.tags) {
      const [k, ...args] = t.split(':');
      if (!vocab.CHOICE_TAGS.includes(k)) { add('error', 'unknown-choice-tag', ln, `unknown choice tag "#${t}" on "${c.label}" (known: ${vocab.CHOICE_TAGS.join(', ')})`); continue; }
      if (k === 'silence' ? args.length : args.length !== 1 || !args[0]) add('error', 'unknown-choice-tag', ln, `choice tag "#${t}" ${k === 'silence' ? 'takes no id' : 'needs exactly one id'}`);
      if (['seat', 'unseat', 'mark'].includes(k) && args[0] && args[0] !== 'none' && !state.people.has(args[0])) add('error', 'unknown-person', ln, `#${t} names nobody in state.ink section 3`);
    }
    if (c.tags.length > 1) add('warn', 'unknown-choice-tag', ln, `"${c.label}" carries ${c.tags.length} tags (${c.tags.join(', ')}); the engine shows a choice by one`);
  }
  // reply sets: group choices of one weave level between gathers
  { const open = new Map(); const sets = [];
    const close = (minDepth) => { for (const [d, set] of [...open]) if (d >= minDepth) { sets.push(set); open.delete(d); } };
    let depthBrace = 0; const byLine = new Map(choices.map((c) => [c.line, c]));
    for (let i = 0; i < lines.length; i++) {
      const t = lines[i].trim();
      const before = depthBrace;
      depthBrace = Math.max(0, depthBrace + (lines[i].match(/\{/g) || []).length - (lines[i].match(/\}/g) || []).length);
      if (/^={1,}/.test(t)) { close(0); continue; }
      const c = byLine.get(i + 1);
      if (c) { close(c.depth + 1); if (!open.has(c.depth)) open.set(c.depth, []); open.get(c.depth).push(c); continue; }
      const g = t.match(/^((?:-\s*)+)(?!>)/);
      if (g && before === 0) close(g[1].replace(/\s/g, '').length);
    }
    close(0);
    for (const set of sets) {
      if (set.some((c) => c.bare || c.dynamic)) continue;
      const plain = set.filter((c) => !c.tags.length), sil = set.filter((c) => c.tags.includes('silence'));
      const world_ = set.filter((c) => c.tags.length && !c.tags.includes('silence'));
      if (!plain.length && !sil.length) continue;
      const ln = set[0].line, list = set.map((c) => c.label).join(' / ');
      const conditional = set.some((c) => c.conds.length);
      if (sil.length && world_.length) add('error', 'silence', ln, `#silence mixed with world choices: ${list}`);
      if (sil.length !== 1) add(conditional ? 'warn' : 'error', 'silence', ln, `a reply set needs exactly one #silence, this has ${sil.length}: ${list}`);
      if (plain.length > 3 && !conditional) add('error', 'silence', ln, `more than three replies: ${list}`);
      if (plain.length < 2 && sil.length === 1 && !conditional) add('warn', 'silence', ln, `fewer than two replies beside the silence: ${list}`);
    } }

  // ---- the end of the night ----------------------------------------------------------
  const ends = []; for (let i = 0; i < lines.length; i++) if (/->\s*END\b/.test(lines[i])) ends.push(i);
  if (!ends.length) add('error', 'ending', lines.length, `the file has no "-> END"`);
  for (const i of ends) {
    const k = knotAt(i);
    if (isEpilogue) continue;
    if (!k || k.name !== 'lastbeat') { add('error', 'ending', i + 1, `"-> END" in ${k ? `"${k.name}"` : 'the header'}: a night ends only in lastbeat`); continue; }
    const before = [...textLines].reverse().find((L) => L.i <= i && L.knot === k);
    const titles = world.titlesFor(n + 1);
    const ok = before && before.who === 'TITLE' && before.tags.includes('card:next');
    if (n < NIGHTS && !ok) add('error', 'title-card', i + 1, `the line before "-> END" must be "TITLE: ${titles[0] || '<next title>'} # card:next"; it is "${before ? before.raw : '(nothing)'}"`);
    if (n === NIGHTS && !(before && before.who === 'TITLE')) add('warn', 'title-card', i + 1, `night 12 ends without a TITLE card (the contract asks every lastbeat for one); it ends on "${before ? before.raw : '(nothing)'}"`);
  }
  if (!isEpilogue && n > 1) {
    const mine = textLines.find((L) => L.who === 'TITLE' && L.tags.includes('card:night'));
    if (!mine) add('warn', 'title-card', 1, `no "TITLE: ${(bible.titles.get(n)) || '...'} # card:night" (the recap prints the night's title last)`);
    else if (mine.knot && mine.knot.name !== 'recap') add('warn', 'title-card', mine.i + 1, `the night's title card is in "${mine.knot.name}", not in recap`);
  }
  if (bible.titles.size === 0) add('warn', 'bible', 1, `docs/story.md gave no night titles; title cards were not checked`);

  const facts = {
    knots: story.map((k) => k.name), stitches: story.reduce((x, k) => x + k.stitches.length, 0), functions: knots.filter((k) => k.isFunction).map((k) => k.name),
    textLines: textLines.length, words: textLines.reduce((x, L) => x + words(L.body), 0), choices: choices.length,
    dawn: [...new Set(choices.flatMap((c) => c.tags.filter((t) => t.startsWith('dawn:'))))],
    seats: [...new Set(choices.flatMap((c) => c.tags.filter((t) => t.startsWith('seat:'))))],
    marks: [...new Set(choices.flatMap((c) => c.tags.filter((t) => t.startsWith('mark:'))))],
    asks: [...new Set(choices.flatMap((c) => c.tags.filter((t) => t.startsWith('ask:'))))],
    granted: [...granted],
  };
  return { findings: out.sort((a, b) => a.line - b.line), facts };
}

// state.ink and the ledger files, once.
export function lintShared(world) {
  const out = [];
  for (const p of world.state.problems) out.push({ sev: 'error', code: 'state', line: 0, msg: p, file: 'state.ink' });
  if (world.vocab.missing.length) out.push({ sev: 'warn', code: 'vocab', line: 0, file: 'check/walk.mjs', msg: `could not read ${world.vocab.missing.join(', ')} from story/check/walk.mjs; the checker's own copy is in use` });
  // inkjs 2.4.1 silently drops an INCLUDE that comes after the first knot of the file it is in.
  const probe = world.nightFiles().map((f) => world.compile(f.name)).find((c) => c.status === 'ok');
  if (probe) {
    const kept = world.knotsIn(probe);
    for (const f of world.ledgerFiles()) {
      const lost = [...world.read(f).matchAll(/^===\s*(examine_\w+)/gm)].map((m) => m[1]).filter((k) => !kept.has(k));
      if (lost.length) out.push({ sev: 'error', code: 'ledger-include', line: 0, file: f, msg: `${lost.join(', ')}: written here but missing from the compiled story (checked in ${probe.name}.ink). inkjs drops an INCLUDE line that comes after the first knot of its file, without any error: move the "INCLUDE ledger/nNN.ink" lines of ledger.ink above "=== examine_banknote ===".` });
    }
  }
  for (const f of world.ledgerFiles()) {
    const lines = stripComments(world.read(f));
    let knot = null;
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(/^\s*={2,}\s*(function\s+)?(\w+)/);
      if (m) { knot = m[2]; if (!m[1] && !/^examine_/.test(knot)) out.push({ sev: 'warn', code: 'ledger', line: i + 1, file: f, msg: `knot "${knot}" in a ledger file is not an examine_<item> knot` }); if (!m[1] && /^examine_/.test(knot) && !world.state.vars.has('item_' + knot.slice(8))) out.push({ sev: 'error', code: 'ledger', line: i + 1, file: f, msg: `${knot}: state.ink has no item_${knot.slice(8)}` }); continue; }
      if (knot && /^\s*[*+]/.test(lines[i])) out.push({ sev: 'error', code: 'ledger', line: i + 1, file: f, msg: `${knot} offers a choice; examine knots have none` });
      if (knot && /->\s*END\b/.test(lines[i])) out.push({ sev: 'error', code: 'ledger', line: i + 1, file: f, msg: `${knot} ends the story with "-> END"; it must end "-> DONE"` });
      const a = lines[i].match(/^\s*~\s*((?:trust|proof)_\w+|boma_evidence)\s*=/);
      if (knot && a) out.push({ sev: 'error', code: 'ledger', line: i + 1, file: f, msg: `${knot} sets ${a[1]}; examining an object sets no score` });
    }
  }
  return out;
}

export { stripComments };
