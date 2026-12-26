// What the tests call. Kept in plain JavaScript beside the reader; the test
// file itself lives under src/ only because that is where vitest looks.
import { openWorld } from './lib/source.mjs';
import { playGame, makeCollector, habits } from './lib/game.mjs';
import { makePolicy, POLICIES } from './lib/policies.mjs';
import { runProofs, requirements, failures, loadFixtures, constraintName } from './lib/proofs.mjs';
import { miniStory } from './test/ministory.mjs';

const realWorld = () => openWorld({ diskCache: true });

// Is the real story complete enough for the proofs?
export function realStory() {
  const req = requirements(realWorld());
  const lacking = [...req.missing.map((n) => `${n}.ink is not written`), ...req.broken.map((n) => `${n}.ink does not compile`)];
  return { ...req, strict: req.ready || req.requireAll, message: lacking.length ? `STORY PROOFS SKIPPED: ${lacking.join('; ')}. They run by themselves once all twelve nights and the epilogue exist (or now, failing, with REQUIRE_ALL=1).` : '' };
}

// Replays the stored witnesses on the real story; searches again for any that no longer work.
export function realProofs({ budget = 20000 } = {}) {
  const world = realWorld();
  const result = runProofs(world, { fixtures: loadFixtures(), budget });
  return summary(result);
}

function summary(result) {
  return {
    stale: result.stale,
    failures: failures(result),
    endings: Object.fromEntries(result.endings.map((e) => [e.key, e.ok])),
    endingHow: Object.fromEntries(result.endings.map((e) => [e.key, e.how])),
    rough: result.rough ? result.rough.ok : false,
    checked: result.single.length,
    ok: result.single.filter((s) => s.status === 'ok').length,
    blocked: result.single.filter((s) => s.status === 'blocked').map((s) => constraintName(s)),
    undecided: result.single.filter((s) => s.status === 'unknown').map((s) => constraintName(s)),
    neverOffered: result.single.filter((s) => s.status === 'never-offered').map((s) => constraintName(s)),
    searched: result.single.filter((s) => s.how === 'found by search').length,
    plays: result.searcher.stats.plays,
  };
}

// ---- the made-up story ----------------------------------------------------------
export function miniRead(variant = {}, games = 39) {
  const world = openWorld({ overlay: miniStory(variant) });
  const collector = makeCollector(world);
  const fast = POLICIES.filter((p) => p.talk !== 'greedy');
  for (let i = 0; i < games; i++) { const f = fast[i % fast.length]; playGame(world, makePolicy(f), { seed: i + 1, ...habits(i + 1), collector, label: f.name }); }
  for (const f of POLICIES.filter((p) => p.talk === 'greedy')) playGame(world, makePolicy(f), { seed: 1, collector, label: f.name });
  const issues = [...collector.issues.values()];
  return {
    games: collector.games, complete: collector.complete, epilogues: collector.epilogues,
    endings: Object.fromEntries(collector.endings),
    errors: issues.filter((i) => i.sev === 'error').map((i) => `night ${i.night} [${i.code}] ${i.msg}`),
    codes: [...new Set(issues.filter((i) => i.sev === 'error').map((i) => i.code))].sort(),
    unreached: collector.unreached().flatMap((u) => [...u.knots.map((k) => `${u.name} ${k}`), ...u.neverTaken.map((k) => `${u.name} ${k}`)]),
  };
}

// nights: prove the single choices of these nights only (all twelve take a while).
export function miniProofs(variant = {}, { budget = 60000, nights = null } = {}) {
  const world = openWorld({ overlay: miniStory(variant) });
  return summary(runProofs(world, { fixtures: null, budget, nights }));
}
