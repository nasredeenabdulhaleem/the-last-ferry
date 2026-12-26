// The two promises of the bible, proved on the real compiled ink:
//
//   1. All four endings and the true last scene can be reached.
//   2. No single missed choice blocks Morning: after ANY one before-dawn
//      action, fog mark, seat given or seat refused, question asked, or reply
//      that changes a score, there is still a way to Morning.
//
// Each proof is a witness: a script of choices. Witnesses are kept in
// fixtures/witnesses.json and replayed by the tests. When the story changes and
// a stored witness no longer works, a new one is searched for (search.mjs);
// only if none exists does the proof fail.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { openWorld } from './source.mjs';
import { playGame, staticChoices } from './game.mjs';
import { scripted } from './policies.mjs';
import { makeSearcher, GOALS } from './search.mjs';
import { nightName, NIGHTS, ENDING_NAMES } from './vocab.mjs';

export const fixturePath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'witnesses.json');
export const ENDINGS = ['Morning', 'Everybody Out', 'Three Seats', 'The Empty Jetty', 'epilogue'];

// What must exist before the proofs mean anything.
export function requirements(world) {
  const files = world.nightFiles().map((f) => ({ name: f.name, status: world.compile(f.name).status }));
  const missing = files.filter((f) => f.status === 'missing').map((f) => f.name);
  const broken = files.filter((f) => f.status === 'broken').map((f) => f.name);
  return { ready: !missing.length && !broken.length, missing, broken, requireAll: process.env.REQUIRE_ALL === '1' };
}

export function storyHash(world) {
  const h = crypto.createHash('sha1');
  for (const f of ['state.ink', ...world.ledgerFiles(), ...world.nightFiles().map((x) => x.name + '.ink')]) if (world.exists(f)) h.update(f + '\n' + world.read(f) + '\n');
  return h.digest('hex').slice(0, 16);
}

export function loadFixtures(file = fixturePath) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } }

// Plays a script through the engine with no shortcuts. script: 12 plans, one a night.
export function replay(world, script, { ride = 'smooth', from = 1, globals = {} } = {}) {
  return playGame(world, (n) => scripted((n <= NIGHTS && script[n - 1]) || {}, ride), { seed: 1, from, globals });
}

const short = (script) => script.map((p, i) => {
  const bits = [];
  if (p.seats) bits.push('seats ' + p.seats.join('+'));
  if (p.wish && p.wish.length) bits.push(p.wish.join(', '));
  if (p.examine === 'all') bits.push('opens the ledger');
  return bits.length ? `${nightName(i + 1)}: ${bits.join('; ')}` : null;
}).filter(Boolean).join(' | ');

const satisfied = (c, night) => !!night && (c.kind === 'pick' ? night.log.some((e) => e.picked === c.id) : c.kind === 'seat' ? night.seats.includes(c.id) : !night.seats.includes(c.id));
export const constraintName = (c) => `${nightName(c.night)} ${c.kind === 'pick' ? c.id : c.kind === 'seat' ? `seat ${c.id}` : `leave ${c.id} on the jetty`}`;

// Every tagged decision the night files offer.
export function constraintsOf(world) {
  const out = [];
  for (let n = 1; n <= NIGHTS; n++) {
    const name = nightName(n);
    if (!world.exists(name + '.ink')) continue;
    const seen = new Set();
    for (const ch of staticChoices(world.read(name + '.ink').replace(/\/\/.*$/gm, ''))) for (const t of ch.tags) {
      const k = t.split(':')[0];
      if (seen.has(t) || !['dawn', 'mark', 'seat', 'ask'].includes(k)) continue;
      seen.add(t);
      if (k === 'seat') { out.push({ night: n, kind: 'seat', id: t.slice(5) }); out.push({ night: n, kind: 'noseat', id: t.slice(5) }); }
      else out.push({ night: n, kind: 'pick', id: t });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
export function runProofs(world, { fixtures = loadFixtures(), budget = 40000, maxFailed = 60, searchOnMiss = true, log = () => {}, only = null, nights = null } = {}) {
  const searcher = makeSearcher(world, { maxPlays: budget, maxFailed });
  const result = { hash: storyHash(world), stale: !fixtures || fixtures.story !== storyHash(world), endings: [], single: [], rough: null, base: null, searcher };
  const fx = fixtures || { endings: {}, base: null, single: [], replies: [] };

  const check = (goal, script) => {
    if (!script) return null;
    const game = replay(world, script);
    const last = game.nights[NIGHTS - 1];
    if (!game.complete || !last || !goal.done(last.globalsOut, last.scores)) return null;
    if (goal === GOALS.epilogue && !game.epilogue) return null;
    return game;
  };

  // ---- 1. endings ---------------------------------------------------------------
  for (const name of ENDINGS) {
    if (only && only !== 'endings') break;
    const goal = GOALS[name];
    let script = fx.endings && fx.endings[name], how = 'stored witness', game = check(goal, script), plays = 0;
    if (!game && searchOnMiss) {
      const r = searcher.find(goal, { base: script || null });
      plays = r.plays; script = r.script; how = r.found ? 'found by search' : r.unknown ? `not found: search stopped (${r.unknown})` : r.exhaustive ? 'NOT REACHABLE: the search covered every tagged decision' : `not found in ${r.plays} night plays (run with --exhaustive to search everything)`;
      game = r.found ? check(goal, script) : null;
      if (r.found && !game) how = 'the search found a witness but the plain replay does not confirm it (a bug in the reader, not in the story)';
    } else if (!game) how = 'the stored witness no longer works';
    const last = game && game.nights[NIGHTS - 1];
    result.endings.push({ name: goal.name, key: name, ok: !!game, how, script: game ? script : null, plays, scores: last ? last.scores : null, summary: game ? short(script) : '', errors: game ? game.issues.filter((i) => i.sev === 'error').length : 0 });
    log(`${game ? 'ok     ' : 'FAILED '} ${goal.name}: ${how}`);
  }

  // ---- 2. the base: a Morning that takes every point --------------------------------
  if (only === 'endings') return result;
  let base = fx.base, baseGame = check(GOALS.fullest, base);
  if (!baseGame && searchOnMiss) { const r = searcher.find(GOALS.fullest, { base: base || (fx.endings && fx.endings.Morning) || null }); base = r.script; baseGame = r.found ? check(GOALS.fullest, base) : null; }
  if (!baseGame) { result.base = null; log('FAILED  no Morning to start the single-choice proofs from'); return result; }
  result.base = base;
  const baseLast = baseGame.nights[NIGHTS - 1];
  log(`base    Morning with proof ${baseLast.scores.proof}, trust ${baseLast.scores.trust}: ${short(base)}`);

  // a rough ride costs warmth, never the story
  { const g = replay(world, base, { ride: 'rough' }); const last = g.nights[NIGHTS - 1];
    result.rough = { ok: !!(g.complete && last && last.globalsOut.ending === 1), ending: last ? ENDING_NAMES[last.globalsOut.ending] : 'no ending', scores: last ? last.scores : null };
    log(`${result.rough.ok ? 'ok     ' : 'FAILED '} the same choices on an all-rough ride end in ${result.rough.ending}`); }

  // ---- 3. one choice at a time ---------------------------------------------------------
  const stored = new Map((fx.single || []).map((s) => [constraintName(s), s]));
  const list = constraintsOf(world);
  for (const s of fx.replies || []) if (!list.some((c) => constraintName(c) === constraintName(s))) list.push({ night: s.night, kind: 'pick', id: s.id, reply: true });
  const addReplies = () => { for (const [n, labels] of searcher.sensitive) for (const id of labels) if (n <= NIGHTS && !list.some((c) => c.night === n && c.id === id)) list.push({ night: n, kind: 'pick', id, reply: true }); };
  addReplies();
  const verify = (c, script) => {
    // nights before the choice are the base's own, already played plainly
    const from = c.night, globals = from === 1 ? {} : baseGame.nights[from - 2].globalsOut;
    const same = script.slice(0, from - 1).every((p, i) => JSON.stringify(p) === JSON.stringify(base[i]));
    const game = same ? replay(world, script, { from, globals }) : replay(world, script);
    const night = game.nights.find((r) => r.n === c.night), last = game.nights.find((r) => r.n === NIGHTS);
    return !!(game.complete && last && last.globalsOut.ending === 1 && satisfied(c, night));
  };
  for (let i = 0; i < list.length; i++) {
    const c = list[i], name = constraintName(c);
    if (nights && !nights.includes(c.night)) continue;
    let status = null, script = null, how = '', plays = 0, best = null;
    const st = stored.get(name);
    if (st) { script = base.map((p, k) => (st.nights && st.nights[k + 1]) || p); if (verify(c, script)) { status = 'ok'; how = 'stored witness'; } }
    if (!status && verify(c, base)) { status = 'ok'; script = base; how = 'the base witness already does this'; }
    if (!status && searchOnMiss) {
      const r = searcher.find(GOALS.Morning, { constraint: c, base });
      plays = r.plays; best = r.best;
      if (r.found) { script = r.script; if (verify(c, script)) { status = 'ok'; how = 'found by search'; } else { status = 'unknown'; how = 'the search found a witness but the plain replay does not confirm it (a bug in the reader)'; } }
      else if (r.unknown) { status = 'unknown'; how = `search stopped (${r.unknown})`; }
      else if (!r.offered) { status = 'never-offered'; how = 'no play the search tried was ever offered this'; }
      else { status = 'blocked'; how = r.exhaustive ? `no way to Morning after it: every tagged decision of every later night was tried (${r.plays} night plays)` : `no way to Morning found after it in ${r.plays} night plays (${r.deadStates} dead states; run with --exhaustive to search everything)`; }
      addReplies();
    } else if (!status) { status = 'unknown'; how = 'no stored witness, and searching is off'; }
    const delta = {}; if (script) script.forEach((p, k) => { if (JSON.stringify(p) !== JSON.stringify(base[k])) delta[k + 1] = p; });
    result.single.push({ ...c, name, status, how, plays, nights: delta, best: best && { ending: ENDING_NAMES[best.ending], scores: best.scores, script: best.script ? short(best.script) : '' } });
    log(`${status === 'ok' ? 'ok     ' : status === 'blocked' ? 'BLOCKED' : status.padEnd(7)} ${name}: ${how}${status === 'blocked' && best ? `. Best still reachable: ${ENDING_NAMES[best.ending]} (proof ${best.scores.proof}, trust ${best.scores.trust}, gate ${best.scores.gate ? 'reachable' : 'NOT reachable'})` : ''}`);
  }
  return result;
}

export function toFixtures(world, result) {
  return {
    about: 'Witness playthroughs for the story proofs. Written by: npm run story:read -- --prove --update. Do not edit by hand.',
    story: result.hash,
    endings: Object.fromEntries(result.endings.filter((e) => e.ok).map((e) => [e.key, e.script])),
    base: result.base,
    single: result.single.filter((s) => s.status === 'ok').map((s) => ({ night: s.night, kind: s.kind, id: s.id, nights: s.nights })),
    replies: result.single.filter((s) => s.reply).map((s) => ({ night: s.night, kind: 'pick', id: s.id })),
  };
}

export const failures = (result) => [
  ...result.endings.filter((e) => !e.ok).map((e) => `${e.name}: ${e.how}`),
  ...(result.base ? [] : ['no Morning witness to start from']),
  ...(result.rough && !result.rough.ok ? [`an all-rough ride turns the base Morning into ${result.rough.ending}`] : []),
  ...result.single.filter((s) => s.status === 'blocked').map((s) => `BLOCKED ${s.name}: ${s.how}${s.best ? `. Best still reachable: ${s.best.ending} (proof ${s.best.scores.proof}, trust ${s.best.scores.trust}, gate ${s.best.scores.gate ? 'reachable' : 'not reachable'}) by: ${s.best.script}` : ''}`),
  ...result.single.filter((s) => s.status === 'unknown').map((s) => `UNDECIDED ${s.name}: ${s.how}`),
];

// npm run story:read -- --prove [--update] [--exhaustive] [--budget N] [--fresh]
export async function proveCli(argv) {
  const flag = (f) => argv.includes(f);
  const value = (f, d) => { const i = argv.indexOf(f); return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : d; };
  const standIn = flag('--stand-in') ? (await import('../test/ministory.mjs')).standIns() : null;
  const world = openWorld({ diskCache: !standIn || !standIn.size, overlay: standIn && standIn.size ? standIn : null });
  const req = requirements(world);
  console.log('story:read --prove');
  if (standIn && standIn.size) console.log(`  STAND-INS IN USE for ${[...standIn.keys()].join(', ')}: what follows is provisional and is never written to the fixtures.`);
  if (!req.ready) {
    console.log(`  The proofs need all twelve nights and the epilogue.${req.missing.length ? ' Not written yet: ' + req.missing.join(', ') + '.' : ''}${req.broken.length ? ' Not compiling: ' + req.broken.join(', ') + '.' : ''}`);
    console.log('  Nothing proved. (This is a failure only with --require-all or REQUIRE_ALL=1.)');
    return flag('--require-all') || req.requireAll ? 1 : 0;
  }
  const started = Date.now();
  const result = runProofs(world, { fixtures: flag('--fresh') || (standIn && standIn.size) ? null : loadFixtures(), budget: flag('--exhaustive') ? Infinity : Number(value('--budget', 40000)), maxFailed: flag('--exhaustive') ? Infinity : 60, log: (s) => console.log('  ' + s) });
  const bad = failures(result);
  const s = result.searcher.stats;
  console.log('');
  console.log(`  endings reached: ${result.endings.filter((e) => e.ok).length}/${result.endings.length}; single choices that still reach Morning: ${result.single.filter((x) => x.status === 'ok').length}/${result.single.length}` +
    `${result.single.some((x) => x.status === 'never-offered') ? `; never offered: ${result.single.filter((x) => x.status === 'never-offered').map((x) => x.name).join(', ')}` : ''}`);
  console.log(`  ${s.plays} night plays, ${s.hits} remembered, ${s.probes} replies tried, ${((Date.now() - started) / 1000).toFixed(1)} s${s.truncated.size ? `; too wide to search fully: ${[...s.truncated].join(', ')}` : ''}`);
  for (const e of result.endings) if (e.ok) console.log(`  witness, ${e.name}: ${e.summary || '(the listener: no choices needed)'}`);
  if (flag('--update') && standIn && standIn.size) console.log('  --update ignored: stand-in nights are in use');
  else if (flag('--update')) {
    fs.mkdirSync(path.dirname(fixturePath), { recursive: true });
    fs.writeFileSync(fixturePath, JSON.stringify(toFixtures(world, result), null, 1) + '\n');
    console.log(`  wrote ${path.relative(process.cwd(), fixturePath)}`);
  } else if (result.stale) console.log('  The stored witnesses were made for another version of the story. Refresh them: npm run story:read -- --prove --update');
  if (bad.length) { console.error(''); console.error(`FAILED: ${bad.length} proof(s) do not hold`); for (const b of bad) console.error('  ' + b); return 1; }
  console.log('ok: every ending is reachable and no single choice blocks Morning');
  return 0;
}
