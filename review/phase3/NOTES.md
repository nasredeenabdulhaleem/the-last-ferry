# Phase 3: night 1 on the real page

Pictures of the REAL game (`index.html`, production build, the UI over the 3D
world), taken by `npm run shots:story -- --out review/phase3` at 1440x900
(`*.desktop.png`, tier high) and 390x844 at 2x (`*.phone.png`, tier medium).
Each one is a fresh page that plays night 1 from New game to its moment
through `window.__ferry.game` (steps in `tools/shots/moments.json`).

Spoilers for night 1 below and in the pictures.

| Picture | Moment |
|---|---|
| `s01-start-new` | Start screen, no save |
| `s02-start-continue` | Start screen after a reload in mid-crossing: Continue card with the live thumbnail |
| `s03-jetty` | The Old Jetty: three people waiting, hotspot labels |
| `s04-jetty-close` | Looking at Mama Risi on the bench |
| `s05-boarding` | Dauda and Mama Risi coming down the steps |
| `s06-banknote` | The hooded girl holds out the banknote |
| `s07-crossing-replies` | The crossing: a line and reply choices, passengers under the awning |
| `s08-crossing-line` | The crossing: a line |
| `s09-ledger` | The ledger open |
| `s10-banknote-viewer` | The banknote, zoomed on the year (next year's) |
| `s10b-fog` | 11:58, inside the fog |
| `s11-fog-marking` | The marking page |
| `s12-far-shore` | "You said you'd wait for me." |
| `s13-dawn-choice` | Before dawn: one thing, only one |
| `s14-last-beat` | First light: the father's hand in the ledger |
| `s15-next-title` | The next night's title card: Smoke |

`story-stats.json` has draw calls and triangles for every picture.
`play-report.json` is the last `npm run play` (see the bottom).

## The look rounds

Every picture was opened and looked at after each round. The three weakest
things of each round, and what was done:

**Round 1** (first run of the wired game)
1. The crossing showed the roof of the boat from the chase camera: nobody
   visible. A view from above cannot show people under an awning. New default
   crossing view off the port quarter at head height (`HELM`), and a view over
   the port rail for the benches (`SEATS`).
2. The jetty hub looked down 39 m of pier from the boat: three specks, the
   child behind the lamp post. Moved the hub camera to the booth end.
3. `cam:close:note` aimed past Mama Risi at the steps: the stage only knew who
   held the note after its model had loaded. Made that synchronous.

**Round 2**
1. The hub camera stood behind the ticket booth: a dark wall over a third of
   the frame. Moved it out over the water beside the booth.
2. The boarding picture had nobody in it (the camera looked at the bow while
   people came down the steps amidships). New tied-up view from off the port
   bow with the steps and the pier behind (`BOARDING`).
3. Everything after the fog timed out: the tool could not make the mark while
   the ledger was open. (The tool's fault, not the game's; fixed in `runTo`.)

**Round 3**
1. The banknote close-up chased the girl while she was still stepping down,
   easing along behind her. A close-up of somebody who is moving now waits and
   then cuts; off the wheel every new shot is a cut, not a glide. Close-ups
   aboard are now a three-quarter view from in front of the face, not from
   behind whoever sits between.
2. On the phone the hub showed an empty pier: the people were outside the
   narrow frame. Upright screens get their own hub position.
3. The last beat looked down the empty boat past a boat hook, and Tari held
   both fists at face height (the arms' reach to the wheel was far too big).
   New shots for `helm_dawn` and `ledger_close` on Tari at the wheel; reach
   8 degrees instead of 34.

**Round 4**
1. Hotspot labels sat on the faces. They are anchored over the head now.
2. The far-shore close-up looked at the child's back. People on a pier are
   shot from in front of the face, toward the boat.
3. `s14` was catching the fade to the title card: stage directions are not
   lines, so the tool ran past. The moment now stops on the ledger line.

**Round 5** (this set)
- Added `s10b-fog`. Checked every picture again at both sizes.
- A play at reading pace (lines advancing by themselves, 9.4 minutes for the
  night) showed the boat 290 m behind the story at the fog, so the fog began
  with a cut. The story drive may now open the engine up to 60% past her usual
  best when far behind; the same run then reaches the fog by sailing.

## The three weakest things left

1. **People on the jetty are dark and small in the hub view** (`s03`). Only
   the moon lights them; the booth and the lamp do not reach. In close-up they
   read well (`s04`). On the phone the child at the far end is outside the
   frame and her label sits in the list at the left.
2. **Hands and props.** The girl's arms cross at her chest when she offers
   the note and the note floats beside one hand (`s06`); Tari's hands are near
   the wheel, not on it. There are no finger or elbow joints to do better
   with; the poses want tuning person by person.
3. **Later nights use stand-ins.** Nights 2 to 12 and the epilogue play to
   the end, but most of their own camera shots, gestures and props are not
   made: a missing shot falls back to the hub, the landing or the helm, a
   missing gesture to a small generic one. The lists are in
   `play-report.json`. The leg from the fog to the Far Shore is still a cut,
   not a sail.

Also seen, not mine to fix: on the phone the ledger's Close button covers the
"Objects" and "Past nights" tabs (`s09-ledger.phone.png`).

## Numbers

Worst night-1 moment per tier (from `story-stats.json`):

| | Draw calls | Triangles | Budget |
|---|---|---|---|
| Computer, tier high (1440x900) | 32 (`s12`) | 124,942 (`s11`) | < 120 / < 400,000 |
| Phone, tier medium (390x844 @2x) | 30 (`s12`) | 98,852 (`s11`) | < 70 / < 150,000 |

First load, cold cache, production build served by `vite preview` (gzip on):
0.94 MB to the start screen, 1.11 MB to the first line on the jetty, 1.13 MB
by the end of night 1 with night 2 preloaded. `dist/` is 4.3 MB in all.

## The play-through (`npm run play`)

Headless Chrome on the real page, story 20 times faster:

- Night 1, New game to the "Smoke" card, twice (talkative; silent in Story
  mode): all eight phases, no console errors, no failed requests, 18 and 16
  sound cues asked for (11 and 10 ids, none unknown), 103 and 87 spoken lines,
  a save written at every phase, no unknown camera, gesture, look or prop id.
- Reload in mid-crossing, then Continue: back on the same line, same seats.
- Nights 1 to 12 in Story mode with random choices: every night reached its
  end. The epilogue was opened with the debug jump and reached its end.

Not checked by any of this: real frame rate, real touch, and what the sound
actually sounds like. Those need devices and ears.
