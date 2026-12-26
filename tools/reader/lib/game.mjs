// Plays the whole game, night after night, carrying the globals from one night
// into the next exactly as the engine does, and gathers what the reader reports.
import { playNight, makeRng } from './play.mjs';
import { makePolicy, LISTENER } from './policies.mjs';
import { nightName, NIGHTS, ENDING_NAMES } from './vocab.mjs';

const BASELINE = makePolicy(LISTENER);

// policyFor(n) -> policy. A plain policy object is used for every night.
export function playGame(world, policyFor, { seed = 1, resume = 0, skipRecap = 0, collector = null, label = '', from = 1, globals = {}, transcript = false, upTo = NIGHTS + 1, quiet = false, reuse = false } = {}) {
  const pf = typeof policyFor === 'function' ? policyFor : () => policyFor;
  const rng = makeRng(seed), aux = makeRng(seed ^ 0x9e3779b9);
  let g = globals, scores = null;
  const game = { seed, label, whole: from === 1, nights: [], stopped: null, ending: 0, epilogue: false, epilogueOpen: false, complete: false, minutes: 0, globals: g, issues: [] };
  for (let n = from; n <= Math.min(upTo, NIGHTS + 1); n++) {
    if (n === NIGHTS + 1 && !game.epilogueOpen) break;
    const compiled = world.compile(nightName(n));
    if (compiled.status !== 'ok') { game.stopped = { n, why: compiled.status }; break; }
    const r = playNight(world, n, g, pf(n), {
      rng, auxRng: aux, resume, skipRecap, baseline: BASELINE, scoresIn: scores, transcript, reuse,
      coverage: collector && !quiet ? collector.coverageFor(n) : null, cues: collector ? collector.cues : null,
    });
    game.nights.push(r);
    for (const i of r.issues) { game.issues.push(i); if (collector) collector.issue(i, { policy: label, seed }); }
    if (collector && !quiet) collector.night(r, label);
    g = r.globalsOut; scores = r.scores;
    game.minutes += r.stats.secs / 60;
    if (r.status !== 'end') { game.stopped = { n, why: r.status }; break; }
    if (n === NIGHTS) { game.ending = g.ending; game.epilogueOpen = !!(r.scores && r.scores.epilogueOpen); game.complete = true; }
    if (n === NIGHTS + 1) game.epilogue = true;
  }
  if (game.complete && game.epilogueOpen && !game.epilogue && !game.stopped) game.stopped = { n: NIGHTS + 1, why: 'missing' };
  game.globals = g; game.scores = scores;
  if (collector && !quiet) collector.game(game, label);
  return game;
}

// ---------------------------------------------------------------------------
export function makeCollector(world) {
  const issues = new Map();     // key -> { sev, code, msg, night, phase, count, first: { policy, seed } }
  const coverage = new Map();   // n -> { visited:Set, choices:Map }
  const perNight = new Map();   // n -> { plays, secs: [], lines: [], spokenWords: [], choices: [], saves, resumes, skips, soft:Set, forced:Set }
  const endings = new Map(), byPolicy = new Map();
  const c = {
    cues: new Set(), games: 0, complete: 0, epilogues: 0, epilogueOpen: 0, stopped: new Map(), totalMinutes: [],
    coverageFor(n) { if (!coverage.has(n)) coverage.set(n, { visited: new Set(), choices: new Map() }); return coverage.get(n); },
    issue(i, who) {
      const key = `${i.night}|${i.code}|${i.msg}`;
      const e = issues.get(key);
      if (e) { e.count++; e.policies.add(who.policy); } else issues.set(key, { ...i, count: 1, first: who, policies: new Set([who.policy]) });
    },
    night(r, label) {
      if (!perNight.has(r.n)) perNight.set(r.n, { plays: 0, secs: [], lines: [], spokenWords: [], choices: [], saves: 0, resumes: 0, skips: 0, soft: new Set(), forced: new Set(), ended: 0 });
      const p = perNight.get(r.n);
      p.plays++; p.secs.push(r.stats.secs); p.lines.push(r.stats.lines); p.spokenWords.push(r.stats.spokenWords); p.choices.push(r.stats.choices);
      p.saves += r.saves; p.resumes += r.resumes; p.skips += r.skippedRecap ? 1 : 0; if (r.status === 'end') p.ended++;
      for (const s of r.soft) p.soft.add(s);
      for (const id of (r.mem.jetty && r.mem.jetty.forced) || []) p.forced.add(`${id} (policy ${label})`);
    },
    game(game, label) {
      c.games++;
      if (!byPolicy.has(label)) byPolicy.set(label, { games: 0, endings: {}, epilogues: 0, stopped: 0 });
      const b = byPolicy.get(label); b.games++;
      if (game.complete) {
        c.complete++;
        const name = ENDING_NAMES[game.ending] || `ending ${game.ending}`;
        endings.set(name, (endings.get(name) || 0) + 1);
        b.endings[name] = (b.endings[name] || 0) + 1;
        if (game.epilogueOpen) c.epilogueOpen++;
        if (game.epilogue) { c.epilogues++; b.epilogues++; }
        if (!game.stopped && game.whole) c.totalMinutes.push(game.minutes);
      }
      if (game.stopped) { b.stopped++; const k = `${nightName(game.stopped.n)}: ${game.stopped.why}`; c.stopped.set(k, (c.stopped.get(k) || 0) + 1); }
    },
    issues, coverage, perNight, endings, byPolicy,
  };
  // What was never reached, against what the source says exists.
  c.unreached = () => {
    const out = [];
    for (const [n, cov] of coverage) {
      const name = nightName(n);
      const compiled = world.compile(name);
      if (compiled.status !== 'ok') continue;
      const paths = world.pathsOfNight(name);
      const knots = paths.paths.filter((p) => !cov.visited.has(p));
      const never = [...cov.choices].filter(([, k]) => k === 0).map(([k]) => k);
      const offered = new Set([...cov.choices.keys()].map((k) => k.slice(k.indexOf(' | ') + 3)));
      const unoffered = staticChoices(compiled.src.replace(/\/\/.*$/gm, '')).filter((ch) => !ch.dynamic && !ch.bare && !offered.has(ch.label)).map((ch) => `line ${ch.line}: [${ch.label}]`);
      out.push({ n, name, knots, neverTaken: never, neverOffered: unoffered, knotsTotal: paths.paths.length, choicesSeen: cov.choices.size });
    }
    // ledger: examine knots nobody opened
    const led = world.pathsOfNight ? [...world.ledgerSrc().matchAll(/^===\s*(examine_\w+)/gm)].map((m) => m[1]) : [];
    const seen = new Set(); for (const cov of coverage.values()) for (const v of cov.visited) if (v.startsWith('examine_')) seen.add(v);
    c.ledgerUnreached = led.filter((k) => !seen.has(k));
    return out.sort((a, b) => a.n - b.n);
  };
  return c;
}

// Choices as written: "* [label # tags]", with the line they are on.
export function staticChoices(src) {
  const out = [];
  const lines = src.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^\s*([*+](?:\s*[*+])*)\s*(.*)$/);
    if (!m) continue;
    let rest = m[2];
    const conds = [];
    rest = rest.replace(/^\([\w.]+\)\s*/, '');
    for (;;) { const c = rest.match(/^\{([^}]*)\}\s*/); if (!c) break; conds.push(c[1]); rest = rest.slice(c[0].length); }
    rest = rest.replace(/^\([\w.]+\)\s*/, '');
    const b = rest.match(/^([^\[\]]*)\[([^\]]*)\](.*)$/);
    const depth = m[1].replace(/\s/g, '').length, sticky = m[1].trim()[0] === '+';
    if (!b) { out.push({ line: i + 1, depth, sticky, conds, label: rest.replace(/#.*$/, '').replace(/->.*$/, '').trim(), tags: [], bare: true, before: rest, after: '' }); continue; }
    const [labelRaw, ...tagParts] = b[2].split('#');
    out.push({
      line: i + 1, depth, sticky, conds, label: labelRaw.trim(), tags: tagParts.map((t) => t.trim()).filter(Boolean),
      before: b[1].trim(), after: b[3].replace(/\/\/.*$/, '').trim(), dynamic: /[{}]/.test(b[2]), bare: false,
    });
  }
  return out;
}

export const stat = (a) => (a.length ? { min: Math.min(...a), mean: a.reduce((x, y) => x + y, 0) / a.length, max: Math.max(...a) } : { min: 0, mean: 0, max: 0 });

// Stretches of nights that can be played one after another: [[1, 4], [6, 6], ...].
// Only a stretch that starts at night 1 is the real game; the others start from a blank save.
export function stretches(world) {
  const ok = (n) => world.compile(nightName(n)).status === 'ok';
  const runs = [];
  for (let n = 1; n <= NIGHTS + 1; n++) if (ok(n) && (n === 1 || !ok(n - 1))) { let e = n; while (e < NIGHTS + 1 && ok(e + 1)) e++; runs.push([n, e]); }
  return runs;
}

// How a game numbered by its seed resumes and skips: a function of the seed, so one seed is one game.
export const habits = (seed) => ({ resume: seed % 3 === 0 ? 0 : 0.35, skipRecap: seed % 4 === 1 ? 0.5 : 0.1 });
