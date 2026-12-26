# Credits

Everything in this repository was written for this project unless it is listed
here. Third-party items and their licences:

## Shipped with the game

| Item | Version | Licence | Use |
|---|---|---|---|
| [three.js](https://threejs.org/) | 0.188.0 | MIT | 3D rendering (WebGL 2), with its glTF and Draco loaders |
| [inkjs](https://github.com/y-lohse/inkjs) | 2.4.1 | MIT | Story runtime, a port of [ink](https://github.com/inkle/ink) by inkle (MIT). The ink compiler is used at build time only |
| [Draco](https://github.com/google/draco) decoder, as shipped with three.js 0.188.0 | as in three 0.188.0 | Apache-2.0 (Google) | Unpacks the compressed models. The three files in `public/draco/`: browsers fetch `draco_wasm_wrapper.js` and `draco_decoder.wasm`; `draco_decoder.js` is the fallback for a browser without WebAssembly and is otherwise never downloaded |

Nothing else from a third party is shipped except the generated sound files described under "Sound and music": no fonts, no stock images, no analytics.

## Used to build and test (not shipped)

| Item | Version | Licence | Use |
|---|---|---|---|
| [Vite](https://vite.dev/) | 8.4.6 | MIT | Dev server and build |
| [TypeScript](https://www.typescriptlang.org/) | 7.1.2 | Apache-2.0 | Type checking |
| [Vitest](https://vitest.dev/) | 5.1.2 | MIT | Unit tests |
| [@types/three](https://github.com/three-types/three-ts-types) | 0.188.0 | MIT | Type definitions |
| [puppeteer-core](https://pptr.dev/) | 26.3.0 | Apache-2.0 | Drives Chrome for the screenshot, play-through and preview-picture tools |
| [Blender](https://www.blender.org/) as a Python module ([`bpy`](https://pypi.org/project/bpy/)) | 5.3.1 | GPL-3.0 (the tool, not its output) | Builds the models |
| [NumPy](https://numpy.org/) | 2.5.5 | BSD-3-Clause (with parts under 0BSD, MIT, Zlib and CC0-1.0) | Needed by `bpy` |
| [Cython](https://cython.org/) | 3.3.2 | Apache-2.0 | Needed by `bpy` |
| [Requests](https://requests.readthedocs.io/) | 2.34.2 | Apache-2.0 | Needed by `bpy` |
| [python-zstandard](https://github.com/indygreg/python-zstandard) | 0.26.0 | BSD-3-Clause | Needed by `bpy` |
| Google Chrome | the one installed | proprietary (not redistributed) | The browser the tools drive |
| GitHub Actions: `actions/checkout`, `setup-node`, `configure-pages`, `upload-pages-artifact`, `deploy-pages` | pinned in `.github/workflows/` | MIT | Checks and publishing |

The packages those tools install with them (`package-lock.json` lists every
one, 118 entries with the per-platform builds) carry these licences: MIT,
Apache-2.0, ISC, BSD-3-Clause and, for the CSS minifier `lightningcss` inside
Vite, MPL-2.0. None of them is part of the game that is served.

## Fonts

None. The game uses the fonts already on the player's device. The title on
the link-preview picture (`public/og.jpg`) was set in a serif font of the
machine that made it and is part of the picture only.

## Art and models

The boat, the people and the ledger objects in `public/models/` are original.
They are built by this project's own scripts (`tools/blender/`) with Blender's
Python module `bpy`. Blender is a GPL tool; what it outputs is not covered by
its licence, and no third-party models, textures or scans were used.

The link-preview picture and the icons (`public/og.jpg`, `public/favicon.svg`,
`public/apple-touch-icon.png`, `public/icon-*.png`) are a frame of the game
and an original drawing, made by `tools/shots/og.mjs`.

## Sound and music

The game's sound engine makes its sound and music in code, at runtime, with
the Web Audio API (`src/audio/`). Nothing in it is sampled from anybody else's
work.

A sound file under `assets/audio/sfx/` or a voice file under
`assets/audio/voices/`, when there is one, is played in place of the
made-in-code sound for that cue or line. The files in the repository are
listed one by one, with the prompt or text, the model and the date, in
[`assets/audio/GENERATED.md`](assets/audio/GENERATED.md): they were generated
with [ElevenLabs](https://elevenlabs.io) (text to sound effects, text to
speech) under the owner's own account by `tools/audio/generate.mjs`, then
trimmed and levelled with [FFmpeg](https://ffmpeg.org/) (LGPL/GPL; a tool, not
shipped). The licence of ElevenLabs output is that of the plan the account
was on when a file was made; **the owner must confirm that plan's terms
(commercial use, attribution) before release.** Every spoken line has a
generated voice: each character is read by one shared ElevenLabs Voice Library
voice (a synthetic voice its owner shared with the library; the casting table,
with the voice names and ids, is in `GENERATED.md`), and the Voice Library's
own terms apply to them as well. Nobody was cloned for this game. No
recordings of real people and no third-party sample libraries are included. Any recording of a real
voice added later must be credited here.

Anything else added later must be listed here with its author, source and
licence before it is committed.

## Reference only

The look of other browser games was studied for technique (light, fog, water).
No code, shaders, models or layout were copied from them.
