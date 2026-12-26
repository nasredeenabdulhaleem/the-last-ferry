# Phase 2b — look loop notes

Shots: `npm run shots -- --moments review/phase2b/moments.json --out review/phase2b`
(41 moments x desktop 1440x900 + phone 780x1688; `42-`/`43-` are desktop-only proof pairs added after the last full run).
Worst case in this set: desktop 26 draw calls / 121,519 triangles (tier high); phone 24 draw calls / 93,229 triangles (tier medium).

## Round 1 — air, sky, wake trail, water rewrite
Weakest: (1) wake was a hard-edged textured strip; (2) fog bank read as a flat shelf on the horizon in every clear shot; (3) blotchy value-noise water at mid distance.
Did: wake drawn as a trail texture (foam / churn / height) sampled by the water; shared `AIR_GLSL` (bank with depth, moonlit rim, sky closing); gradient noise replacing value noise.

## Round 2 — foam, fog stages, calm, rain
Weakest: (1) foam looked like outlined amoebas; (2) 05 fog-enter identical to 06 fog-deep; (3) heat lightning lit the whole frame with vertical stripes.
Did: veins only brighten patches; `airDeep()` staging (pale wall at the edge, warm sphere inside); lightning kept to a tight lobe in the cloud; rain rings in metres; calm mirror with stars and moon.

## Round 3 — towns and town states
Weakest: (1) towns were rows of boxes; a light going out left no hole; (2) no states beyond lit/dark; (3) step levels unreadable.
Did: verandas, balconies, stepped resort wings, clinic tower with cross window, mast with three steady reds under the blink, wedding hall, pool, gate with nine numbered shutters, walkway and one gate lamp; state extras (`id:state`); step numerals 1–8.

## Round 4 — reflections and lamps
Weakest: (1) 08: white blocky patches from wide lit fronts reflecting; (2) 01/02/09: jetty lamp a white star disc; (3) radio mast off-frame, gathered boats off-frame, smoke as vertical bars.
Did: wide reflections thin out near the viewer; lamp sprites smaller and dimmer close to; smaller moon; station moved to x=106; boats clustered by the jetty; soft smoke; brighter bank body, gate pier washes.

## Round 5 — phone portrait
Weakest: (1) phone: prop wash a white slab filling the bottom of the frame; (2) lamp streaks huge under the camera on phone; (3) grey blotches in moon glitter (08).
Did: wash decays faster and is thinner; streaks fade to loose dashes in the near field and many lamps compress harder; glitter narrower and broken by fine ripples only.

## Round 6 — states at full size
Weakest: (1) 30: boat lamps' reflections were white blobs at the waterline; (2) 40: ember hidden, ruin invisible; (3) 21: scratchy far-water lines and a neon-teal streak.
Did: boat lamp reflect 0.45, power 1.3; ember raised with a soft glow; fine ripples fade with distance, reflections lose a fifth of their colour and dim in heavy chop.

## Round 7 — proof pairs
Added `42-town-far-no-mast` and `43-town-far-no-clinic` (pairs with `38-town-far`), because the mast is outside the look-back frame used by 26.

## Still weak
1. The bank from outside (04, 12) is a soft moonlit wall with depth but still meets the water on a fairly straight line; wisps barely show in stills.
2. Close jetty lamps (09, 23, 34) are smaller but still star-shaped flares; resort candle (32) and lobby flood (34) do not read from the water at these cameras.
3. Phone portrait: the wake still takes most of the lower third; heat lightning (19) is a mottled patch high in the sky rather than a glow inside a low distant cloud.
