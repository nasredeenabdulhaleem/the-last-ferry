// Plays one night the way the engine does (story/README.md, "How the engine
// drives a night") and checks everything that can be checked while reading.
//
//   playNight(world, n, globalsIn, policy, opts) -> result
//
// The reader, the smoke read in story:check, the proofs and the search all go
// through this one function, so they all see the same game.
import { ink } from './source.mjs';
import { words, nightName } from './vocab.mjs';

// ---------------------------------------------------------------------------
// A small seeded generator. Cloning it gives the same future.
// ---------------------------------------------------------------------------
export function makeRng(seed) {
  let s = seed >>> 0;
  const r = {
    next() { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; },
    int(n) { return Math.floor(r.next() * n); },
    pick(a) { return a[r.int(a.length)]; },
    shuffle(a) { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = r.int(i + 1); [b[i], b[j]] = [b[j], b[i]]; } return b; },
    clone() { return makeRng(s); },
  };
  return r;
}

export const SMOOTH = 1, ROUGH = 0;

export function readGlobals(story, names) {
  const g = {}, vs = story.variablesState;
  for (const n of names) g[n] = vs[n];
  return g;
}

function writeGlobals(story, globals) {
  const vs = story.variablesState;
  for (const k of Object.keys(globals)) if (vs.GlobalVariableExistsWithName(k)) vs[k] = globals[k];
}

// What a choice is, for policies and for the search: "dawn:warn", "mark:risi",
// "silence", or the label itself for a plain reply.
export function describeChoice(c, i) {
  const tags = c.tags || [];
  const first = tags.find((t) => t !== 'silence') || (tags.includes('silence') ? 'silence' : null);
  const [k, ...rest] = (first || '').split(':');
  const text = (c.text || '').trim();
  return { i, text, tags, k: first ? k : 'plain', arg: rest.join(':'), id: first || text };
}

export function kindOfSet(cs) {
  const ks = cs.map((c) => c.k);
  if (ks.some((k) => k === 'hotspot' || k === 'seat' || k === 'unseat')) return 'jetty';
  if (ks.includes('mark')) return 'mark';
  if (ks.includes('dawn')) return 'dawn';
  if (ks.includes('ask')) return 'ask';
  if (ks.every((k) => k === 'plain' || k === 'silence')) return 'reply';
  if (ks.includes('go')) return 'go';
  return 'other';
}

const NO_OPTS = Object.freeze({});

// ---------------------------------------------------------------------------
export function playNight(world, n, globalsIn, policy, opts = NO_OPTS) {
  const name = nightName(n);
  const compiled = world.compile(name);
  if (compiled.status !== 'ok') return { n, name, status: compiled.status, globalsOut: globalsIn };
  const { vocab, state } = world;
  const varNames = compiled.varNames || (compiled.varNames = [...state.vars.keys()]);
  const paths = compiled.paths || (compiled.paths = world.pathsOfNight(name));
  const PH = vocab.PHASES;
  const isEpilogue = n === 13;
  const nn = String(n).padStart(2, '0');
  const seatVars = [`n${nn}_seat1`, `n${nn}_seat2`, `n${nn}_seat3`].filter((v) => state.vars.has(v));
  const tomorrowConst = state.fromTomorrow.get(n) || (n === 1 ? 'GIRL' : null);
  const tomorrowId = tomorrowConst ? state.peopleConst.get(tomorrowConst) || null : null;
  const rng = opts.rng || makeRng(1);
  const aux = opts.auxRng || makeRng(0x5eed ^ n);   // resume and recap-skip dice, apart from the policy's dice
  const issues = [];
  const issue = (sev, code, msg, s) => { if (!s || !s.silent) issues.push({ sev, code, msg, night: n, phase: s ? s.phase : null }); };
  const cov = opts.coverage || null;                 // { visited:Set, choices:Map, offered:Map }
  const track = opts.track ? { reads: new Set(), writes: new Set() } : null;

  function newStory() {
    let story;
    if (opts.reuse && compiled.pooled) { story = compiled.pooled; story.ResetState(); }
    else { story = new ink.Story(compiled.parsed); if (opts.reuse) compiled.pooled = story; }
    if (track) {
      const vs = story.variablesState;
      const proto = Object.getPrototypeOf(story.state.variablesState);
      const rawGet = proto.GetRawVariableWithName, rawSet = proto.SetGlobal;
      vs.GetRawVariableWithName = function (nm, ctx) { if (track.on && state.vars.has(nm)) track.reads.add(nm); return rawGet.call(this, nm, ctx); };
      vs.SetGlobal = function (nm, v) { if (track.on) track.writes.add(nm); return rawSet.call(this, nm, v); };
    }
    return story;
  }

  function newSession(story, base) {
    const s = base ? { ...base } : {
      phase: isEpilogue ? null : PH[0], phases: [], lineCount: 0, steps: 0, choices: 0, stuck: 0,
      stats: { lines: 0, words: 0, spoken: 0, spokenWords: 0, dir: 0, secs: 0, choices: 0 },
      mem: {}, guard: new Set(), transcript: [], log: [], crossing: [0, 0], granted: new Set(), dropped: new Set(),
      seatsAtCrossing: null, lastText: '', lastTags: [], sinceChoice: -1, pending: null, saves: 0, resumes: 0, refs: [],
      examined: new Set(), soft: new Set(), ride: SMOOTH, silent: false, noResume: false, status: null,
    };
    if (base) {
      s.phases = [...base.phases]; s.stats = { ...base.stats }; s.mem = structuredClone(base.mem); s.guard = new Set(base.guard);
      s.transcript = []; s.log = [...base.log]; s.crossing = [...base.crossing]; s.granted = new Set(base.granted);
      s.dropped = new Set(base.dropped); s.examined = new Set(base.examined); s.soft = new Set(base.soft); s.refs = [];
    }
    s.story = story;
    s.rng = base ? base.rng.clone() : rng;
    story.onError = (m, type) => {
      if (type === 0) return;
      if (/ran out of content/.test(m)) { s.ranOut = true; issue('error', 'dead-end', `the flow ran out of content after "${short(s.lastText)}"`, s); }
      else issue(type === 1 ? 'warn' : 'error', type === 1 ? 'runtime-warning' : 'runtime-error', m, s);
    };
    return s;
  }

  const short = (t) => { t = (t || '').trim(); return t.length > 70 ? t.slice(0, 67) + '...' : t; };
  const get = (s, v) => { if (track && track.on) track.reads.add(v); return s.story.variablesState[v]; };
  const personOf = (num) => state.personById.get(num) || `#${num}`;
  const seatedIds = (s) => seatVars.map((v) => get(s, v)).filter((x) => typeof x === 'number' && x !== 0).map(personOf);
  const heldItems = (s) => { const out = []; for (const v of varNames) if (v.startsWith('item_') && get(s, v) === true) out.push(v.slice(5)); return out; };
  // (not counted as something the night read: the caller can work scores out again from the values)
  const evalFn = (s, fn, args = []) => {
    const was = track && track.on; if (track) track.on = false;
    try { return s.story.HasFunction(fn) ? s.story.EvaluateFunction(fn, args) : undefined; }
    catch (e) { issue('error', 'runtime-error', `${fn}() threw: ${e.message}`, s); return undefined; }
    finally { if (track) track.on = was; }
  };

  // ---- one line ------------------------------------------------------------
  function checkLine(s, text, tags, where) {
    const st = s.stats;
    for (const t of tags) {
      const [k, ...args] = t.split(':');
      if (!(k in vocab.TAGS)) { issue('error', 'unknown-tag', `unknown tag "#${t}"`, s); continue; }
      if (!vocab.TAGS[k].includes(args.length)) issue('error', 'tag-arguments', `tag "#${t}" has ${args.length} argument(s)`, s);
      if (opts.cues && ['act', 'look', 'sfx', 'cam', 'music', 'show', 'hide'].includes(k)) opts.cues.add(t);
      if (k === 'do' && !vocab.DO.includes(args[0])) issue('error', 'unknown-do', `unknown engine action "#${t}"`, s);
      if (k === 'clue' && get(s, 'clue_' + args[0]) !== true) issue('error', 'clue-not-set', `#${t} shown while clue_${args[0]} is not true`, s);
      if (k === 'item') {
        if (get(s, 'item_' + args[0]) !== true) issue('error', 'item-not-set', `#${t} shown while item_${args[0]} is not true`, s);
        s.granted.add(args[0]);
      }
      if (k === 'drop') {
        if (!s.heldAtStart.has(args[0]) && !s.granted.has(args[0]) && !state.vars.has('item_' + args[0])) issue('error', 'item-unknown', `#${t} names no object in state.ink`, s);
        else if (!s.heldAtStart.has(args[0]) && !s.granted.has(args[0])) issue('error', 'item-before-granted', `#${t}: the object leaves the ledger but was never in it`, s);
        s.dropped.add(args[0]);
      }
      if (k === 'radio' && args.length && !['on', 'cut', 'static', 'off'].includes(args[0])) issue('error', 'tag-arguments', `unknown radio state "#${t}"`, s);
      if (k === 'card' && !['night', 'next'].includes(args[0])) issue('error', 'tag-arguments', `unknown card "#${t}"`, s);
      if (k === 'beat' && args.length && args[0] !== 'long') issue('error', 'tag-arguments', `unknown beat "#${t}"`, s);
      if (k === 'route' && !(/^\d+$/.test(args[0]) && Number(args[0]) <= 100)) issue('error', 'tag-arguments', `#${t} is not 0 to 100`, s);
      if (k === 'clock' && !/^([01]\d|2[0-3])[0-5]\d$/.test(args[0] || '')) issue('error', 'tag-arguments', `#${t} is not a time (hhmm)`, s);
      if (k === 'phase' && where === 'main') {
        if (!PH.includes(args[0])) issue('error', 'phase', `unknown phase ${args[0]}`, s);
        else if (!isEpilogue && PH.indexOf(args[0]) < PH.indexOf(s.phase)) issue('error', 'phase', `phase ${args[0]} comes after ${s.phase}`, s);
        else if (!isEpilogue && PH.indexOf(args[0]) > PH.indexOf(s.phase) + 1 && s.phases.length) issue('error', 'phase', `phase ${args[0]} follows ${s.phase}: a phase was skipped`, s);
        if (!tags.includes('save:' + args[0])) issue('error', 'phase', `#phase:${args[0]} without #save:${args[0]} on the same line`, s);
        s.phase = args[0]; s.phases.push(args[0]);
      }
      if (k === 'save' && !paths.paths.includes(args[0])) issue('error', 'save', `#${t} names no knot or stitch in ${name}.ink`, s);
    }
    const line = text.trim();
    if (!line) { if (tags.length) issue('error', 'tags-only-line', `a line that is only tags: ${tags.map((t) => '#' + t).join(' ')}`, s); return; }
    s.lastText = line; s.lastTags = tags;
    if (opts.transcript || s.keep) s.transcript.push(line);
    const m = line.match(/^([A-Z][A-Z ]*[A-Z]):\s*(.*)$/);
    if (!m) { issue('error', 'no-speaker', `line without a speaker or kind: "${short(line)}"`, s); return; }
    const [, who, body] = m;
    const spoken = vocab.SPEAKERS.includes(who);
    if (!spoken && !vocab.KINDS.includes(who)) issue('error', 'unknown-speaker', `unknown speaker "${who}"`, s);
    if (!body) issue('error', 'empty-line', `${who} has a line with no text`, s);
    const nw = words(body);
    if (nw > vocab.HARD_WORDS) issue('error', 'line-too-long', `${nw} words (max ${vocab.HARD_WORDS}): "${line}"`, s);
    else if (nw > vocab.SOFT_WORDS && !s.silent) s.soft.add(`${nw} words: "${line}"`);
    if (/[{}|\[\]]/.test(body)) issue('error', 'ink-leak', `ink punctuation leaked into text: "${short(line)}"`, s);
    if (tags.includes('losable') && tags.some((t) => /^(clue|item|fare|phase|save|do|card|drop):?/.test(t))) issue('error', 'losable-state', `#losable on a line that carries state: "${short(line)}"`, s);
    if (tags.includes('radio') && !['SUNNY', 'ANNOUNCER'].includes(who)) issue('error', 'radio-speaker', `#radio on a line by ${who}`, s);
    if (who === 'TITLE') {
      const card = tags.find((t) => t.startsWith('card:'));
      if (!card) issue('error', 'title-card', `TITLE without #card:night or #card:next: "${line}"`, s);
      const want = card === 'card:night' ? world.titlesFor(n) : card === 'card:next' ? world.titlesFor(n + 1) : [];
      if (want.length && !want.includes(body.trim())) issue('error', 'title-card', `TITLE "${body.trim()}" (#${card}) should be "${want.join('" or "')}" (docs/story.md)`, s);
      if (card) s.cards = (s.cards || []).concat(card);
    } else if (tags.some((t) => t.startsWith('card:'))) issue('error', 'title-card', `#card on a line that is not a TITLE: "${short(line)}"`, s);
    if (tags.includes('hand:preye') && who !== 'LEDGER') issue('warn', 'hand', `#hand:preye on a ${who} line`, s);
    // what the ledger shows when an object is examined is counted apart: how often a player looks is their own affair
    if (where === 'ledger') { st.ledgerLines = (st.ledgerLines || 0) + 1; return; }
    st.lines++; st.words += nw;
    if (spoken) { st.spoken++; st.spokenWords += nw; st.secs += 1.0 + nw * 0.36; }
    else if (who === 'DIR') { st.dir++; st.secs += 2.6; }
    else st.secs += 2.4 + nw * 0.3;
    for (const t of tags) { if (t === 'beat') st.secs += 1.5; if (t === 'beat:long') st.secs += 3; if (t.startsWith('do:')) st.secs += 7; }
  }

  // ---- values --------------------------------------------------------------
  function checkValues(s, atEnd) {
    const g = readGlobals(s.story, varNames), prev = s.lastGlobals, start = s.startGlobals;
    for (const v of state.vars.values()) {
      const x = g[v.name];
      const t = typeof x === 'boolean' ? 'bool' : typeof x === 'number' ? 'int' : typeof x;
      if (t !== v.type) { issue('error', 'value-type', `${v.name} is now a ${t} (${String(x)}); state.ink declares ${v.type}`, s); continue; }
      if (t === 'int') {
        if (!Number.isInteger(x)) issue('error', 'value-type', `${v.name} = ${x} is not a whole number`, s);
        else if (v.range && (x < v.range[0] || x > v.range[1])) issue('error', 'value-domain', `${v.name} = ${x}, outside ${v.range[0]} to ${v.range[1]}`, s);
        else if (v.domain && !v.domain.has(x)) issue('error', 'value-domain', `${v.name} = ${x}, not one of its values in state.ink (${[...v.domain].sort((a, b) => a - b).join(', ')})`, s);
      }
      if (prev && prev[v.name] !== x) {
        if (/^(trust|proof|clue)_/.test(v.name) && prev[v.name] === true) issue('error', 'value-went-back', `${v.name} went from true to false`, s);
        if ((v.name === 'boma_evidence' || v.name === 'dauda_bond') && x < prev[v.name]) issue('error', 'value-went-back', `${v.name} went down, ${prev[v.name]} to ${x}`, s);
      }
    }
    if (g.night !== n) issue('error', 'night-mismatch', `night = ${g.night} while playing ${name}.ink`, s);
    if (g.dauda_bond - start.dauda_bond > 1) issue('error', 'value-domain', `dauda_bond rose by ${g.dauda_bond - start.dauda_bond} in one night (at most 1)`, s);
    const seats = seatVars.map((v) => g[v]);
    const filled = seats.filter((x) => x !== 0);
    if (new Set(filled).size !== filled.length) issue('error', 'seats', `one person holds two seats: ${seats.map(personOf).join(', ')}`, s);
    if (filled.length > 3) issue('error', 'seats', `${filled.length} seats are taken`, s);
    if (!isEpilogue && PH.indexOf(s.phase) >= PH.indexOf('crossing')) {
      if (!s.seatsAtCrossing) s.seatsAtCrossing = seats.join(',');
      else if (s.seatsAtCrossing !== seats.join(',')) issue('error', 'seats', `seats changed after the boat left: ${s.seatsAtCrossing} to ${seats.join(',')}`, s);
    }
    s.lastGlobals = g;
    if (!atEnd) return g;
    // end of the night
    for (const v of state.vars.values()) {
      const m = v.name.match(/^n(\d\d)_/);
      if (m && Number(m[1]) !== n && g[v.name] !== start[v.name]) issue('error', 'wrong-night-write', `${v.name} changed on night ${n} (${start[v.name]} to ${g[v.name]})`, s);
      if (v.name.startsWith('item_') && start[v.name] === true && g[v.name] === false && !s.dropped.has(v.name.slice(5))) issue('error', 'item-vanished', `${v.name} left the ledger without a #drop:${v.name.slice(5)} line`, s);
    }
    const scores = { proof: evalFn(s, 'proof'), trust: evalFn(s, 'trust'), gate: evalFn(s, 'gate_reachable'), endingNow: evalFn(s, 'ending_now'), epilogueOpen: evalFn(s, 'epilogue_open') };
    if (!(scores.proof >= 0 && scores.proof <= 4)) issue('error', 'score-range', `proof() = ${scores.proof}, outside 0 to 4`, s);
    if (!(scores.trust >= 0 && scores.trust <= 5)) issue('error', 'score-range', `trust() = ${scores.trust}, outside 0 to 5`, s);
    if (opts.scoresIn) {
      if (scores.proof < opts.scoresIn.proof) issue('error', 'score-went-back', `proof() fell from ${opts.scoresIn.proof} to ${scores.proof}`, s);
      if (scores.trust < opts.scoresIn.trust) issue('error', 'score-went-back', `trust() fell from ${opts.scoresIn.trust} to ${scores.trust}`, s);
    }
    if (!isEpilogue) {
      const water = evalFn(s, 'water_for', [n]);
      if (water !== undefined && g.town_water !== water) issue('error', 'value-domain', `town_water = ${g.town_water}; water_for(${n}) = ${water}`, s);
      const dawn = `n${nn}_dawn`;
      if (state.vars.has(dawn) && !g[dawn]) issue('error', 'dawn-not-set', `${dawn} is still 0 at the end of the night`, s);
      const carried = `n${nn}_carried`;
      if (tomorrowConst && state.vars.has(carried) && seatVars.length) {
        const aboard = filled.includes(state.consts.get(tomorrowConst));
        if (g[carried] !== aboard) issue('warn', 'carried', `${carried} = ${g[carried]} but ${tomorrowId} ${aboard ? 'has' : 'has no'} seat (${seats.map(personOf).join(', ')})`, s);
      }
      const right = `n${nn}_right`, mark = `n${nn}_mark`;
      if (tomorrowConst && state.vars.has(right) && g[right] !== (g[mark] === state.consts.get(tomorrowConst)) && g[mark] !== 0)
        issue('warn', 'mark-right', `${right} = ${g[right]} with ${mark} = ${personOf(g[mark])}; the passenger from tomorrow is ${tomorrowId}`, s);
      if (g[mark] && seatVars.length && !filled.includes(g[mark]) && !(n === 4 && personOf(g[mark]) === 'nengi')) issue('warn', 'mark-right', `${mark} = ${personOf(g[mark])}, who has no seat tonight`, s);
      if (n === 12) {
        if (!(g.ending >= 1 && g.ending <= 4)) issue('error', 'ending', `ending = ${g.ending} at the end of night 12`, s);
        else if (scores.endingNow !== undefined && g.ending !== scores.endingNow) issue('error', 'ending', `ending = ${g.ending} but ending_now() = ${scores.endingNow}`, s);
      } else if (g.ending !== 0) issue('error', 'ending', `ending = ${g.ending} before night 12`, s);
    }
    s.scores = scores;
    return g;
  }

  // ---- the ledger: examine an object in its own flow ----------------------------
  function examine(s, item) {
    const story = s.story;
    if (!story.KnotContainerWithName('examine_' + item)) { issue('error', 'no-examine-knot', `item_${item} is held but ledger.ink has no examine_${item}`, s); return; }
    let lines = 0;
    try {
      story.SwitchFlow('ledger');
      story.ChoosePathString('examine_' + item);
      while (story.canContinue && lines < 50) { const t = story.Continue(); checkLine(s, t, story.currentTags || [], 'ledger'); lines++; }
      if (story.currentChoices.length) issue('error', 'examine', `examine_${item} offers choices`, s);
      if (lines > 4) issue('error', 'examine', `examine_${item} runs to ${lines} lines (max 4)`, s);
      if (lines === 0) issue('error', 'missing-lines', `examine_${item} shows nothing`, s);
      story.RemoveFlow('ledger');
    } catch (e) { issue('error', 'runtime-error', `examine_${item} threw: ${e.message}`, s); try { story.SwitchToDefaultFlow(); } catch { /* already there */ } }
    s.examined.add(item);
    if (cov) cov.visited.add('examine_' + item);
  }

  function harvest(s) {
    if (!cov) return;
    const st = s.story.state;
    for (const p of paths.paths) if (!cov.visited.has(p) && st.VisitCountAtPathString(p) > 0) cov.visited.add(p);
  }

  function forkStory(s) { const b = new ink.Story(compiled.parsed); b.state.LoadJson(s.story.state.ToJson()); return b; }

  // A quiet play of the rest of the night from here, for policies that look ahead.
  // near: stop at the next choice point (enough to see what a reply sets, and far cheaper).
  function lookahead(s, { choose = null, seats = null, policy: p2 = null, near = false } = {}) {
    if (!opts.baseline && !p2) return null;
    // one spare story is kept for looking ahead; loading a state into it is far cheaper than building one
    const spare = compiled.spare || (compiled.spare = new ink.Story(compiled.parsed));
    spare.state.LoadJson(s.story.state.ToJson());
    const b = newSession(spare, s);
    b.silent = true; b.noResume = true; b.story.onError = () => { b.broken = true; };
    b.policy = p2 || opts.baseline;
    b.untilChoice = near;
    if (seats) b.mem.jettyList = seats;
    try {
      if (choose !== null) { b.story.ChooseChoiceIndex(choose); b.sinceChoice = 0; }
      advance(b);
    } catch { return null; }
    if (b.status !== 'end' || b.broken) return null;
    return { ...b.scores, vars: b.lastGlobals };
  }

  // ---- the loop ----------------------------------------------------------------
  function advance(s) {
    const story = s.story;
    for (;;) {
      while (story.canContinue) {
        const inRide = s.phase === 'crossing' || s.phase === 'fog';
        s.ride = inRide ? (s.policy.ride ? s.policy.ride({ night: n, phase: s.phase, rng: s.rng, mem: s.mem, last: s.ride }) : SMOOTH) : SMOOTH;
        if (get(s, 'ride') !== s.ride) story.variablesState['ride'] = s.ride;
        let text;
        try { text = story.Continue(); } catch (e) { issue('error', 'runtime-error', `Continue() threw: ${e.message}`, s); s.status = 'error'; return; }
        const tags = story.currentTags || [];
        if (s.phase === 'crossing') s.crossing[s.ride === SMOOTH ? 0 : 1]++;
        const before = s.phase;
        checkLine(s, text, tags, 'main');
        if (text.trim()) s.sinceChoice++;
        if (s.phase === 'fog' && before !== 'fog') story.variablesState['ride_overall'] = s.crossing[0] >= s.crossing[1] ? SMOOTH : ROUGH;
        if (++s.steps > (opts.maxLines || 5000)) { issue('error', 'loop', `the night did not end in ${opts.maxLines || 5000} lines`, s); s.status = 'loop'; return; }
        if (!s.silent) {
          // skip the recap, as a player may: the engine jumps to "jetty"
          if (s.steps === 1 && !isEpilogue && opts.skipRecap && tags.includes('phase:recap') && aux.next() < opts.skipRecap && paths.paths.includes('jetty')) {
            const ref = newSession(forkStory(s), s); ref.silent = true; ref.noResume = true; ref.keep = true; ref.policy = s.policy; ref.why = 'recap skipped';
            advance(ref); s.refs.push(ref); harvest(ref);
            s.keep = true; ref.mineFrom = s.transcript.length;
            try { story.ChoosePathString('jetty'); } catch (e) { issue('error', 'runtime-error', `ChoosePathString("jetty") threw: ${e.message}`, s); s.status = 'error'; return; }
            s.skippedRecap = true;
            continue;
          }
          const save = tags.find((t) => t.startsWith('save:'));
          if (save) {
            s.saves++;
            if (opts.resume && !s.noResume && s.resumes < 2 && aux.next() < opts.resume && paths.paths.includes(save.slice(5))) {
              const fresh = resume(s, save.slice(5), text, tags);
              if (!fresh) { s.status = 'error'; return; }
              return advance(s);
            }
          }
        }
      }
      const raw = story.currentChoices;
      if (!raw.length) return finish(s);
      if (s.untilChoice) {
        s.lastGlobals = readGlobals(story, varNames);
        s.scores = { proof: evalFn(s, 'proof'), trust: evalFn(s, 'trust'), gate: evalFn(s, 'gate_reachable') };
        s.status = 'end';
        return s;
      }
      const cs = raw.map(describeChoice);
      const kind = kindOfSet(cs);
      checkChoices(s, cs, kind);
      checkValues(s, false);
      // the ledger may be opened at any choice point
      const held = s.policy.examine ? heldItems(s) : [];
      if (held.length) {
        const which = s.policy.examine({ night: n, phase: s.phase, held, rng: s.rng, mem: s.mem, examined: s.examined }) || [];
        for (const item of which) if (held.includes(item)) examine(s, item);
      }
      const ctx = {
        night: n, phase: s.phase, kind, choices: cs, rng: s.rng, mem: s.mem, people: state.people, tomorrowId,
        get: (v) => get(s, v), seated: () => seatedIds(s), held,
        lookahead: (o) => lookahead(s, o),
      };
      let ranked = s.policy.choose(ctx);
      if (typeof ranked === 'number') ranked = [ranked];
      const rest = cs.map((c) => c.i).filter((i) => !ranked.includes(i));
      // never do the same thing twice in the same state: no policy can loop for ever
      const sig = JSON.stringify(Object.values(s.lastGlobals)) + '|' + cs.map((c) => c.text).join('/');
      let pick = ranked.trusted && cs[ranked[0]] ? ranked[0] : [...ranked, ...rest].find((i) => cs[i] && !s.guard.has(sig + '>' + i));
      if (pick === undefined) {
        pick = ranked[0] ?? 0;
        if (++s.stuck > 40) { issue('error', 'loop', `stuck at the choice ${cs.map((c) => `"${c.text}"`).join(' / ')}: every option leads back here`, s); s.status = 'loop'; return; }
      }
      s.guard.add(sig + '>' + pick);
      const c = cs[pick];
      if (kind === 'jetty') {
        // something more than seats in a person's menu (a key to give back): a search has to know it was there
        const extra = cs.filter((x) => !['hotspot', 'seat', 'unseat', 'go', 'silence', 'plain'].includes(x.k)).map((x) => x.id);
        if (extra.length) s.log.push({ phase: s.phase, kind: 'extra', sig: 'extra:' + extra.join(' | '), options: extra, picked: c.id });
      }
      if (kind !== 'jetty' || opts.logJetty) s.log.push({ phase: s.phase, kind, sig: cs.map((x) => x.id).join(' | '), options: cs.map((x) => x.id), picked: c.id });
      if (cov && !s.silent) {
        for (const x of cs) { const k = s.phase + ' | ' + x.text; if (!cov.choices.has(k)) cov.choices.set(k, 0); }
        const k = s.phase + ' | ' + c.text; cov.choices.set(k, cov.choices.get(k) + 1);
      }
      s.stats.choices++; s.choices++;
      s.stats.secs += c.tags.length && c.k !== 'silence' ? 5 : 3.5;
      s.pending = c; s.sinceChoice = 0;
      if (s.choices > (opts.maxChoices || 400)) { issue('error', 'loop', `more than ${opts.maxChoices || 400} choices in one night`, s); s.status = 'loop'; return; }
      try { story.ChooseChoiceIndex(pick); } catch (e) { issue('error', 'runtime-error', `ChooseChoiceIndex threw: ${e.message}`, s); s.status = 'error'; return; }
      s.afterChoice = true;
    }
  }

  function checkChoices(s, cs, kind) {
    // the choice just taken led straight to another choice or the end with nothing said
    if (s.pending && s.sinceChoice === 0 && ['plain', 'silence', 'mark', 'dawn', 'ask'].includes(s.pending.k))
      issue('error', 'missing-lines', `the choice "${s.pending.text}" leads to no line at all`, s);
    s.pending = null;
    for (const c of cs) {
      for (const t of c.tags) {
        const k = t.split(':')[0];
        if (!vocab.CHOICE_TAGS.includes(k)) issue('error', 'unknown-choice-tag', `unknown choice tag "#${t}" on "${c.text}"`, s);
        else if (k !== 'silence' && t.split(':').length !== 2) issue('error', 'unknown-choice-tag', `choice tag "#${t}" needs one id, on "${c.text}"`, s);
      }
      if (!c.text) issue('error', 'missing-lines', 'a choice with no label', s);
      if (words(c.text) > vocab.CHOICE_WORDS) issue('error', 'choice-too-long', `choice label over ${vocab.CHOICE_WORDS} words: "${c.text}"`, s);
      if (['seat', 'unseat', 'mark'].includes(c.k) && c.arg !== 'none' && !state.people.has(c.arg)) issue('error', 'unknown-person', `#${c.k}:${c.arg} names nobody in state.ink section 3`, s);
    }
    const list = cs.map((c) => c.text).join(' / ');
    const plain = cs.filter((c) => c.k === 'plain').length, silences = cs.filter((c) => c.k === 'silence').length;
    if (plain > 0 && silences !== 1) issue('error', 'silence', `reply choices without exactly one #silence: ${list}`, s);
    if (silences > 0 && plain + silences !== cs.length) issue('error', 'silence', `#silence mixed with world choices: ${list}`, s);
    if (plain > 3) issue('error', 'silence', `more than three replies: ${list}`, s);
    if (silences === 1 && plain < 2) issue('warn', 'silence', `fewer than two replies beside the silence: ${list}`, s);
    if (kind === 'dawn' && cs.length < 2) issue('warn', 'dawn-options', `only one before-dawn action is offered: ${list}`, s);
    if (new Set(cs.map((c) => c.text)).size !== cs.length) issue('warn', 'duplicate-choice', `two choices with the same label: ${list}`, s);
  }

  // Save, throw the story away, build a new one, restore, jump to the save path.
  function resume(s, pathName, text, tags) {
    const snapshot = readGlobals(s.story, varNames);
    // what the game would have done without the resume, for comparison
    const ref = newSession(s.story, s); ref.silent = true; ref.noResume = true; ref.keep = true; ref.policy = s.policy; ref.why = `resumed at save:${pathName}`;
    advance(ref); harvest(ref);
    const fresh = new ink.Story(compiled.parsed);
    writeGlobals(fresh, snapshot);
    const keepMem = s.mem, keepGuard = s.guard, keepRng = s.rng;
    Object.assign(s, { story: fresh, mem: keepMem, guard: keepGuard, rng: keepRng });
    fresh.onError = (m, type) => { if (type === 0) return; if (/ran out of content/.test(m)) { s.ranOut = true; issue('error', 'dead-end', `after resuming at ${pathName}: the flow ran out of content after "${short(s.lastText)}"`, s); } else issue(type === 1 ? 'warn' : 'error', type === 1 ? 'runtime-warning' : 'runtime-error', `after resuming at ${pathName}: ${m}`, s); };
    let again;
    try { fresh.ChoosePathString(pathName); again = fresh.canContinue ? fresh.Continue() : null; }
    catch (e) { issue('error', 'resume', `resuming at save:${pathName} threw: ${e.message}`, s); return false; }
    if (again === null || again.trim() !== text.trim()) issue('error', 'resume', `save:${pathName} does not sit at the head of its knot: resuming shows "${short(again || '')}" and not "${short(text)}"`, s);
    else if ((fresh.currentTags || []).join(' ') !== tags.join(' ')) issue('error', 'resume', `resuming at save:${pathName} shows the line with other tags`, s);
    s.resumes++; s.refs.push(ref); s.keep = true; ref.mineFrom = s.transcript.length;
    ref.fromPath = pathName;
    return true;
  }

  function finish(s) {
    checkChoicesEnd(s);
    const g = checkValues(s, true);
    s.status = s.ranOut ? 'dead-end' : 'end';
    if (!isEpilogue) {
      if (s.phase !== 'lastbeat') { issue('error', 'dead-end', `the night stopped in phase "${s.phase}" after "${short(s.lastText)}"`, s); s.status = 'dead-end'; }
      for (const p of PH) if (!s.phases.includes(p)) issue('error', 'phase', `the night never entered phase ${p}`, s);
      const last = s.lastText;
      if (n < 12 && !(/^TITLE:/.test(last) && s.lastTags.includes('card:next'))) issue('error', 'title-card', `the night did not end on "TITLE: ${world.titlesFor(n + 1)[0] || '...'} # card:next" but on "${short(last)}"`, s);
      if (n === 12 && !/^TITLE:/.test(last)) issue('warn', 'title-card', `night 12 did not end on a TITLE card but on "${short(last)}"`, s);
      if (n > 1 && !(s.cards || []).includes('card:night') && !s.skippedRecap) issue('warn', 'title-card', `the recap never showed this night's title (#card:night)`, s);
    } else if (s.stats.lines === 0) issue('error', 'missing-lines', 'the epilogue shows nothing', s);
    harvest(s);
    // every reference play must agree with the play that resumed or skipped
    for (const ref of s.refs) {
      if (ref.status !== s.status) { issue('error', 'resume', `${ref.why}: the night then ends "${s.status}" where it ended "${ref.status}" without`, s); continue; }
      const a = ref.lastGlobals, diff = varNames.filter((v) => a[v] !== g[v] && v !== 'ride' && v !== 'ride_overall');
      if (diff.length) issue('error', 'resume', `${ref.why}: the night ends with other values (${diff.slice(0, 6).map((v) => `${v} ${a[v]} / ${g[v]}`).join(', ')}). ${ref.fromPath ? 'Something after the save reads ink memory (a visit count, a once-only choice) from before it, or the top of the knot is not safe to run twice.' : 'The recap sets state; it must set none.'}`, s);
      else {
        const mine = s.transcript.slice(ref.mineFrom);
        // a skipped recap: compare from the jetty on
        const theirs = ref.fromPath ? ref.transcript : ref.transcript.slice(Math.max(0, ref.transcript.length - mine.length));
        const at = mine.findIndex((t, i) => t !== theirs[i]);
        if (mine.length !== theirs.length || at >= 0) issue('warn', 'resume', `${ref.why}: the same choices then read differently${at >= 0 ? ` (first at "${short(mine[at])}" / "${short(theirs[at] || '')}")` : ''}`, s);
      }
    }
    return s;
  }
  function checkChoicesEnd(s) {
    if (s.pending && s.sinceChoice === 0 && ['plain', 'silence', 'mark', 'ask'].includes(s.pending.k)) issue('error', 'missing-lines', `the choice "${s.pending.text}" leads to no line at all`, s);
    s.pending = null;
  }

  // ---- go --------------------------------------------------------------------
  const story = newStory();
  writeGlobals(story, globalsIn);
  const s = newSession(story, null);
  s.policy = policy;
  s.startGlobals = readGlobals(story, varNames);
  s.lastGlobals = s.startGlobals;
  s.heldAtStart = new Set(varNames.filter((v) => v.startsWith('item_') && s.startGlobals[v] === true).map((v) => v.slice(5)));
  if (track) track.on = true;
  advance(s);
  if (!s.status) s.status = 'error';
  if (s.status !== 'end') { try { s.lastGlobals = readGlobals(s.story, varNames); } catch { /* keep the last good values */ } }
  if (track) track.on = false;
  const g = s.lastGlobals;
  return {
    n, name, status: s.status, globalsOut: g, scores: s.scores || null, issues, stats: s.stats, phases: s.phases,
    log: s.log, seats: seatVars.map((v) => g[v]).filter((x) => x).map(personOf), soft: s.soft, saves: s.saves, resumes: s.resumes,
    skippedRecap: !!s.skippedRecap, examined: s.examined, transcript: s.transcript, mem: s.mem,
    reads: track ? track.reads : null, writes: track ? track.writes : null, startGlobals: s.startGlobals,
  };
}
