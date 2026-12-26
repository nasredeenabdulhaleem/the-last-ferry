# The Last Ferry

A 3D story game for the browser. You pilot the last ferry of the night across a
dark lagoon. Every night, one passenger comes from tomorrow.

**Play: https://nasredeenabdulhaleem.github.io/the-last-ferry/**

It runs on a computer and on a phone, from the link, with nothing to install.
There are twelve nights; a night takes about ten minutes (the last one nearer
thirteen). The game saves by itself after every scene.

> **Spoilers.** The whole plot, with every ending, is written down in
> `docs/story.md`, `docs/story-decisions.md`, the `story/` folder (the script
> itself and the writers' notes in `story/notes/`) and the pictures in
> `review/`. Play first if you want the story unspoiled. This page gives
> nothing away.

## Controls

The whole game can be played with the keyboard alone, with a mouse, or by touch.

| | Computer | Phone or tablet |
|---|---|---|
| Next line | **Enter**, or click the words | Tap the words |
| Take a reply, a seat, a person on the jetty | The number keys **1** to **9** (**0** is the tenth; on a crowded jetty **Q**, **E**, **R**, **T** are the eleventh to the fourteenth), or click it. **Up / Down** walk through them while the boat is tied up | Tap it |
| Ring the bell (cast off) | **Space** | The **Bell** button |
| Steer | **A / D** or **Left / Right** | Drag left or right on the lower half of the screen |
| A little more or less engine | **W / S** or **Up / Down** (under way) | The **Slow** button: tap it once to ease off, tap it again to pick the speed back up |
| Look around | Drag with the mouse; the view springs back | Drag on the upper half of the screen |
| The ledger (fares, clues, objects) | **Tab** | The **Ledger** button |
| What has been said | **L** | The **Log** button |
| Pause, settings | **Esc** | The **Pause** button |

In the ledger, an object can be picked up and turned: drag it, or use the
arrow keys, **+** and **-** to come closer, **F** to turn it over, **Enter**
to look closely, **0** to put it back as it was, **Esc** to go back.

The story sets the pace of the crossing, not the throttle: no line can be
missed by sailing quickly or slowly. You steer for how the boat rides, and
the passengers notice a rough ride. Nothing you do at the wheel ends the game.

Pinch or the browser's own zoom makes the whole page bigger.

## Comfort

Settings are on the start screen and under Pause.

| Setting | What it does |
|---|---|
| Text size | Small, medium or large |
| Lines of talk | *Wait for me*: each line stays until you tap or press Enter. *Move on by themselves*: lines pass at reading pace, and saying nothing is an answer |
| Captions for sounds | A line of text for every sound that matters |
| Describe the scene | Says in words what people do and what is seen, for playing without the picture |
| Story mode | The boat steers itself and the ride stays smooth. You listen, reply and decide |
| Less motion | A calmer camera, less rocking, still menus. Taken from your system setting on the first visit |
| Volume | Everything, voices, music, water and air, other sounds, each by itself. Voices all the way down turns the recorded voices off; every line is still shown as text |

## Continuing on another device

Saves live in the browser you play in. To carry one across, choose **Continue
on another device** on the start screen: it gives you a code to copy (or a
file to save). On the other device, open the same screen and paste the code.
Nothing is sent anywhere: there is no account and no server.

## Run it yourself

Needs Node 22.12 or newer (`.nvmrc` says 22).

```sh
npm ci
npm run dev        # dev server; the page reloads when a file changes
```

| Script | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serve the production build |
| `npm run check` | Everything CI runs: story build, type check, story check, tests, build (under a minute) |
| `npm run typecheck` | TypeScript, strict |
| `npm run test` | Unit tests (Vitest) |
| `npm run story:build` | Compile `story/*.ink` into `public/story/` (runs by itself before `dev` and `build`) |
| `npm run story:check` | Every night compiles, every tag is known, every save point replays |
| `npm run story:read` | The automatic reader: plays whole games as different kinds of player and reports dead ends, pace and endings. `-- --prove` proves every ending reachable |
| `npm run shots` | Screenshots of fixed moments of the world |
| `npm run shots:story` | Screenshots of story moments on the real game page |
| `npm run play` | Plays the real page headless and checks it |
| `npm run cast` | Rebuild `src/world/cast.ts` (who is in which night) from the ink files |

To try a build exactly as GitHub Pages serves it, under its sub-path:

```sh
BASE_PATH=/the-last-ferry/ npm run build && BASE_PATH=/the-last-ferry/ npm run preview
```

## Changing a line of dialogue

The script is [ink](https://www.inklestudios.com/ink/), one file per night in
`story/` (`night01.ink` to `night12.ink`). With `npm run dev` running, open
the night, change the words and save: the dev page compiles the script itself
and reloads, and the night plays with the new line. (A production build
compiles the script once, with `npm run story:build`, which `npm run build`
runs by itself.) `story/README.md` explains the tags at the ends of lines
(who speaks, the camera, sounds) and the rules a night must keep;
`npm run story:check` tells you if you broke one.

## Adding voice recordings

A line with no voice file is spoken as a soft, wordless murmur made in code.
To give a line a voice, put a sound file in `assets/audio/voices/` under the
name its README describes
([assets/audio/voices/README.md](assets/audio/voices/README.md)). No code
changes. Credit the voice in `CREDITS.md`.

## Screenshots

Graphics are judged from pictures, not from code. The tools drive the Chrome
already on your machine (set `CHROME_PATH` if it is somewhere unusual).

```sh
npm run shots                            # build, then PNGs into shots/ (not committed)
npm run shots -- --only 12-hero --sizes phone
npm run shots -- --url https://nasredeenabdulhaleem.github.io/the-last-ferry/
npm run shots:story -- --only s05,s06    # story moments, with the UI over the picture
npm run shots -- --port 4400 --dist /tmp/build-a    # two runs side by side
```

`npm run shots` visits every plain moment in `tools/shots/moments.json` at
1440x900 and at phone size (390x844), fails if the canvas is blank, the page
logs an error or a moment goes over the drawing budget, and writes
`stats.json` with draw calls and triangles per moment. A moment is
`{ "name", "scene", "t", "env"?, "camera"?, "note"? }`: a scene from
`src/world/scenes.ts`, a fixed world time in seconds, and optional changes.
Moments with a `story` list of steps (New game, run to a line, choose,
wait...; the vocabulary is at the top of `tools/shots/story.mjs`) are played
on the real page by `npm run shots:story`.

### Keeping a set (`review/`)

Full-size PNGs are heavy, and everybody who clones the repository pays for
them. So a set kept in the repository is always the **slim** form: JPEG
contact sheets of every picture plus a handful of key frames at full size,
under 3 MB for the set.

```sh
npm run shots -- --out review/phase4                    # slim by itself: any folder git would keep
npm run shots:story -- --out review/phase4
npm run shots -- --out review/phase4 --key 12-hero,06-fog-deep   # choose the full-size frames
npm run shots:slim -- review/some-old-set              # slim an existing folder of PNGs into its slim/
```

The full PNGs of such a run go to `shots/_full/<folder>/`, which is not
committed. `--full` puts PNGs in the folder after all; do not commit those.

### The link preview

`public/og.jpg` (the picture a shared link shows) and the icons are made from
the game by `npm run shots:og`. The preview shows the boat, the water
and the title, and must never show anything of the plot.

## Playing it headless

```sh
npm run play                      # night 1 twice, a reload test, every night, then the census
npm run play -- --only night1
npm run play -- --nights 3 --speed 30
npm run play -- --base /the-last-ferry/     # as GitHub Pages serves it
```

`tools/shots/play.mjs` plays night 1 from New game to the next night's title
card twice (talkative, and silent in Story mode) and checks that sound cues
were asked for, that a save follows every phase, and that a reload in
mid-crossing continues at the same line. Then it plays on through the later
nights with random choices. Last, the census: every camera shot, gesture,
look, prop and sound id written in the script is fed to the real page on its
own night, and the ids the picture or the sound has no answer to are counted
and listed per night. It writes `play-report.json`.

It exits with an error if a night-1 check fails or if the page logged an
error or a failed request anywhere in the run; `--strict` also fails on any
id with no answer.

It cannot hear or feel anything: real sound, real frame rate and real touch
are tested on devices.

## Debugging

Add these to the address:

- `?debug=1` shows frame rate, draw calls and triangles, and panels: the
  world (weather, water level, fog...), the story (jump to any night and
  scene, see and change its values) and the sound (audition every cue)
- `?speed=4` runs the story and the boat four times faster
- `?mem=1` keeps saves in memory only (a clean start on every load)
- `?world=1` is the world alone, free to sail, without the story
- `?touch=1` shows the touch controls on a computer
- `?scene=<name>` starts the world in a named scene; `?shot=<name>&t=<seconds>`
  does the same with time frozen
- `?q=low|medium|high` forces a quality tier

`window.__ferry` is a small API on the world for tools (`src/hook.ts`).
`window.__ferry.game`, which drives the story (new game, run to a line, jump
to a night), exists only with `?debug=1` or `?hook=1` and in browsers driven
by a tool; a player's page does not have it. The debug panels are separate
files that load only with `?debug=1`.

## Layout

```
index.html       the page; the link-preview tags are in its head
src/main.ts      entry: the loop, the start of the game, the tools' hook
src/engine/      renderer, main loop, resize, quality tiers, input, clean-up
src/world/       env.ts (the one shared set of light, fog, weather and water
                 values), water, sky, fog, town, boat, the crossing;
                 people.ts and stage.ts (who stands and sits where, gestures),
                 items.ts (ledger objects), drive.ts (the story-paced boat)
src/game/        the rules: game.ts plays the ink line by line through the
                 ports in ports.ts; worldAdapter.ts is the real picture
src/story/       ink runtime, tags, the build step
src/ui/          dialogue, choices, ledger, object viewer, menus
src/audio/       sound and music
src/save/        saving, and the code for another device
src/debug/       the ?debug=1 overlay; other code registers panels
story/           the script: one ink file per night (spoilers)
public/          static files, copied as they are: models, the Draco decoder,
                 the preview picture and icons (public/story/ is built)
assets/          sound files and voice recordings (see CREDITS.md)
tools/shots/     screenshot, play-through, preview-picture and slim-set tools
tools/reader/    the automatic reader
tools/blender/   the scripts that build the models
review/          kept screenshots, one folder per phase (spoilers)
docs/            the story plan and its decisions (spoilers)
```

## Publishing

Every push to `main` runs the checks and publishes to GitHub Pages
(`.github/workflows/deploy.yml`). Other branches and pull requests run the
checks only (`check.yml`, which can also be started by hand from the Actions
tab); beside them a second job reads the whole story 200 times and proves
every ending reachable.

## Credits and licence

Third-party items and their licences are listed in `CREDITS.md`: the
libraries, where the sound comes from, and how the models are built (by this
project's own Blender scripts).

No licence has been chosen for this project yet.
