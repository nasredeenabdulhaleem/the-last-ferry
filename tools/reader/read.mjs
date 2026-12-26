// npm run story:read
//
// The automatic reader. Plays the whole game end to end, many times, with many
// kinds of player, and reports what it found. See README.md in this folder.
//
//   node tools/reader/read.mjs [--games 200] [--seed 1] [--policy random,listener]
//        [--require-all] [--strict] [--out file.json] [--no-report]
//        [--trace] [--prove [--update] [--exhaustive]]
import fs from 'node:fs';
import path from 'node:path';
import { openWorld, repoRoot } from './lib/source.mjs';
import { playGame, makeCollector, stretches, habits, stat } from './lib/game.mjs';
import { makePolicy, POLICIES } from './lib/policies.mjs';
import { nightName, NIGHTS, ENDING_NAMES } from './lib/vocab.mjs';

const argv = process.argv.slice(2);
const flag = (f) => argv.includes(f);
const value = (f, d) => { const i = argv.indexOf(f); return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : d; };

if (flag('--prove')) { const { proveCli } = await import('./lib/proofs.mjs'); process.exit(await proveCli(argv)); }

const games = Number(value('--games', 200));
const seed0 = Number(value('--seed', 1));
const requireAll = flag('--require-all') || process.env.REQUIRE_ALL === '1';
const strict = flag('--strict');
const wanted = value('--policy', null);
const outFile = flag('--no-report') ? null : path.resolve(value('--out', path.join(repoRoot, 'shots', 'story-read', 'report.json')));
const roster = wanted ? wanted.split(',').map((n) => { const p = POLICIES.find((x) => x.name === n); if (!p) { console.error(`unknown policy "${n}". Known: ${POLICIES.map((x) => x.name).join(', ')}`); process.exit(2); } return p; }) : POLICIES;

const started = Date.now();
// --stand-in: fill the nights that are not written yet with the reader's small stand-ins,
// so the nights that do exist can be read in a whole game today.
const standIn = flag('--stand-in') ? (await import('./test/ministory.mjs')).standIns() : null;
const world = openWorld({ diskCache: !standIn || !standIn.size, overlay: standIn && standIn.size ? standIn : null });
const out = [];
const say = (s = '') => out.push(s);
const pad = (s, n) => String(s).padEnd(n);
const num = (x, d = 1) => x.toFixed(d);

// ---- what there is to read -------------------------------------------------------
const files = world.nightFiles().map((f) => ({ ...f, status: world.compile(f.name).status }));
const missing = files.filter((f) => f.status === 'missing').map((f) => f.name);
const broken = files.filter((f) => f.status === 'broken');
const runs = stretches(world);
say('story:read');
if (standIn && standIn.size) say(`  STAND-INS IN USE for ${[...standIn.keys()].join(', ')}: the reader's own small nights fill the gaps. Findings about those nights mean nothing; endings and scores are provisional.`);
say(`  nights that compile: ${files.filter((f) => f.status === 'ok').map((f) => f.name).join(', ') || 'none'}`);
if (missing.length) say(`  not written yet:     ${missing.join(', ')}`);
for (const b of broken) { say(`  DOES NOT COMPILE:    ${b.name}.ink`); for (const e of world.compile(b.name).errors.slice(0, 5)) say(`      ${e}`); }

// ---- who plays ----------------------------------------------------------------------
// The players that look ahead are slow and nearly deterministic: a few games each.
const schedule = [];
const costly = roster.filter((p) => p.talk === 'greedy'), cheap = roster.filter((p) => p.talk !== 'greedy');
const few = cheap.length ? Math.min(Math.max(2, Math.ceil(games / 60)), Math.ceil(games / roster.length)) : Math.ceil(games / costly.length);
for (const p of costly) for (let i = 0; i < few; i++) schedule.push(p);
for (let i = 0; cheap.length && schedule.length < Math.max(games, schedule.length); i++) { if (schedule.length >= games) break; schedule.push(cheap[i % cheap.length]); }
schedule.length = Math.min(schedule.length, Math.max(games, 1));

const collector = makeCollector(world);
const traces = [];
for (const [a, b] of runs) {
  const alone = a !== 1;
  // stretches that start from a blank save get half the games: they are a stopgap until the nights before exist
  schedule.slice(0, alone ? Math.ceil(schedule.length / 2) : schedule.length).forEach((p, i) => {
    const seed = seed0 + i;
    const g = playGame(world, makePolicy(p), { seed, ...habits(seed), collector, label: alone ? `${p.name} (blank save)` : p.name, from: a, upTo: b, transcript: flag('--trace') });
    if (flag('--trace')) traces.push({ policy: p.name, seed, from: a, nights: g.nights.map((r) => ({ name: r.name, status: r.status, picks: r.log.map((l) => l.picked), seats: r.seats, lines: r.transcript })) });
  });
}

// ---- report --------------------------------------------------------------------------
const main = runs.find((r) => r[0] === 1);
say(`  ${schedule.length} games with seeds ${seed0} to ${seed0 + schedule.length - 1}, players: ${[...new Set(schedule.map((p) => p.name))].join(', ')}`);
say(`  played: ${runs.map(([a, b]) => (a === b ? nightName(a) : `${nightName(a)} to ${nightName(b)}`) + (a === 1 ? '' : ' (from a blank save)')).join('; ') || 'nothing'}`);
if (main && main[1] < NIGHTS) say(`  The game cannot be played to an ending yet: it stops after ${nightName(main[1])}.`);

say('');
say('ENDINGS');
if (!collector.complete) say('  no game reached the end of night 12');
else {
  const whole = [...collector.byPolicy].filter(([k]) => !/blank save/.test(k));
  const partial = [...collector.byPolicy].filter(([k]) => /blank save/.test(k));
  for (const name of Object.values(ENDING_NAMES).slice(1)) {
    const k = collector.endings.get(name) || 0;
    say(`  ${pad(name, 16)} ${pad(k, 5)} ${num(100 * k / collector.complete)}%${k === 0 ? '   <- never reached by these games' : ''}`);
  }
  say(`  the true last scene: unlocked in ${collector.epilogueOpen} game(s), played to its end in ${collector.epilogues}`);
  if (!whole.some(([, b]) => Object.keys(b.endings).length) && partial.length) say('  (these endings come from games that began on a blank save, not from whole games)');
  say('  by player:');
  for (const [name, b] of collector.byPolicy) if (b.games > b.stopped || Object.keys(b.endings).length) say(`    ${pad(name, 44)} ${Object.entries(b.endings).map(([e, k]) => `${e} ${k}`).join(', ') || 'no ending'}${b.epilogues ? `, last scene ${b.epilogues}` : ''}`);
}
if (collector.stopped.size) { say('  games that stopped early:'); for (const [k, v] of collector.stopped) say(`    ${v} at ${k}`); }

const issues = [...collector.issues.values()].map((e) => ({ ...e, alone: /blank save/.test(e.first.policy) }));
const sevOf = (e) => (e.alone && e.sev === 'error' ? 'warn' : e.sev);
const errors = issues.filter((e) => sevOf(e) === 'error'), warns = issues.filter((e) => sevOf(e) === 'warn');
const groups = [
  ['DEAD ENDS AND LOOPS', ['dead-end', 'loop']],
  ['RUNTIME ERRORS AND WARNINGS FROM INK', ['runtime-error', 'runtime-warning']],
  ['MISSING LINES', ['missing-lines', 'empty-line', 'tags-only-line', 'no-examine-knot', 'examine']],
  ['BROKEN VALUES', ['value-type', 'value-domain', 'value-went-back', 'score-range', 'score-went-back', 'night-mismatch', 'seats', 'wrong-night-write', 'item-vanished', 'item-before-granted', 'item-unknown', 'item-not-set', 'clue-not-set', 'dawn-not-set', 'ending', 'carried', 'mark-right']],
  ['SAVE AND RESUME', ['resume', 'save']],
];
const grouped = new Set(groups.flatMap((g) => g[1]));
groups.push(['THE WRITING CONTRACT, SEEN IN PLAY', [...new Set(issues.map((e) => e.code))].filter((c) => !grouped.has(c))]);
const show = (e) => {
  say(`  ${sevOf(e) === 'error' ? 'ERROR' : 'warn '} ${nightName(e.night)}${e.phase ? ' ' + e.phase : ''}  [${e.code}] ${e.msg}`);
  say(`        ${e.count} time(s), ${e.policies.size} player(s). Repeat: npm run story:read -- --policy ${e.first.policy.split(' ')[0]} --seed ${e.first.seed} --games 1 --trace${e.alone ? '   (seen from a blank save: the nights before are missing, so this is a warning)' : ''}`);
};
for (const [title, codes] of groups) {
  const list = issues.filter((e) => codes.includes(e.code)).sort((x, y) => x.night - y.night);
  say('');
  say(title);
  if (!list.length) say('  none');
  for (const e of list) show(e);
}

say('');
say('COVERAGE (what no game ever reached)');
const unreached = collector.unreached();
for (const u of unreached) {
  const cov = collector.coverage.get(u.n);
  const taken = [...cov.choices.values()].filter((k) => k > 0).length;
  const gaps = u.knots.length + u.neverTaken.length + u.neverOffered.length;
  say(`  ${pad(u.name, 9)} knots and stitches ${u.knotsTotal - u.knots.length}/${u.knotsTotal}, choices taken ${taken}/${cov.choices.size}${u.neverOffered.length ? `, ${u.neverOffered.length} written choice(s) never offered` : ''}${gaps ? '' : '  all reached'}`);
  for (const k of u.knots) say(`      never reached: ${k}`);
  for (const k of u.neverTaken) say(`      offered, never taken: ${k}`);
  for (const k of u.neverOffered) say(`      never offered: ${k}`);
}
if (collector.ledgerUnreached && collector.ledgerUnreached.length) say(`  ledger: never examined: ${collector.ledgerUnreached.join(', ')}`);
const forced = [...collector.perNight].filter(([, p]) => p.forced.size);
if (forced.length) { say('  the passenger from tomorrow could not be left on the jetty (the bell wanted them seated):'); for (const [n, p] of forced) say(`      ${nightName(n)}: ${[...p.forced].slice(0, 3).join('; ')}`); }

say('');
say('PLAY TIME (story minutes: talk, acting, beats and choices; free steering and reading the ledger are extra)');
say(`  ${pad('', 9)} ${pad('plays', 6)} ${pad('min', 6)} ${pad('mean', 6)} ${pad('max', 6)} ${pad('lines', 6)} ${pad('choices', 8)} saves  resumed  recap skipped`);
let total = 0;
for (const [n, p] of [...collector.perNight].sort((a, b) => a[0] - b[0])) {
  const s = stat(p.secs.map((x) => x / 60));
  if (n <= NIGHTS) total += s.mean;
  say(`  ${pad(nightName(n), 9)} ${pad(p.plays, 6)} ${pad(num(s.min), 6)} ${pad(num(s.mean), 6)} ${pad(num(s.max), 6)} ${pad(num(stat(p.lines).mean, 0), 6)} ${pad(num(stat(p.choices).mean, 0), 8)} ${pad(p.saves, 6)} ${pad(p.resumes, 8)} ${p.skips}`);
}
say(`  twelve nights, mean of the nights that exist: ${num(total)} minutes${collector.totalMinutes.length ? `; whole games: ${num(stat(collector.totalMinutes).min)} to ${num(stat(collector.totalMinutes).max)} minutes` : ''}`);

say('');
const failed = errors.length > 0 || broken.length > 0 || (requireAll && missing.length > 0) || (strict && (warns.length > 0 || unreached.some((u) => u.knots.length || u.neverTaken.length)));
say(`${failed ? 'FAILED' : 'ok'}: ${errors.length} kind(s) of error, ${warns.length} kind(s) of warning, ${collector.games} games in ${num((Date.now() - started) / 1000)} s${requireAll && missing.length ? ` (--require-all: ${missing.join(', ')} missing)` : ''}`);

if (outFile) {
  const json = {
    seed: seed0, games: schedule.length, players: [...new Set(schedule.map((p) => p.name))], files: files.map((f) => ({ name: f.name, status: f.status })), stretches: runs,
    endings: Object.fromEntries(collector.endings), complete: collector.complete, epilogueOpen: collector.epilogueOpen, epilogues: collector.epilogues,
    byPlayer: Object.fromEntries(collector.byPolicy), stopped: Object.fromEntries(collector.stopped),
    findings: issues.map((e) => ({ severity: sevOf(e), code: e.code, night: e.night, phase: e.phase, message: e.msg, count: e.count, players: [...e.policies], repeat: { policy: e.first.policy.split(' ')[0], seed: e.first.seed } })),
    coverage: unreached, ledgerNeverExamined: collector.ledgerUnreached || [],
    playTime: Object.fromEntries([...collector.perNight].map(([n, p]) => [nightName(n), { plays: p.plays, minutes: stat(p.secs.map((x) => x / 60)), lines: stat(p.lines), spokenWords: stat(p.spokenWords), choices: stat(p.choices), saves: p.saves, resumes: p.resumes, recapSkipped: p.skips }])),
    cues: [...collector.cues].sort(), traces: flag('--trace') ? traces : undefined, failed,
  };
  try { fs.mkdirSync(path.dirname(outFile), { recursive: true }); fs.writeFileSync(outFile, JSON.stringify(json, null, 1)); say(`report: ${path.relative(repoRoot, outFile)}`); }
  catch (e) { say(`could not write the report: ${e.message}`); }
}
if (flag('--trace')) for (const t of traces) { say(''); say(`TRACE ${t.policy}, seed ${t.seed}`); for (const n of t.nights) { say(`  ${n.name}: ${n.status}; seats ${n.seats.join(', ') || 'none'}; picks: ${n.picks.join(' > ')}`); if (flag('--lines')) for (const l of n.lines) say(`      ${l}`); } }
(failed ? console.error : console.log)(out.join('\n'));
process.exit(failed ? 1 : 0);
