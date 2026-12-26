# Phase 2 look loop

Pictures in this folder are the last full run of `npm run shots -- --out review/phase2`
(25 moments, desktop 1440x900 on the `high` tier and phone 390x844@2 on the `medium` tier).
`sheet.desktop.png` and `sheet.phone.png` show them all at once; `stats.json` has the
draw calls and triangles of every picture.

Each round was a full run of all 25 moments at both sizes, looked at as contact sheets and,
where something was wrong, as single pictures. Headless Chrome cannot show frame rate, so
nothing here says anything about speed.

Before round 1 the picture was a flat dark teal. Cause: the ferry model marks its moving
parts with `extras.pivot: true`, and three's GLTFLoader reads any `pivot` extra as a pivot
point from its own exporter, which turned those nodes' positions into NaN; the lantern's
position feeds every shader. Fixed in `src/world/boat.ts` by restoring the file's positions.

## Round 1

Three weakest:

1. The lantern lit a huge saturated green pool of water, and the foam round the hull was a
   white blob.
2. Lamps were suns: the jetty lamp filled a quarter of the frame and the resort's
   reflections turned the whole lagoon white.
3. The fog bank and horizon haze were a hard flat bar; deep fog was flat grey with no glow
   round the lantern.

Done: lantern pool made small, warm and quick to fall off; hull foam thinner and dimmer;
lamp glows scaled to 40% size and 60% power with a fainter halo; streak gain cut and wide
clusters made to share their light over their width; haze band taller and softer, low
cloud takes the haze colour; bank top made billowy and thinning instead of cut; bank
darker from inside; more lantern scatter in thick air; less colour drain.

## Round 2

Three weakest:

1. No wake at all behind the ferry.
2. The seated test passenger was missing, and from the high "talk" camera the seats were
   hidden anyway.
3. Resort windows were still solid white blocks; inside the bank the sky stayed open
   above, so nothing closed in.

Done: wake is laid again whenever the clock jumps (the shot tool freezes time); passenger
path corrected (the people files were renamed, `risi.glb`); window glow and window lamps
cut by about 40%; deep in the bank the sky closes too; scatter and inside-bank colour
retuned.

## Round 3

Three weakest:

1. The wake was still invisible (wrong-facing triangles), and once visible it was grey
   slabs: a `pow()` of a negative number, plus a ribbon wide enough to fold over itself in
   a turn.
2. The passenger sat with her back to the talk camera, half hidden by the furled canopy.
3. The turn moment circled so tightly the wake could not read as a curve.

Done: ribbon drawn double sided, the `pow()` replaced, spread and lifetime reduced, foam
broken up by noise; talk camera moved to the pilot's own eyes at the wheel (seat 3 faces
it, seats 1 and 2 are in profile, the lantern hangs ahead, nothing can hide a passenger);
gentler rudder in the turn moment.

## Round 4

Three weakest:

1. The wake read as a grey road: a faint "slick" term covered the whole ribbon, and the
   ribbon showed inside the open hull.
2. On a phone the talk camera was pushed back into the wheelhouse roof.
3. Deep fog had a pale band on the horizon and a brown cast.

Done: slick removed, alpha tails cut off, nothing drawn under the hull, foam never darker
than the water around it; cameras can be marked `inside` (no pull-back on tall screens,
rides with the hull); mist sheets inside the bank limited to the near ones and given the
inside-bank colour.

## Round 5

Three weakest:

1. Fog was muddy: the colour drain also drained the lantern, so its glow was white.
2. The weather moments did not show their weather: no flash in "heat lightning", storm
   rain was fat orange lines.
3. The hazards moment showed its sandbank from too far away to see.

Done: the finishing pass keeps some colour in the brightest things, so the flame stays
gold while the rest goes grey; the lightning moment is pinned mid-flash; rain streaks
shorter, further from the lens and less lantern-coloured; hazards moment moved up to the
sandbank.

## Round 6

Three weakest (and what is left):

1. The wake from the usual chase view is thin arms and a blotchy wash band. It follows the
   real path and bends, but it is not yet beautiful. Left as is.
2. The fog bank from outside is a pale band with dark cloud above it rather than a wall
   with depth. Left as is.
3. Jetty steps: the water does rise against them (compare `23-steps-1` and `24-steps-3`:
   one fewer step shows) but the painted numbers cannot be read from the steps camera.

Done after this round: lantern keeps more of its gold in fog. The set in this folder was
shot after that change.
