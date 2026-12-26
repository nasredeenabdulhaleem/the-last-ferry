# Credits

Everything in this repository was written for this project unless it is listed
here. Third-party items and their licences:

## Shipped with the game

| Item | Version | Licence | Use |
|---|---|---|---|
| [three.js](https://threejs.org/) | 0.188.0 | MIT | 3D rendering (WebGL 2) |
| [inkjs](https://github.com/y-lohse/inkjs) | 2.4.1 | MIT | Story runtime (the ink compiler is used at build time only) |
| [Draco](https://github.com/google/draco) decoder, as shipped with three.js 0.188.0 | as in three 0.188.0 | Apache-2.0 (Google) | Unpacks the compressed models; the three files in `public/draco/` |

## Used to build and test (not shipped)

| Item | Version | Licence | Use |
|---|---|---|---|
| [Vite](https://vite.dev/) | 8.4.6 | MIT | Dev server and build |
| [TypeScript](https://www.typescriptlang.org/) | 7.1.2 | Apache-2.0 | Type checking |
| [Vitest](https://vitest.dev/) | 5.1.2 | MIT | Unit tests |
| [puppeteer-core](https://pptr.dev/) | 26.3.0 | Apache-2.0 | Drives Chrome for the screenshot and play-through tools |
| [Blender](https://www.blender.org/) (`bpy`) | 5.3.1 | GPL-2.0-or-later (the tool, not its output) | Builds the models |
| [@types/three](https://github.com/three-types/three-ts-types) | 0.188.0 | MIT | Type definitions |

## Fonts

None. The game uses the fonts already on the player's device.

## Art and models

The boat, the people and the ledger objects in `public/models/` are original.
They are built by this project's own scripts (`tools/blender/`) with Blender's
Python module `bpy`. Blender is a GPL tool; what it outputs is not covered by
its licence, and no third-party models, textures or scans were used.

## Sound and music

All sound and music in The Last Ferry is original and generated in code at runtime with the Web Audio API (src/audio/). No samples, recordings or third-party audio are included. Any voice recordings later added under assets/audio/voices/ must be credited here.

Anything else added later must be listed here with its author, source and
licence before it is committed.

## Reference only

The look of other browser games was studied for technique (light, fog, water).
No code, shaders, models or layout were copied from them.
