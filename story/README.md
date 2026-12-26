# Writing The Last Ferry

This is the contract between the story and the engine. Night-writers and the engine both follow it exactly. The plot, people and endings are in `docs/story.md` (the bible). If the bible and this file disagree, the bible wins: report it, do not patch around it.

## Files

| File | What it is | Who edits it |
|---|---|---|
| `state.ink` | Every named story value, and the shared functions. It is the save schema. | Almost nobody. See "State and saves". |
| `ledger.ink` | What Tari sees and writes when the player examines a ledger object. | The night that first grants an object adds its knot. |
| `night01.ink` … `night12.ink` | One night each. Compiled separately, loaded lazily. | That night's writer. |
| `epilogue.ink` | The true last scene. | Later. |
| `check/walk.mjs` | Compiles a night and random-walks it. | Nobody, unless this contract changes. |
| `check/scoring-model.mjs` | Shows that no single choice blocks Morning. | Whoever changes a route. |
| `CHECK.md` | Pidgin and cultural details for the owner to verify. | Every writer adds to it. |

Every night file begins:

```ink
INCLUDE state.ink
INCLUDE ledger.ink

~ begin_night(2)
-> recap
```

Only `night*.ink` and `epilogue.ink` are compiled. `state.ink` and `ledger.ink` are never compiled alone. A night file declares no `VAR`.

## How the engine drives a night

1. Compile (or load the compiled JSON of) `nightNN.ink`. Make a `Story`.
2. Copy every saved global into it: for each name in the save that the story also has, `story.variablesState[name] = value`. Names the save does not have keep the default from `state.ink`. Do this before the first `Continue()`.
3. **Fresh night:** continue from the top of the file. Do not jump to `recap`: the top runs `begin_night(N)` first.
   **Resuming:** restore the save point's variables and ledger log, then `ChoosePathString(<the save point's path>)`.
4. Loop: set `ride`, call `Continue()`, read `currentTags`, present the line. At a choice point, present the choices by their tags and wait.
5. At `-> END` the night is over. Save, then load night N+1 (after night 12: the epilogue if `epilogue_open()`, else the credits for `ending`).

The story is one continuous flow. The engine never has to jump between phases; it follows the flow and reacts to tags. It jumps only to resume a save or to skip the recap (`ChoosePathString("jetty")`).

**The story sets the pace of the boat, not the other way round.** `# route:NN` says how far along the crossing the boat should be (0 Old Jetty, about 70 the fog, 100 the Far Shore). The engine eases the boat toward it. The player steers for the quality of the ride, not for speed, so no line can be missed by steering slowly or quickly.

**Timed and tap-to-continue must both work.** In timed mode a line stays for a time worked out from its length and then moves on. In tap mode it waits. Nothing in the story may depend on which.

### The phases

Every night has these eight knots, in this order, each flowing into the next. The first line of each carries `# phase:<name> # save:<name>`.

| Knot | What happens | Notes |
|---|---|---|
| `recap` | From night 2: the radio tells last night back, built from the player's choices. | Skippable. **Sets no state.** Prints the night's title card last. Night 1 has a cold open instead. |
| `jetty` | Four to six people wait. The player looks at them and gives out three seats. | Any state owed at the start of a night is set at the top of this knot, never in `recap`. |
| `boarding` | They sit. Tari notes each fare. | The first ledger lines of the night. |
| `crossing` | Talk while steering. The radio. | Ends as the boat meets the fog, on a radio line cut off at 11:58. |
| `fog` | The radio is dead. The ledger opens. The player marks one fare, or none. | Sets `nNN_mark` and `nNN_right`. |
| `shore` | The Far Shore. People get off. | May be two lines. |
| `dawn` | Usually back at the Old Jetty. One action from two to four. | Sets `nNN_dawn` and everything that follows from it. Its first line says where it is (see below). |
| `lastbeat` | One image or line. Then the next night's title. | Ends `TITLE: <next title> # card:next` then `-> END`. |

A night that needs a different shape (night 12) still passes through all eight names in order; a knot may be a single line. Extra stitches inside a knot are free. Extra knots are not: the engine and the checker know only these eight.

**Where a dawn happens.** The engine must not assume the Old Jetty. The first line of `dawn` always carries a `# cam:` shot, and a `# route:` whenever the boat is in the picture: `# route:0` for the Old Jetty, `# route:100` for the Far Shore side. Today: night 3 has two dawns (the Far Shore landing if Ifeoma crossed, the Old Jetty if not); night 4's is on the Far Shore gate road and night 5's on the Gate Nine walkway (both `# route:100`, both come home with a later `# route:0` line); night 12's are pictures of the town or the Far Shore without the boat; the epilogue's `dawn` is not a dawn at all (see "Night 12 and the epilogue").

### Save points

`# save:<path>` marks a save point. `<path>` is the knot (or `knot.stitch`) the tag sits at the head of. The engine snapshots all globals and the ledger log when it shows that line, and resumes by restoring the snapshot and jumping to the path.

That makes one hard rule: **at a save point, everything the rest of the night needs must be in the variables of `state.ink`.** Ink's own memory (visit counts, once-only choices, temps) starts empty after a resume. Use visit counts freely inside a phase; never read one across a `# save`.

A second rule, found by the automatic reader: **the `# save` line is the first thing its knot does.** A resume runs the knot again from its head, on top of the snapshot taken at the save line. So a state change written between the knot header and the save line runs twice. Put state changes after the save line (as night 10's `boarding` does), or make sure they give the same result when run twice (`x = true`, `x = on_board(Y)`; never `add_evidence()`, `bond_dauda()` on a new night, or `x = x + 1`). `npm run story:check` replays every save point and fails on a difference.

### Seats

Ink decides seats. The engine never writes seat variables. A waiting person is a choice tagged `hotspot:<id>`; the engine shows such a choice as that person standing on the jetty, to be looked at or tapped, not as a button. Seating is a choice tagged `seat:<id>`.

Each night file defines two helpers over its own three variables, then uses this pattern:

```ink
=== function on_board(who) ===
~ return has_seat(n02_seat1, n02_seat2, n02_seat3, who)

=== function seats_taken() ===
~ return seats_used(n02_seat1, n02_seat2, n02_seat3)

=== jetty ===
DIR: The Old Jetty. Five people tonight. # phase:jetty # save:jetty # cam:jetty_wide
-> hub

= hub
+ [Mama Risi, by the lamp # hotspot:risi]
    -> look_risi
+ [Papa Ebi, with his cooler # hotspot:ebi]
    -> look_ebi
+ {seats_taken() == 3} [Ring the bell # hotspot:bell]
    -> boarding

= look_risi
{ not seen_risi:
    -> seen_risi
}
-> ask_risi

= seen_risi
DIR: Mama Risi, a wrapper over her head. She keeps wiping her eyes. # look:tari:risi
MAMA RISI: Tari. You are still running? After everything?
-> ask_risi

= ask_risi
+ {not on_board(RISI) && seats_taken() < 3} [Give her a seat # seat:risi]
    ~ take_seat(n02_seat1, n02_seat2, n02_seat3, RISI)
+ {on_board(RISI)} [Ask her to wait # unseat:risi]
    ~ leave_seat(n02_seat1, n02_seat2, n02_seat3, RISI)
+ [Look at somebody else # go:back]
- -> hub
```

Rules: the player can change their mind until the bell. The bell needs three seats filled (if fewer than three people can be seated, write the bell's condition to match). Leaving the passenger from tomorrow on the jetty is allowed on every night: set `nNN_carried = false` and write the night for it. Night 1 is fixed: three people, three seats, the hub is only for looking.

**The fog mark: when is `nNN_right` true?** Only when the player marks the passenger from tomorrow. Marking anybody else is wrong; so is marking nobody, *including* when the passenger from tomorrow was left on the jetty (a blank page is never "right", even though nobody aboard is from tomorrow). Nights 2 to 11 all follow this. `nNN_right` feeds `marks_right()` and lines of flavour only; by rule 4 under "Scores and endings" it never gates a point or a before-dawn action. Night 12 offers `# mark:nengi` and `# mark:none` and stores neither.

### The ride

The engine sets `ride` (`SMOOTH` or `ROUGH`) before every `Continue()` in `crossing` and `fog`, with enough hysteresis that it does not flicker. Ink reads it through `smooth()` and `rough()`.

- **A smooth ride opens people up.** Put the confidence, the memory, the extra reply set, the second-play secret behind `{ smooth(): -> opens - else: -> quiet }`. The quiet branch is still written: somebody grips the seat, somebody says a short thing, and it moves on.
- **`# losable`** on a single line means: if the ride is rough at the moment this line would be shown, it is drowned by the engine and the spray. The engine shows the speaker's name and a dash, so the player knows something was said and lost. Use it for jokes and colour.
- Nothing a later line depends on may be losable or smooth-only. No clue, object, fare, score or bible line may be lost to a rough ride. A rough ride costs warmth and secrets, never the story.
- `ride_overall` is set once by the engine at `# phase:fog` for flavour afterwards.
  `begin_night()` puts it back to `SMOOTH`, so it is good for the fog, shore and dawn of the same night only. No recap reads last night's ride.

### The ledger

The ledger holds four things, all of which persist for the whole game:

- **Fares.** A `LEDGER:` line tagged `# fare:<id>`, written at boarding in Tari's dry hand.
  `<id>` is a person from `state.ink` section 3. A fare for somebody who is not in that list (night 12's man with three goats, the two sisters) is a plain `LEDGER:` line with no `# fare` tag: it is still logged and drawn on the page, just not tied to a person.
- **Clues.** A `LEDGER:` line tagged `# clue:<id>`. The line before it sets `clue_<id> = true`.
- **Objects.** A line tagged `# item:<id>`, after `~ item_<id> = true`. `# drop:<id>` when one leaves.
- **Past nights.** The engine keeps a ledger log (night, kind, id, text of every `LEDGER:` line) in the save, beside the variables, and draws each past night's page from it, with the fog mark from `nNN_mark` beside the marked fare.

**Examining.** Whenever the ledger is open the player may examine any object they hold. The engine runs `examine_<id>` from `ledger.ink` in a separate ink flow (`SwitchFlow("ledger")`, `ChoosePathString`, continue to the end, `RemoveFlow("ledger")`). It shares the variables, so it can set a clue. The choices already on screen were built before the examining, so a clue found this way can change lines from the next choice point on, not the current choices.

The ledger can be opened at any choice point and whenever the story says `# do:open_ledger`.

The night-1 banknote never leaves. Examined on night 12 it sets `looked_again_note`.

## Lines

Every line of text starts with who or what it is, in capitals, then a colon.

| Prefix | Meaning | Shown to the player |
|---|---|---|
| `DAUDA:` `MAMA RISI:` `TARI:` … | Spoken. The names are in `check/walk.mjs` (`SPEAKERS`). | Subtitle and voice. |
| `DIR:` | A stage direction: what is done and seen. It carries the acting and camera tags. | **Not shown.** Shown only in the described mode for players who cannot see the picture, and read by the animators. Write it well anyway. |
| `LEDGER:` | Words written on a ledger page. Tari's hand unless tagged `# hand:preye`. | Written into the ledger, with the pencil. |
| `SOUND:` | A caption for a sound that matters. Always with its `# sfx`. | When captions are on. |
| `TITLE:` | A title card. `# card:night` (this night) or `# card:next`. | Card. |

Spoken prefixes for doubles: `OTHER HALIMA:` and `OTHER TARI:` are the ones from tomorrow. The stiff stranger on the radio is `ANNOUNCER:`.

**Doubles who share a prefix.** Three doubles never speak in the same scene as their other self, so they keep the plain prefix, and the engine tells them apart by the id in the tags on the line or on the lines around it, never by the prefix:

| Prefix | Tonight's id | From tomorrow | Where |
|---|---|---|---|
| `BLESSING:` | `blessing` (pregnant) | `blessing2` (with the newborn) | Night 10. A `BLESSING:` line belongs to whoever its `# act` / `# look` / `# cam:close` / `# fare` names; with no id, to the last one named. |
| `WARISO:` | `wariso_tonight` (on his balcony, night 8 only, heard from the water) | `wariso` (the soaked passenger) | Night 8. From night 9 there is one Wariso, id `wariso`. |
| `SUNNY:` | a line with `# radio` is the voice on the set | a line without `# radio` is the man in the boat (id `sunny`) | Night 7, and night 10 when his tape is playing. |
| `KUNLE:` | `kunle` | `kunle2` (muddy suit) | Night 3: only `kunle2` appears. |

Radio spelling is part of the story: Sunny says "Radio Kelewe"; the `ANNOUNCER:` always says "Radio Kelewa", and gets the boat's and Tari's names wrong. Do not correct him.

Tags ride on a text line. Never write a line that is only tags. A tag on the line above a text line is joined to it.

### Tags on lines

| Tag | Meaning |
|---|---|
| `# phase:<name>` | A phase begins. Always with `# save:<name>`. |
| `# save:<path>` | Save point (see above). |
| `# route:<0-100>` | Where the boat should be along the crossing. |
| `# clock:<hhmm>` | The time, for the wheelhouse clock. `2358` is the fog. |
| `# cam:<shot>` or `# cam:close:<id>` | Camera. Free vocabulary, lower_snake. |
| `# act:<id>:<action>` | A person does something. `# act:girl:palm_on_wood`. |
| `# look:<id>:<target>` | A person looks at a person, a part (`girl.boots`) or a thing. With `tari` first it is the player's own eye. |
| `# sfx:<id>` | A sound. If it matters, it sits on a `SOUND:` line. |
| `# music:<id>` | That person's phrase, once. `# music:none` clears it. |
| `# radio` | This line is heard through the radio. |
| `# radio:on` `# radio:cut` `# radio:static` `# radio:off` | The set itself. `cut` is the 11:58 silence: no hiss. |
| `# fare:<id>` `# clue:<id>` `# item:<id>` `# drop:<id>` | Ledger (see above). |
| `# hand:preye` | This `LEDGER:` line is in Captain Preye's handwriting. |
| `# show:<thing>` `# hide:<thing>` | A one-off change to the picture (a parcel on the ledger, a page). Lasting changes to the town are variables, not tags. |
| `# do:<action>` | The engine does something and carries on when it is done: `cast_off`, `enter_fog`, `leave_fog`, `dock`, `open_ledger`, `close_ledger`. |
| `# beat` `# beat:long` | Hold in silence before the next line (about 1.5 s and 3 s; in tap mode, a pause before the tap is accepted). |
| `# losable` | Lost when the ride is rough. |
| `# card:night` `# card:next` | On a `TITLE:` line. |

New `cam`, `act`, `look`, `sfx`, `music`, `show` names may be invented freely; `node story/check/walk.mjs nightNN --cues` lists every one a night uses, for the people building models and sound. Anything else new (a tag, a `do:` action, a speaker) is a change to this contract: add it here and in `check/walk.mjs` in the same change.

**The town** is not tagged. The picture reads the `town_*` variables in `state.ink` at the start of the night and whenever one changes.

### Choices

The whole label goes in square brackets, so ink never prints it. If Tari speaks, write the `TARI:` line underneath in full.

```ink
* [You miss him.]
    TARI: You miss him.
    DAUDA: I miss arguing with him. It is not the same thing.
* [(Say nothing.) # silence]
    DIR: Tari listens to the engine. # beat:long
    DAUDA: Mm. You go quiet like him too. # look:dauda:tari
```

| Choice tag | Shown as | Timed mode |
|---|---|---|
| none | A reply. Label of eight words or fewer. | Runs out to the silence choice. |
| `# silence` | The silence choice. | It is what a timeout picks. |
| `# hotspot:<id>` | A person or thing in the world to look at or tap. | Waits. |
| `# seat:<id>` `# unseat:<id>` | Give or take back a seat. | Waits. |
| `# mark:<id>` `# mark:none` | A fare in the open ledger; the pencil. | Waits. |
| `# dawn:<id>` | A before-dawn action. | Waits. |
| `# ask:<id>` | A question that is not small talk (night 11's three), **or the giving of an object the player holds** (`# ask:burned_key` on night 5: the id is then the item's id, the choice is shown only while `item_<id>` is true, and the engine may show the object in Tari's hand). Showing the old ledger on nights 6, 7 and 9 is an ordinary reply. | Waits. |
| `# go:<id>` | Move on, go back. | Waits. |

**Silence is always a choice, and somebody always notices.** Every set of replies has two or three replies and exactly one `# silence`. After silence, a person reacts: a look, a line, a change of subject. Silence is never punished and never the "wrong" answer; often it is the kind one. Because a timeout picks silence, a player who simply steers and listens gets a whole, good night.

## State and saves

`state.ink` is the one place for named values, and its names and types are the save file. Read its header. In short:

- **Only int and bool.** No strings, lists or divert targets.
- **Ink is the only writer of story state.** The engine writes `ride` and `ride_overall`, nothing else.
- **Never rename, remove or retype.** An old save must still load.
- **Adding a variable later:** put it at the bottom under `ADDED LATER`, with a default that means "nothing yet", the three-part comment (meaning | who sets it | what reads it) and the night that added it. No schema bump: an old save lacks the name and gets the default. Then say so in your report, because another night may want it.
- **Bump `story_schema`** only when an existing variable has to change name, type or meaning. That needs a migration in the engine's save loader, so ask first.
- Score flags (`trust_*`, `proof_*`) only ever go to true. `boma_evidence` only goes up.

The groups: engine inputs · the night · people ids · the two scores and who can reach the gate · the town the picture shows · ledger objects · clues · each night's outcome (`nNN_seat1..3`, `nNN_carried`, `nNN_mark`, `nNN_right`, `nNN_dawn`, plus that night's own facts) · the ending and the two flags for the true last scene.

## Scores and endings

Morning needs `proof() >= 3`, `trust() >= 3` and `gate_reachable()`. Everybody Out needs `trust() >= 3`. `ending_now()` in `state.ink` is the only place that decides.

**No single missed choice can block Morning**, for four reasons that every night must keep true:

1. **Every point has at least two routes on different nights.** The table below is binding. A night listed against a route must offer it.
2. **The thresholds have slack.** Three of four proofs, three of five trusts.
3. **Points are never taken away.** Nothing a player does later can undo one.
4. **The fog mark, the seats and the ride never gate a point by themselves.** A wrong mark, a passenger left on the jetty or a rough crossing changes what the player understands and hears. Every before-dawn action is still offered.

| Point | First route | Second route | Catch-up |
|---|---|---|---|
| `trust_risi` | N2 dawn: warn her | N5: give back the burned key (she is at the jetty; any N2 outcome) | N10: seat her |
| `trust_couple` | N3 dawn: the letter, or "somebody will wait" | N7: seat Kunle | N10: seat either |
| `trust_gate` | N4 dawn: any of the three actions | N5 dawn: photographs or log | N10: seat Nengi |
| `trust_sunny` | N7 dawn: warn now, or the transmitter | N7 wait, then `proof() >= 2` at the top of N9's jetty | N10: seat Sunny |
| `trust_dauda` | N9 dawn: trust yourself | N9 "make him tell" with `dauda_bond >= 3` (one chance a night, N1 to N8) | N11 dawn: mend it |
| Boma's evidence (`boma_evidence >= 1`) | N5 dawn: photographs (2) or log (1) | N6 dawn: send Halima to Boma (+1) | N10: seat Boma (+1) |
| `proof_halima` | N6 dawn: hide the copy | N7 dawn: warn now (Sunny reads it out) | Top of N10's jetty, if Ifeoma left on N3 |
| `proof_wariso` | N8 dawn: record him | N8 the watch, then N10: seat him | N11 question, if he saw the watch |
| `proof_ledger` | N6: show Halima the old ledger | N7: show Sunny, or N9: show Dauda | N11 question: "What did my father count?" |
| The gate | Boma keeps her post (N5 log or quiet) | Halima stays (N6 warn or send) | N8 the watch gives a sacked Boma her post back · N10 seat Boma or Nengi, or the N11 question, with `trust_gate` · Halima returns when `proof() >= 3` or Ifeoma left |

The costs the bible asks for are in the same table read sideways: photographs are the strongest proof and cost Boma her post; hiding the report keeps it safe and sends Halima home; saving the shop keeps Mama Risi by the water (`risi_by_water`); the letter keeps Ifeoma in town, so nobody carries word out.

`node story/check/scoring-model.mjs` plays this table a few million times. Today: every single option, and every pair of options, still has a path to Morning; doing nothing at all on every night gives Three Seats. If you change a route, change the model and run it.

Night 10 is the catch-up night by design: dozens wait, three seats, and each seat can mend one thing.

## What the picture shows

Set by the story, read by the picture (and by later nights): `town_shop`, `town_water`, `town_radio`, `town_wedding`, `town_nengi`, `town_resort`, `town_boats`, `town_school`, `town_clinic`, `town_crowd`. Meanings are in `state.ink` section 5. `begin_night()` sets the ones that follow the calendar and not the player.

**The epilogue.** `epilogue_past` (added later, see the bottom of `state.ink`) goes true when Nengi walks out of the fog into night 1. While it is true, draw night 1's town (every `town_*` at its default) and ignore the saved `town_*` values. Before that line the epilogue shows the jetty a year on: `begin_night(13)` sets `town_crowd = 0` and `town_water` to 1 after Morning, 7 after any other ending.

From night 8 the recap follows `town_radio`: Sunny, the `ANNOUNCER:` who gets details wrong, or Sunny thin and hissing on the hidden transmitter.

## Night 12 and the epilogue: where they leave the contract

Everything above holds for nights 1 to 11. These two files keep the eight knot names in order and bend the rest. The engine needs every item here. (The writer's fuller notes are in `notes/n12.md`.)

**Night 12**

1. `dawn` has no choice: no `# dawn:` tag, no `n12_dawn`. `fog` offers `# mark:nengi` and `# mark:none`; neither is stored (there is no `n12_mark`, so night 12's past page shows no mark).
2. The jetty never times out. Every choice there is `hotspot:` or `go:`. `go:wait` can be chosen for ever. The hotspots are things, not people: `bench`, `booth`, `steps`, `seats`, `town`, `radio`, `ledger`, `bell`.
3. Nengi comes when the player looks again at the banknote (the next choice diverts to `jetty.understands`), or rings the bell and then waits.
4. The `ledger` hotspot opens the ledger (`# do:open_ledger`, `# show:note_in_pocket`) with one choice, "Close the book".
5. Leaving alone is offered only on the empty jetty, only after the bell, and takes two choices. It is refused once the note has been looked at. It sets `left_alone`; every later knot then runs its `alone` stitch. `n12_stood` stays false on that path.
6. `item_banknote = true` is set again at the top of `jetty` (idempotent), so the note can always be examined.
7. Extra save points inside `crossing`: `crossing.low_street`, `crossing.gate`, `crossing.last`.
8. The boat goes back and forth: `# route` rises and falls several times. The low street, the clinic steps, Mama Risi's corner and the Gate Nine landing are `# cam:` shots at `# route:0` or `5`.
9. `# do:enter_fog` / `# do:leave_fog` are used once before 11:58 with the radio still talking. Only `# radio:cut` on the first line of `fog` silences it.
10. The clock stays at 11:40 from the jetty until `# clock:2358` on the last line of `crossing`.
11. No seats are chosen and no seat variables exist. Who is aboard is in the `DIR:` and `# fare:` lines. Nengi rides on the engine box. Townspeople with no id get a `LEDGER:` line without `# fare`.
12. After `fog`, Tari is not in the picture (except the leave-alone path, whose `dawn` is Tari on the Far Shore, `# route:100`). There is no `# do:leave_fog` after 11:58.
13. The last card is the ending's name with `# card:next`: "Morning", "Everybody Out", "Three Seats", "The Empty Jetty".
14. `ending` is set from `ending_now()` at the head of `boarding` and of each `alone` stitch (idempotent: nothing on night 12 changes a score).
15. Sunny speaks in person (no `# radio`) when the station is the stranger's and he is trusted, and in Everybody Out.
16. At the gate the ledger is laid on the rail as an acted prop (`# act:tari:open_ledger`); the ledger screen itself opens only at the `ledger` hotspot and in `fog`.

**The epilogue** (loaded only if `epilogue_open()`)

1. `begin_night(13)`. The player is Nengi; the choices are hers. Nothing reads `ride`, nothing is `# losable`, there is no `# do:open_ledger`.
2. `recap` is black, then the new banknote, then night 1's own title card. `dawn` is not dawn: it is her wait on the Far Shore just after midnight. That wait never times out; the third "Wait" brings the second engine.
3. `jetty` begins a year on (one line chosen by `ending`), then she walks into the fog and `epilogue_past` goes true: from there the picture is night 1's town.
4. She speaks as `NENGI:`; her acting tags keep night 1's id `girl`.
5. The one `LEDGER:` line (`# fare:girl`) is Tari writing a year ago. Do not add it to the saved ledger log.
6. Lines shared with night 1 are copied word for word from `night01.ink`. If one changes there, change it here.
7. One reply set has a single reply beside the silence ("You said you'd wait for me."): on purpose, it is the line night 1 hears whatever she does. `story:check` warns about it; the warning is accepted.
8. The last line is `TITLE: The Last Ferry # card:next` after `# cam:black` (the checker needs a title to end on).

## Jetty regulars

The bible names one passenger from tomorrow a night. The jetty needs four to six people, so four regulars fill the bench. They are ordinary, they are never from tomorrow, and each matters once.

| Id | Who | Why they cross | Matters on |
|---|---|---|---|
| `ebi` | Papa Ebi, old fisherman | Sells the day's catch to the resort kitchen | Night 10: he has a boat |
| `zainab` | Corper Zainab, youth-service teacher at the school on the hill | Lodges on the Far Shore road | Night 10: she holds the school keys |
| `felix` | Felix, night guard at the resort | His shift | Night 8: he knows which balcony |
| `tonye` | Tonye, 17, runs his uncle's small boat by day | Sleeps at his uncle's across the water | Nights 10 and 12: a second boat |

Give each one small, innocent oddity a night (the wet umbrella belongs to somebody who simply washed it). A decoy must be explainable by the end of the same crossing.

## Voice

- Short, natural lines. **No line over about 20 words** (the checker fails at 23). Most are under 12.
- Nigerian English. Light Pidgin where it fits the person: Mama Risi most, Dauda some, Sunny for flourish, the girl and Halima none. If you are not sure a phrase is right, write it and add it to `CHECK.md`.
- No speeches. Nobody explains. People avoid what hurts, and the player hears it in what they skip: a change of subject, a joke, a look at the water.
- Never write a line that explains the theme, the fog or the rule. Characters may guess wrong.
- Funny in small moments. Tari is dry. Mama Risi always gets the last word.
- Leave room for silence: a `# beat` after anything that lands. Two people may sit through three `DIR:` lines without speaking.
- **Tari is never he or she**, in any line, direction or comment. Other people say "Tari", "the pilot", "Captain Preye's child". The hooded girl is `GIRL:` until the true last scene; nobody names her on night 1.
- Midnight Sunny is only a voice (`# radio`) until night 7.
- **A clue never rests on colour alone.** Nengi's boots are yellow, and also stiff rubber, a size too big, and they squeak (`# sfx:boots_squeak`), and somebody says "boots". Give every clue a shape, a sound or a word.
- Cut what the picture already shows. A `DIR:` line may say it; a person should not.
- The rule of the fog reaches the player through people's habits, never through instruction. Night 1 does it with Dauda remembering that Captain Preye "would look at all of us, then one small mark".

## Checklist before you hand in a night

1. `node story/check/walk.mjs nightNN 600` ends with `ok`. It checks: compiles with no errors or warnings; no dead ends; every knot, stitch and choice reached; the eight phases in order, each with its save; every line has a known speaker or kind; no line over 22 words; reply sets have exactly one silence; clue and item tags have their variable set; examine knots exist for held objects; only int and bool; `nNN_dawn` set.
2. The night sets everything `state.ink` says it sets: seats, `carried`, `mark`, `right`, `dawn`, its clues, objects, town changes and score routes. Read your night's block and the route table line by line.
3. Every route the table gives your night is offered whether or not the mark was right and whoever was seated.
4. Leaving the passenger from tomorrow on the jetty still gives a whole night.
5. `recap` sets nothing. Start-of-night state is at the top of `jetty`.
6. Nothing after a `# save` reads a visit count from before it.
7. Nothing needed later is `# losable` or smooth-only. Play it all-rough in your head.
8. After every silence somebody reacts.
9. Read it aloud as each person. Cut every line that explains. Cut every line the picture shows.
10. Search your file for "he", "she", "his", "her", "him" next to Tari.
11. Each clue can be caught without colour.
12. One chance for `bond_dauda()` on nights 1 to 8.
13. New objects have an `examine_<id>` knot in `ledger.ink`.
14. The last line before `-> END` is the next night's `TITLE:`. The beat before it makes the player want that night now.
15. Unsure Pidgin and cultural details are in `CHECK.md`.
16. Anything in the bible that did not work in play is in your report, with a suggested fix. The bible itself is untouched.
