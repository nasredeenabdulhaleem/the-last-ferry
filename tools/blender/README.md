# Model pipeline (Blender as a Python module)

Every 3D model in the game is built by a script in this folder. No `.blend`
files, no downloaded assets, fixed random seeds: running a script twice gives a
byte-identical `.glb`. The GLBs in `public/models/` are committed, so CI and
the game build never need Blender.

| Script | Output |
|---|---|
| `build_ferry.py` | `public/models/ferry.glb`, the ferry *Patience* |
| `build_passenger_base.py --who mama_risi` | `public/models/people/mama_risi.glb` |
| `render_previews.py` | PNG turnarounds of any GLB in `previews/` |
| `lib/meshkit.py` | mesh builder: boxes, planks, lathes, lofts, sweeps, vertex colour, baked AO |
| `lib/scene.py` | materials, anchors, pivots, armature, lettering, GLB export |

## Setup (macOS arm64, done once)

`bpy` 5.3.1 only has wheels for Python 3.13.

```sh
brew install python@3.13
/opt/homebrew/bin/python3.13 -m venv ~/.venvs/last-ferry-bpy
~/.venvs/last-ferry-bpy/bin/pip install -r tools/blender/requirements.txt
~/.venvs/last-ferry-bpy/bin/python -c "import bpy; print(bpy.app.version_string)"   # 5.3.1
```

The virtualenv lives outside the repo (the wheel is about 250 MB).

## Build

```sh
PY=~/.venvs/last-ferry-bpy/bin/python
$PY tools/blender/build_ferry.py                       # ~4 s  -> public/models/ferry.glb
$PY tools/blender/build_passenger_base.py              # ~20 s -> public/models/people/<id>.glb
$PY tools/blender/build_passenger_base.py --who nengi,girl
$PY tools/blender/build_items.py                       # ~10 s -> public/models/items/<item>.glb
$PY tools/blender/build_items.py --which watch,cap

$PY tools/blender/render_previews.py                   # ferry turnaround (20 views, a few minutes)
$PY tools/blender/render_previews.py --only detail_stern,low_stern
$PY tools/blender/render_cast.py --what people         # previews/people/*.png, cast_sheet, cast_silhouettes*
$PY tools/blender/render_cast.py --what group --seats risi,dauda,girl   # aboard Patience, day + night
$PY tools/blender/render_cast.py --what items          # previews/items/*.png, items_sheet
```

All previews are rendered from the exported GLBs, not from the build scripts'
memory. Builds are deterministic (fixed seeds).

Options: `--out path.glb`, `--compress draco|meshopt|none`, `--no-ao` (ferry).
`render_previews.py` takes `--only view1,view2`, and `--pose "head:12,40,0;arm_l:-35,0,0"`
to check a rig.

The scripts are also written to run inside a Blender install
(`blender -b -P tools/blender/build_ferry.py -- --out x.glb`); that route has
not been tested, only the `pip` one.

Validate a file (from any scratch folder, not the repo):

```sh
npx --yes @gltf-transform/cli@4 validate public/models/ferry.glb
npx --yes @gltf-transform/cli@4 inspect  public/models/ferry.glb
```

## Conventions

- 1 unit = 1 metre. Scripts work in Blender space (+X starboard, +Y bow, +Z up).
  The exported glTF is **+Y up, bow toward -Z, starboard +X**.
- Ferry origin: on the waterline, centre of the boat.
- An unrotated anchor or character **faces glTF +Z** (aft on the ferry), the way
  three.js objects face by default.
- Colour is per-vertex (`COLOR_0`), with ambient occlusion baked into it. There
  are no textures and no UVs (except the item decal planes, below).
- Materials (shared names across all models): `paint` (rough), `metal`,
  `lantern_glass` (emissive), `radio_dial` (emissive). One material on a mesh =
  one draw call, so add materials sparingly.
- **No saturated yellow on anything.** `#f2c230` is reserved for Nengi's boots
  (`NENGI_YELLOW` in `build_passenger_base.py`) and for the girl's, which are
  the same boots.

## Loading in three.js

The GLBs use `KHR_draco_mesh_compression` (written by Blender's exporter).

```ts
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

const draco = new DRACOLoader();
// copy node_modules/three/examples/jsm/libs/draco/gltf/* to public/draco/
draco.setDecoderPath(import.meta.env.BASE_URL + 'draco/');
const loader = new GLTFLoader().setDRACOLoader(draco);
```

Materials come in as `MeshStandardMaterial` with `vertexColors: true`. Find
nodes with `gltf.scene.getObjectByName('lantern')`.

Smaller decoder instead of Draco: build with `--compress none`, then run
`npx @gltf-transform/cli@4 meshopt in.glb out.glb` and use
`loader.setMeshoptDecoder(MeshoptDecoder)`. Sizes are about the same. Animated
parts are empties with the mesh as a child, so that step cannot move a pivot.
(Blender's own `--compress meshopt` works too but does not quantise, so the file
is twice the size.)

## ferry.glb nodes

Static mesh: `patience` (hull, decks, benches, wheelhouse, posts, ribs, tyres,
engine, gear).

Animated parts. Each is an empty at the pivot, with the mesh as child
`<name>_mesh`:

| Node | Pivot | Use |
|---|---|---|
| `lantern` | the hook | swing: `rotation.x` fore-aft, `rotation.z` side to side |
| `wheel` | hub | spin: `rotation.z` |
| `bell` | top ring | swing; clapper and pull cord are part of it |
| `radio` | base | small shake/tilt; dial is material `radio_dial` |
| `engine_prop` | shaft | spin: `rotation.z` (it is under water) |
| `canopy` | - | the tarp spread over the ribs |
| `canopy_furled` | - | the same tarp rolled along the port rail. **Show one or the other**; both export visible, `extras.default_hidden` marks this one |
| `wheelhouse_roof` | - | tin roof and its tyre, so the camera can look in from above |

Anchors (empties; `extras.note` says what each is):

| Node | Where | Faces |
|---|---|---|
| `seat_1` | port side bench, red cushion | starboard (inboard) |
| `seat_2` | starboard side bench, blue striped cushion | port (inboard) |
| `seat_3` | forward thwart with a back rest | aft, at the pilot |
| `pilot` | feet on the floor behind the wheel | the bow |
| `lantern_light` | inside the globe; **child of `lantern`**, so it swings | - |
| `bell_anchor`, `radio_anchor`, `engine_anchor` | sound sources | - |
| `wake_origin` | behind the prop, on the waterline | - |
| `bow` | stem at the waterline | the bow |
| `bow_top` | stem head | the bow |
| `board_point` | starboard gunwale, between wheelhouse and bench | inboard |

Seat anchors are on the seat surface; a seated character's origin is the same
point, so `seat.add(person)` is all that is needed.

If the lantern `PointLight` casts shadows, exclude `lantern_mesh` from casting
(the light sits inside the globe).

## People

`build_passenger_base.py` builds the cast, one file per story id
(`story/state.ink`): `public/models/people/<id>.glb`. Origin = the seat point
(the same point as a `seat_N` anchor), facing glTF +Z. The floor is
`extras.seat_h` (0.42 m) below the origin in every pose; `floor_point` marks it.

**Rig.** One armature per file, bones
`hips > legs > shins` (both thighs; the left shin and foot),
`legs > leg_r > shin_r` (the right leg, so the legs can step in turn),
`hips > prop`, `hips > torso > head`,
`torso > arm_l > fore_l > hand_l`, `torso > arm_r > fore_r > hand_r` (`fore_*` is the elbow).
Weights are rigid (one bone per vertex), except the ring of vertices at each
elbow, which is shared between `arm_*` and `fore_*` so a bent arm keeps its
thickness. Every joint has an identity rest rotation: `rotation.y` turns,
`rotation.x` nods or lifts, `rotation.z` tilts. `prop` carries the thing on the
lap (basket, bag, tin); scaling it to nothing puts the thing away. Cloth that
spans both legs (a wrapper, a skirt) stays on `legs` / `shins`. Anchors:
`eye_point`, `floor_point`. The armature's `extras.hands` gives, per hand, the
rest direction of the fingers and of the palm (glTF axes), and `extras.scale`
the body size; the engine uses them to place hands (src/world/people.ts).

**Poses.** The rest pose is each person's own way of sitting. Each file also
has glTF animation clips (two identical keys, so they are poses, not motion):

| Clip | What |
|---|---|
| `sit` | the rest pose (use it to blend back) |
| `stand` | on their feet: for the jetty, boarding, and Tari at the wheel. Put the origin 0.42 m above the floor (`pilot` anchor + 0.42 on Y) |
| `sit_tired` | `tari` only: slumped, for tomorrow's Tari |

The same poses are in the armature node's `extras.poses` as JSON
(`{bone: {rot: [x,y,z] degrees, loc: [x,y,z]}}`, glTF axes), if the engine would
rather apply them by hand. Small acting (breathing, a look away, gripping the
bag) is meant to be done in code on `torso`, `head`, `arm_*`, `hand_*`, `prop`.

**Variants.** Extra skinned meshes, children of the same armature, that the
engine shows or hides (`node.visible`). Each has `extras.variant = true` and
`extras.default_visible`; the armature's `extras.variants` lists them. They all
export visible, so **apply `default_visible` after loading**.

| File | Who | Sits | Carries | Variant nodes (default) |
|---|---|---|---|---|
| `tari` | the pilot, 34 | (stands at the wheel) | pencil behind the ear, neckerchief | `cap` (off) Captain Preye's cap; `var_soaked` (off). **tari2** = both on + `sit_tired` |
| `risi` | Mama Risi | square, planted | covered basket on her knees | - |
| `dauda` | ticket seller | leaning on a knee, head turned away | cash tin | `var_bandages` (off): night 9 hands |
| `girl` | the hooded child, night 1 | very straight, hands together | - (the boots) | - |
| `nengi` | Nengi, 9 | perched on her hands, legs swinging | tin whistle on a cord | `var_dinner` (on): the stacked dinner tin |
| `kunle` | the groom | hunched over his knees | the letter | `var_mud` (off) = **kunle2** |
| `ifeoma` | | hugging the bag, looking back at the shore | packed bag | - |
| `ese` | Nurse Ese | tired forward hunch | medical bag | `var_wet_sleeves` (off) |
| `boma` | gate operator | propped on one hand, boots wide | torch, gate keys; hard hat | - |
| `halima` | inspector | upright, knees together | document case; glasses | `var_coat` (off), `var_tired` (off). Tonight's Halima = coat on; **halima2** = coat off, tired on |
| `sunny` | radio host | lounging, arm along the rail | notebook; headphones round the neck | - |
| `wariso` | resort owner | takes up room, hands on knees | the watch | `shoe_l` (on), `var_soaked` (off). Tomorrow's Wariso = soaked on, `shoe_l` off |
| `blessing` | | leaning back, hands on her belly | - | `var_belly` (on), `var_newborn` (off). **blessing2** = belly off, newborn on |
| `ebi` | Papa Ebi | bent over the cooler | cooler; wide straw hat | - |
| `zainab` | Corper Zainab | ankles crossed | exercise books; khaki cap | - |
| `felix` | night guard | square, knees wide | flask; beret | - |
| `tonye` | 17 | slumped, one leg thrown out | paddle held like a staff | - |
| `captain_preye` | Tari's father | (use `stand`) | the cap, a long coat | - (a silhouette for the far fog; not a story id) |

`#f2c230` appears on exactly two models: the boots of `nengi` and `girl`. They
are the same boot (rolled rim, pull tab, thick sole, heel block), a size too
big on `girl`.

To add someone, add an `_add(name=..., ...)` entry to `PEOPLE`. Clothes,
headwear, carried things and variants are small functions registered in
`GARMENT`, `HEADWEAR`, `HAIR`, `PROPS`, `VARIANTS`.

## Ledger items

`build_items.py` makes one GLB per `item_*` in `story/state.ink`:
`public/models/items/<item>.glb`, each one mesh named after the item (materials
`paint` and `metal`), real size in metres, lying flat on y = 0 with the origin
at the centre of its footprint. Paper items read the right way up with glTF -Z
as "up the page". Both sides are modelled.

`banknote` (15 cm), `old_page` (27 cm), `burned_key` (9 cm), `letter` (16 cm),
`coins` (7 cm pile), `photos` (13 cm fan), `gate_log` (32 cm clipboard),
`old_ledger` (30 cm), `ticket` (9 cm), `report` (A4), `sunny_note` (15 cm),
`transmitter` (30 cm, the big one), `watch`, `recording` (a cassette),
`cap` (Captain Preye's), `wristband` (4.5 cm loop).

Handwriting is drawn as strokes that are not quite readable: the words come
from the game's text. Three items have child planes for writing that the story
needs to be exact. It has UVs (0..1, u along the writing), its own material
`decal` (double-sided, the paper's colour), `extras.decal = true`:

| Item | Node | What the engine draws on it |
|---|---|---|
| `banknote` | `year_decal` | the printer's line with the year: "Lagoon Press · Series C · Printed <year>", letters about 1 mm tall |
| `ticket` | `date_decal` | the rubber-stamped date on H. Sani's own ticket (the night after) |
| `ticket` | `date_decal_tonight` | the stamped date on the ticket torn that night (the two are pinned together) |
| `wristband` | `date_decal` | the date in Ese's hand (a flat plane across the curved band) |

What each says is decided in one place, `decalText` in `src/world/items.ts`.

The banknote is ONE invented design, used for the object in the ledger's viewer
and for the note the girl holds out: "KELEWE LAGOON BANK", "500", "FIVE
HUNDRED", serial "KL 4471908 C", a ferry and a lantern; on the back "Payable to
the bearer at any counter on the lagoon". It copies no real currency and names
no unit. Nothing on it is the reserved yellow (the foil is brass, the thread
grey).

## Writing a new model script

Copy the shape of `build_ferry.py`: make `Builder`s, add geometry, call
`bake_ao`, `to_object`, `sc.export_glb`. Things that bite:

- `import bpy` before `mathutils` (pip's `bpy` provides it).
- Back-face culling is on, so winding matters. Boxes and `orient=` wind
  themselves; `lathe`, `loft`, `path`, `tube`, `torus` are outward by
  construction; `grid` and `poly` take `flip=`. Check in a preview.
- Vertex colour is per face corner. Pass a function of world position for
  gradients, or a list with one colour per face for crisp patterns.
- Pattern detail needs geometry: stripes are as fine as the quads.
- Look at the previews after every change. They render the exported GLB, not
  the scene in memory.
