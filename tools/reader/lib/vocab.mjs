// The words the story is allowed to use, read from where the writers keep them.
//
//  * Speakers, tags, phases and the word limits live in story/check/walk.mjs.
//    That file is a script (it runs when imported), so its tables are read out
//    of its text. If a table cannot be found the built-in copy below is used
//    and `vocab.source` says so.
//  * Variables, constants, people and domains come from story/state.ink.
//  * Night titles come from docs/story.md (the bible).
import fs from 'node:fs';
import path from 'node:path';

const BUILTIN = {
  SPEAKERS: ['TARI', 'DAUDA', 'MAMA RISI', 'GIRL', 'NENGI', 'BOMA', 'HALIMA', 'OTHER HALIMA', 'KUNLE',
    'IFEOMA', 'SUNNY', 'ANNOUNCER', 'ESE', 'WARISO', 'BLESSING', 'OTHER TARI', 'PAPA EBI', 'ZAINAB', 'FELIX', 'TONYE'],
  KINDS: ['DIR', 'LEDGER', 'SOUND', 'TITLE'],
  PHASES: ['recap', 'jetty', 'boarding', 'crossing', 'fog', 'shore', 'dawn', 'lastbeat'],
  TAGS: {
    phase: [1], save: [1], cam: [1, 2], clock: [1], route: [1], act: [2], look: [2], sfx: [1], music: [1],
    radio: [0, 1], clue: [1], item: [1], drop: [1], fare: [1], show: [1], hide: [1], do: [1], beat: [0, 1],
    losable: [0], hand: [1], card: [1],
  },
  CHOICE_TAGS: ['silence', 'hotspot', 'seat', 'unseat', 'mark', 'dawn', 'ask', 'go'],
  DO: ['cast_off', 'enter_fog', 'leave_fog', 'dock', 'open_ledger', 'close_ledger'],
  HARD_WORDS: 22, SOFT_WORDS: 20, CHOICE_WORDS: 8,
};

export function loadVocab(storyDir) {
  const v = structuredClone(BUILTIN);
  v.source = 'built-in copy';
  const missing = [];
  let text = null;
  try { text = fs.readFileSync(path.join(storyDir, 'check', 'walk.mjs'), 'utf8'); } catch { /* keep built-in */ }
  if (text) {
    for (const name of ['SPEAKERS', 'KINDS', 'PHASES', 'CHOICE_TAGS', 'DO', 'TAGS']) {
      const open = name === 'TAGS' ? '\\{' : '\\[';
      const close = name === 'TAGS' ? '\\}' : '\\]';
      const m = text.match(new RegExp(`const\\s+${name}\\s*=\\s*(${open}[\\s\\S]*?${close})\\s*;`));
      let value = null;
      if (m) { try { value = new Function(`return (${m[1]});`)(); } catch { value = null; } }
      const good = name === 'TAGS'
        ? value && typeof value === 'object' && Object.values(value).every(Array.isArray)
        : Array.isArray(value) && value.length > 0 && value.every((s) => typeof s === 'string');
      if (good) v[name] = value; else missing.push(name);
    }
    for (const name of ['HARD_WORDS', 'SOFT_WORDS', 'CHOICE_WORDS']) {
      const m = text.match(new RegExp(`\\b${name}\\s*=\\s*(\\d+)`));
      if (m) v[name] = Number(m[1]); else missing.push(name);
    }
    v.source = missing.length ? `story/check/walk.mjs (built-in copy for: ${missing.join(', ')})` : 'story/check/walk.mjs';
  }
  v.missing = missing;
  return v;
}

export const words = (t) => t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

// ---------------------------------------------------------------------------
// state.ink
// ---------------------------------------------------------------------------

// Ranges the comments in state.ink give in words, not as a block of CONSTs.
const RANGES = {
  story_schema: [1, 1], ride: [0, 1], ride_overall: [0, 1], night: [1, 13], boma_evidence: [0, 2],
  dauda_bond: [0, 12], dauda_bond_night: [0, 12], town_water: [1, 7], town_crowd: [0, 2],
};

export function parseState(stateSrc) {
  const consts = new Map();
  const vars = new Map();       // name -> { name, type, def, line, domain: Set|null, range: [lo,hi]|null }
  const people = new Map();     // tag id -> number
  const peopleConst = new Map(); // CONST name -> tag id
  const fromTomorrow = new Map(); // night -> CONST name of the passenger from tomorrow
  const problems = [];
  const lines = stateSrc.split('\n');
  let run = [];                 // CONSTs in the block directly above the next VAR
  let lastVar = null, lastVarLine = -9;
  let nightBlock = 0;
  const value = (raw) => {
    raw = raw.trim();
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    if (/^-?\d+$/.test(raw)) return Number(raw);
    if (consts.has(raw)) return consts.get(raw);
    return undefined;
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^===/.test(line)) break; // functions start here
    let m;
    if ((m = line.match(/^\/\/\s*NIGHT (\d+):.*?From tomorrow:\s*([A-Z0-9_]+)/))) fromTomorrow.set(Number(m[1]), m[2]);
    if ((m = line.match(/^\/\/\s*NIGHT (\d+):/))) nightBlock = Number(m[1]);
    if ((m = line.match(/^CONST\s+(\w+)\s*=\s*([^/]+?)\s*(?:\/\/\s*(\S+).*)?$/))) {
      const val = value(m[2]);
      consts.set(m[1], val);
      run.push(m[1]);
      // Section 3: "CONST RISI = 1  // risi  Mama Risi"
      if (m[3] && /^[a-z][a-z0-9_]*$/.test(m[3]) && m[1].toLowerCase() === m[3] && typeof val === 'number') {
        people.set(m[3], val); peopleConst.set(m[1], m[3]);
      }
      continue;
    }
    if ((m = line.match(/^VAR\s+(\w+)\s*=\s*([^/]+?)\s*(?:\/\/.*)?$/))) {
      const def = value(m[2]);
      const type = typeof def === 'boolean' ? 'bool' : typeof def === 'number' ? 'int' : 'other';
      if (type === 'other') problems.push(`state.ink line ${i + 1}: VAR ${m[1]} is not an int or a bool (${m[2].trim()})`);
      if (vars.has(m[1])) problems.push(`state.ink line ${i + 1}: VAR ${m[1]} declared twice`);
      let domain = null;
      if (type === 'int') {
        if (run.length) domain = new Set([def, ...run.map((c) => consts.get(c))]);
        else if (lastVar && lastVarLine === i - 1 && lastVar.domain && lastVar.type === 'int') domain = lastVar.domain;
      }
      const v = { name: m[1], type, def, line: i + 1, domain, range: RANGES[m[1]] || null, nightBlock };
      vars.set(m[1], v);
      lastVar = v; lastVarLine = i; run = [];
      continue;
    }
    if (/^\s*$/.test(line)) run = [];
  }
  people.set('nobody', 0);
  const personIds = new Set([...people.values()]);
  for (const v of vars.values()) {
    if (/^n\d\d_(seat\d|mark)$/.test(v.name)) v.domain = personIds;
    if (v.range) v.domain = null;
  }
  // Function bodies, for "which variables decide the ending".
  const functions = new Map();
  { let cur = null;
    for (const line of lines) {
      const m = line.match(/^===\s*function\s+(\w+)/);
      if (m) { cur = m[1]; functions.set(cur, ''); continue; }
      if (cur) functions.set(cur, functions.get(cur) + line.replace(/\/\/.*$/, '') + '\n');
    } }
  const mentions = (text) => [...new Set(text.match(/\b[a-z_][a-z0-9_]*\b/gi) || [])];
  const closure = (roots) => {
    const seen = new Set(), out = new Set(), todo = [...roots];
    while (todo.length) {
      const f = todo.pop();
      if (seen.has(f) || !functions.has(f)) continue;
      seen.add(f);
      for (const w of mentions(functions.get(f))) { if (vars.has(w)) out.add(w); if (functions.has(w)) todo.push(w); }
    }
    return out;
  };
  const scoreVars = closure(['proof', 'trust', 'gate_reachable', 'ending_now', 'epilogue_open']);
  const personById = new Map([...people].map(([id, n]) => [n, id]));
  return { consts, vars, people, personById, peopleConst, fromTomorrow, functions, scoreVars, problems, mentions };
}

// ---------------------------------------------------------------------------
// The bible: night titles
// ---------------------------------------------------------------------------
export function parseBible(text) {
  const titles = new Map();
  for (const m of text.matchAll(/^###\s+Night\s+(\d+):\s*(.+?)\s*$/gm)) titles.set(Number(m[1]), m[2]);
  const epi = text.match(/^###\s+The true last scene:\s*(.+?)\s*$/m);
  const endings = [...text.matchAll(/^\|\s*\*\*(.+?)\*\*\s*\|/gm)].map((m) => m[1])
    .filter((n) => ['Morning', 'Everybody Out', 'Three Seats', 'The Empty Jetty'].includes(n));
  return { titles, epilogueTitle: epi ? epi[1] : null, endings };
}

export const nightName = (n) => (n === 13 ? 'epilogue' : 'night' + String(n).padStart(2, '0'));
export const NIGHTS = 12;
export const ENDING_NAMES = { 0: 'none', 1: 'Morning', 2: 'Everybody Out', 3: 'Three Seats', 4: 'The Empty Jetty' };
