"""The cast: stylised seated people -> public/models/people/<id>.glb

    python tools/blender/build_passenger_base.py --who all
    python tools/blender/build_passenger_base.py --who risi,dauda

File names are the story's people ids (story/state.ink section 3).

One skinned mesh per person (one draw call) plus optional variant meshes
(named child nodes the engine shows or hides; each is one more draw call
while visible).  Rigid weights.  Bones:

    hips > legs > shins                  (legs = both thighs; shins = the left shin and foot)
                > leg_r > shin_r         (the right thigh and shin, so the legs can step in turn)
         > prop
         > torso > head
                 > arm_l > fore_l > hand_l   (fore_* = the elbow)
                 > arm_r > fore_r > hand_r

Every joint has an identity rest rotation in glTF: rotation.y turns,
rotation.x nods / lowers, rotation.z tilts.

Pose approach: the REST pose is that person's own way of sitting (it is
modelled in, not animated).  Each file also carries two held-pose glTF
animations, `sit` (= rest) and `stand` (legs straightened, hips raised, feet
on the floor), and the same data in `extras.poses` on the root node.

Space: origin = the point of the seat the person sits on; they face Blender
-Y = glTF +Z.  The floor is `seat_h` (0.42 m) below the origin in both
poses (anchor `floor_point`).  The person's left is +X.
"""
from __future__ import annotations

import json
import math
import os
import random
import sys
from dataclasses import dataclass, field

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402,F401
from mathutils import Matrix, Vector  # noqa: E402

from lib import scene as sc  # noqa: E402
from lib.meshkit import (Builder, R, S, Stack, T, align_z, bake_ao, lerp, mix,  # noqa: E402
                         ring, ring_frame, scale, srgb, vary, vnoise)

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))

# Reserved: Nengi's boots.  Nothing else in the game uses this colour.
NENGI_YELLOW = srgb("#f2c230")

INK = srgb("#17110f")
WHITE = srgb("#ece8dc")
BRASS = srgb("#b58d42")
IRON = srgb("#2a2e31")
# The wrist watch ("one steel watch"): grey, so that lit warm it never comes near the boots' yellow.
WATCH_STEEL = srgb("#7f868b")
PAPER = srgb("#e9e2cc")
HIP_Z = 0.085       # height of the hip joint above the seat
LT = 0.43           # thigh length


@dataclass
class Person:
    name: str
    seed: int = 1
    scale: float = 1.0            # whole-body scale (children ~0.72)
    seat_h: float = 0.42          # seat height above the floor (ferry benches)
    shin: float = 0.42            # seat to sole (unscaled); short = feet dangle
    shoulder_w: float = 0.40
    hip_w: float = 0.38
    torso_h: float = 0.50
    belly: float = 0.02
    bust: float = 0.0
    bulk: float = 0.0             # extra cloth thickness (coats)
    neck: float = 0.075
    head_r: float = 0.116
    # --- the way they sit (baked into the rest pose) ---
    slouch: float = 0.03          # shoulders forward (m)
    lean: float = 0.0             # torso pitch, degrees, + = forward
    lean_side: float = 0.0        # torso roll, degrees, + = toward their left
    head_yaw: float = 0.0         # + = toward their left
    head_pitch: float = 0.0       # + = looking down
    head_roll: float = 0.0
    knee_spread: float = 0.02
    shin_l: float = 0.0           # degrees, + = foot tucked back, - = stretched out
    shin_r: float = 0.0
    feet_in: float = 0.0          # feet toward the centre line (m); > 0.1 crosses the ankles
    arm_l: object = "lap"         # lap | knee | seat | chest | cross | belly | chin | rail | prop | (x, y, z)
    arm_r: object = "lap"
    stand_arms: float = 25.0      # degrees the arms drop in the `stand` pose
    # --- looks ---
    skin: tuple = srgb("#5b3b29")
    hair: str = "short"           # short | bald | puffs | bun | afro | braids | locs | flat
    hair_col: tuple = srgb("#15110f")
    top: str = "shirt"            # shirt | tee | buba | suit | uniform | vest | coat | gown | singlet
    top_col: tuple = srgb("#b5553f")
    top_col2: tuple = srgb("#e6d9b4")
    sleeve: str = "short"         # wide | short | long | none
    bottom: str = "trousers"      # trousers | shorts | wrapper | skirt
    bottom_col: tuple = srgb("#2c3c78")
    bottom_col2: tuple = srgb("#d9c79a")
    pattern: str = "plain"        # plain | check | stripe
    footwear: str = "sandals"     # sandals | shoes | boots | bare
    shoe_col: tuple = srgb("#3a2a22")
    shoe_size: float = 1.0
    headwear: str = "none"
    hat_col: tuple = srgb("#7d2c4a")
    hat_col2: tuple = srgb("#c98a5a")
    glasses: bool = False
    beard: tuple = None           # colour, or None
    moustache: tuple = None
    brow_tilt: float = 0.0        # + = worried, - = stern
    age: float = 0.0
    face_shade: float = 1.0       # < 1 puts the face in shadow (hoods)
    eyes: str = "open"            # open | closed | tired
    extras: tuple = ()            # headphones | whistle | neckerchief | lanyard | watch | pencil
    prop: str = "none"
    prop_col: tuple = srgb("#e8e6dc")
    prop_col2: tuple = srgb("#2f4f8a")
    variants: tuple = ()          # (node_name, builder_name, visible_by_default)
    notes: str = ""


class Ctx:
    """Everything the part builders share while one person is being made."""

    def __init__(self, P: Person):
        self.P = P
        self.b = Builder(P.seed)
        self.vars = {}
        self.rng = random.Random(P.seed * 7 + 3)

    def vb(self, name) -> Builder:
        if name not in self.vars:
            self.vars[name] = Builder(self.P.seed + len(self.vars) + 1)
            self.vars[name]._stack = [self.b._stack[-1].copy()]
        return self.vars[name]


# ----------------------------------------------------------------------------
# torso and clothes
# ----------------------------------------------------------------------------

def torso(c: Ctx, b: Builder = None):
    P = c.P
    b = b or c.b
    th, sw, hw, k = P.torso_h, P.shoulder_w / 2 + P.bulk, P.hip_w / 2 + P.bulk, P.bulk
    spec = [
        (0.0, hw + 0.005, 0.145 + k, 0.0, 0.03),
        (0.22 * th, hw * 0.97, 0.14 + P.belly + k, 0.0, 0.02 - P.belly * 0.6),
        (0.45 * th, lerp(hw, sw, 0.6) * 0.97, 0.13 + P.belly * 0.5 + P.bust * 0.5 + k, 0.0, 0.01 - P.bust * 0.5),
        (0.72 * th, sw, 0.118 + P.bust + k, 0.0, -P.bust * 0.6),
        (0.92 * th, sw * 0.93, 0.098 + k, 0.0, 0.0),
        (1.00 * th, sw * 0.60, 0.08 + k * 0.5, 0.0, 0.0),
        (th + 0.025, 0.058, 0.058, 0.0, 0.0),
        (th + P.neck, 0.048, 0.05, 0.0, -0.004),
    ]
    spec = [(z, rx, ry, cx, cy - P.slouch * (min(z, th) / th) ** 1.5) for z, rx, ry, cx, cy in spec]
    c.tor = tor = Stack(spec, 2.5)
    c.Mt = T(0, 0.02, 0.05) @ R("X", P.lean) @ R("Y", P.lean_side) @ T(0, -0.02, -0.05)
    c.neck = Vector((0, -P.slouch, th + P.neck - 0.025))
    dress = P.top in ("uniform", "gown")
    waist = 0.2 * th

    def col(q):
        if q.z > th + 0.03:
            return scale(P.skin, 0.9)
        if P.bottom == "wrapper" and not dress and P.top != "singlet" and q.z < waist:
            return P.bottom_col
        if P.top == "singlet" and q.z > 0.86 * th and abs(q.x) > sw * 0.55:
            return P.skin
        return mix(P.top_col, scale(P.top_col, 0.82), 0.5 + 0.5 * vnoise(q, 9.0, P.seed))
    with b.at(c.Mt), b.frame(), b.group("torso"):
        b.loft(tor.rings(12), col)
        GARMENT.get(P.top, lambda *_: None)(c, b)
        for e in P.extras:
            if e in TORSO_EXTRAS:
                TORSO_EXTRAS[e](c, b)


def _button(b, tor, z, col, x=0.0, out=0.012, r=0.011):
    p = tor.front(x, z, out)
    b.poly([p + Vector((r * math.cos(a), 0, r * math.sin(a))) for a in [math.pi / 2 * i + 0.78 for i in range(4)]],
           col, orient=p + Vector((0, 1, 0)))


def g_shirt(c, b):
    P, tor, th = c.P, c.tor, c.P.torso_h
    tor.band(b, th + 0.004, th + 0.042, P.top_col2 if P.top == "shirt" else scale(P.top_col, 0.8), out=0.006,
             n=10, taper=0.012)
    if P.top == "shirt":
        tor.band(b, 0.1 * th, 0.97 * th, scale(P.top_col, 0.86), out=0.004, n=1, a0=-96, a1=-84, steps=4)
        for i in range(4):
            _button(b, tor, lerp(0.2, 0.9, i / 3) * th, P.top_col2, out=0.007, r=0.008)
        # breast pocket
        tor.band(b, 0.6 * th, 0.76 * th, scale(P.top_col, 0.84), out=0.005, n=2, a0=-66, a1=-48, steps=1)


def g_buba(c, b):
    P, tor, th = c.P, c.tor, c.P.torso_h
    # embroidered neckline
    tor.band(b, th - 0.012, th + 0.02, P.top_col2, out=0.005, n=10)
    pts = [tor.front(-0.035, th * 0.98, 0.005), tor.front(0.035, th * 0.98, 0.005), tor.front(0.0, th * 0.74, 0.005)]
    b.add(pts, [[0, 1, 2]], P.top_col2, orient=pts[0] + Vector((0, 1, 0)))


def g_suit(c, b):
    P, tor, th = c.P, c.tor, c.P.torso_h
    O = Vector((0, 1, 0))
    shirt = WHITE
    v = [tor.front(-0.062, th * 0.985, 0.004), tor.front(0.062, th * 0.985, 0.004), tor.front(0.0, th * 0.44, 0.004)]
    b.add(v, [[0, 1, 2]], shirt, orient=v[0] + O)
    # tie
    t = [tor.front(-0.02, th * 0.95, 0.009), tor.front(0.02, th * 0.95, 0.009), tor.front(0.024, th * 0.56, 0.009),
         tor.front(0.0, th * 0.49, 0.009), tor.front(-0.024, th * 0.56, 0.009)]
    b.poly(t, P.top_col2, orient=t[0] + O)
    # lapels
    for sx in (-1, 1):
        l = [tor.front(sx * 0.066, th * 0.99, 0.011), tor.front(sx * 0.118, th * 0.84, 0.011),
             tor.front(sx * 0.07, th * 0.66, 0.011), tor.front(sx * 0.004, th * 0.43, 0.011),
             tor.front(sx * 0.03, th * 0.72, 0.011)]
        b.poly(l, scale(P.top_col, 0.78), orient=l[0] + O)
    tor.band(b, th + 0.004, th + 0.045, shirt, out=0.005, n=10, taper=0.008)
    for z in (0.34, 0.2):
        _button(b, tor, z * th, scale(P.top_col, 0.5), out=0.008)
    # jacket skirt over the hips
    tor.band(b, -0.01, 0.12 * th, scale(P.top_col, 0.93), out=0.01, n=12, taper=-0.006)


def g_uniform(c, b):
    P, tor, th = c.P, c.tor, c.P.torso_h
    tor.band(b, th - 0.004, th + 0.04, P.top_col2, out=0.006, n=10, taper=0.016)       # collar
    tor.band(b, 0.1 * th, 0.97 * th, scale(P.top_col, 0.9), out=0.004, n=1, a0=-95, a1=-85, steps=4)
    for i in range(4):
        _button(b, tor, lerp(0.2, 0.9, i / 3) * th, P.top_col2, out=0.007, r=0.009)
    tor.band(b, 0.2 * th, 0.27 * th, P.top_col2, out=0.007, n=12)                         # belt
    # fob watch on the breast
    p = tor.front(0.085, th * 0.7, 0.008)
    b.box((0.012, 0.008, 0.04), tuple(p + Vector((0, 0, 0.02))), col=P.top_col2)
    with b.at(T(*(p - Vector((0, 0.004, 0.012)))), R("X", 90)):
        b.lathe([(0, 0), (0.018, 0), (0.018, 0.008), (0, 0.008)], 8, col=BRASS, smooth=False)


def g_vest(c, b):
    P, tor, th = c.P, c.tor, c.P.torso_h
    vest = P.top_col2
    tor.band(b, 0.1 * th, 0.95 * th, vest, out=0.012, n=14, a0=-82, a1=262, steps=3)
    refl = srgb("#d9d6c4")
    tor.band(b, 0.3 * th, 0.37 * th, refl, out=0.016, n=14, a0=-82, a1=262)
    for a0, a1 in ((-80, -62), (242, 260)):
        tor.band(b, 0.37 * th, 0.93 * th, refl, out=0.016, n=2, a0=a0, a1=a1, steps=2)
    tor.band(b, th + 0.004, th + 0.04, scale(P.top_col, 0.8), out=0.006, n=10, taper=0.01)


def g_coat(c, b):
    P, tor, th = c.P, c.tor, c.P.torso_h
    tor.band(b, 0.02 * th, 0.99 * th, scale(P.top_col, 0.7), out=0.004, n=1, a0=-95, a1=-85, steps=4)   # zip
    for sx in (-1, 1):   # big patch pockets
        a = -90 + sx * 42
        tor.band(b, 0.1 * th, 0.3 * th, scale(P.top_col, 0.85), out=0.008, n=2, a0=a - 16, a1=a + 16)
    tor.band(b, -0.03, 0.03, scale(P.top_col, 0.85), out=0.012, n=12)       # hem


def g_gown(c, b):
    P, tor, th = c.P, c.tor, c.P.torso_h
    tor.band(b, th - 0.02, th + 0.02, P.top_col2, out=0.005, n=10)
    for i, z in enumerate((0.9, 0.8, 0.7)):
        p = tor.front(0.0, th * z, 0.006)
        w = 0.05 - i * 0.012
        b.add([p + Vector((-w, 0, 0.012)), p + Vector((w, 0, 0.012)), p + Vector((0, 0, -0.02))], [[0, 1, 2]],
              P.top_col2, orient=p + Vector((0, 1, 0)))


GARMENT = {"shirt": g_shirt, "tee": g_shirt, "buba": g_buba, "suit": g_suit, "uniform": g_uniform,
           "vest": g_vest, "coat": g_coat, "gown": g_gown}


def x_headphones(c, b):
    P, th = c.P, c.P.torso_h
    col = P.prop_col2
    with b.at(T(0, -P.slouch + 0.01, th + 0.035), R("X", -18)):
        b.torus(0.082, 0.012, 12, 5, col=IRON, arc=200)
        with b.at(R("Z", 200 / 2 - 90)):
            pass
        for sx in (-1, 1):
            with b.at(T(sx * 0.082, -0.01, -0.012), R("Y", 90), R("X", sx * 10)):
                b.lathe([(0, -0.022), (0.042, -0.022), (0.048, 0.0), (0.042, 0.022), (0, 0.022)], 9, col=col)
                b.lathe([(0.03, 0.022), (0.03, 0.03), (0, 0.03)], 8, col=IRON)
    # rotate so the band sits behind the neck: built with the open side forward


def x_whistle(c, b):
    P, tor, th = c.P, c.tor, c.P.torso_h
    cord = srgb("#7a2f2a")
    a = tor.front(-0.045, th * 0.99, 0.006)
    d = tor.front(0.045, th * 0.99, 0.006)
    m = tor.front(0.0, th * 0.62, 0.012)
    b.path([a, m, d], 0.004, 4, col=cord, up=(0, 1, 0))
    # the tin whistle hanging at the bottom of the cord
    with b.at(T(*m), R("Y", 14)):
        b.tube((0, -0.008, 0.01), (0, -0.008, -0.19), 0.0085, 0.007, 6, col=srgb("#aeb4b2"), mat="paint")
        b.tube((0, -0.008, 0.012), (0, -0.008, -0.03), 0.0105, 0.0105, 6, col=srgb("#2d5d8a"))   # mouthpiece
        for i in range(4):
            b.box((0.006, 0.004, 0.006), (0, -0.017, -0.07 - i * 0.027), col=INK)


def x_neckerchief(c, b):
    P, tor, th = c.P, c.tor, c.P.torso_h
    col = P.top_col2
    tor.band(b, th - 0.002, th + 0.04, col, out=0.012, n=10)
    p = tor.front(0.0, th * 0.99, 0.014)
    b.add([p + Vector((-0.05, 0, 0.0)), p + Vector((0.05, 0, 0.0)), p + Vector((0.006, -0.004, -0.085))], [[0, 1, 2]],
          scale(col, 0.9), orient=p + Vector((0, 1, 0)))


def x_lanyard(c, b):
    P, tor, th = c.P, c.tor, c.P.torso_h
    a = tor.front(-0.05, th * 0.99, 0.008)
    d = tor.front(0.05, th * 0.99, 0.008)
    m = tor.front(0.0, th * 0.55, 0.012)
    b.path([a, m, d], 0.004, 4, col=P.prop_col2, up=(0, 1, 0))
    b.box((0.05, 0.006, 0.07), tuple(m + Vector((0, -0.004, -0.035))), col=WHITE, chamfer=0.003)


TORSO_EXTRAS = {"headphones": x_headphones, "whistle": x_whistle, "neckerchief": x_neckerchief,
                "lanyard": x_lanyard}


# ----------------------------------------------------------------------------
# head
# ----------------------------------------------------------------------------

def head(c: Ctx):
    P, b = c.P, c.b
    hr = P.head_r
    neck = c.neck
    c.hc = hc = neck + Vector((0, -0.012, hr * 1.12))
    prof = [(-0.97, 0.42), (-0.76, 0.80), (-0.40, 0.975), (0.0, 1.0), (0.42, 0.95), (0.76, 0.74), (0.97, 0.40)]
    c.hs = hs = Stack([(hc.z + k * hr, f * hr * 0.93, f * hr * 1.03, hc.x, hc.y - 0.012 * max(0.0, -k))
                       for k, f in prof], 2.2)
    c.Mh = c.Mt @ T(*neck) @ R("Z", P.head_yaw) @ R("X", P.head_pitch) @ R("Y", P.head_roll) @ T(*(-neck))
    sh = P.face_shade
    skin = scale(P.skin, sh)

    def face(x, dz, out=0.003):
        return hs.front(hc.x + x, hc.z + dz, out)
    c.face = face
    covered = P.headwear in ("hood", "hijab", "headtie", "hardhat", "beanie")

    def col(q):
        back, up = q.y - hc.y, q.z - hc.z
        if P.hair != "bald" and (up > hr * 0.55 - back * 0.9 or (back > hr * 0.35 and up > -hr * 0.45)):
            return scale(P.hair_col, sh)
        return skin
    with b.at(c.Mh), b.frame(), b.group("head"):
        b.loft(hs.rings(12), col)
        O = hc
        for sx in (-1, 1):
            ex, ez = sx * hr * 0.36, hr * 0.10
            if P.eyes == "closed":
                pts = [face(ex - 0.018, ez), face(ex + 0.018, ez), face(ex + 0.016, ez + 0.006), face(ex - 0.016, ez + 0.006)]
                b.add(pts, [[0, 1, 2, 3]], INK, orient=O)
            else:
                pts = [face(ex + 0.0155 * math.cos(a), ez + 0.021 * math.sin(a))
                       for a in [2 * math.pi * i / 8 for i in range(8)]]
                b.poly(pts, INK, orient=O)
                pts = [face(ex - 0.005 + 0.0045 * math.cos(a), ez + 0.008 + 0.0045 * math.sin(a), 0.005)
                       for a in [2 * math.pi * i / 4 for i in range(4)]]
                b.poly(pts, scale(srgb("#f3ead8"), sh), orient=O)
            if P.eyes == "tired" or P.age > 0.85:
                pts = [face(ex - 0.02, ez - 0.028, 0.0035), face(ex + 0.02, ez - 0.028, 0.0035),
                       face(ex + 0.015, ez - 0.036, 0.0035), face(ex - 0.015, ez - 0.036, 0.0035)]
                b.add(pts, [[0, 1, 2, 3]], scale(skin, 0.68), orient=O)
            t = P.brow_tilt * sx
            pts = [face(ex - 0.022, ez + 0.036 + 0.02 * t, 0.004), face(ex + 0.022, ez + 0.036 - 0.02 * t, 0.004),
                   face(ex + 0.022, ez + 0.045 - 0.02 * t, 0.004), face(ex - 0.022, ez + 0.045 + 0.02 * t, 0.004)]
            b.add(pts, [[0, 1, 2, 3]], scale(skin, 0.45) if P.age < 0.9 else srgb("#8d8a84"), orient=O)
            if not covered or P.headwear == "headtie":
                rx = hs.at(hc.z)[0]
                with b.at(T(hc.x + sx * rx * 0.99, hc.y + 0.012, hc.z - 0.008)):
                    b.box((0.024, 0.036, 0.052), col=scale(skin, 0.92), chamfer=0.009)
            if P.age > 0.5:
                pts = [face(sx * hr * 0.50, -hr * 0.18), face(sx * hr * 0.56, -hr * 0.20),
                       face(sx * hr * 0.40, -hr * 0.48), face(sx * hr * 0.36, -hr * 0.46)]
                b.add(pts, [[0, 1, 2, 3]], scale(skin, 0.72), orient=O)
        top = face(0, hr * 0.06, 0.0)
        left = face(-0.021, -hr * 0.24, 0.0)
        right = face(0.021, -hr * 0.24, 0.0)
        tip = face(0, -hr * 0.20, 0.026)
        b.add([top, left, right, tip], [[0, 3, 1], [0, 2, 3], [1, 3, 2]],
              [scale(skin, 1.12), scale(skin, 0.88), scale(skin, 0.7)], orient=hc + Vector((0, 0.02, 0)))
        mz, w = -hr * 0.50, hr * 0.24
        pts = [face(-w, mz + 0.004), face(-w * 0.4, mz - 0.006), face(w * 0.4, mz - 0.006),
               face(w, mz + 0.004), face(w * 0.4, mz + 0.006), face(-w * 0.4, mz + 0.006)]
        b.poly(pts, scale(mix(P.skin, srgb("#3a1512"), 0.6), sh), orient=O)
        if P.beard:
            hs.band(b, hc.z - hr * 0.95, hc.z - hr * 0.28, P.beard, out=0.007, n=8, a0=-158, a1=-22, steps=2)
            b.loft([ring(0.03, 0.03, hc.z - hr * 1.2, 8, 2, hc.x, hc.y - hr * 0.5),
                    ring(0.062, 0.05, hc.z - hr * 0.9, 8, 2, hc.x, hc.y - hr * 0.5)], P.beard, caps=(True, False))
        if P.moustache:
            pts = [face(-w * 1.05, mz + 0.012, 0.006), face(w * 1.05, mz + 0.012, 0.006),
                   face(w * 0.7, mz + 0.03, 0.006), face(-w * 0.7, mz + 0.03, 0.006)]
            b.add(pts, [[0, 1, 2, 3]], P.moustache, orient=O)
        if P.glasses:
            for sx in (-1, 1):
                p = face(sx * hr * 0.36, hr * 0.10, 0.016)
                with b.at(T(*p), R("X", 90)):
                    b.torus(0.027, 0.0045, 8, 3, col=INK)
                rx = hs.at(hc.z)[0]
                b.path([p + Vector((sx * 0.027, 0, 0)), Vector((hc.x + sx * rx * 1.02, hc.y + 0.01, p.z + 0.004))],
                       0.003, 3, col=INK, up=(0, 0, 1))
            b.box((0.02, 0.005, 0.005), tuple(face(0, hr * 0.12, 0.016)), col=INK)
        HAIR.get(P.hair, lambda *_: None)(c, b)
        HEADWEAR[P.headwear](c, b)
        if "pencil" in P.extras:
            # Tucked above the ear, short, pointing up and back: from the side it must not
            # read as a line across the face.
            rx = hs.at(hc.z + 0.05)[0]
            p0 = Vector((hc.x + rx + 0.006, hc.y - 0.012, hc.z + 0.04))
            p1 = Vector((hc.x + rx + 0.004, hc.y + 0.085, hc.z + 0.078))
            b.tube(tuple(p0), tuple(p1), 0.0055, 0.0055, 5, col=srgb("#7a5a3c"))
            b.tube(tuple(p0 + (p0 - p1).normalized() * 0.014), tuple(p0), 0.001, 0.0055, 5, col=srgb("#2a2420"))


def h_puffs(c, b):
    hr, hc = c.P.head_r, c.hc
    for sx in (-1, 1):
        ball(b, (hc.x + sx * hr * 0.78, hc.y + hr * 0.2, hc.z + hr * 0.92), hr * 0.5, 8, 5, c.P.hair_col)
        with b.at(T(hc.x + sx * hr * 0.6, hc.y + hr * 0.14, hc.z + hr * 0.72), R("Y", sx * 40)):
            b.torus(hr * 0.2, 0.01, 6, 3, col=c.P.hat_col)


def h_bun(c, b):
    hr, hc = c.P.head_r, c.hc
    ball(b, (hc.x, hc.y + hr * 0.75, hc.z + hr * 0.75), hr * 0.46, 8, 5, c.P.hair_col)


def h_afro(c, b):
    hr, hc = c.P.head_r, c.hc
    with b.at(T(hc.x, hc.y + hr * 0.22, hc.z + hr * 0.42)):
        prof = [(-0.8, 0.86), (-0.3, 1.24), (0.3, 1.32), (0.8, 1.02), (1.05, 0.5)]
        b.loft([ring(f * hr * 0.98, f * hr, k * hr, 10, 2.3) for k, f in prof],
               lambda q: scale(c.P.hair_col, 0.9 + 0.3 * vnoise(q, 30, 2)))


def h_braids(c, b):
    hr, hc, rng = c.P.head_r, c.hc, c.rng
    for i in range(9):
        a = math.radians(lerp(-10, 190, i / 8))
        x0, y0 = hc.x + hr * 0.9 * math.cos(a), hc.y + hr * 0.25 + hr * 0.85 * math.sin(a)
        ln = rng.uniform(0.2, 0.27)
        pts = [(x0 * 0.9, y0 * 0.9 + hc.y * 0.1, hc.z + hr * 0.5), (x0 * 1.12, y0 + 0.012, hc.z - hr * 0.3),
               (x0 * 1.16, y0 + 0.02, hc.z - hr * 0.3 - ln)]
        b.path(pts, 0.012, 4, col=c.P.hair_col, up=(0.3, 0.9, 0))
        b.box((0.02, 0.02, 0.02), pts[-1], col=c.P.hat_col, chamfer=0.006)


def h_locs(c, b):
    hr, hc, rng = c.P.head_r, c.hc, c.rng
    for i in range(12):
        a = rng.uniform(0, 2 * math.pi)
        e = rng.uniform(0.3, 1.2)
        d = Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e) + 0.15, math.sin(e))).normalized()
        p0 = Vector((hc.x, hc.y + hr * 0.1, hc.z + hr * 0.2)) + d * hr * 0.8
        b.tube(p0, p0 + d * rng.uniform(0.05, 0.085) + Vector((0, 0, -0.015)), 0.015, 0.011, 5, col=c.P.hair_col)


def h_flat(c, b):
    hr, hc = c.P.head_r, c.hc
    b.loft([ring(hr * 0.86, hr * 0.92, hc.z + hr * 0.55, 10, 3.0, hc.x, hc.y + hr * 0.08),
            ring(hr * 0.9, hr * 0.96, hc.z + hr * 1.18, 10, 3.5, hc.x, hc.y + hr * 0.08)], c.P.hair_col)


HAIR = {"puffs": h_puffs, "bun": h_bun, "afro": h_afro, "braids": h_braids, "locs": h_locs, "flat": h_flat}


def ball(b, center, r, segs=8, rings_=5, col=(1, 1, 1), mat="paint", squash=(1, 1, 1)):
    prof = [(r * math.sin(math.pi * i / rings_), -r * math.cos(math.pi * i / rings_)) for i in range(rings_ + 1)]
    with b.at(T(*center), S(*squash)):
        b.lathe(prof, segs, col, True, mat)


def w_headtie(c, b):
    P, hr, hc = c.P, c.P.head_r, c.hc
    rng = random.Random(P.seed)

    def col(q):
        fold = 0.5 + 0.5 * math.sin(q.z * 95 + q.x * 22 + 1.5 * math.sin(q.y * 30))
        return mix(P.hat_col, P.hat_col2, 0.08 + 0.5 * fold * fold)
    with b.at(T(*hc), R("X", -13), R("Y", 4)):
        spec = [(0.20, 1.03, 1.10, 0.0, 0.0), (0.55, 1.20, 1.22, 0.0, 0.0), (1.05, 1.46, 1.32, 0.01, 0.005),
                (1.55, 1.56, 1.26, 0.022, 0.01), (1.95, 1.30, 1.02, 0.03, 0.012), (2.15, 0.72, 0.56, 0.03, 0.012)]
        b.loft([ring(rx * hr, ry * hr, dz * hr, 12, 2.3, cx, cy, rot=0.2 * i)
                for i, (dz, rx, ry, cx, cy) in enumerate(spec)], col, caps=(False, True))
        b.loft([ring(hr * 0.9, hr * 0.75, -0.38 * hr, 8, 2.2, 0, hr * 0.42),
                ring(hr * 1.0, hr * 0.85, 0.22 * hr, 8, 2.2, 0, hr * 0.36)], col, caps=(True, False))
        with b.at(T(-hr * 0.62, -hr * 1.05, hr * 0.78)):
            b.loft([ring(0.02, 0.02, -0.04, 6), ring(0.045, 0.04, -0.012, 6), ring(0.045, 0.04, 0.016, 6),
                    ring(0.02, 0.02, 0.042, 6)], col)
            for ang, ln in ((35, 0.15), (-20, 0.12)):
                with b.at(R("Y", ang), R("X", 12)):
                    b.box((0.085, 0.016, ln), (0, 0, ln / 2 + 0.03), col=vary(rng, P.hat_col2, 0.06),
                          chamfer=0.006, taper=(1.5, 1.0))


def w_scarf(c, b):
    """A simple tied head scarf, knot at the nape."""
    P, hr, hc, hs = c.P, c.P.head_r, c.hc, c.hs
    hs.band(b, hc.z + hr * 0.3, hc.z + hr * 0.98, P.hat_col, out=0.012, n=12, steps=3)
    b.poly(hs.rings(12, 0.012)[-1], P.hat_col, smooth=True)
    hs.band(b, hc.z - hr * 0.5, hc.z + hr * 0.3, P.hat_col, out=0.012, n=6, a0=20, a1=160, steps=2)
    ball(b, (hc.x, hc.y + hr * 1.05, hc.z - hr * 0.35), hr * 0.3, 6, 4, P.hat_col2)


def _peaked(b, hr, hc, col, band, peak, badge=BRASS):
    """A captain's cap, sat level.  Used as headwear and as Tari's `cap` node."""
    with b.at(T(hc.x, hc.y + hr * 0.04, hc.z + hr * 0.42), R("X", 5)):
        b.loft([ring(hr * 0.98, hr * 1.06, 0.0, 12, 2.2), ring(hr * 1.0, hr * 1.08, 0.04, 12, 2.2)], band)
        b.loft([ring(hr * 1.0, hr * 1.08, 0.04, 12, 2.2), ring(hr * 1.24, hr * 1.3, 0.085, 12, 2.2, 0, -0.01),
                ring(hr * 1.12, hr * 1.18, 0.112, 12, 2.2, 0, -0.005)],
               lambda q: mix(col, scale(col, 0.75), 0.5 + 0.5 * vnoise(q, 14, 3)), caps=(False, True))
        # visor
        rows = []
        for j in range(3):
            row = []
            for i in range(7):
                a = math.radians(lerp(-150, -30, i / 6))
                rr = 1.0 + j * 0.28 * math.sin(math.radians(lerp(0, 180, i / 6))) ** 0.8
                row.append((hr * 1.0 * rr * math.cos(a), hr * 1.08 * rr * math.sin(a), 0.006 - j * 0.012))
            rows.append(row)
        b.grid(rows, peak, smooth=True, flip=False, two_sided=scale(peak, 0.6))
        with b.at(T(0, -hr * 1.1, 0.045), R("X", 80)):
            b.lathe([(0, 0), (0.02, 0), (0.016, 0.008), (0, 0.01)], 6, col=badge, smooth=False)


def w_peaked(c, b):
    _peaked(b, c.P.head_r, c.hc, c.P.hat_col, scale(c.P.hat_col, 0.5), INK)


def w_hood(c, b):
    """Deep hood: open only at the front, dark inside."""
    P, hr, hc = c.P, c.P.head_r, c.hc
    col = P.top_col
    inner = scale(P.top_col, 0.22)
    hood = Stack([(hc.z - hr * 1.45, hr * 1.25, hr * 1.0, hc.x, hc.y + hr * 0.25),
                  (hc.z - hr * 0.7, hr * 1.22, hr * 1.38, hc.x, hc.y + hr * 0.05),
                  (hc.z + hr * 0.1, hr * 1.3, hr * 1.55, hc.x, hc.y - hr * 0.02),
                  (hc.z + hr * 0.8, hr * 1.18, hr * 1.5, hc.x, hc.y - hr * 0.02),
                  (hc.z + hr * 1.25, hr * 0.72, hr * 1.05, hc.x, hc.y + hr * 0.02),
                  (hc.z + hr * 1.38, hr * 0.2, hr * 0.4, hc.x, hc.y + hr * 0.1)], 2.2)
    zs = [s[0] for s in hood.spec]
    for z0, z1 in zip(zs[:-1], zs[1:]):
        hood.band(b, z0, z1, col, out=0.0, n=12, a0=-58, a1=238, two_sided=inner)
    b.poly([hood.pt(lerp(-58, 238, j / 12), zs[-1]) for j in range(13)], col, two_sided=inner, smooth=True)
    # the rolled edge of the hood round the face
    edge = [hood.pt(-58, z) for z in zs] + [hood.pt(238, z) for z in reversed(zs)]
    b.path(edge, 0.014, 5, col=scale(col, 0.8), up=(0, 1, 0), caps=False)


def w_hijab(c, b):
    P, hr, hc = c.P, c.P.head_r, c.hc
    col = P.hat_col

    def cc(q):
        return mix(col, scale(col, 0.78), 0.5 + 0.5 * math.sin(q.z * 60 + q.x * 25))
    th = P.torso_h
    veil = Stack([(th * 0.62, P.shoulder_w * 0.5, 0.13, 0, hc.y + 0.02),
                  (th * 0.93, P.shoulder_w * 0.47, 0.115, 0, hc.y + 0.02),
                  (hc.z - hr * 0.95, hr * 0.9, hr * 0.98, hc.x, hc.y + 0.004),
                  (hc.z - hr * 0.3, hr * 1.06, hr * 1.14, hc.x, hc.y + 0.006),
                  (hc.z + hr * 0.45, hr * 1.06, hr * 1.14, hc.x, hc.y + 0.008),
                  (hc.z + hr * 1.0, hr * 0.62, hr * 0.7, hc.x, hc.y + 0.02)], 2.2)
    zs = [s[0] for s in veil.spec]
    # cape part, all round
    veil.band(b, zs[0], zs[1], cc, out=0.012, n=12)
    veil.band(b, zs[1], zs[2], cc, out=0.012, n=12)
    # round the face: open at the front
    for z0, z1 in zip(zs[2:-1], zs[3:]):
        veil.band(b, z0, z1, cc, out=0.012, n=12, a0=-52 if z1 < hc.z + hr * 0.5 else -90,
                  a1=232 if z1 < hc.z + hr * 0.5 else 270)
    b.poly(veil.rings(12, 0.012)[-1], col, smooth=True)
    # under-cap edge across the brow, and the chin wrap
    c.hs.band(b, hc.z + hr * 0.36, hc.z + hr * 0.6, scale(col, 0.7), out=0.008, n=8, a0=-150, a1=-30)
    c.hs.band(b, hc.z - hr * 0.98, hc.z - hr * 0.72, cc, out=0.012, n=6, a0=-140, a1=-40)


def w_straw(c, b):
    P, hr, hc = c.P, c.P.head_r, c.hc

    def cc(q):
        return mix(P.hat_col, P.hat_col2, 0.5 + 0.5 * math.sin(math.hypot(q.x - hc.x, q.y - hc.y) * 160))
    with b.at(T(hc.x, hc.y + 0.01, hc.z + hr * 0.5), R("X", -8)):
        b.lathe([(hr * 2.25, -0.035), (hr * 1.0, 0.03), (hr * 0.5, 0.1), (0, 0.125)], 12, col=cc)
        b.lathe([(0, 0.02), (hr * 1.0, 0.02), (hr * 2.25, -0.04)], 12, col=scale(P.hat_col, 0.55))


def w_hardhat(c, b):
    P, hr, hc = c.P, c.P.head_r, c.hc
    with b.at(T(hc.x, hc.y + 0.005, hc.z + hr * 0.3)):
        prof = [(1.12, 0.0), (1.1, 0.25), (0.96, 0.62), (0.6, 0.88), (0.0, 0.97)]
        b.loft([ring(f * hr, f * hr * 1.08, k * hr, 12, 2.1) for f, k in prof[:-1]], P.hat_col, caps=(True, True))
        b.lathe([(hr * 1.1, 0.0), (hr * 1.24, -0.008), (hr * 1.1, -0.016)], 12, col=scale(P.hat_col, 0.9))
        b.box((hr * 1.1, hr * 0.7, 0.014), (0, -hr * 1.25, -0.004), col=P.hat_col, chamfer=0.005)     # brim
        b.box((0.03, hr * 2.0, 0.02), (0, 0, hr * 0.74), col=scale(P.hat_col, 0.88), chamfer=0.008)   # ridge
        b.box((0.07, 0.006, 0.035), (0, -hr * 1.16, hr * 0.3), col=P.hat_col2)


def w_nurse(c, b):
    P, hr, hc = c.P, c.P.head_r, c.hc
    with b.at(T(hc.x, hc.y - hr * 0.08, hc.z + hr * 0.82), R("X", -14)):
        b.box((hr * 1.5, hr * 0.8, 0.075), (0, 0, 0.03), col=P.hat_col, chamfer=0.012, taper=(1.12, 1.0))
        b.box((hr * 1.52, 0.012, 0.018), (0, -hr * 0.4, 0.03), col=P.hat_col2)


def w_cap(c, b):
    """Soft cap with a brim (the corper's khaki cap, a guard's cap)."""
    P, hr, hc = c.P, c.P.head_r, c.hc
    with b.at(T(hc.x, hc.y + 0.004, hc.z + hr * 0.34)):
        b.loft([ring(hr * 1.02, hr * 1.1, 0.0, 12, 2.2), ring(hr * 1.02, hr * 1.1, 0.06, 12, 2.4),
                ring(hr * 0.9, hr * 0.98, 0.095, 12, 2.6)], P.hat_col)
        b.box((hr * 1.4, hr * 0.85, 0.014), (0, -hr * 1.35, 0.004), col=scale(P.hat_col, 0.85), chamfer=0.005)
        b.box((0.045, 0.006, 0.03), (0, -hr * 1.1, 0.045), col=P.hat_col2)


def w_beret(c, b):
    P, hr, hc = c.P, c.P.head_r, c.hc
    with b.at(T(hc.x, hc.y + 0.004, hc.z + hr * 0.5), R("Y", -16), R("X", -4)):
        b.loft([ring(hr * 1.0, hr * 1.08, 0.0, 12, 2.2), ring(hr * 1.3, hr * 1.3, 0.04, 12, 2.0, -0.025, 0),
                ring(hr * 1.1, hr * 1.1, 0.07, 12, 2.0, -0.03, 0)], P.hat_col)
        with b.at(T(hr * 0.5, -hr * 0.95, 0.03), R("X", 80)):
            b.lathe([(0, 0), (0.02, 0), (0.016, 0.008), (0, 0.01)], 6, col=P.hat_col2, smooth=False)


def w_fedora(c, b):
    P, hr, hc = c.P, c.P.head_r, c.hc
    with b.at(T(hc.x, hc.y + 0.004, hc.z + hr * 0.46), R("X", -6), R("Y", 7)):
        b.lathe([(hr * 1.7, 0.012), (hr * 1.06, 0.0)], 12, col=P.hat_col)
        b.lathe([(hr * 1.06, -0.008), (hr * 1.7, 0.004)], 12, col=scale(P.hat_col, 0.6))
        b.loft([ring(hr * 1.04, hr * 1.12, 0.0, 12, 2.2), ring(hr * 1.0, hr * 1.08, 0.05, 12, 2.2)], P.hat_col2,
               caps=(False, False))
        b.loft([ring(hr * 1.0, hr * 1.08, 0.05, 12, 2.2), ring(hr * 0.9, hr * 1.0, 0.115, 12, 2.6),
                ring(hr * 0.6, hr * 0.8, 0.105, 12, 2.6)], P.hat_col, caps=(False, True))


def w_kufi(c, b):
    P, hr, hc = c.P, c.P.head_r, c.hc
    with b.at(T(hc.x, hc.y + 0.006, hc.z + hr * 0.42), R("X", -7)):
        n = 12
        rings_ = [ring(hr * 1.0, hr * 1.08, 0.0, n, 2.2), ring(hr * 1.02, hr * 1.1, 0.045, n, 2.2),
                  ring(hr * 1.0, hr * 1.08, 0.09, n, 2.4)]
        cols = [P.hat_col2 if (j % 2 == 0) else P.hat_col for j in range(n)] + [P.hat_col] * n
        b.loft(rings_, cols, caps=(False, False))
        b.poly(rings_[-1], P.hat_col, smooth=True)


def w_beanie(c, b):
    P, hr, hc, hs = c.P, c.P.head_r, c.hc, c.hs
    hs.band(b, hc.z + hr * 0.25, hc.z + hr * 0.5, P.hat_col2, out=0.016, n=12)
    hs.band(b, hc.z + hr * 0.5, hc.z + hr * 0.98, P.hat_col, out=0.012, n=12, steps=2)
    b.poly(hs.rings(12, 0.012)[-1], P.hat_col, smooth=True)


HEADWEAR = {"none": lambda c, b: None, "headtie": w_headtie, "scarf": w_scarf, "peaked": w_peaked, "hood": w_hood,
            "hijab": w_hijab, "straw": w_straw, "hardhat": w_hardhat, "nurse": w_nurse, "cap": w_cap,
            "beret": w_beret, "fedora": w_fedora, "kufi": w_kufi, "beanie": w_beanie}


# ----------------------------------------------------------------------------
# legs and feet
# ----------------------------------------------------------------------------

def leg_points(P, sx):
    dx = P.hip_w * 0.24
    hip = Vector((sx * dx, 0.02, HIP_Z))
    knee = Vector((sx * (dx + P.knee_spread), -LT, HIP_Z + 0.004))
    phi = math.radians(P.shin_l if sx > 0 else P.shin_r)
    L = HIP_Z + P.shin
    sole = knee + Vector((0, math.sin(phi), -math.cos(phi))) * L
    sole.x = sx * max(dx + P.knee_spread * 0.6 - P.feet_in, -0.06)
    return hip, knee, sole


def print_cols(P, rows, n, rng):
    a, c2 = P.bottom_col, P.bottom_col2
    out = []
    for i in range(rows):
        for j in range(n):
            if P.pattern == "check":
                base = a if (i + j) % 2 == 0 else mix(a, c2, 0.16)
                if (i * 5 + j * 3) % 7 == 0:
                    base = mix(a, c2, 0.85)
                elif (i * 3 + j * 5) % 13 == 0:
                    base = mix(c2, P.top_col, 0.5)
            elif P.pattern == "stripe":
                base = a if j % 3 else mix(a, c2, 0.8)
            else:
                base = a
            out.append(vary(rng, base, 0.05))
    return out


def legs(c: Ctx):
    P, b = c.P, c.b
    X = (1, 0, 0)
    L = {sx: leg_points(P, sx) for sx in (1, -1)}
    c.legs = L
    long_cloth = P.bottom in ("wrapper", "skirt")
    cloth_shin = P.bottom == "trousers" or P.bottom == "wrapper"
    if long_cloth:
        hw = P.hip_w / 2 + P.bulk
        kx = abs(L[1][1].x)
        n = 14
        path = [((0, 0.03, HIP_Z + 0.003), (0, -1, 0), hw + 0.008, 0.092),
                ((0, -0.14, HIP_Z + 0.006), (0, -1, 0), lerp(hw, kx + 0.085, 0.4), 0.092),
                ((0, -0.29, HIP_Z + 0.006), (0, -1, 0), lerp(hw, kx + 0.085, 0.8), 0.088),
                ((0, -LT + 0.02, HIP_Z + 0.002), (0, -1, -0.2), kx + 0.085, 0.086),
                ((0, -LT - 0.04, HIP_Z - 0.03), (0, -1, -1), kx + 0.083, 0.086)]
        rings_ = [ring_frame(cn, t, X, rx, ry, n, 3.2) for cn, t, rx, ry in path]
        with b.group("legs"):
            b.loft(rings_, print_cols(P, len(rings_) - 1, n, c.rng), caps=(False, False))
            b.poly(list(reversed(rings_[0])), P.bottom_col, smooth=True)
            b.poly(rings_[-1], scale(P.bottom_col, 0.6), smooth=True)
        if P.bottom == "wrapper":
            kc = (L[1][1] + L[-1][1]) / 2
            sc_ = (L[1][2] + L[-1][2]) / 2
            d = (sc_ - kc)
            ln = d.length
            d.normalize()
            fx = (abs(L[1][2].x) + abs(L[-1][2].x)) / 2
            hem = ln - 0.1
            path = [(kc + Vector((0, -0.01, 0.03)), d + Vector((0, -0.9, 0)), kx + 0.084, 0.084),
                    (kc + d * 0.07 + Vector((0, -0.045, 0)), d + Vector((0, -0.25, 0)), kx + 0.08, 0.08),
                    (kc + d * hem * 0.45 + Vector((0, -0.03, 0)), d, lerp(kx, fx, 0.45) + 0.075, 0.075),
                    (kc + d * hem * 0.8 + Vector((0, -0.02, 0)), d, lerp(kx, fx, 0.8) + 0.07, 0.074),
                    (kc + d * hem + Vector((0, -0.015, 0)), d, fx + 0.07, 0.078)]
            rings_ = [ring_frame(cn, t, X, rx, ry, n, 3.2) for cn, t, rx, ry in path]
            with b.group("shins_cloth"):
                b.loft(rings_, print_cols(P, len(rings_) - 1, n, c.rng), caps=(False, False))
                b.poly(list(reversed(rings_[0])), P.bottom_col, smooth=True)
                b.poly(rings_[-1], scale(P.bottom_col, 0.45))
    for sx in (1, -1):
        hip, knee, sole = L[sx]
        d = (sole - knee).normalized()
        ankle = sole - d * 0.07
        if not long_cloth:
            cloth = P.bottom_col
            with b.group("legs"):
                end = knee if P.bottom == "trousers" else hip.lerp(knee, 0.72)
                t = (knee - hip).normalized()
                rings_ = [ring_frame(hip + Vector((0, 0.02, 0)), t, X, 0.092, 0.086, 8, 2.4),
                          ring_frame(hip.lerp(end, 0.5), t, X, 0.086, 0.082, 8, 2.4),
                          ring_frame(end, t, X, 0.076 if P.bottom == "trousers" else 0.084, 0.076, 8, 2.4)]
                if P.bottom == "trousers":
                    rings_.append(ring_frame(knee + t * 0.045 + Vector((0, 0, -0.02)), t + d, X, 0.07, 0.07, 8, 2.4))
                b.loft(rings_, cloth)
                if P.bottom == "shorts":
                    b.tube(end - t * 0.02, knee + t * 0.03, 0.066, 0.06, 8, col=P.skin)
        with b.group("shins"):
            if cloth_shin and P.bottom == "trousers":
                rings_ = [ring_frame(knee + Vector((0, 0.0, 0.02)), d, X, 0.07, 0.072, 8, 2.4),
                          ring_frame(knee.lerp(ankle, 0.5), d, X, 0.062, 0.064, 8, 2.4),
                          ring_frame(ankle, d, X, 0.058, 0.062, 8, 2.4)]
                b.loft(rings_, P.bottom_col)
            else:
                b.tube(knee + Vector((0, 0.01, 0.01)), ankle + d * 0.03, 0.06, 0.04, 8, col=P.skin)
                ball(b, tuple(knee + Vector((0, -0.005, -0.005))), 0.062, 8, 4, P.skin)
            foot(c, b, sx, sole, c.vb("shoe_l") if (sx > 0 and any(v[0] == "shoe_l" for v in P.variants)) else None)


def foot(c, b, sx, sole, shoe_b=None):
    P = c.P
    k = P.shoe_size
    M = (T(*sole), R("Z", sx * -9), S(k))
    with b.at(*M):
        if shoe_b is not None:      # a foot in a sock; the shoe is the variant node
            b.box((0.08, 0.2, 0.06), (0, -0.055, 0.032), col=srgb("#3b3f4a"), chamfer=0.022, taper=(0.85, 0.9))
        if P.footwear == "sandals":
            b.box((0.092, 0.23, 0.02), (0, -0.06, 0.01), col=scale(P.shoe_col, 0.7), chamfer=0.006)
            b.box((0.084, 0.2, 0.055), (0, -0.055, 0.047), col=P.skin, chamfer=0.02, taper=(0.85, 0.9))
            b.box((0.094, 0.03, 0.05), (0, -0.09, 0.05), col=P.shoe_col, chamfer=0.008)
        elif P.footwear == "bare":
            b.box((0.084, 0.2, 0.055), (0, -0.055, 0.03), col=P.skin, chamfer=0.02, taper=(0.85, 0.9))
        elif P.footwear == "boots":
            col = P.shoe_col
            b.box((0.112, 0.285, 0.026), (0, -0.07, 0.013), col=scale(col, 0.55), chamfer=0.008)      # thick sole
            b.box((0.112, 0.07, 0.022), (0, 0.03, 0.03), col=scale(col, 0.55), chamfer=0.006)          # heel block
            b.loft([ring(0.054, 0.13, 0.026, 10, 2.6, 0, -0.07), ring(0.056, 0.135, 0.07, 10, 2.4, 0, -0.07),
                    ring(0.05, 0.09, 0.105, 10, 2.2, 0, -0.035)], col, caps=(False, True))
            b.loft([ring(0.056, 0.066, 0.09, 10, 2.2, 0, 0.0), ring(0.06, 0.068, 0.2, 10, 2.1, 0, 0.004),
                    ring(0.07, 0.076, 0.3, 10, 2.1, 0, 0.008)], col, caps=(False, False))
            b.loft([ring(0.07, 0.076, 0.3, 10, 2.1, 0, 0.008), ring(0.052, 0.058, 0.295, 10, 2.1, 0, 0.008)],
                   scale(col, 0.4), caps=(False, True))
            with b.at(T(0, 0.008, 0.292)):       # the rolled rim: the boots read by shape, too
                b.torus(0.074, 0.011, 10, 4, col=scale(col, 1.05))
            b.box((0.02, 0.008, 0.05), (0, 0.086, 0.3), col=scale(col, 0.75), chamfer=0.003)            # pull tab
            b.box((0.1, 0.006, 0.012), (0, -0.19, 0.055), col=scale(col, 0.7))                           # toe-cap line
    if P.footwear == "shoes":
        bb = shoe_b or b
        with bb.at(*M):
            with bb.group("shins"):
                bb.box((0.1, 0.27, 0.022), (0, -0.07, 0.011), col=scale(P.shoe_col, 0.5), chamfer=0.006)
                bb.loft([ring(0.048, 0.128, 0.022, 8, 2.8, 0, -0.07), ring(0.047, 0.125, 0.06, 8, 2.5, 0, -0.068),
                         ring(0.04, 0.06, 0.085, 8, 2.2, 0, -0.005)], P.shoe_col, caps=(False, True))


# ----------------------------------------------------------------------------
# arms and hands
# ----------------------------------------------------------------------------

def arm_target(c, sx, spec):
    P = c.P
    th = P.torso_h
    kx = abs(c.legs[sx][1].x)
    if isinstance(spec, (tuple, list)):
        return Vector(spec), None
    table = {
        "lap": (Vector((sx * 0.085, -0.25, HIP_Z + 0.115)), None),
        "knee": (Vector((sx * kx, -0.37, HIP_Z + 0.1)), None),
        "seat": (Vector((sx * (P.hip_w / 2 + 0.13), 0.04, 0.035)), Vector((sx * 0.4, 1.0, 0.1))),
        "chest": (Vector((sx * 0.035, -0.19 - P.bust, th * 0.66)), Vector((sx * 1.0, 0.3, -0.6))),
        "cross": (Vector((-sx * 0.1, -0.2 - P.belly, th * 0.5)), Vector((sx * 1.0, 0.2, -0.7))),
        "belly": (Vector((sx * 0.15, -0.3 - P.belly * 1.2, th * 0.34)), Vector((sx * 1.0, 0.3, -0.5))),
        "chin": (Vector((sx * 0.05, -0.17, th + 0.06)), Vector((sx * 0.6, 0.0, -1.0))),
        "rail": (Vector((sx * (P.shoulder_w / 2 + 0.2), 0.12, th * 0.62)), Vector((sx * 0.3, 0.5, -1.0))),
        "wheel": (Vector((sx * 0.2, -0.36, th * 0.62)), Vector((sx * 0.8, 0.3, -0.8))),
        "pocket": (Vector((sx * (P.hip_w / 2 - 0.02), -0.09, HIP_Z + 0.08)), Vector((sx * 0.8, 0.8, 0.0))),
    }
    return table[spec]


def arms(c: Ctx, targets):
    P, b = c.P, c.b
    th, sw = P.torso_h, P.shoulder_w / 2 + P.bulk
    LU, LF = 0.27, 0.235
    c.wrists, c.fdir, c.shoulders, c.elbows = {}, {}, {}, {}
    thick = 0.012 if P.top in ("coat", "suit") else 0.0
    for sx in (1, -1):
        side = "l" if sx > 0 else "r"
        sh = c.Mt @ Vector((sx * (sw - 0.012), -P.slouch * 0.9, th * 0.9))
        spec = targets.get(sx) or (P.arm_l if sx > 0 else P.arm_r)
        wr, pole = arm_target(c, sx, spec)
        pole = pole or Vector((sx * 0.6, 0.55, -0.6))
        dvec = wr - sh
        dist = min(dvec.length, (LU + LF) * 0.985)
        dvec.normalize()
        wr = sh + dvec * dist
        a = (LU * LU - LF * LF + dist * dist) / (2 * dist)
        h = math.sqrt(max(LU * LU - a * a, 1e-6))
        perp = pole - dvec * pole.dot(dvec)
        perp.normalize()
        el = sh + dvec * a + perp * h
        d = (wr - el).normalized()
        u = (el - sh).normalized()
        cloth = P.top_col
        with b.group("arm_" + side):
            def bez(p0, p1, p2, n):
                return [p0 * (1 - t) ** 2 + p1 * 2 * t * (1 - t) + p2 * t * t for t in [i / n for i in range(n + 1)]]
            if P.sleeve == "wide":
                cuff = el + d * 0.11
                b.path(bez(sh + Vector((0, 0, 0.012)), el - d * 0.03, cuff, 5),
                       lambda t: lerp(0.064, 0.088, t ** 0.8), 8, col=cloth, up=(0, 1, 0.2))
                b.tube(cuff - d * 0.004, cuff + d * 0.012, 0.089, 0.091, 8, col=P.top_col2, caps=False)
                b.tube(cuff + d * 0.011, cuff - d * 0.03, 0.089, 0.03, 8, col=scale(cloth, 0.45), caps=False)
                b.tube(el + d * 0.04, wr, 0.046, 0.038, 7, col=P.skin)
            elif P.sleeve == "long":
                b.path(bez(sh + Vector((0, 0, 0.008)), el, el + d * 0.05, 4),
                       lambda t: lerp(0.06 + thick, 0.052 + thick, t), 8, col=cloth, up=(0, 1, 0.2))
                b.tube(el, wr - d * 0.012, 0.052 + thick, 0.042 + thick * 0.7, 8, col=cloth)
                if P.top == "suit":
                    b.tube(wr - d * 0.02, wr + d * 0.004, 0.04, 0.04, 8, col=WHITE)
            else:   # short sleeve or none
                cut = 0.62 if P.sleeve == "short" else 0.0
                if cut:
                    b.path([sh + Vector((0, 0, 0.008)), sh.lerp(el, cut * 0.5), sh.lerp(el, cut)],
                           lambda t: lerp(0.062, 0.064, t), 8, col=cloth, up=(0, 1, 0.2))
                b.path(bez(sh.lerp(el, max(cut - 0.1, 0.0)), el, el + d * 0.05, 4), lambda t: lerp(0.05, 0.047, t), 7,
                       col=P.skin, up=(0, 1, 0.2))
                b.tube(el, wr, 0.046, 0.037, 7, col=P.skin)
        with b.group("hand_" + side), b.at(align_z(wr, wr + d)):
            b.box((0.094, 0.05, 0.115), (0, 0, 0.05), col=scale(P.skin, 1.12), chamfer=0.02, taper=(0.85, 0.9))
            b.box((0.034, 0.04, 0.062), (-sx * 0.052, -0.004, 0.04), col=scale(P.skin, 1.05), chamfer=0.012)
            for k in range(3):
                b.box((0.004, 0.052, 0.05), ((k - 1) * 0.023, 0, 0.083), col=scale(P.skin, 0.7))
            if "watch" in P.extras and sx > 0:
                b.tube((0, 0, -0.012), (0, 0, 0.004), 0.046, 0.046, 8, col=WATCH_STEEL, mat="paint")
                b.box((0.04, 0.02, 0.036), (0, -0.045, -0.004), col=WATCH_STEEL, chamfer=0.006)
                b.box((0.028, 0.006, 0.026), (0, -0.056, -0.004), col=WHITE)
        c.wrists[sx], c.fdir[sx], c.shoulders[sx], c.elbows[sx] = wr, d, sh, el
        del u


# ----------------------------------------------------------------------------
# things they carry.  Each: targets(c) -> {sx: wrist target}, build(c, b)
# ----------------------------------------------------------------------------

LAP = HIP_Z + 0.095      # top of the thighs


def p_basket(c, b):
    P = c.P
    cen = Vector((0, -0.27, LAP))
    rng = random.Random(P.seed + 9)
    n = 12
    with b.group("prop"), b.at(T(*cen), R("X", 4)):
        weave = [srgb("#a9824f"), srgb("#7d5d36")]
        prof = [(0, 0), (0.12, 0), (0.165, 0.05), (0.185, 0.105)]
        cols = [vary(rng, weave[(i + j) % 2], 0.06) for i in range(len(prof) - 1) for j in range(n)]
        b.lathe(prof, n, col=cols)
        with b.at(T(0, 0, 0.105)):
            b.torus(0.186, 0.012, n, 4, col=weave[1])
        prof = [(0.196, 0.062), (0.193, 0.112), (0.15, 0.158), (0.08, 0.186), (0.0, 0.192)]
        cols = [vary(rng, P.prop_col if (i + j) % 2 else mix(P.prop_col, P.prop_col2, 0.55), 0.05)
                for i in range(len(prof) - 1) for j in range(n)]
        b.lathe(prof, n, col=cols)
        b.lathe([(0.184, 0.062), (0.196, 0.062)], n, col=scale(P.prop_col, 0.5), smooth=False)
        for (px, py, rz, ry_) in ((0.07, -0.1, -40, 62), (0.125, -0.02, -15, 70)):
            with b.at(T(px, py, 0.118), R("Z", rz), R("Y", ry_)):
                b.loft([ring(0.02, 0.03, 0, 6, 2.5), ring(0.04, 0.062, 0.02, 6, 2.6), ring(0.043, 0.066, 0.12, 6, 2.6),
                        ring(0.022, 0.034, 0.145, 6, 2.5)],
                       lambda p: mix(srgb("#c98d4e"), srgb("#8a5428"), 0.5 + 0.5 * vnoise(p, 20, 1)))


def p_cash_tin(c, b):
    cen = Vector((0.05, -0.27, LAP))
    with b.group("prop"), b.at(T(*cen), R("Z", 12)):
        tin = c.P.prop_col
        b.box((0.27, 0.18, 0.1), (0, 0, 0.05), col=lambda q: mix(tin, scale(tin, 0.6), max(0, vnoise(q, 12, 1))),
              chamfer=0.012)
        b.box((0.275, 0.185, 0.02), (0, 0, 0.1), col=scale(tin, 0.8), chamfer=0.006)
        b.path([(-0.05, 0, 0.11), (-0.04, 0, 0.135), (0.04, 0, 0.135), (0.05, 0, 0.11)], 0.006, 4, col=IRON, up=(0, 1, 0))
        b.box((0.03, 0.008, 0.03), (0, -0.092, 0.07), col=BRASS, chamfer=0.004)
        # roll of tickets
        with b.at(T(0.085, 0.02, 0.135), R("X", 90)):
            b.lathe([(0.015, -0.02), (0.04, -0.02), (0.04, 0.02), (0.015, 0.02)], 8, col=c.P.prop_col2, smooth=False)
        b.box((0.035, 0.09, 0.004), (0.085, -0.03, 0.115), col=c.P.prop_col2)


def p_duffel(c, b):
    P = c.P
    cen = Vector((0, -0.25, LAP + 0.115))
    with b.group("prop"), b.at(T(*cen)):
        col = P.prop_col
        prof = [(-0.27, 0.3), (-0.25, 0.85), (-0.12, 1.0), (0.12, 1.02), (0.25, 0.86), (0.27, 0.3)]
        with b.at(R("Y", 90)):
            b.loft([ring(f * 0.125, f * 0.14, x, 10, 2.8) for x, f in prof],
                   lambda q: mix(col, scale(col, 0.75), 0.5 + 0.5 * vnoise(q, 10, 4)))
        for x in (-0.13, 0.13):
            with b.at(T(x, 0, 0), R("Y", 90)):
                b.loft([ring(0.132, 0.147, -0.016, 10, 2.8), ring(0.132, 0.147, 0.016, 10, 2.8)], P.prop_col2,
                       caps=(False, False))
        b.box((0.42, 0.012, 0.012), (0, 0, 0.127), col=IRON)                      # zip
        b.path([(-0.13, -0.05, 0.12), (-0.07, -0.08, 0.2), (0.07, -0.08, 0.2), (0.13, -0.05, 0.12)], 0.011, 4,
               col=P.prop_col2, up=(0, 1, 0))
        b.box((0.07, 0.004, 0.045), (0.2, -0.142, 0.01), col=PAPER)              # luggage tag


def p_med_bag(c, b):
    P = c.P
    cen = Vector((0, -0.27, LAP))
    with b.group("prop"), b.at(T(*cen)):
        b.box((0.32, 0.17, 0.2), (0, 0, 0.1), col=P.prop_col, chamfer=0.03, taper=(0.86, 0.7))
        b.box((0.33, 0.03, 0.02), (0, 0, 0.2), col=IRON, chamfer=0.006)
        b.path([(-0.07, 0, 0.2), (-0.05, 0, 0.255), (0.05, 0, 0.255), (0.07, 0, 0.2)], 0.009, 4, col=scale(P.prop_col, 0.5),
               up=(0, 1, 0))
        for sz in ((0.085, 0.006, 0.026), (0.026, 0.006, 0.085)):
            b.box(sz, (0, -0.088, 0.1), col=P.prop_col2)


def p_doc_case(c, b):
    P = c.P
    cen = Vector((0, -0.28, LAP))
    with b.group("prop"), b.at(T(*cen), R("X", 3)):
        b.box((0.36, 0.26, 0.055), (0, 0, 0.0275), col=P.prop_col, chamfer=0.012)
        b.box((0.365, 0.02, 0.012), (0, -0.125, 0.03), col=scale(P.prop_col, 0.6))
        for x in (-0.11, 0.11):
            b.box((0.028, 0.012, 0.03), (x, -0.132, 0.03), col=BRASS, chamfer=0.004)
        b.path([(-0.05, -0.135, 0.03), (-0.04, -0.165, 0.03), (0.04, -0.165, 0.03), (0.05, -0.135, 0.03)], 0.007, 4,
               col=scale(P.prop_col, 0.6), up=(0, 0, 1))
        # one sheet squared on top, and a pen exactly parallel to it
        b.box((0.19, 0.25, 0.004), (-0.06, 0.0, 0.058), col=PAPER)
        b.tube((0.1, -0.09, 0.062), (0.1, 0.06, 0.062), 0.006, 0.006, 5, col=P.prop_col2)


def p_books(c, b):
    P = c.P
    rng = random.Random(P.seed)
    cen = Vector((0, -0.27, LAP))
    with b.group("prop"), b.at(T(*cen)):
        z = 0
        for i, col in enumerate((srgb("#2d5d8a"), srgb("#a2452c"), srgb("#3f7d5a"), PAPER, srgb("#6b4a7a"))):
            with b.at(T(rng.uniform(-0.012, 0.012), rng.uniform(-0.01, 0.01), z), R("Z", rng.uniform(-7, 7))):
                b.box((0.2, 0.27, 0.022), (0, 0, 0.011), col=col, chamfer=0.003)
                b.box((0.192, 0.262, 0.016), (0.006, 0, 0.011), col=PAPER)
            z += 0.023
        b.box((0.012, 0.3, 0.01), (0.03, 0, z + 0.004), col=P.prop_col2)      # ruler


def p_cooler(c, b):
    P = c.P
    cen = Vector((0, -0.28, LAP))
    with b.group("prop"), b.at(T(*cen)):
        b.box((0.36, 0.24, 0.16), (0, 0, 0.08), col=P.prop_col, chamfer=0.02)
        b.box((0.37, 0.25, 0.05), (0, 0, 0.183), col=P.prop_col2, chamfer=0.016)
        b.path([(-0.18, 0, 0.13), (-0.195, 0, 0.25), (0.195, 0, 0.25), (0.18, 0, 0.13)], 0.01, 4, col=WHITE, up=(0, 1, 0))
        b.box((0.06, 0.01, 0.03), (0, -0.126, 0.15), col=WHITE, chamfer=0.004)
        # a fish tail that would not fit under the lid
        b.add([(0.1, -0.125, 0.16), (0.17, -0.14, 0.21), (0.13, -0.14, 0.16), (0.17, -0.14, 0.11)],
              [[0, 1, 2], [0, 2, 3]], srgb("#8fa3a8"), orient=(0.13, 0, 0.16))


def p_dinner(c, b):
    """Nengi's stacked dinner tin (variant node)."""
    P = c.P
    cen = Vector((0, -0.26, LAP))
    tin = srgb("#aeb4b2")
    with b.group("prop"), b.at(T(*cen)):
        for i in range(3):
            b.lathe([(0, i * 0.075), (0.085, i * 0.075), (0.09, i * 0.075 + 0.035), (0.085, i * 0.075 + 0.07),
                     (0, i * 0.075 + 0.07)], 10,
                    col=lambda q: mix(tin, scale(tin, 0.6), max(0, vnoise(q, 14, 5))))
        b.lathe([(0.088, 0.225), (0.06, 0.245), (0, 0.25)], 10, col=scale(tin, 0.9))
        b.path([(-0.096, 0, 0.02), (-0.1, 0, 0.3), (-0.03, 0, 0.33), (0.03, 0, 0.33), (0.1, 0, 0.3), (0.096, 0, 0.02)],
               0.006, 4, col=IRON, up=(0, 1, 0))
        b.box((0.08, 0.022, 0.022), (0, 0, 0.332), col=srgb("#7a2f2a"), chamfer=0.007)
        b.box((0.2, 0.02, 0.012), (0, 0, 0.012), col=IRON)


def p_letter(c, b):
    w = c.wrists
    mid = (w[1] + w[-1]) / 2 + Vector((0, -0.07, 0.03))
    with b.group("prop"), b.at(T(*mid), R("X", -55)):
        b.box((0.2, 0.11, 0.005), col=PAPER)
        b.add([(-0.1, -0.055, 0.004), (0.1, -0.055, 0.004), (0, 0.01, 0.004)], [[0, 1, 2]], scale(PAPER, 0.85),
              orient=(0, 0, -1))
        b.box((0.03, 0.03, 0.002), (0, 0.0, 0.0045), col=srgb("#8a2f2a"))


def p_torch(c, b):
    """Boma: a long torch in the right hand, the gate keys in the left."""
    hr_ = c.wrists[-1] + c.fdir[-1] * 0.06
    with b.group("hand_r"), b.at(align_z(hr_ + Vector((0, 0.05, 0.035)), hr_ + Vector((0.02, -0.25, -0.02)))):
        b.tube((0, 0, -0.04), (0, 0, 0.2), 0.022, 0.022, 8, col=IRON)
        b.lathe([(0.022, 0.2), (0.042, 0.24), (0.042, 0.275), (0, 0.275)], 8, col=srgb("#8f989a"))
        b.lathe([(0, 0.276), (0.036, 0.276)], 8, col=srgb("#f1e2b8"), smooth=False, flip=True)
    hl = c.wrists[1] + c.fdir[1] * 0.07
    with b.group("hand_l"), b.at(T(*(hl + Vector((0, -0.01, -0.035)))), R("Y", 90), R("X", 15)):
        b.torus(0.04, 0.005, 10, 3, col=BRASS)
        for i, a in enumerate((-25, 5, 35)):
            with b.at(R("Z", 90 + a), T(0.04, 0, 0)):
                b.box((0.09, 0.018, 0.005), (0.05, 0, 0), col=srgb("#9a9d98") if i else BRASS)
                b.box((0.02, 0.03, 0.005), (0.09, 0.012, 0), col=srgb("#9a9d98") if i else BRASS)


def p_notebook(c, b):
    hr_ = c.wrists[-1] + c.fdir[-1] * 0.07
    with b.group("hand_r"), b.at(T(*(hr_ + Vector((0.01, -0.03, 0.035)))), R("X", -35), R("Z", -12)):
        b.box((0.12, 0.17, 0.016), col=c.P.prop_col, chamfer=0.003)
        b.box((0.112, 0.162, 0.012), (0.004, 0, 0.003), col=PAPER)
        for i in range(6):
            with b.at(T(-0.045 + i * 0.018, 0.085, 0.002), R("Y", 90)):
                b.torus(0.011, 0.0025, 5, 3, col=IRON)
        b.tube((0.03, -0.07, 0.014), (0.06, 0.07, 0.014), 0.005, 0.005, 5, col=c.P.prop_col2)


def p_flask(c, b):
    hr_ = c.wrists[-1] + c.fdir[-1] * 0.06
    with b.group("hand_r"), b.at(T(hr_.x, hr_.y - 0.01, LAP)):
        col = c.P.prop_col
        b.lathe([(0, 0), (0.048, 0), (0.05, 0.02), (0.05, 0.2), (0.04, 0.23), (0.032, 0.24)], 10, col=col)
        b.lathe([(0.036, 0.24), (0.04, 0.3), (0.03, 0.31), (0, 0.31)], 10, col=c.P.prop_col2)
        b.lathe([(0.051, 0.06), (0.051, 0.085)], 10, col=c.P.prop_col2)
        b.path([(0.05, 0, 0.21), (0.085, 0, 0.19), (0.085, 0, 0.11), (0.05, 0, 0.09)], 0.008, 4, col=IRON, up=(0, 1, 0))


def p_paddle(c, b):
    P = c.P
    hr_ = c.wrists[-1] + c.fdir[-1] * 0.06
    foot_ = Vector((hr_.x - 0.03, hr_.y - 0.08, -P.shin))
    top = foot_ + (hr_ - foot_).normalized() * 1.18
    wood = srgb("#b98c58")
    with b.group("prop"):
        b.tube(foot_, top, 0.017, 0.015, 6, col=lambda q: mix(wood, scale(wood, 0.7), 0.5 + 0.5 * vnoise(q, 9, 1)))
        with b.at(align_z(top, top + (top - foot_))):
            b.loft([ring(0.02, 0.012, -0.05, 8, 2), ring(0.085, 0.01, 0.12, 8, 2.6), ring(0.095, 0.009, 0.3, 8, 2.6),
                    ring(0.06, 0.008, 0.38, 8, 2.2)], c.P.prop_col)
            b.loft([ring(0.097, 0.011, 0.24, 8, 2.6), ring(0.097, 0.011, 0.28, 8, 2.6)], c.P.prop_col2,
                   caps=(False, False))


PROPS = {
    # name: (builder, wrist targets or None, built before the arms?)
    "none": (None, {}, True),
    "basket": (p_basket, {1: (0.225, -0.24, LAP + 0.14), -1: (-0.225, -0.25, LAP + 0.14)}, True),
    "cash_tin": (p_cash_tin, {1: (0.13, -0.3, LAP + 0.13)}, True),
    "duffel": (p_duffel, {1: (0.2, -0.33, LAP + 0.24), -1: (-0.2, -0.33, LAP + 0.24)}, True),
    "med_bag": (p_med_bag, {1: (0.1, -0.36, LAP + 0.2), -1: (-0.1, -0.36, LAP + 0.2)}, True),
    "doc_case": (p_doc_case, {1: (0.05, -0.3, LAP + 0.085), -1: (-0.05, -0.33, LAP + 0.1)}, True),
    "books": (p_books, {1: (0.13, -0.3, LAP + 0.14), -1: (-0.13, -0.3, LAP + 0.14)}, True),
    "cooler": (p_cooler, {1: (0.2, -0.36, LAP + 0.13), -1: (-0.2, -0.36, LAP + 0.13)}, True),
    "letter": (p_letter, {1: (0.07, -0.36, LAP + 0.1), -1: (-0.07, -0.36, LAP + 0.1)}, False),
    "torch": (p_torch, {}, False),
    "notebook": (p_notebook, {}, False),
    "flask": (p_flask, {-1: (-0.17, -0.36, LAP + 0.2)}, False),
    "paddle": (p_paddle, {-1: (-0.3, -0.3, 0.42)}, False),
}


# ----------------------------------------------------------------------------
# variants: extra skinned meshes the engine shows or hides
# ----------------------------------------------------------------------------

def v_cap(c, b):
    """Captain Preye's cap on Tari's head."""
    with b.at(c.Mh), b.group("head"):
        _peaked(b, c.P.head_r, c.hc, srgb("#27364a"), srgb("#141a22"), INK)


def v_soaked(c, b):
    """Wet through: dark shoulders and hems, hair flat, drips."""
    P, tor, th = c.P, c.tor, c.P.torso_h
    wet = scale(P.top_col, 0.42)
    with b.at(c.Mt), b.group("torso"):
        tor.band(b, 0.62 * th, 0.985 * th, wet, out=0.007, n=12, steps=2)
        tor.band(b, 0.3 * th, 0.62 * th, wet, out=0.007, n=6, a0=-140, a1=-40, steps=1)
    with b.at(c.Mh), b.group("head"):
        if P.hair != "bald":
            c.hs.band(b, c.hc.z + P.head_r * 0.45, c.hc.z + P.head_r * 0.97, scale(P.hair_col, 0.6), out=0.006, n=10,
                      steps=2)
        for sx in (-1, 1):       # water running down the face
            p = c.face(sx * P.head_r * 0.6, -P.head_r * 0.2, 0.004)
            b.box((0.008, 0.004, 0.05), tuple(p), col=srgb("#9fc0c4"))
    for sx in (1, -1):
        hip, knee, sole = c.legs[sx]
        d = (sole - knee).normalized()
        with b.group("shins"):
            b.tube(sole - d * 0.3, sole - d * 0.06, 0.07, 0.068, 8, col=scale(P.bottom_col, 0.45), caps=False)
        with b.group("arm_" + ("l" if sx > 0 else "r")):
            wr, dd = c.wrists[sx], c.fdir[sx]
            b.tube(wr - dd * 0.2, wr - dd * 0.01, 0.062, 0.052, 8, col=wet, caps=False)


def v_mud(c, b):
    """Kunle from tomorrow: mud to the knees, and up one side of the jacket."""
    P, tor, th, rng = c.P, c.tor, c.P.torso_h, c.rng
    mud = srgb("#5a4632")
    for sx in (1, -1):
        hip, knee, sole = c.legs[sx]
        d = (sole - knee).normalized()
        with b.group("shins"):
            b.tube(sole - d * 0.36, sole - d * 0.05, 0.073, 0.068, 8, col=lambda q: mix(mud, scale(mud, 0.6), max(0, vnoise(q, 20, 1))),
                   caps=False)
            with b.at(T(*sole), R("Z", sx * -9)):
                b.box((0.108, 0.285, 0.06), (0, -0.07, 0.035), col=mud, chamfer=0.02)
    with b.at(c.Mt), b.group("torso"):
        for _ in range(9):
            x = rng.uniform(-0.15, 0.17)
            z = rng.uniform(0.05, 0.6) * th
            r = rng.uniform(0.018, 0.045)
            p = tor.front(x, z, 0.014)
            b.poly([p + Vector((r * math.cos(a) * rng.uniform(0.7, 1.2), 0, r * math.sin(a) * rng.uniform(0.7, 1.3)))
                    for a in [2 * math.pi * i / 6 for i in range(6)]], vary(rng, mud, 0.15), orient=p + Vector((0, 1, 0)))
        tor.band(b, -0.01, 0.16 * th, mud, out=0.014, n=7, a0=-150, a1=-60)
    with b.at(c.Mh), b.group("head"):
        p = c.face(P.head_r * 0.55, -P.head_r * 0.3, 0.004)
        b.poly([p + Vector((0.016 * math.cos(a), 0, 0.022 * math.sin(a))) for a in [2 * math.pi * i / 5 for i in range(5)]],
               mud, orient=c.hc)


def v_bandages(c, b):
    for sx in (1, -1):
        wr, d = c.wrists[sx], c.fdir[sx]
        with b.group("hand_" + ("l" if sx > 0 else "r")), b.at(align_z(wr, wr + d)):
            b.box((0.104, 0.06, 0.125), (0, 0, 0.05), col=WHITE, chamfer=0.022, taper=(0.86, 0.9))
            b.box((0.042, 0.048, 0.07), (-sx * 0.054, -0.004, 0.04), col=scale(WHITE, 0.95), chamfer=0.014)
            for z in (0.01, 0.045, 0.08):
                b.box((0.108, 0.064, 0.006), (0, 0, z), col=scale(WHITE, 0.8))
            b.tube((0, 0, -0.05), (0, 0, 0.0), 0.047, 0.046, 8, col=WHITE, caps=False)
            b.box((0.03, 0.01, 0.03), (0.0, 0.034, 0.05), col=srgb("#9a5a4a"))       # something seeping through


def v_wet_sleeves(c, b):
    P = c.P
    wet = srgb("#7f97a0")
    for sx in (1, -1):
        wr, d, el, sh = c.wrists[sx], c.fdir[sx], c.elbows[sx], c.shoulders[sx]
        with b.group("arm_" + ("l" if sx > 0 else "r")):
            b.tube(sh.lerp(el, 0.55), el, 0.068, 0.066, 8, col=wet, caps=False)
            b.tube(el, wr - d * 0.03, 0.058, 0.05, 8, col=wet)
    with b.at(c.Mt), b.group("torso"):
        c.tor.band(b, 0.1 * P.torso_h, 0.42 * P.torso_h, wet, out=0.008, n=6, a0=-135, a1=-45)


def v_coat(c, b):
    """Halima's travelling coat over her shoulders (tonight's Halima)."""
    P, th = c.P, c.P.torso_h
    col = srgb("#4a3f3a")
    cape = Stack([(0.02 * th, P.hip_w / 2 + 0.05, 0.19, 0, 0.03), (0.5 * th, P.shoulder_w / 2 + 0.085, 0.17, 0, 0.0),
                  (0.9 * th, P.shoulder_w / 2 + 0.07, 0.125, 0, -P.slouch), (1.0 * th, P.shoulder_w * 0.36, 0.1, 0, -P.slouch)], 2.5)
    with b.at(c.Mt), b.group("torso"):
        cape.band(b, 0.02 * th, 0.5 * th, col, out=0.0, n=12, a0=-62, a1=242, two_sided=scale(col, 0.5))
        cape.band(b, 0.5 * th, 0.9 * th, col, out=0.0, n=12, a0=-70, a1=250, two_sided=scale(col, 0.5))
        cape.band(b, 0.9 * th, 1.0 * th, col, out=0.0, n=12, a0=-76, a1=256, two_sided=scale(col, 0.5))
        for a in (-64, 244):
            b.path([cape.pt(a, 0.04 * th), cape.pt(a + (-4 if a < 0 else 4), 0.5 * th), cape.pt(a + (-8 if a < 0 else 8), 0.92 * th)],
                   0.012, 4, col=scale(col, 1.25), up=(0, 1, 0))


def v_tired(c, b):
    P, hr = c.P, c.P.head_r
    with b.at(c.Mh), b.group("head"):
        for sx in (-1, 1):
            ex, ez = sx * hr * 0.36, hr * 0.10
            pts = [c.face(ex - 0.022, ez - 0.026, 0.0045), c.face(ex + 0.022, ez - 0.026, 0.0045),
                   c.face(ex + 0.016, ez - 0.04, 0.0045), c.face(ex - 0.016, ez - 0.04, 0.0045)]
            b.add(pts, [[0, 1, 2, 3]], scale(P.skin, 0.6), orient=c.hc)
            # heavy lids
            pts = [c.face(ex - 0.018, ez + 0.006, 0.0045), c.face(ex + 0.018, ez + 0.006, 0.0045),
                   c.face(ex + 0.016, ez + 0.022, 0.0045), c.face(ex - 0.016, ez + 0.022, 0.0045)]
            b.add(pts, [[0, 1, 2, 3]], scale(P.skin, 0.85), orient=c.hc)
        # a strand of the veil come loose
        b.box((0.012, 0.01, 0.09), tuple(c.face(hr * 0.72, -hr * 0.6, 0.012)), col=scale(P.hat_col, 0.8))


def v_belly(c, b):
    P, th = c.P, c.P.torso_h
    col = P.top_col
    with b.at(c.Mt), b.group("torso"):
        ball(b, (0, -0.125 - P.slouch * 0.3, 0.2 * th + 0.085), 0.215, 12, 7,
             lambda q: mix(col, scale(col, 0.82), 0.5 + 0.5 * vnoise(q, 9.0, P.seed)), squash=(0.92, 1.0, 1.0))


def v_newborn(c, b):
    P, th = c.P, c.P.torso_h
    cloth = srgb("#e9e2d2")
    cen = Vector((0.0, -0.2, 0.2 * th + 0.11))
    with b.group("prop"), b.at(T(*cen), R("Z", 8), R("Y", -14)):
        prof = [(-0.17, 0.35), (-0.13, 0.8), (-0.02, 1.0), (0.1, 0.9), (0.17, 0.5)]
        with b.at(R("Y", 90)):
            b.loft([ring(f * 0.085, f * 0.09, x, 9, 2.4) for x, f in prof],
                   lambda q: mix(cloth, srgb("#9fc0c4"), 0.5 * (math.sin(q.x * 90) > 0.6)))
        ball(b, (0.19, -0.01, 0.02), 0.062, 8, 5, scale(P.skin, 1.1))
        ball(b, (0.2, 0.0, 0.035), 0.064, 8, 4, srgb("#9fc0c4"), squash=(1, 1, 0.7))     # knitted cap
        b.box((0.02, 0.004, 0.006), (0.185, -0.062, 0.022), col=INK)      # eyes shut, two short lines
        b.box((0.02, 0.004, 0.006), (0.215, -0.056, 0.022), col=INK)
        b.tube((-0.05, -0.085, 0.01), (-0.02, -0.1, 0.025), 0.017, 0.015, 5, col=scale(P.skin, 1.1))   # a fist out


def v_dinner(c, b):
    p_dinner(c, b)


def v_shoe(c, b):
    pass    # geometry is added by foot() into this builder


VARIANTS = {"cap": v_cap, "soaked": v_soaked, "mud": v_mud, "bandages": v_bandages, "wet_sleeves": v_wet_sleeves,
            "coat": v_coat, "tired": v_tired, "belly": v_belly, "newborn": v_newborn, "dinner": v_dinner,
            "shoe": v_shoe}


# ----------------------------------------------------------------------------
# the cast.  ids are the story's (story/state.ink).
# ----------------------------------------------------------------------------

def _c(h):
    return srgb(h)


PEOPLE = {}


def _add(**kw):
    PEOPLE[kw["name"]] = Person(**kw)


_add(name="risi", seed=11, shoulder_w=0.44, hip_w=0.50, belly=0.055, bust=0.035, torso_h=0.48, slouch=0.035,
     head_r=0.122, lean=-3, knee_spread=0.03,
     skin=_c("#5a3927"), top="buba", top_col=_c("#b4533e"), top_col2=_c("#e2c9a0"), sleeve="wide",
     bottom="wrapper", bottom_col=_c("#27376f"), bottom_col2=_c("#c9b68a"), pattern="check",
     headwear="headtie", hat_col=_c("#7b2a49"), hat_col2=_c("#b9556a"), prop="basket", prop_col=_c("#e9e6da"),
     prop_col2=_c("#2d5d8a"), shoe_col=_c("#3b2a20"), brow_tilt=-0.1, age=0.8, stand_arms=0,
     notes="Mama Risi. Sits square and planted, the covered basket hugged on her knees.")

_add(name="dauda", seed=12, shoulder_w=0.40, hip_w=0.37, belly=0.045, torso_h=0.5, slouch=0.055, lean=7,
     head_pitch=6, head_yaw=-12, knee_spread=0.07, shin_l=8, shin_r=-6, arm_r="knee",
     skin=_c("#4f3222"), hair="short", hair_col=_c("#8d8a84"), top="shirt", top_col=_c("#6f7d5a"), top_col2=_c("#d8cfb0"),
     sleeve="long", bottom="trousers", bottom_col=_c("#4a3d33"), footwear="sandals", shoe_col=_c("#2a211c"),
     headwear="kufi", hat_col=_c("#d9cfb4"), hat_col2=_c("#8a3a2a"), beard=_c("#9a968e"), moustache=_c("#9a968e"),
     age=0.9, prop="cash_tin", prop_col=_c("#4d6b5f"), prop_col2=_c("#c9896a"), stand_arms=0,
     variants=(("var_bandages", "bandages", False),),
     notes="Ticket seller. Leans on his knee over the cash tin, head a little turned away.")

_add(name="girl", seed=13, scale=0.76, shin=0.42, shoulder_w=0.36, hip_w=0.34, torso_h=0.47, bulk=0.022, slouch=0.0,
     lean=-2, head_r=0.124, head_pitch=4, knee_spread=0.035, shin_l=2, shin_r=2, arm_l="lap", arm_r="lap",
     skin=_c("#5b3b29"), top="coat", top_col=_c("#4d6475"), sleeve="long", bottom="trousers", bottom_col=_c("#2b2f3a"),
     footwear="boots", shoe_col=NENGI_YELLOW, shoe_size=1.14, headwear="hood", face_shade=0.5, hair="short",
     notes="Night 1. Hood up, face in its shadow, very straight, hands together in her lap, boots a size too big.")

_add(name="nengi", seed=14, scale=0.72, shin=0.42, shoulder_w=0.34, hip_w=0.32, torso_h=0.45, slouch=0.01, lean=6,
     head_r=0.128, head_yaw=14, head_roll=6, knee_spread=0.03, shin_l=-26, shin_r=6, arm_l="seat", arm_r="seat",
     skin=_c("#5b3b29"), hair="puffs", hat_col=_c("#b4533e"), top="tee", top_col=_c("#d9d2bd"), top_col2=_c("#2f8a84"),
     sleeve="short", bottom="shorts", bottom_col=_c("#2f6f8a"), footwear="boots", shoe_col=NENGI_YELLOW,
     shoe_size=1.06, extras=("whistle",), brow_tilt=0.05, stand_arms=10,
     variants=(("var_dinner", "dinner", True),),
     notes="Aged 9. Perched on her hands at the edge of the seat, legs swinging, head cocked: a question coming.")

_add(name="kunle", seed=15, shoulder_w=0.44, hip_w=0.36, torso_h=0.52, slouch=0.05, lean=16, head_pitch=14,
     knee_spread=0.09, shin_l=6, shin_r=6, arm_l="prop", arm_r="prop",
     skin=_c("#5e3d2a"), hair="flat", top="suit", top_col=_c("#2a3348"), top_col2=_c("#7b2a3a"), sleeve="long",
     bottom="trousers", bottom_col=_c("#2a3348"), footwear="shoes", shoe_col=_c("#1d1a18"), prop="letter",
     brow_tilt=0.25, stand_arms=20, variants=(("var_mud", "mud", False),),
     notes="Elbows toward his knees, head down over the letter. var_mud = kunle2, the muddy wedding suit.")

_add(name="ifeoma", seed=16, shoulder_w=0.37, hip_w=0.40, bust=0.02, torso_h=0.49, slouch=0.02, lean=-4, lean_side=-5,
     head_yaw=-38, head_pitch=-2, knee_spread=0.0, shin_l=14, shin_r=14, feet_in=0.05,
     skin=_c("#6a452f"), hair="braids", hat_col=_c("#c9b68a"), top="gown", top_col=_c("#2f6b55"), top_col2=_c("#d9c79a"),
     sleeve="short", bottom="skirt", bottom_col=_c("#2f6b55"), bottom_col2=_c("#d9c79a"), pattern="check",
     footwear="sandals", shoe_col=_c("#7a3b2a"), prop="duffel", prop_col=_c("#8a4a35"), prop_col2=_c("#3a2a22"),
     stand_arms=0, notes="Arms round the packed bag, knees together, looking away over her shoulder at the shore.")

_add(name="ese", seed=17, shoulder_w=0.38, hip_w=0.40, bust=0.02, torso_h=0.5, slouch=0.045, lean=9, head_pitch=10,
     knee_spread=0.0, shin_l=10, shin_r=10,
     skin=_c("#57382a"), hair="bun", top="uniform", top_col=_c("#e4e6e2"), top_col2=_c("#2f7f8a"), sleeve="short",
     bottom="skirt", bottom_col=_c("#e4e6e2"), footwear="shoes", shoe_col=_c("#d9d8d0"), headwear="nurse",
     hat_col=_c("#eceee8"), hat_col2=_c("#2f7f8a"), prop="med_bag", prop_col=_c("#3f4a55"), prop_col2=_c("#d8d6cc"),
     eyes="tired", stand_arms=0, variants=(("var_wet_sleeves", "wet_sleeves", False),),
     notes="Nurse. Tired forward hunch, both hands on the bag handle. var_wet_sleeves for night 4.")

_add(name="boma", seed=18, shoulder_w=0.43, hip_w=0.40, bust=0.015, torso_h=0.51, slouch=0.02, lean=-8, lean_side=7, head_yaw=18,
     knee_spread=0.15, shin_l=-16, shin_r=4, arm_l="seat", arm_r="knee",
     skin=_c("#54362a"), hair="short", top="vest", top_col=_c("#5d6d7a"), top_col2=_c("#c4562c"), sleeve="long",
     bottom="trousers", bottom_col=_c("#39424d"), footwear="shoes", shoe_col=_c("#2b2420"), headwear="hardhat",
     hat_col=_c("#e3e1d6"), hat_col2=_c("#c4562c"), prop="torch", extras=("lanyard",), prop_col2=_c("#2d5d8a"),
     brow_tilt=-0.15, stand_arms=30,
     notes="Gate operator. Sits back propped on one hand (the keys under it), boots planted wide, torch across one knee.")

_add(name="halima", seed=19, shoulder_w=0.37, hip_w=0.38, torso_h=0.51, slouch=0.0, lean=-3, knee_spread=0.0,
     shin_l=4, shin_r=4, feet_in=0.03,
     skin=_c("#7a5238"), hair="short", top="shirt", top_col=_c("#3a4654"), top_col2=_c("#c8ccd0"), sleeve="long",
     bottom="skirt", bottom_col=_c("#2c3440"), footwear="shoes", shoe_col=_c("#1f1c1a"), headwear="hijab",
     hat_col=_c("#8a94a8"), glasses=True, prop="doc_case", prop_col=_c("#6b4630"), prop_col2=_c("#1f3a5a"),
     brow_tilt=-0.1, stand_arms=0,
     variants=(("var_coat", "coat", False), ("var_tired", "tired", False)),
     notes="Inspector. Upright, knees and feet together, hands flat on the document case. "
           "halima = var_coat on; halima2 (tomorrow) = var_coat off, var_tired on.")

_add(name="sunny", seed=20, shoulder_w=0.42, hip_w=0.37, belly=0.03, torso_h=0.5, slouch=0.0, lean=-13, lean_side=6,
     head_yaw=18, head_roll=-5, knee_spread=0.11, shin_l=-34, shin_r=-8, arm_l="rail", arm_r="knee",
     skin=_c("#5f3f2c"), hair="short", top="shirt", top_col=_c("#6b3a7a"), top_col2=_c("#d9b48a"), sleeve="short",
     bottom="trousers", bottom_col=_c("#cfc6ad"), footwear="shoes", shoe_col=_c("#6b3a25"), headwear="fedora",
     hat_col=_c("#3a2f35"), hat_col2=_c("#a2452c"), moustache=_c("#15110f"), extras=("headphones",),
     prop="notebook", prop_col=_c("#a2452c"), prop_col2=_c("#a2452c"), stand_arms=25,
     notes="Radio host. Lounges back with an arm along the rail, one leg stretched out, notebook on his knee.")

_add(name="wariso", seed=21, shoulder_w=0.46, hip_w=0.44, belly=0.09, torso_h=0.52, slouch=0.01, lean=-5,
     head_r=0.12, head_pitch=-4, knee_spread=0.2, shin_l=-4, shin_r=-4, arm_l="knee", arm_r="knee",
     skin=_c("#6b4630"), hair="bald", top="suit", top_col=_c("#d6cdb6"), top_col2=_c("#1f6b6b"), sleeve="long",
     bottom="trousers", bottom_col=_c("#d6cdb6"), footwear="shoes", shoe_col=_c("#5a3320"), extras=("watch",),
     moustache=_c("#8d8a84"), age=0.7, stand_arms=30,
     variants=(("shoe_l", "shoe", True), ("var_soaked", "soaked", False)),
     notes="Resort owner. Takes up room: chin up, knees wide, a hand on each knee, the watch showing. "
           "Tomorrow's Wariso: var_soaked on, shoe_l off.")

_add(name="blessing", seed=22, shoulder_w=0.38, hip_w=0.44, bust=0.03, torso_h=0.5, slouch=0.0, lean=-12,
     head_pitch=6, head_roll=-4, knee_spread=0.07, shin_l=-10, shin_r=-10, arm_l="belly", arm_r="belly",
     skin=_c("#63402d"), hair="afro", top="gown", top_col=_c("#b98a9a"), top_col2=_c("#e8dcc8"), sleeve="short",
     bottom="wrapper", bottom_col=_c("#b98a9a"), bottom_col2=_c("#e8dcc8"), footwear="sandals",
     shoe_col=_c("#5a3b2a"), eyes="open",
     stand_arms=0, variants=(("var_belly", "belly", True), ("var_newborn", "newborn", False)),
     notes="Leans back, calm, both hands resting on her belly. blessing2 (tomorrow) = var_belly off, var_newborn on.")

_add(name="tari", seed=23, shoulder_w=0.40, hip_w=0.37, torso_h=0.51, slouch=0.03, lean=5, knee_spread=0.06,
     shin_l=4, shin_r=-8, arm_l="knee", arm_r="knee",
     skin=_c("#5d3d2b"), hair="short", top="shirt", top_col=_c("#3f7f7a"), top_col2=_c("#a2452c"), sleeve="short",
     bottom="trousers", bottom_col=_c("#3a3f48"), footwear="sandals", shoe_col=_c("#2a211c"),
     extras=("neckerchief", "pencil"), stand_arms=-18,
     variants=(("cap", "cap", False), ("var_soaked", "soaked", False)),
     notes="The pilot. Use the `stand` pose at the wheel. Loose work shirt, neckerchief, pencil behind the ear; "
           "built to read as neither a man nor a woman. tari2 (tomorrow) = cap + var_soaked on, and play `sit_tired`.")

_add(name="ebi", seed=24, shoulder_w=0.39, hip_w=0.36, belly=0.03, torso_h=0.47, slouch=0.07, lean=12, head_pitch=4,
     knee_spread=0.1, shin_l=6, shin_r=6,
     skin=_c("#4a2f22"), hair="short", hair_col=_c("#9a968e"), top="singlet", top_col=_c("#d6d2c4"), sleeve="none",
     bottom="wrapper", bottom_col=_c("#5a4a7a"), bottom_col2=_c("#c9b68a"), pattern="stripe", footwear="bare",
     headwear="straw", hat_col=_c("#c2a36a"), hat_col2=_c("#9a7c4a"), beard=_c("#a8a49c"), age=0.95,
     prop="cooler", prop_col=_c("#3f6f9a"), prop_col2=_c("#e6e4da"), stand_arms=0,
     notes="Papa Ebi, old fisherman. Bent over his cooler under a wide straw hat, bare feet.")

_add(name="zainab", seed=25, shoulder_w=0.37, hip_w=0.37, torso_h=0.5, slouch=0.01, lean=2, head_yaw=-8,
     knee_spread=0.0, shin_l=18, shin_r=18, feet_in=0.13,
     skin=_c("#6e4a33"), hair="bun", top="tee", top_col=_c("#e6e4da"), top_col2=_c("#6f7a4a"), sleeve="short",
     bottom="trousers", bottom_col=_c("#8a8458"), footwear="boots", shoe_col=_c("#a8552c"), shoe_size=0.9,
     headwear="cap", hat_col=_c("#8a8458"), hat_col2=_c("#3f7d5a"), glasses=False, prop="books",
     prop_col2=_c("#c9b68a"), stand_arms=0,
     notes="Corper Zainab. Khaki cap and trousers, white tee, ankles crossed under the seat, exercise books on her lap.")

_add(name="felix", seed=26, shoulder_w=0.48, hip_w=0.42, belly=0.05, torso_h=0.53, slouch=0.02, lean=-2,
     head_r=0.118, knee_spread=0.12, shin_l=-2, shin_r=-2, arm_l="cross", arm_r="prop",
     skin=_c("#4a2f24"), hair="short", top="shirt", top_col=_c("#27324a"), top_col2=_c("#c9b68a"), sleeve="short",
     bottom="trousers", bottom_col=_c("#1f2634"), footwear="shoes", shoe_col=_c("#15130f"), headwear="beret",
     hat_col=_c("#5a1f24"), hat_col2=_c("#b58d42"), moustache=_c("#15110f"), brow_tilt=-0.2, prop="flask",
     prop_col=_c("#4a6b4a"), prop_col2=_c("#d9d6c4"), stand_arms=20,
     notes="Night guard. The biggest person on the bench: square, knees wide, a flask upright on his knee.")

_add(name="tonye", seed=27, scale=1.02, shoulder_w=0.37, hip_w=0.32, torso_h=0.53, slouch=0.06, lean=10,
     head_r=0.11, head_yaw=-6, knee_spread=0.13, shin_l=-38, shin_r=20, arm_l="knee", arm_r="prop",
     skin=_c("#5b3a28"), hair="locs", top="tee", top_col=_c("#a2352c"), top_col2=_c("#e6e4da"), sleeve="short",
     bottom="shorts", bottom_col=_c("#22262e"), footwear="sandals", shoe_col=_c("#22262e"), prop="paddle",
     prop_col=_c("#b98c58"), prop_col2=_c("#2f8a84"), stand_arms=0,
     notes="17, all knees and elbows. Slumped with one leg thrown out, holding his paddle upright like a staff.")

_add(name="captain_preye", seed=28, shoulder_w=0.43, hip_w=0.39, torso_h=0.52, bulk=0.02, slouch=0.02, lean=0,
     knee_spread=0.07, arm_l="knee", arm_r="knee",
     skin=_c("#4f3324"), hair="short", hair_col=_c("#8d8a84"), top="coat", top_col=_c("#2a3140"), sleeve="long",
     bottom="trousers", bottom_col=_c("#22262e"), footwear="shoes", shoe_col=_c("#15130f"), headwear="peaked",
     hat_col=_c("#27364a"), beard=_c("#a8a49c"), age=0.9, stand_arms=30,
     notes="Tari's father, for the far-fog finale. Meant to be seen as a silhouette: long coat, beard, the cap.")


# ----------------------------------------------------------------------------


# How far down the upper arm the sleeve still follows the body a little, and the arm's share at the shoulder itself.
SHOULDER_SOFT = 0.11
SHOULDER_MIN = 0.3


def _seg_dist(p, a, b_):
    ab = b_ - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / max(ab.dot(ab), 1e-9)))
    return (p - (a + ab * t)).length


def split_limbs(c, builders, k):
    """Rigid weights for the joints added after the first rig: the forearms
    (everything past the elbow) and the right leg.  Cloth that spans both legs
    (a wrapper, a skirt) stays on the shared `legs` / `shins` bones."""
    long_cloth = c.P.bottom in ("wrapper", "skirt")
    for bb in builders:
        for i, g in enumerate(bb.vg):
            p = bb.v[i]
            if g in ("arm_l", "arm_r"):
                sx = 1 if g == "arm_l" else -1
                sh, el = c.shoulders[sx] * k, c.elbows[sx] * k
                along = (p - el).dot(c.fdir[sx])
                # Past the elbow, and nearer the forearm than the upper arm: with the arm bent double, the
                # shoulder end of a sleeve is "past the elbow" too, and must not swing with the forearm.
                fore = along > 0.0 and _seg_dist(p, el, el + c.fdir[sx] * 0.5 * k) <= _seg_dist(p, sh, el)
                if fore:
                    bb.vg[i] = "fore_" + g[-1]
                # The ring at the elbow itself bends with both bones, so a bent arm keeps its thickness.
                soft = 0.035 * k
                if abs(along) < soft and (p - el).length < 0.13 * k:
                    bb.blend = getattr(bb, "blend", [])
                    bb.blend.append((i, g, "fore_" + g[-1], 0.5 + 0.5 * along / soft))
                elif not fore:
                    # The top of the sleeve stays partly with the body, so a raised arm keeps a shoulder
                    # (a rigid sleeve swings its open end out of the body like a wing).
                    down = (p - sh).dot((el - sh).normalized())
                    reach = SHOULDER_SOFT * k
                    if down < reach:
                        bb.blend = getattr(bb, "blend", [])
                        bb.blend.append((i, "torso", g, SHOULDER_MIN + (1.0 - SHOULDER_MIN) * max(down, 0.0) / reach))
            elif g == "shins_cloth":
                bb.vg[i] = "shins"
            elif g == "shins":
                dl = _seg_dist(p, c.legs[1][1] * k, c.legs[1][2] * k)
                dr = _seg_dist(p, c.legs[-1][1] * k, c.legs[-1][2] * k)
                if dr < dl:
                    bb.vg[i] = "shin_r"
            elif g == "legs" and not long_cloth:
                dl = _seg_dist(p, c.legs[1][0] * k, c.legs[1][1] * k)
                dr = _seg_dist(p, c.legs[-1][0] * k, c.legs[-1][1] * k)
                if dr < dl:
                    bb.vg[i] = "leg_r"


def _gl(v):
    """A Blender vector in glTF axes (X left, Y up, Z the way they face)."""
    return Vector((v.x, v.z, -v.y))


def _rot(axis, rad):
    return Matrix.Rotation(rad, 3, axis)


def _deg3(m):
    """A rotation as the engine reads it: degrees (x, y, z) with matrix = Rx * Ry * Rz."""
    e = m.to_euler("ZYX")
    return tuple(round(math.degrees(a), 2) for a in (e.x, e.y, e.z))


def _for_blender(pose):
    """The same pose for lib.scene.apply_pose, whose Euler order is the other way round."""
    out = {}
    for bone, d in pose.items():
        d = dict(d)
        if "rot" in d and sum(1 for a in d["rot"] if abs(a) > 1e-6) > 1:
            rx, ry, rz = (math.radians(a) for a in d["rot"])
            e = (_rot("X", rx) @ _rot("Y", ry) @ _rot("Z", rz)).to_euler("XYZ")
            d["rot"] = tuple(math.degrees(a) for a in (e.x, e.y, e.z))
        out[bone] = d
    return out


def stand_legs(c):
    """The legs of the `stand` pose.  Sitting, the knees are apart and the shins lean back in to the
    feet; stood up as they are, that is a squat with the knees out.  So each thigh is first swung in
    under its hip and each shin set upright, feet pointing ahead.  Cloth that spans both legs
    (a wrapper, a skirt) hangs from the shared bones, so those legs only straighten."""
    P = c.P
    if P.bottom in ("wrapper", "skirt"):
        return {"legs": {"rot": (90, 0, 0)}, "shins": {"rot": (round(-90 - P.shin_l, 2), 0, 0)},
                "shin_r": {"rot": (round(-90 - P.shin_r, 2), 0, 0)}}
    up = _rot("X", math.radians(90))
    world, out = {}, {}
    for sx in (1, -1):
        hip, knee, sole = c.legs[sx]
        t = _gl(knee - hip)
        thigh = up @ _rot("Y", -math.atan2(t.x, t.z))          # the knee comes in under the hip, then the leg goes down
        s = _gl(sole - knee)
        lean = math.atan(s.x / s.y)                             # in the frontal plane
        s2 = _rot("Z", lean) @ s
        shin = _rot("X", math.atan(-s2.z / s2.y)) @ _rot("Z", lean)
        world[sx] = (thigh, shin)
    out["legs"] = {"rot": _deg3(world[1][0])}
    out["shins"] = {"rot": _deg3(world[1][0].inverted() @ world[1][1])}
    out["leg_r"] = {"rot": _deg3(world[1][0].inverted() @ world[-1][0])}
    out["shin_r"] = {"rot": _deg3(world[-1][0].inverted() @ world[-1][1])}
    return out


def build_person(P: Person, out, compress="draco"):
    sc.reset_scene()
    mats = sc.standard_materials()
    c = Ctx(P)
    b = c.b
    k = P.scale
    prop_fn, prop_targets, before = PROPS[P.prop]
    targets = {sx: v for sx, v in prop_targets.items()}
    with b.group("hips"), b.at(S(k)):
        for vb in c.vars.values():
            vb._stack = [b.M.copy()]
        c._root = b.M.copy()
        torso(c)
        head(c)
        legs(c)
        if prop_fn and before:
            prop_fn(c, b)
        arms(c, targets)
        if prop_fn and not before:
            prop_fn(c, b)
        for node, fn, _vis in P.variants:
            vb = c.vb(node)
            if not vb._stack or vb._stack[0] != c._root:
                vb._stack = [c._root.copy()]
            with vb.group("hips"):
                VARIANTS[fn](c, vb)
    builders = [b] + [c.vars[n] for n, _, _ in P.variants]
    split_limbs(c, builders, k)
    bake_ao([b], dist=0.3, strength=0.85, rays=10, tint=(0.35, 0.25, 0.3))
    for node, _, _ in P.variants:
        bake_ao([b, c.vars[node]], only=[c.vars[node]], dist=0.2, strength=0.5, rays=8, tint=(0.35, 0.25, 0.3))
    for bb in builders:
        bb.weather(0.04, 6.0, P.seed)
    one = {"paint": mats["paint"]}

    def skinned(bb, name):
        ob = bb.to_object(name, one)
        if len(ob.data.vertices) == len(bb.v):
            for i, up, fore, t in getattr(bb, "blend", []):
                for g in (up, fore):
                    if g not in ob.vertex_groups:
                        ob.vertex_groups.new(name=g)
                ob.vertex_groups[up].add([i], 1.0 - t, "REPLACE")
                ob.vertex_groups[fore].add([i], t, "REPLACE")
        return ob

    meshes = [skinned(b, P.name + "_mesh")]
    for node, _, vis in P.variants:
        ob = skinned(c.vars[node], node)
        ob["variant"] = True
        ob["default_visible"] = bool(vis)
        meshes.append(ob)
    hipL, kneeL, _ = c.legs[1]
    hipR, kneeR, _ = c.legs[-1]
    knee = (kneeL + kneeR) / 2
    bones = [
        ("hips", (0, 0, 0), None),
        ("legs", (0, 0.02 * k, HIP_Z * k), "hips"),
        ("shins", tuple(Vector((0, knee.y, knee.z)) * k), "legs"),
        ("leg_r", (0, 0.02 * k, HIP_Z * k), "legs"),
        ("shin_r", tuple(Vector((0, knee.y, knee.z)) * k), "leg_r"),
        ("prop", (0, -0.27 * k, LAP * k), "hips"),
        ("torso", (0, 0.02 * k, 0.05 * k), "hips"),
        ("head", tuple((c.Mt @ c.neck) * k), "torso"),
        ("arm_l", tuple(c.shoulders[1] * k), "torso"),
        ("fore_l", tuple(c.elbows[1] * k), "arm_l"),
        ("hand_l", tuple(c.wrists[1] * k), "fore_l"),
        ("arm_r", tuple(c.shoulders[-1] * k), "torso"),
        ("fore_r", tuple(c.elbows[-1] * k), "arm_r"),
        ("hand_r", tuple(c.wrists[-1] * k), "fore_r"),
    ]
    arm = sc.make_armature(P.name, bones, meshes)
    rise = k * (LT + P.shin) - P.seat_h
    poses = {
        "sit": {},
        "stand": {"hips": {"loc": (0, round(rise, 4), round(0.06 * k, 4))}, **stand_legs(c),
                  "torso": {"rot": (round(-P.lean * 0.7, 2), 0, 0)},
                  "arm_l": {"rot": (P.stand_arms, 0, 0)}, "arm_r": {"rot": (P.stand_arms, 0, 0)}},
    }
    if P.name == "tari":
        # The one from tomorrow: bowed, but not so far that the cap's brim hides the whole face.
        poses["sit_tired"] = {"torso": {"rot": (16, 0, 0)}, "head": {"rot": (12, 0, 4)},
                              "arm_l": {"rot": (-8, 0, 0)}, "arm_r": {"rot": (-8, 0, 0)}}
    sc.add_pose_clips(arm, {name: _for_blender(pose) for name, pose in poses.items()})
    arm["note"] = P.notes
    arm["poses"] = json.dumps(poses)
    arm["variants"] = json.dumps({n: bool(v) for n, _, v in P.variants})
    arm["seat_h"] = P.seat_h
    arm["scale"] = P.scale
    # Which way each hand's fingers and palm face in the rest pose (glTF axes), so the engine can
    # lay a palm flat or close a fist round the wheel.
    hands = {}
    for sx, side in ((1, "l"), (-1, "r")):
        q = Vector((0, 0, 1)).rotation_difference(c.fdir[sx].normalized())
        fz, py = q @ Vector((0, 0, 1)), q @ Vector((0, -1, 0))     # a resting hand lies palm down
        hands[side] = {"fingers": [round(fz.x, 4), round(fz.z, 4), round(-fz.y, 4)],
                       "palm": [round(py.x, 4), round(py.z, 4), round(-py.y, 4)]}
    arm["hands"] = json.dumps(hands)
    eye = c.Mh @ (c.hc + Vector((0, -P.head_r, 0.01)))
    sc.add_empty("eye_point", tuple(eye * k), 0, note="between the eyes (seated)")
    sc.add_empty("floor_point", (0, -0.4 * k, -P.seat_h), 0, note="the floor, in both poses")
    tris = {m.name: sum(len(p.vertices) - 2 for p in m.data.polygons) for m in meshes}
    stats = dict(triangles=sum(tris.values()), base=tris[P.name + "_mesh"], draw_calls=len(meshes))
    stats["bytes"] = sc.export_glb(out, compress=compress, animations=True)
    return stats


if __name__ == "__main__":
    a = sc.parse_args(dict(who="all", out="", compress="draco"))
    names = list(PEOPLE) if a.who == "all" else a.who.split(",")
    for who in names:
        out = a.out or os.path.join(REPO, "public", "models", "people", who + ".glb")
        print("PERSON", who, build_person(PEOPLE[who], out, a.compress))
