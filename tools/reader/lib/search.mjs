// Search over the REAL compiled ink for a playthrough that reaches a goal.
//
// A night is played with a plan: who to seat, which tagged choices to take
// (dawn, mark, ask, go), which replies to say, whether to open the ledger.
// Everything a plan does not decide is left to the quiet listener (silence,
// no mark, first before-dawn action, first three people).
//
// Nights are long, so:
//   * one night under one plan is remembered by the incoming values of the
//     variables it actually read (inkjs is hooked for this), so the same night
//     is not replayed for states that differ only in things it never looks at;
//   * a state from which the goal was not reachable is remembered by the
//     variables later nights can still see;
//   * replies are branched on only if saying them changes a variable that a
//     later night, an ending or the true last scene can see.
// Every witness the search returns is replayed from night 1 without any of
// this (see proofs.mjs), so a mistake here can only lose a witness, never
// invent one.
import { playNight } from './play.mjs';
import { ink } from './source.mjs';
import { scripted } from './policies.mjs';
import { nightName, NIGHTS } from './vocab.mjs';

export class Budget extends Error {}

class GaveUp extends Error {}

// maxPlays: night plays one search may spend. maxFailed: how many distinct dead states one search may
// find before it stops and calls the goal unreachable "as far as searched" (Infinity = search everything).
export function makeSearcher(world, { memo = true, maxPlays = Infinity, maxFailed = Infinity, maxLeaves = 4000 } = {}) {
  const { state } = world;
  const names = [...state.vars.keys()];
  const defaults = Object.fromEntries(names.map((v) => [v, state.vars.get(v).def]));
  const stats = { plays: 0, hits: 0, probes: 0, truncated: new Set(), limit: maxPlays, byNight: {} };

  // ---- which variables can still matter after night n ---------------------------
  const always = new Set();
  { const shared = [...state.functions.values()].join('\n') + '\n' + world.ledgerSrc();
    for (const w of state.mentions(shared)) if (state.vars.has(w)) always.add(w); }
  const mentionedIn = new Map();
  const mentioned = (n) => {
    if (!mentionedIn.has(n)) {
      const nm = nightName(n);
      mentionedIn.set(n, world.exists(nm + '.ink') ? new Set(state.mentions(world.read(nm + '.ink').replace(/\/\/.*$/gm, '')).filter((w) => state.vars.has(w))) : null);
    }
    return mentionedIn.get(n);
  };
  const liveAfter = new Map();
  function live(n) {
    if (liveAfter.has(n)) return liveAfter.get(n);
    const out = [];
    for (const v of names) {
      if (/^(ride|ride_overall|clue_.*|n\d\d_mark|n\d\d_right|night|story_schema|dauda_bond_night)$/.test(v)) continue;
      let alive = always.has(v);
      for (let m = n + 1; m <= NIGHTS + 1 && !alive; m++) { const s = mentioned(m); if (s === null || s.has(v)) alive = true; }
      if (alive) out.push(v);
    }
    liveAfter.set(n, out);
    return out;
  }
  const projKey = (n, g) => live(n).map((v) => +g[v]).join(',');

  // ---- scores of a set of values, asked of ink itself ---------------------------------
  const scoreVars = [...state.scoreVars].sort();
  const scoreCache = new Map();
  let scratch = null;
  function scoresOf(g) {
    const key = scoreVars.map((v) => +g[v]).join(',');
    let s = scoreCache.get(key);
    if (!s) {
      if (!scratch) { const c = world.nightFiles().map((f) => world.compile(f.name)).find((x) => x.status === 'ok'); scratch = new ink.Story(c.parsed); }
      for (const v of scoreVars) scratch.variablesState[v] = g[v];
      const f = (fn) => scratch.EvaluateFunction(fn);
      s = { proof: f('proof'), trust: f('trust'), gate: f('gate_reachable'), endingNow: f('ending_now'), epilogueOpen: f('epilogue_open') };
      scoreCache.set(key, s);
    }
    return s;
  }

  // ---- one night under one plan, remembered ---------------------------------------
  const cache = new Map();   // night|plan -> [{ reads: [names], table: Map(values -> result) }]
  const planKey = (p) => JSON.stringify([p.seats || null, [...(p.wish || [])].sort(), p.examine || 'never', p.look || 'none']);
  function play(n, g, plan = {}) {
    const key = n + '|' + planKey(plan);
    let groups = cache.get(key);
    if (memo && groups) {
      for (const grp of groups) {
        const hit = grp.table.get(grp.reads.map((v) => g[v]).join(','));
        if (hit) { stats.hits++; const go = { ...g, ...hit.delta }; return { ...hit, g: go, scores: scoresOf(go) }; }
      }
    }
    if (stats.plays >= stats.limit) throw new Budget(`more than ${maxPlays} night plays`);
    stats.plays++; stats.byNight[n] = (stats.byNight[n] || 0) + 1;
    const r = playNight(world, n, g, scripted(plan), { track: memo, reuse: true });
    const out = {
      ok: r.status === 'end', status: r.status, scores: r.scores, seats: r.seats, log: r.log,
      seatable: (r.mem.jetty && r.mem.jetty.seatable) || [],
      errors: r.issues.filter((i) => i.sev === 'error').length, delta: {},
    };
    const go = r.globalsOut;
    for (const v of names) if (go[v] !== g[v] || (r.writes && r.writes.has(v))) out.delta[v] = go[v];
    if (memo) {
      const reads = new Set(r.reads);
      for (const v of r.writes) if (go[v] === g[v]) reads.add(v);   // written back to the same value, or a write that was rolled back: it depends on what came in
      const list = [...reads].filter((v) => state.vars.has(v)).sort();
      if (!groups) cache.set(key, (groups = []));
      let grp = groups.find((x) => x.reads.join() === list.join());
      if (!grp) groups.push((grp = { reads: list, table: new Map() }));
      grp.table.set(list.map((v) => g[v]).join(','), out);
    }
    return { ...out, g: { ...g, ...out.delta } };
  }

  // ---- which replies matter ----------------------------------------------------------
  const sensitive = new Map();  // night -> Set of reply labels that change something a later night can see
  const probed = new Map();     // night -> Set of label|state already tried
  const triesBy = new Map();
  const scoreNames = [...state.scoreVars, ...names.filter((v) => v.startsWith('item_') || v === 'wariso_state' || v === 'town_wedding')].sort();
  function probe(n, g, plan, base) {
    if (!sensitive.has(n)) { sensitive.set(n, new Set()); probed.set(n, new Set()); }
    const sens = sensitive.get(n), done = probed.get(n);
    const scoreKey = scoreNames.map((v) => +g[v]).join('');
    if (!triesBy.has(n)) triesBy.set(n, new Map());
    const tries = triesBy.get(n);
    const baseKey = projKey(n, base.g);
    for (const e of base.log) {
      if (e.kind !== 'reply') continue;
      // a reply may matter only in some states (a key can only be given back by somebody who holds it),
      // so each is tried again in up to six states that differ in what the scores can see
      const fresh = e.options.filter((o) => o !== e.picked && !sens.has(o) && !done.has(o + '|' + scoreKey) && (tries.get(o) || 0) < 6);
      for (const o of fresh) {
        done.add(o + '|' + scoreKey); tries.set(o, (tries.get(o) || 0) + 1); stats.probes++;
        const alt = play(n, g, { ...plan, wish: [...(plan.wish || []), o] });
        if (alt.ok && projKey(n, alt.g) !== baseKey) { sens.add(o); if (e.picked !== 'silence') sens.add(e.picked); }
      }
    }
  }

  const subsets = (a, k) => { const out = []; const walk = (s, cur) => { if (cur.length === k) { out.push([...cur]); return; } for (let i = s; i < a.length; i++) { cur.push(a[i]); walk(i + 1, cur); cur.pop(); } }; walk(0, []); return out; };

  // ---- every plan for one night from one state ------------------------------------------
  // constraint: { night, kind: 'pick' | 'seat' | 'noseat', id } applies when night === n.
  // Returns [{ plan, out }] with one entry per distinct outcome a later night can see.
  const leafCache = new Map();
  function leaves(n, g, constraint = null) {
    const c = constraint && constraint.night === n ? constraint : null;
    const ck = n + '|' + (c ? `${c.kind}:${c.id}` : '') + '|' + names.map((v) => +g[v]).join(',');
    if (leafCache.has(ck)) return leafCache.get(ck);
    const found = new Map();
    let offered = false, count = 0;
    const base0 = play(n, g, {});
    if (!base0.ok) { const r = { list: [], offered: false, broken: base0.status }; leafCache.set(ck, r); return r; }
    // does opening the ledger change anything a later night can see?
    const looked = play(n, g, { examine: 'all' });
    const examines = looked.ok && projKey(n, looked.g) !== projKey(n, base0.g) ? ['never', 'all'] : ['never'];
    // seats: every set of the same size as the listener's, from the people who can be seated
    const tour = play(n, g, { look: 'first' });   // looks at everybody before the boat fills, so it sees who can be given a seat
    const pool = tour.ok ? tour.seatable : base0.seatable;
    const fixed = base0.seats.filter((id) => !pool.includes(id));
    const size = Math.min(base0.seats.length - fixed.length, pool.length);
    let seatSets = size > 0 ? subsets(pool, size) : [null];
    if (c && c.kind === 'seat') seatSets = seatSets.filter((s) => s && s.includes(c.id));
    if (c && c.kind === 'noseat') seatSets = seatSets.filter((s) => !s || !s.includes(c.id));
    const branchMarks = !!(c && c.kind === 'pick' && c.id.startsWith('mark:'));
    // more than a seat in somebody's menu (a key to give back): seen only by looking at them, so such a plan looks at everybody
    const extras = tour.ok ? [...new Set(tour.log.filter((e) => e.kind === 'extra').flatMap((e) => e.options))].slice(0, 3) : [];
    const gifts = [[]];
    for (const x of extras) for (const s of [...gifts]) gifts.push([...s, x]);
    for (const examine of examines) for (const seats of seatSets) for (const gift of gifts) {
      const seen = new Set();
      const order = new Map();   // the order choices are first seen in, for the questions rule below
      const kindOf = (id) => (/^(ask|go):/.test(id) ? id.split(':')[0] : null);
      // quiet: reply sets where the plan chose silence (the only decision a wish does not show)
      const walk = (wish, decided = [], quiet = []) => {
        const canon = [...wish].sort().join('\u0001') + '\u0002' + [...quiet].sort().join('\u0001') + '\u0002' + [...decided].sort().join('\u0001');
        if (seen.has(canon)) return;
        seen.add(canon);
        if (++count > maxLeaves) { stats.truncated.add(nightName(n)); return; }
        const plan = { ...(seats ? { seats } : {}), wish, ...(examine === 'all' ? { examine } : {}), ...(gift.length ? { look: 'first' } : {}) };
        const out = play(n, g, plan);
        if (!out.ok) return;
        probe(n, g, plan, out);
        const sens = sensitive.get(n);
        // the first choice point the plan has not decided yet
        for (const e of out.log) for (const o of e.options) if (!order.has(o)) order.set(o, order.size);
        const open = out.log.find((e) => e.options.length > 1 && !decided.includes(e.sig) && (
          ['dawn', 'ask', 'go', 'other'].includes(e.kind) || (e.kind === 'mark' && branchMarks) || (e.kind === 'reply' && e.options.some((o) => sens.has(o)))));
        if (open) {
          let opts = open.kind === 'reply' ? open.options.filter((o) => sens.has(o) || o === 'silence') : open.options;
          // Three questions from six, or a menu that comes round again: the plan holds a set of wishes and takes
          // them in the story's order, so wishes of one kind are only ever added in that order (each set once).
          const top = (k) => Math.max(-1, ...wish.filter((w) => kindOf(w) === k && order.has(w) && !gift.includes(w)).map((w) => order.get(w)));
          opts = opts.filter((o) => !kindOf(o) || wish.includes(o) || order.get(o) > top(kindOf(o)));   // a wish already held may be met again (two choices, one tag)
          for (const o of opts) walk(o === 'silence' || wish.includes(o) ? wish : [...wish, o], [...decided, open.sig], o === 'silence' ? [...quiet, open.sig] : quiet);
          return;
        }
        let good = true;
        if (c && c.kind === 'pick') good = out.log.some((e) => e.picked === c.id);
        if (c && c.kind === 'seat') good = out.seats.includes(c.id);
        if (c && c.kind === 'noseat') good = !out.seats.includes(c.id);
        if (!good) return;
        offered = true;
        const k = projKey(n, out.g);
        if (!found.has(k)) found.set(k, { plan, out });
      };
      walk(gift);
    }
    const r = { list: [...found.values()], offered };
    leafCache.set(ck, r);
    return r;
  }

  // ---- depth first, best first --------------------------------------------------------------
  // goal: { name, done(g, scores) -> bool, rank(scores, g) -> number }
  // base: plans by night to try first (a known witness).
  function find(goal, { constraint = null, base = null, from = 1, globals = null } = {}) {
    const failed = new Set();
    const before = stats.plays;
    stats.limit = stats.plays + maxPlays;   // the budget is for one search
    let offered = !constraint, best = null, exhaustive = true;
    const note = (out, script) => { const r = goal.rank(out.scores, out.g); if (!best || r > best.rank) best = { rank: r, scores: out.scores, ending: out.g.ending, script }; };
    const satisfies = (c, out) => (c.kind === 'pick' ? out.log.some((e) => e.picked === c.id) : c.kind === 'seat' ? out.seats.includes(c.id) : !out.seats.includes(c.id));
    function dfs(n, g, trail) {
      if (n > NIGHTS) return null;
      const pending = constraint && n <= constraint.night;
      const fk = n + (pending ? 'c' : '') + '|' + projKey(n - 1, g);
      if (failed.has(fk)) return null;
      const tried = new Set();
      const descend = (plan, out) => {
        const k = projKey(n, out.g);
        if (tried.has(k)) return null;
        tried.add(k);
        const script = [...trail, plan];
        if (n === NIGHTS) { if (!constraint || offered) note(out, script); return goal.done(out.g, out.scores) ? script : null; }
        return dfs(n + 1, out.g, script);
      };
      // 1. the plan a known witness used here
      const here = constraint && constraint.night === n;
      if (base && base[n - 1]) {
        const out = play(n, g, base[n - 1]);
        if (out.ok && (!here || satisfies(constraint, out))) { if (here) offered = true; const r = descend(base[n - 1], out); if (r) return r; }
      }
      // 2. everything else, most promising first
      const all = leaves(n, g, constraint);
      if (here && all.offered) offered = true;
      if (stats.truncated.size) exhaustive = false;
      const ranked = all.list.map((x) => ({ ...x, r: goal.rank(x.out.scores, x.out.g) })).sort((a, b) => b.r - a.r);
      for (const x of ranked) { const r = descend(x.plan, x.out); if (r) return r; }
      failed.add(fk);
      if (failed.size > maxFailed && offered) throw new GaveUp();
      return null;
    }
    let script = null, unknown = null;
    try { script = dfs(from, globals || { ...defaults }, []); }
    catch (e) {
      if (e instanceof GaveUp) exhaustive = false;
      else if (e instanceof Budget) { unknown = e.message; exhaustive = false; }
      else throw e;
    }
    return { found: !!script, script, offered, best, unknown, exhaustive: !script && !unknown && exhaustive, deadStates: failed.size, plays: stats.plays - before };
  }

  return { play, leaves, find, projKey, live, defaults, stats, sensitive };
}

// ---- goals ------------------------------------------------------------------------------------
const best = (s) => Math.min(s.proof, 3) * 100 + Math.min(s.trust, 3) * 100 + (s.gate ? 150 : 0) + s.proof + s.trust;
export const GOALS = {
  Morning: { name: 'Morning', done: (g) => g.ending === 1, rank: (s, g) => (g.left_alone ? -1000 : 0) + best(s) },
  'Everybody Out': { name: 'Everybody Out', done: (g) => g.ending === 2, rank: (s, g) => (g.left_alone ? -1000 : 0) + Math.min(s.trust, 3) * 100 - s.proof * 20 - (s.gate ? 10 : 0) },
  'Three Seats': { name: 'Three Seats', done: (g) => g.ending === 3, rank: (s, g) => (g.left_alone ? -1000 : 0) - s.trust * 100 - s.proof },
  'The Empty Jetty': { name: 'The Empty Jetty', done: (g) => g.ending === 4, rank: (s, g) => (g.left_alone ? 1000 : 0) - (g.looked_again_note ? 500 : 0) },   // night 12 lets Tari leave only if the note was never read again
  epilogue: { name: 'the true last scene', done: (g, s) => !!s.epilogueOpen, rank: (s, g) => (g.left_alone ? -1000 : 0) + (g.looked_again_note ? 500 : 0) + (g.made_promise ? 500 : 0) + (s.epilogueOpen ? 2000 : 0) },
  // the richest Morning: every point taken. Used as the base the single-choice proofs start from.
  fullest: { name: 'Morning with every point', done: (g, s) => g.ending === 1, rank: (s, g) => (g.left_alone ? -1000 : 0) + best(s) + 5 * (s.proof + s.trust) },
};
