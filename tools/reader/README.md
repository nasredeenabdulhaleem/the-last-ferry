# The story reader

Tools that read *The Last Ferry* the way the engine plays it, so that a broken night is found by a machine and not by a player. Nothing here edits the story. The rules being checked are in `story/README.md`; the plot is in `docs/story.md`.

| Command | What it does | When |
|---|---|---|
| `npm run story:check` | Compiles every night, lints the writing contract, reads the game a few times. About 10 seconds. | Every push (CI). |
| `npm run story:read` | Plays the whole game end to end, many times, with many kinds of player. About a minute. | Before a release, after any story change. |
| `npm test` | Among the other tests: replays the stored proofs (all endings reachable, no single choice blocks Morning). | Every push (CI). |
| `npm run story:read -- --prove` | Searches for the proofs again and prints every witness. `--update` stores them. | When the tests say a stored witness no longer works. |

All of it runs against whatever exists. A night that is not written yet is reported and skipped, never a crash. Pass `--require-all` (or set `REQUIRE_ALL=1`) to make a missing night a failure; CI should do that once all twelve nights and the epilogue have landed.

## `npm run story:check`

```
node tools/story-check.mjs [night02 ...] [--require-all] [--strict] [--no-read] [--games N] [--seed N] [--walk] [--json]
```

For every `story/night*.ink` and `epilogue.ink`:

1. **Compile** with the inkjs compiler. Errors fail. Warnings fail too.
2. **Contract**, on the text: the top of the file (`INCLUDE state.ink`, `INCLUDE ledger.ink`, `~ begin_night(N)`, `-> recap`); the eight knots, in order, and no others; the first line of each carries `# phase` and `# save`; every line starts with a known speaker or kind; known tags with the right number of arguments; choice labels wholly in brackets, eight words or fewer, known choice tags; exactly one `# silence` in a reply set; no line over 22 words (a warning over 20); every `# clue:x` and `# item:x` has its variable in `state.ink` and something sets it; every object a night can grant has its `examine_<item>` knot **in the compiled story**; a night assigns only variables that exist, only its own `nNN_` ones, never the engine's, and never takes a score flag back; `recap` sets nothing; the night ends `TITLE: <next night's title> # card:next` with the title from the bible.
3. **A short read**: 26 games through the nights that exist, with resume and recap-skip, to catch what only shows in play.

Speakers, tags and word limits are read out of `story/check/walk.mjs`, the file the contract tells writers to keep them in. `--walk` also runs that walker on every night.

`--strict` makes warnings fail. Exit code 0 means clean.

## `npm run story:read`

```
node tools/reader/read.mjs [--games 200] [--seed 1] [--policy random,listener] [--trace [--lines]]
                           [--require-all] [--strict] [--stand-in] [--out file.json] [--no-report]
```

Each game starts at night 1 with a blank save and plays to the ending, then the true last scene if it is unlocked. Between nights the globals are copied in by name before the first `Continue()`, as the engine does. The reader writes only `ride` and `ride_overall`. One seed is one game: `--policy random --seed 17 --games 1 --trace` replays exactly the game a finding names.

While nights are missing, the reader plays each stretch of nights that exist. Only a stretch that starts at night 1 is the real game; the others start from a blank save, and what they find is a warning, not an error. `--stand-in` fills the gaps with the reader's own small nights (`test/ministory.mjs`) so that a whole game can be read anyway; its results are provisional.

### The report

| Section | Meaning |
|---|---|
| **ENDINGS** | How many games reached each ending, overall and for each player, and how often the true last scene was unlocked and played. An ending no game reached is marked; the proofs below say whether it *can* be reached. |
| **DEAD ENDS AND LOOPS** | The story stopped with no choice and no `-> END`, stopped before `lastbeat`, or a choice led back to itself for ever. |
| **RUNTIME ERRORS AND WARNINGS FROM INK** | Whatever inkjs itself complained about while playing. |
| **MISSING LINES** | A choice that leads to no line at all, a speaker with no text, a line that is only tags, an object in the ledger with no `examine_` knot or one that shows nothing. |
| **BROKEN VALUES** | A variable outside its values in `state.ink` (or changed type), `proof()` outside 0 to 4, `trust()` outside 0 to 5, a score, clue or evidence that went back, `dauda_bond` up by more than one in a night, a seat held twice or changed after the boat left, a night writing another night's `nNN_` variables, `night` not matching the file, an object dropped that was never granted or gone without its `# drop`, `nNN_dawn` never set, `ending` wrong. Two softer ones are warnings: `nNN_carried` or `nNN_right` not matching who sat and who was marked. |
| **SAVE AND RESUME** | At random `# save:` points the reader snapshots the globals, throws the story away, builds a new one, restores and jumps to the save path, then plays on. It also lets the old story play on with the same choices and compares the two. They must show the same line at the save, end with the same values and read the same. A difference means something after the save reads ink memory (a visit count, a once-only choice) from before it, or the top of the knot is not safe to run twice. The same is done for skipping the recap. |
| **THE WRITING CONTRACT, SEEN IN PLAY** | Contract rules that depend on state: a `# clue` shown while its variable is false, a reply set that ends up with no silence, an unknown tag built at run time, a wrong title card, phases out of order. |
| **COVERAGE** | Knots, stitches and choices no game reached, per night; written choices never even offered; ledger objects never examined. With the default players and 200 games, a gap here is very likely a real unreachable piece. |
| **PLAY TIME** | Minutes per night (minimum, mean, maximum) by the same estimate `story/check/walk.mjs` uses: talk, acting, beats and choices. Free steering and reading the ledger are extra. Also how many save points were passed and how many were resumed. |

The exit code is 1 if there is any error, 0 otherwise. `--strict` also fails on warnings and on coverage gaps. The same report is written as JSON to `shots/story-read/report.json` (an ignored folder; `--out` moves it, `--no-report` skips it).

### The players

| Player | What it does |
|---|---|
| `random` | Uniform random everywhere, mixed ride, random seats, changes its mind at the jetty, sometimes opens the ledger. |
| `listener` | Always silent, which is what timed mode picks. Smooth ride. Marks nothing. |
| `talker` | Never silent. |
| `first`, `last` | Always the first choice, or the last; the first or last three people. |
| `smooth`, `rough` | Random choices on an all-smooth or all-rough ride (`random` is the mixed one). |
| `rough-listener` | Silent on an all-rough ride: the least the story may give. |
| `idle` | Does nothing before dawn where a null action exists, leaves the passenger from tomorrow on the jetty, marks nothing. |
| `carrier` | Always seats and marks the passenger from tomorrow, looks at everybody and examines everything. |
| `greedy-proof`, `greedy-trust` | Look ahead in the real ink and take what gives most Proof, or most Trust. |
| `worst` | Adversarial: looks ahead and takes what leaves least Trust and Proof, leaves alone if it can, rough ride. |

### Adding a player

Add one object to `POLICIES` at the bottom of `lib/policies.mjs`. A player is a set of facets, one for each kind of decision:

```js
{ name: 'gossip', about: 'talks to everybody, seats the last three',
  talk: 'never-silent',   // first | last | random | silent | never-silent | greedy
  ride: 'mixed',          // smooth | rough | mixed
  seats: 'last',          // first | last | random | carry | leave | greedy | ['risi', 'ebi', 'felix']
  look: 'all',            // all | none | random | first (look at everybody before seating anybody)
  mark: 'tomorrow',       // first | last | random | none | tomorrow
  dawn: 'random',         // first | last | random | null | greedy
  ask: 'random',          // first | last | random | greedy
  go: 'first',            // first | last | random | greedy
  examine: 'random',      // never | random | all
  objective: 'best' }     // for the greedy facets: proof | trust | best | worst
```

For behaviour no facet covers, write the three functions yourself and push the object straight into the schedule in `read.mjs`: `ride(ctx)` returns 0 or 1, `choose(ctx)` returns the indices it would pick in order of preference, `examine(ctx)` returns the objects to look at. `ctx` gives the night, the phase, the choices with their tags, `get(variable)`, `seated()` and `lookahead(...)`. Keep all memory in `ctx.mem`: it is copied when the reader forks a game to test a resume.

## The proofs

Two promises of the bible are proved on the real compiled ink, by witness: a script of choices that, replayed through the engine loop, does the thing.

1. **All four endings and the true last scene are reachable.**
2. **No single missed choice blocks Morning.** For every before-dawn action on every night, every fog mark, every seat given and every seat refused, every question on night 11, and every reply that changes something a later night or an ending can see: after taking it, Morning is still reachable.

Also: the richest Morning witness still ends in Morning on an all-rough ride.

The witnesses live in `fixtures/witnesses.json`. `npm test` replays them (`src/story/__reader__/proofs.test.ts`, which only calls `testkit.mjs` here). If a stored witness no longer works because the story changed, the test searches for a new one. It fails only if there is none, and then it names the choice: for example `BLOCKED night08 dawn:dream: no way to Morning found after it ... Best still reachable: Everybody Out (proof 2, trust 4, gate reachable) by: ...`.

While any night is missing these tests are skipped with a loud message. They turn strict by themselves when all thirteen files exist, or at once with `REQUIRE_ALL=1`. The reader's own tests always run: they use a small made-up story with the real game's shape, including copies broken on purpose (a dead end, a score that goes back, a visit count read across a save, one choice that blocks Morning).

```
npm run story:read -- --prove               # check, searching where a stored witness fails
npm run story:read -- --prove --update      # and store the witnesses
npm run story:read -- --prove --fresh       # ignore the stored witnesses
npm run story:read -- --prove --exhaustive  # no budget: a BLOCKED then means every tagged decision was tried
```

### How the search stays small

A night is played with a plan: who to seat, which tagged choices to take, which replies to say, whether to open the ledger. Everything else is left to the listener.

- One night under one plan is remembered by the incoming values of the variables it actually read (inkjs is hooked to record them), so a night is not replayed for states that differ only in things it never looks at.
- A state from which Morning could not be reached is remembered by the variables later nights can still see.
- Replies are branched on only if saying them changes such a variable. Each reply is tried in up to six different states.
- The search goes depth first, most promising plan first, and starts from a Morning that takes every point.

None of this can invent a witness: every one is replayed from night 1 with no shortcuts before it counts. It can miss one, so a `BLOCKED` without `--exhaustive` says how far it looked.

Limits to know about: seat sets are tried at the size the listener ends with (three, where the bell asks for three); fog marks, clues and the ride are taken not to gate a score, as the contract says (marks are still proved one by one); a reply that matters only in a state the search never met is not branched on.

## Files

| File | What it is |
|---|---|
| `../story-check.mjs` | `npm run story:check`. |
| `read.mjs` | `npm run story:read`. |
| `lib/source.mjs` | Opens the story, compiles nights, never throws on a missing or broken one. |
| `lib/vocab.mjs` | Speakers and tags from `story/check/walk.mjs`; variables, domains and people from `state.ink`; titles from the bible. |
| `lib/lint.mjs` | The contract on the text. |
| `lib/play.mjs` | One night, played as the engine plays it, with every check made in play. |
| `lib/policies.mjs` | The players. |
| `lib/game.mjs` | Whole games, and what the report gathers. |
| `lib/search.mjs`, `lib/proofs.mjs` | The search and the proofs. |
| `testkit.mjs`, `test/ministory.mjs` | What the tests call, and the small made-up story. |
| `fixtures/witnesses.json` | The stored witnesses. Written by `--prove --update`, never by hand. |

One thing inkjs 2.4.1 does that the checker now watches for: an `INCLUDE` line that comes after the first knot of the file it is in is dropped without any error. Knots in the included file are then simply not in the game.
