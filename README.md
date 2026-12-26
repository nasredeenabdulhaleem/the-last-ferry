# The Last Ferry

A 3D story game for the browser. You pilot the last ferry of the night across a
dark lagoon. Every night, one passenger comes from tomorrow.

Play: https://nasredeenabdulhaleem.github.io/the-last-ferry/

Works on a computer and a phone, from a link, with nothing to install.

> `docs/story.md` contains the whole plot, including every ending. Do not read
> it if you want to play the game unspoiled.

## Status

Phase 1 of 7: the pipeline. A stand-in boat on simple water, published
automatically, with a screenshot tool. The real ferry, water and fog come next.

## Controls

- Keyboard: **A / D** or arrow keys to steer, **W / S** for speed
- Touch: drag left or right to steer, up or down for speed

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
| `npm run story:check` | Story checks (placeholder until the story is written) |
| `npm run shots` | Screenshots of fixed moments, see below |
| `npm run check` | Type check, story check, tests and build: what CI runs |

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

## Debugging

- `?debug=1` shows frame rate, draw calls, triangles and live controls for the
  env (weather, water level, fog...)
- `?scene=<name>` starts in a named scene; `?shot=<name>&t=<seconds>` does the
  same with time frozen
- `?q=low|medium|high` forces a quality tier
- `window.__ferry` is a small API for tools; see `src/hook.ts`

## Layout

```
src/main.ts      entry
src/engine/      renderer, main loop, resize, quality tiers, input, clean-up
src/world/       env.ts (the one shared set of light, fog, weather and water
                 values), waves, water, sky, fog, boat, scenes
src/game/        game rules (later)
src/story/       story runtime (later)
src/ui/          dialogue, ledger, menus (later)
src/audio/       sound (later)
src/save/        saving (later)
src/debug/       the ?debug=1 overlay; other code registers panels
story/           ink files (later)
public/          static files, copied as they are
assets/          source assets that are not served directly
tools/shots/     the screenshot tool and its list of moments
review/          kept screenshots, one folder per phase
docs/story.md    the story plan (spoilers)
```

## Publishing

Every push to `main` runs the checks and publishes to GitHub Pages
(`.github/workflows/deploy.yml`). Other branches and pull requests run the
checks only (`check.yml`).

Third-party items and their licences are listed in `CREDITS.md`.
