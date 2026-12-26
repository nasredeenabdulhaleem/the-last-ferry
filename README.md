# The Last Ferry

A 3D story game for the browser. You pilot the last ferry of the night across a
dark lagoon. Every night, one passenger comes from tomorrow.

Play: https://nasredeenabdulhaleem.github.io/the-last-ferry/

Works on a computer and a phone, from a link, with nothing to install.

> `docs/story.md` contains the whole plot, including every ending. Do not read
> it if you want to play the game unspoiled.

## Status

Phase 3 of 7: the game is wired together. The real page opens on a start
screen over the live town, and every night of the story plays in the 3D
world: the jetty, boarding, the crossing, the fog, the far shore, dawn, with
sound, the ledger and saves. Night 1 is the one that has been looked at shot
by shot (`review/phase3/`); later nights play, with stand-in camera shots and
gestures where their own have not been made yet (`npm run play` lists them).

## Controls

The game saves by itself. A night takes about twelve minutes.

| | Keyboard and mouse | Phone or tablet |
|---|---|---|
| Next line | **Enter**, or click the arrow | Tap the arrow |
| Choose a reply | **1** to **4**, or click it | Tap it |
| Look at somebody on the jetty | Click their label | Tap their label |
| Ring the bell (cast off) | **Space** | The bell button |
| Steer | **A / D** or the arrow keys | Drag left or right |
| A little faster or slower | **W / S** | Drag up or down; hold **Slow** |
| The ledger (fares, clues, objects) | **Tab** | The Ledger button |
| What has been said | **L** | The Log button |
| Pause, settings | **Esc** | The Pause button |

The story sets the pace of the crossing, not the throttle: you steer for how
the boat rides. Passengers notice a rough ride. Nothing you do at the wheel
ends the game.

Settings (from the start screen or Pause): text size, captions for sounds,
volumes, lines that wait for a tap or move on by themselves, **Story mode**
(the boat steers itself) and **Reduced motion** (a calmer camera and less
rocking; taken from your system setting on the first visit).

## Run it

Needs Node 22.12 or newer (`.nvmrc` says 22).

```sh
npm ci
npm run dev        # dev server with hot reload
```

| Script | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serve the production build |
| `npm run typecheck` | TypeScript, strict |
| `npm run test` | Unit tests (Vitest) |
| `npm run story:build` | Compile `story/*.ink` into `public/story/` (runs by itself before `dev` and `build`) |
| `npm run story:check` | Story checks: every night compiles, every tag is known, every save point replays |
| `npm run story:read` | The automatic reader: plays the story for endings and dead ends |
| `npm run shots` | Screenshots of fixed moments of the world, see below |
| `npm run shots:story` | Screenshots of story moments on the real game page |
| `npm run play` | Plays the real page headless and checks it, see below |
| `npm run cast` | Rebuild `src/world/cast.ts` (who is in which night) from the ink files |
| `npm run check` | Story build, type check, story check, tests and build: what CI runs |

## Screenshots

Graphics are judged from pictures, not from code.

```sh
npm run shots                          # build, then save into shots/ (not committed)
npm run shots -- --out review/phase1   # keep a set
npm run shots -- --url https://nasredeenabdulhaleem.github.io/the-last-ferry/
npm run shots -- --only 03-mist --sizes phone
```

The tool drives the Chrome already on your machine (set `CHROME_PATH` if it is
somewhere unusual). It visits every moment in `tools/shots/moments.json` at
1440x900 and at phone size (390x844), fails if the canvas is blank or the page
logs an error, and writes `stats.json` with draw calls and triangles per
moment. Headless Chrome cannot measure real frame rate; test speed on devices.

A moment is `{ "name", "scene", "t", "env"?, "note"? }`: a scene from
`src/world/scenes.ts`, a fixed world time in seconds, and optional changes to
the env.

Story moments are the entries of `moments.json` with a `story` list of steps
(New game, run to a line, choose, wait...; the vocabulary is at the top of
`tools/shots/story.mjs`). `npm run shots:story` plays each one on the real
page with the UI over the 3D picture and checks draw calls and triangles
against the budgets.

## Playing it headless

```sh
npm run play                      # night 1 twice, a reload test, then every night in Story mode
npm run play -- --only night1
npm run play -- --nights 3 --speed 30
```

`tools/shots/play.mjs` plays night 1 from New game to the next night's title
card twice (talkative, and silent in Story mode), checks for console errors
and failed requests, that sound cues were asked for and none was unknown, that
a save follows every phase, and that a reload in mid-crossing continues at the
same line. Then it plays on through the later nights with random choices and
lists, per night, every camera shot, gesture, prop or sound id the story asks
for that has no answer yet. It writes `play-report.json`.

It cannot hear or feel anything: real sound, real frame rate and real touch
are tested on devices.

## Debugging

- `?debug=1` shows frame rate, draw calls, triangles and panels: the env
  (weather, water level, fog...), the story (jump to any night and scene, see
  and change its values) and the sound (audition every cue)
- `?speed=4` runs the story and the boat four times faster
- `?mem=1` keeps saves in memory only (a clean start on every load)
- `?world=1` is the world alone, free to sail, without the story
- `?touch=1` shows the touch controls on a computer
- `?scene=<name>` starts the world in a named scene; `?shot=<name>&t=<seconds>`
  does the same with time frozen
- `?q=low|medium|high` forces a quality tier
- `window.__ferry` is a small API for tools, and `window.__ferry.game` drives
  the story; see `src/hook.ts`

## Layout

```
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
src/audio/       sound and music, all made in code
src/save/        saving
src/debug/       the ?debug=1 overlay; other code registers panels
story/           the ink files, one per night
public/          static files, copied as they are (models, compiled story,
                 the Draco decoder)
assets/          source assets that are not served directly
tools/shots/     screenshot and play-through tools
tools/blender/   the scripts that build the models
review/          kept screenshots, one folder per phase
docs/story.md    the story plan (spoilers)
```

## Publishing

Every push to `main` runs the checks and publishes to GitHub Pages
(`.github/workflows/deploy.yml`). Other branches and pull requests run the
checks only (`check.yml`).

Third-party items and their licences are listed in `CREDITS.md`.
