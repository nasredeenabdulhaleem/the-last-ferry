// Players. A policy is built from facets, one per kind of decision the story
// offers. To add a policy, add an entry to POLICIES at the bottom (see the
// README in this folder).
//
//   talk     reply sets (plain choices and the one #silence)
//   ride     how the boat rides in the crossing and the fog
//   seats    who gets a seat at the jetty
//   look     look at everybody on the jetty before the bell?
//   mark     the pencil in the fog
//   dawn     the before-dawn action
//   ask      #ask choices (night 11's three questions)
//   go       anything else
//   examine  objects in the ledger
import { SMOOTH, ROUGH } from './play.mjs';

const NULL_DAWN = /^(nothing|none|do_nothing|say_nothing|quiet|wait|dream|rest|sleep|other|keep)$/;

// ---- objectives for the players that look ahead -----------------------------
// Each takes the scores a quiet play of the rest of the night ends with.
const OBJECTIVES = {
  proof: (r) => r.proof * 100 + (r.gate ? 10 : 0) + r.trust,
  trust: (r) => r.trust * 100 + (r.gate ? 10 : 0) + r.proof,
  best: (r) => Math.min(r.proof, 3) * 100 + Math.min(r.trust, 3) * 100 + (r.gate ? 150 : 0) + r.proof + r.trust,
  worst: (r) => (r.vars.left_alone ? 1000 : 0) - r.trust * 100 - r.proof * 10 - (r.gate ? 5 : 0),
};

function byLookahead(ctx, objective, candidates, near = false) {
  let best = null, bestScore = -Infinity;
  const scored = [];
  for (const c of candidates) {
    const r = ctx.lookahead({ choose: c.i, near });
    const score = r ? objective(r) : -1e9;
    scored.push([c.i, score]);
    if (score > bestScore) { bestScore = score; best = c.i; }
  }
  // keep ties in the story's order
  return scored.sort((a, b) => b[1] - a[1] || a[0] - b[0]).map((x) => x[0]);
}

// ---- the jetty ----------------------------------------------------------------
// Works from tags alone: #hotspot:<id> is a person (or the bell), #seat:<id> and
// #unseat:<id> change seats, #go:<id> steps back.
function subsets(a, k) {
  if (k <= 0) return [[]];
  if (a.length < k) return [];
  const out = [];
  const walk = (start, cur) => { if (cur.length === k) { out.push([...cur]); return; } for (let i = start; i < a.length; i++) { cur.push(a[i]); walk(i + 1, cur); cur.pop(); } };
  walk(0, []);
  return out;
}

function jetty(ctx, f) {
  const m = ctx.mem.jetty || (ctx.mem.jetty = { order: [], looked: [], unseatable: [], fixed: [], at: null, goal: null, forced: [], shuffled: null, list: null, seatable: [] });
  const cs = ctx.choices;
  const isPerson = (id) => ctx.people.has(id) && id !== 'nobody';
  const seated = ctx.seated();
  const hot = cs.filter((c) => c.k === 'hotspot');
  for (const c of hot) if (isPerson(c.arg) && !m.order.includes(c.arg)) m.order.push(c.arg);
  const persons = hot.filter((c) => isPerson(c.arg));
  for (const c of cs) if ((c.k === 'seat' || c.k === 'unseat') && !m.seatable.includes(c.arg)) m.seatable.push(c.arg);

  // back at the hub: what did the last visit tell us?
  if (hot.length && m.at) {
    if (m.goal === 'seat' && !seated.includes(m.at) && !m.unseatable.includes(m.at)) m.unseatable.push(m.at);
    if (m.goal === 'unseat' && seated.includes(m.at) && !m.fixed.includes(m.at)) m.fixed.push(m.at);
    m.at = null; m.goal = null;
  }

  // who should sit
  let strict = ctx.mem.jettyList || m.list || (Array.isArray(f.seats) ? f.seats : null);
  if (!strict && f.seats === 'greedy' && hot.length && !m.list) {
    const pool = m.order.filter((id) => !m.unseatable.includes(id));
    const free = Math.max(0, 3 - seated.length);
    let best = null, bestScore = -Infinity;
    for (const set of subsets(pool.filter((id) => !seated.includes(id)), Math.min(free, pool.length))) {
      const r = ctx.lookahead({ seats: [...seated, ...set] });
      const score = r ? OBJECTIVES[f.objective](r) : -1e9;
      if (score > bestScore) { bestScore = score; best = set; }
    }
    m.list = [...seated, ...(best || [])];
    strict = m.list;
  }
  let order;
  if (strict) order = strict;
  else if (f.seats === 'last') order = [...m.order].reverse();
  else if (f.seats === 'random') {
    if (!m.shuffled || m.shuffled.length !== m.order.length) m.shuffled = ctx.rng.shuffle(m.order);
    const later = m.later || [];   // somebody just asked to wait goes to the back of the queue
    order = [...m.shuffled.filter((id) => !later.includes(id)), ...m.shuffled.filter((id) => later.includes(id))];
  }
  else if (f.seats === 'carry') order = [ctx.tomorrowId, ...m.order.filter((id) => id !== ctx.tomorrowId)].filter(Boolean);
  else if (f.seats === 'leave') order = m.order.filter((id) => id !== ctx.tomorrowId);
  else order = m.order;
  const open = (id) => !seated.includes(id) && !m.unseatable.includes(id);
  const toSeat = seated.length >= 3 && !strict ? [] : order.filter(open).slice(0, strict ? 3 : Math.max(0, 3 - seated.length));
  let toUnseat = strict ? seated.filter((id) => !strict.includes(id) && !m.fixed.includes(id)) : [];
  // a random player changes their mind once or twice before the bell
  if (f.seats === 'random' && hot.length && seated.length && (m.changed || 0) < 2 && ctx.rng.next() < 0.2) {
    const out = ctx.rng.pick(seated);
    if (!m.fixed.includes(out)) { m.changed = (m.changed || 0) + 1; m.regret = out; (m.later || (m.later = [])).push(out); }
  }
  if (m.regret) { if (seated.includes(m.regret) && !m.fixed.includes(m.regret)) toUnseat = [m.regret]; else m.regret = null; }

  // a seat or unseat choice on screen that we want
  const seatNow = m.goal === 'look' && f.look === 'first' ? null : cs.find((c) => c.k === 'seat' && (toSeat.includes(c.arg) || (m.goal === 'seat' && c.arg === m.at)) && (seated.length < 3));
  const unseatNow = cs.find((c) => c.k === 'unseat' && toUnseat.includes(c.arg));
  if (unseatNow) { if (m.regret === unseatNow.arg) m.regret = null; return [unseatNow.i]; }
  if (seatNow && (!toUnseat.length || !hot.length)) return [seatNow.i];

  if (hot.length) {
    const hs = (id) => hot.find((c) => c.arg === id);
    const visit = (id, goal) => { m.at = id; m.goal = goal; if (!m.looked.includes(id)) m.looked.push(id); return [hs(id).i]; };
    if (f.look === 'first') { const unseen = persons.find((c) => !m.looked.includes(c.arg)); if (unseen) return visit(unseen.arg, 'look'); }   // look at everybody before seating anybody
    const u = toUnseat.find(hs); if (u) return visit(u, 'unseat');
    const t = toSeat.find(hs); if (t) return visit(t, 'seat');
    if (f.look !== 'none') {
      const unseen = hot.filter((c) => c.arg !== 'bell' && !m.looked.includes(c.arg));
      const pick = f.look === 'random' ? (unseen.length && ctx.rng.next() < 0.6 ? ctx.rng.pick(unseen) : null) : unseen[0];
      if (pick) return visit(pick.arg, 'look');
    }
    const bell = hs('bell');
    if (bell) return [bell.i];
    // no bell yet: the boat wants more people than we meant to seat
    const fill = persons.find((c) => open(c.arg) && (strict || f.seats !== 'leave' || c.arg !== ctx.tomorrowId)) || persons.find((c) => open(c.arg));
    if (fill) { if (f.seats === 'leave' && fill.arg === ctx.tomorrowId && !m.forced.includes(fill.arg)) m.forced.push(fill.arg); return visit(fill.arg, 'seat'); }
    const other = hot.find((c) => !isPerson(c.arg) && !m.looked.includes(c.arg));
    if (other) return visit(other.arg, 'look');
    const go = cs.find((c) => c.k === 'go');
    return go ? [go.i] : cs.map((c) => c.i);
  }
  // a person's own menu: nothing we want here, step back
  const back = cs.find((c) => c.k === 'go' && c.arg === 'back') || cs.find((c) => c.k === 'go') || cs.find((c) => c.k !== 'seat' && c.k !== 'unseat');
  return back ? [back.i] : cs.map((c) => c.i);
}

// ---- everything else ------------------------------------------------------------
function simple(mode, ctx, cs) {
  if (mode === 'last') return [cs[cs.length - 1].i];
  if (mode === 'random') return ctx.rng.shuffle(cs.map((c) => c.i));
  return [cs[0].i];
}

export function makePolicy(f) {
  f = { talk: 'random', ride: 'smooth', seats: 'first', look: 'all', mark: 'random', dawn: 'random', ask: 'random', go: 'first', examine: 'never', wish: null, objective: 'best', ...f };
  const wish = f.wish ? new Set(f.wish) : null;
  return {
    name: f.name, facets: f,
    ride({ rng, last, mem }) {
      if (f.ride === 'smooth') return SMOOTH;
      if (f.ride === 'rough') return ROUGH;
      // mixed: holds for a while, as the engine's hysteresis would
      if (mem.ride === undefined) mem.ride = rng.next() < 0.5 ? SMOOTH : ROUGH;
      else if (rng.next() < 0.12) mem.ride = mem.ride === SMOOTH ? ROUGH : SMOOTH;
      return mem.ride;
    },
    examine: f.examine === 'never' ? null : ({ held, rng, mem, phase }) => {
      if (f.examine === 'random') return rng.next() < 0.3 ? [rng.pick(held)] : [];
      // 'all': every object once in every phase
      const key = phase + ':'; const done = mem.examined || (mem.examined = []);
      const todo = held.filter((h) => !done.includes(key + h));
      for (const h of todo) done.push(key + h);
      return todo;
    },
    choose(ctx) {
      const cs = ctx.choices;
      if (wish) {
        const hits = cs.filter((c) => wish.has(c.id) && c.k !== 'hotspot' && c.k !== 'seat' && c.k !== 'unseat');
        if (hits.length) return hits.map((c) => c.i);
      }
      switch (ctx.kind) {
        case 'jetty': { const r = jetty(ctx, f); if (r.length === 1) r.trusted = true; return r; }   // the jetty player knows where it is going
        case 'reply': {
          const si = cs.find((c) => c.k === 'silence');
          const said = cs.filter((c) => c.k !== 'silence');
          if (f.talk === 'silent' && si) return [si.i];
          if (f.talk === 'never-silent' && said.length) return ctx.rng.shuffle(said.map((c) => c.i));
          if (f.talk === 'greedy') return byLookahead(ctx, OBJECTIVES[f.objective], cs, true);   // a reply shows its effect at once
          return simple(f.talk === 'silent' || f.talk === 'never-silent' ? 'first' : f.talk, ctx, cs);
        }
        case 'mark': {
          if (f.mark === 'none') { const none = cs.find((c) => c.id === 'mark:none'); return none ? [none.i] : [cs[cs.length - 1].i]; }
          if (f.mark === 'tomorrow') { const t = cs.find((c) => c.id === 'mark:' + ctx.tomorrowId); return t ? [t.i] : [cs[0].i]; }
          return simple(f.mark, ctx, cs);
        }
        case 'dawn': {
          if (f.dawn === 'null') {
            const named = cs.find((c) => c.k === 'dawn' && NULL_DAWN.test(c.arg));
            if (named) return [named.i];
            // otherwise the action that changes the least
            const before = cs.map((c) => { const r = ctx.lookahead({ choose: c.i }); return [c.i, r ? r.proof + r.trust + (r.gate ? 0.5 : 0) : 99]; });
            return before.sort((a, b) => a[1] - b[1] || b[0] - a[0]).map((x) => x[0]);
          }
          if (f.dawn === 'greedy') return byLookahead(ctx, OBJECTIVES[f.objective], cs);
          return simple(f.dawn, ctx, cs);
        }
        case 'ask': {
          if (f.ask === 'greedy') return byLookahead(ctx, OBJECTIVES[f.objective], cs, true);
          const asks = cs.filter((c) => c.k === 'ask');
          return simple(f.ask, ctx, f.ask === 'random' ? cs : asks.length ? asks : cs);
        }
        default: {
          if (f.go === 'greedy') return byLookahead(ctx, OBJECTIVES[f.objective], cs);
          return simple(f.go, ctx, cs);
        }
      }
    },
  };
}

// The quiet player the look-ahead uses for "the rest of the night", and the
// search uses for everything it is not deciding: listens, marks nothing,
// takes the first before-dawn action, seats the first three.
export const LISTENER = { name: 'listener', talk: 'silent', ride: 'smooth', seats: 'first', look: 'none', mark: 'none', dawn: 'first', ask: 'first', go: 'first', examine: 'never' };

// A fixed script: wishes are choice ids ("dawn:warn", "mark:girl", a reply's label).
export const scripted = (plan = {}, ride = 'smooth') => makePolicy({ ...LISTENER, name: 'script', ride, seats: plan.seats || 'first', look: plan.look || 'none', wish: plan.wish || [], examine: plan.examine || 'never' });

// ---------------------------------------------------------------------------
// The players story:read sends through the whole game.
// ---------------------------------------------------------------------------
export const POLICIES = [
  { name: 'random', about: 'uniform random everywhere, mixed ride, random seats, now and then opens the ledger', talk: 'random', ride: 'mixed', seats: 'random', look: 'random', mark: 'random', dawn: 'random', ask: 'random', go: 'random', examine: 'random' },
  { name: 'listener', about: 'always silent (what timed mode picks), smooth ride, marks nothing', ...LISTENER, look: 'all' },
  { name: 'talker', about: 'never silent', talk: 'never-silent', ride: 'mixed', seats: 'random', look: 'all', mark: 'random', dawn: 'random', ask: 'random', go: 'random', examine: 'random' },
  { name: 'first', about: 'always the first choice; first three people', talk: 'first', ride: 'smooth', seats: 'first', look: 'none', mark: 'first', dawn: 'first', ask: 'first', go: 'first' },
  { name: 'last', about: 'always the last choice; last three people', talk: 'last', ride: 'smooth', seats: 'last', look: 'none', mark: 'last', dawn: 'last', ask: 'last', go: 'last' },
  { name: 'smooth', about: 'random choices, every crossing smooth', talk: 'random', ride: 'smooth', seats: 'random', look: 'random', mark: 'random', dawn: 'random', ask: 'random', go: 'random', examine: 'random' },
  { name: 'rough', about: 'random choices, every crossing rough', talk: 'random', ride: 'rough', seats: 'random', look: 'random', mark: 'random', dawn: 'random', ask: 'random', go: 'random', examine: 'random' },
  { name: 'rough-listener', about: 'always silent on an all-rough ride: the least the story may give', ...LISTENER, name: 'rough-listener', ride: 'rough' },
  { name: 'idle', about: 'does nothing before dawn where a null action exists, leaves the passenger from tomorrow on the jetty, marks nothing', talk: 'silent', ride: 'mixed', seats: 'leave', look: 'none', mark: 'none', dawn: 'null', ask: 'last', go: 'first' },
  { name: 'carrier', about: 'always seats the passenger from tomorrow, marks them, looks at everybody and everything', talk: 'random', ride: 'smooth', seats: 'carry', look: 'all', mark: 'tomorrow', dawn: 'random', ask: 'random', go: 'random', examine: 'all' },
  { name: 'greedy-proof', about: 'looks ahead to the end of the night and takes what gives most Proof', talk: 'greedy', ride: 'smooth', seats: 'greedy', look: 'none', mark: 'none', dawn: 'greedy', ask: 'greedy', go: 'greedy', objective: 'proof', examine: 'all' },
  { name: 'greedy-trust', about: 'the same for Trust', talk: 'greedy', ride: 'smooth', seats: 'greedy', look: 'none', mark: 'none', dawn: 'greedy', ask: 'greedy', go: 'greedy', objective: 'trust', examine: 'all' },
  { name: 'worst', about: 'adversarial: looks ahead and takes what leaves least Trust and Proof, leaves alone if it can, rough ride, never opens the ledger', talk: 'greedy', ride: 'rough', seats: 'greedy', look: 'none', mark: 'last', dawn: 'greedy', ask: 'greedy', go: 'greedy', objective: 'worst' },
];
