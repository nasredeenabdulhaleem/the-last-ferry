// npm run story:check
//
// Fast check of the story, run in CI on every push:
//   1. compiles every story/night*.ink and epilogue.ink with the inkjs compiler
//      (errors and warnings both fail);
//   2. lints the writing contract of story/README.md on the text;
//   3. reads the nights that exist a few times, start to end, the way the
//      engine plays them (the full reader is `npm run story:read`).
//
// Nights that are not written yet are reported, not failed, until CI passes
// --require-all.
//
//   node tools/story-check.mjs [night02 ...] [--require-all] [--strict]
//        [--no-read] [--games N] [--seed N] [--walk] [--json]
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { openWorld, repoRoot } from './reader/lib/source.mjs';
import { lintNight, lintShared } from './reader/lib/lint.mjs';
import { playGame, makeCollector, stretches, habits } from './reader/lib/game.mjs';
import { makePolicy, POLICIES } from './reader/lib/policies.mjs';
import { nightName, NIGHTS } from './reader/lib/vocab.mjs';

const argv = process.argv.slice(2);
const flag = (f) => argv.includes(f);
const value = (f, d) => { const i = argv.indexOf(f); return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : d; };
const requireAll = flag('--require-all') || process.env.REQUIRE_ALL === '1';
const strict = flag('--strict');
const only = argv.filter((a, i) => /^(night\d\d|epilogue)(\.ink)?$/.test(a) && argv[i - 1] !== '--games' && argv[i - 1] !== '--seed').map((a) => a.replace(/\.ink$/, ''));
const games = Number(value('--games', 26));
const seed0 = Number(value('--seed', 1));

const started = Date.now();
const world = openWorld();
const report = { files: [], errors: 0, warnings: 0, missing: [], smoke: null };
const out = [];
const say = (s = '') => out.push(s);
const count = (sev) => { if (sev === 'error') report.errors++; else if (sev === 'warn') report.warnings++; };
const mark = { error: 'ERROR', warn: 'warn ', info: 'info ' };

say('story:check');
say(`  words and tags from ${world.vocab.source}; ${world.state.vars.size} variables in state.ink; ${world.bible.titles.size} night titles in docs/story.md`);

const shared = lintShared(world);
if (shared.length) {
  say('');
  say('state.ink and the ledger');
  for (const f of shared) { count(f.sev); say(`  ${mark[f.sev]} ${f.file}${f.line ? ':' + f.line : ''}  ${f.msg}`); }
}

for (let n = 1; n <= NIGHTS + 1; n++) {
  const name = nightName(n);
  if (only.length && !only.includes(name)) continue;
  const title = n <= NIGHTS ? world.bible.titles.get(n) : world.bible.epilogueTitle;
  const entry = { name, n, status: 'ok', findings: [], compile: null };
  report.files.push(entry);
  say('');
  if (!world.exists(name + '.ink')) {
    entry.status = 'missing'; report.missing.push(name);
    if (requireAll) { report.errors++; say(`${name}.ink  ${title || ''}\n  ERROR missing (--require-all)`); }
    else say(`${name}.ink  ${title || ''}\n  info  not written yet`);
    continue;
  }
  say(`${name}.ink  ${title || ''}`);
  const c = world.compile(name);
  entry.compile = { status: c.status, errors: c.errors, warnings: c.warnings, notes: c.notes };
  if (c.status !== 'ok') {
    entry.status = 'broken';
    say(`  ERROR does not compile: ${c.errors.length} error(s), ${c.warnings.length} warning(s)`);
    for (const e of c.errors) { report.errors++; say(`        ${e}`); }
    for (const w of c.warnings) { report.errors++; say(`        ${w}`); }
  } else if (c.warnings.length) {
    say(`  ERROR compiles with ${c.warnings.length} warning(s) (warnings fail)`);
    for (const w of c.warnings) { report.errors++; say(`        ${w}`); }
  } else say(`  ok    compiles, 0 errors, 0 warnings (${(c.json.length / 1024).toFixed(1)} KiB)`);
  for (const t of c.notes) say(`  info  ${t}`);
  let lint;
  try { lint = lintNight(world, n); } catch (e) { report.errors++; say(`  ERROR the contract check crashed on this file: ${e.stack}`); continue; }
  entry.findings = lint.findings; entry.facts = lint.facts;
  const errs = lint.findings.filter((f) => f.sev === 'error').length, warns = lint.findings.filter((f) => f.sev === 'warn').length;
  const f = lint.facts;
  say(`  ${errs ? 'ERROR' : 'ok   '} contract: ${errs} error(s), ${warns} warning(s) · ${f.textLines} lines, ${f.words} words, ${f.choices} choices, ${f.knots.length} knots, ${f.stitches} stitches`);
  if (f.dawn.length || f.seats.length) say(`        before dawn: ${f.dawn.map((t) => t.slice(5)).join(', ') || 'none'} · seats: ${f.seats.map((t) => t.slice(5)).join(', ') || 'fixed'} · marks: ${f.marks.map((t) => t.slice(5)).join(', ') || 'none'}${f.asks.length ? ' · questions: ' + f.asks.map((t) => t.slice(4)).join(', ') : ''}`);
  for (const x of lint.findings) { count(x.sev); say(`  ${mark[x.sev]} ${name}.ink:${x.line}  [${x.code}] ${x.msg}`); }
  if (errs || entry.status !== 'ok') entry.status = entry.status === 'broken' ? 'broken' : 'contract';
}

// ---- a short read ---------------------------------------------------------------
if (!flag('--no-read')) {
  const runs = stretches(world);
  const fast = POLICIES.filter((p) => p.talk !== 'greedy');
  const collector = makeCollector(world);
  let played = 0;
  say('');
  for (const [a, b] of runs) {
    const alone = a !== 1;
    const label = a === b ? nightName(a) : `${nightName(a)} to ${nightName(b)}`;
    for (let i = 0; i < games; i++) {
      const f = fast[i % fast.length];
      playGame(world, makePolicy(f), { seed: seed0 + i, ...habits(seed0 + i), collector, label: f.name + (alone ? ' (from a blank save)' : ''), from: a, upTo: b });
      played++;
    }
    say(`read: ${games} games through ${label}${alone ? ', starting from a blank save because the nights before are missing (findings are warnings)' : ''}`);
  }
  if (!runs.length) say('read: nothing to read yet');
  const found = [...collector.issues.values()].sort((x, y) => x.night - y.night);
  for (const e of found) {
    const alone = /blank save/.test(e.first.policy);
    const sev = alone && e.sev === 'error' ? 'warn' : e.sev;
    count(sev);
    say(`  ${mark[sev]} ${nightName(e.night)} ${e.phase || ''}  [${e.code}] ${e.msg}`);
    say(`        seen ${e.count} time(s); first with policy "${e.first.policy}", seed ${e.first.seed}`);
  }
  if (runs.length && !found.length) say('  ok    no dead ends, no runtime errors, no broken values, every resume and skipped recap agreed');
  report.smoke = { games: played, runs, findings: found.map((e) => ({ ...e, policies: [...e.policies] })) };
}

// ---- the writers' own walker, if asked ---------------------------------------------
if (flag('--walk')) {
  say('');
  for (const f of report.files) {
    if (f.status === 'missing' || f.status === 'broken' || f.name === 'epilogue') continue;
    const r = spawnSync(process.execPath, [path.join(repoRoot, 'story', 'check', 'walk.mjs'), f.name, '400'], { encoding: 'utf8' });
    const tail = (r.stdout + r.stderr).trim().split('\n');
    if (r.status === 0) say(`walk.mjs ${f.name}: ${tail[tail.length - 1]}`);
    else { report.errors++; say(`ERROR walk.mjs ${f.name} failed:`); for (const l of tail.slice(-12)) say('        ' + l); }
  }
}

// ---- result -----------------------------------------------------------------------
say('');
const ok = report.files.filter((f) => f.status === 'ok').map((f) => f.name);
const bad = report.files.filter((f) => f.status === 'broken' || f.status === 'contract').map((f) => f.name);
say(`nights passing: ${ok.join(', ') || 'none'}`);
if (bad.length) say(`nights failing: ${bad.join(', ')}`);
if (report.missing.length) say(`not written yet: ${report.missing.join(', ')}${requireAll ? '' : ' (not a failure without --require-all)'}`);
const failed = report.errors > 0 || (strict && report.warnings > 0);
say(`${failed ? 'FAILED' : 'ok'}: ${report.errors} error(s), ${report.warnings} warning(s) in ${((Date.now() - started) / 1000).toFixed(1)} s`);

if (flag('--json')) console.log(JSON.stringify(report, (k, v) => (v instanceof Set ? [...v] : v), 1));
else (failed ? console.error : console.log)(out.join('\n'));
process.exit(failed ? 1 : 0);
