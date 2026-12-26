"""Build the ferry *Patience* -> public/models/ferry.glb

    python tools/blender/build_ferry.py            (bpy from pip, Python 3.13)
    blender -b -P tools/blender/build_ferry.py     (a Blender install)

Procedural and deterministic: no external assets, fixed seeds.

Blender space: +X starboard, +Y bow, +Z up, origin on the waterline at the
centre of the boat, 1 unit = 1 m.  In the exported glTF that becomes
+Y up, bow toward -Z, starboard +X.
"""
from __future__ import annotations

import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402,F401  (must come before mathutils with pip's bpy)
from mathutils import Vector  # noqa: E402

from lib import scene as sc  # noqa: E402
from lib.meshkit import (Builder, R, S, T, align_z, bake_ao, desat, lerp, mix,  # noqa: E402
                         ring, scale, smoothstep, srgb, vary, vnoise)

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))

# ----------------------------------------------------------------------------
# palette (sRGB hex -> linear).  NOTE: no saturated yellow anywhere on the
# boat.  That yellow belongs to Nengi's boots.
# ----------------------------------------------------------------------------
TEAL = srgb("#2f8a84")
TEAL_DARK = srgb("#1c5e62")
TEAL_FADED = srgb("#79b3a7")
TEAL_NEW = srgb("#2aa3b8")        # the one newer board: a different blue
CREAM = srgb("#eadfbd")
CREAM_FADED = srgb("#f1ead4")
RUST = srgb("#a2452c")
RUST_DARK = srgb("#6e2f22")
WOOD_OLD = srgb("#7d6b58")
WOOD_DARK = srgb("#4a3a2e")
WOOD_GREY = srgb("#8f8777")
WOOD_NEW = srgb("#c79c66")
DECK = srgb("#8b775f")
GRIME = srgb("#2c3a33")
TIN = srgb("#a9b1b0")
TIN_RUST = srgb("#8a5333")
IRON = srgb("#2a2e31")
BRASS = srgb("#b58d42")
BRASS_DARK = srgb("#6e5326")
TYRE = srgb("#1b1d20")
TYRE_SCUFF = srgb("#4a4c4c")
ROPE = srgb("#bca982")
ROPE_OLD = srgb("#8d7f63")
CANVAS = srgb("#dccfa9")
CANVAS_STRIPE = srgb("#5d9a92")
CANVAS_PATCH = srgb("#b7694c")
CUSHION_RED = srgb("#a54a36")
CUSHION_BLUE = srgb("#2f4f8a")
ENGINE_WHITE = srgb("#cfd4cf")
GLASS = srgb("#ffe2b0")
BAKELITE = srgb("#5a3d2c")

# ----------------------------------------------------------------------------
# hull shape
# ----------------------------------------------------------------------------
Y0 = -4.9          # transom
LEN = 9.0          # keel length; the raked bow adds RAKE on top
RAKE = 0.8
S_CH = 0.25        # section parameter of the chine
LAP = 0.02         # clinker overlap
FLOOR_Z = 0.10
SEAT_Z = 0.52
N_ST = 46          # stations


def beam(t):
    if t < 0.42:
        return 0.98 + 0.34 * math.sin(math.pi / 2 * t / 0.42)
    u = (t - 0.42) / 0.58
    return 0.05 + 1.27 * max(0.0, 1 - u ** 2.3) ** 0.85


def sheer(t):
    return 0.80 + 0.10 * max(0.0, 1 - t / 0.3) ** 2 + 0.55 * max(0.0, (t - 0.45) / 0.55) ** 2


def keel(t):
    return -0.32 + 0.12 * max(0.0, 1 - t / 0.15) ** 2 + 0.67 * max(0.0, (t - 0.6) / 0.4) ** 2.2


def chine_w(t):
    return lerp(0.74, 0.30, smoothstep(0.5, 1.0, t))


def chine_h(t):
    return lerp(0.12, 0.45, smoothstep(0.5, 1.0, t))


def s_of_u(u):
    """side fraction u (0 chine .. 1 sheer) -> section parameter s."""
    return S_CH + (1 - S_CH) * u


def hull(t, s, inset=0.0, lap=0.0):
    """Starboard hull point.  t: 0 transom .. 1 stem.  s: 0 keel .. 1 sheer."""
    b, zk, zs = beam(t), keel(t), sheer(t)
    h = zs - zk
    c, hc = chine_w(t), chine_h(t)
    if s <= S_CH:
        q = s / S_CH
        x = b * c * q
        z = zk + h * hc * q ** 1.5
    else:
        u = (s - S_CH) / (1 - S_CH)
        x = b * (c + (1 - c) * u ** 0.8)
        z = zk + h * (hc + (1 - hc) * u)
    zf = (z - zk) / h
    y = Y0 + LEN * t + RAKE * smoothstep(0.55, 1.0, t) * zf
    return Vector((max(x - inset, 0.0) + lap, y, z))


def t_at(y, z):
    """Station t whose section passes through height z at fore-aft y."""
    t = min(max((y - Y0) / LEN, 0.0), 1.0)
    for _ in range(12):
        zk, zs = keel(t), sheer(t)
        zf = min(max((z - zk) / (zs - zk), 0.0), 1.3)
        t = min(max((y - Y0 - RAKE * smoothstep(0.55, 1.0, t) * zf) / LEN, 0.0), 1.0)
    return t


def half_width(y, z, inset=0.0):
    """Hull half-breadth at (y, z).  inset=0.06 gives the inner skin."""
    t = t_at(y, z)
    b, zk, zs = beam(t), keel(t), sheer(t)
    h = zs - zk
    c, hc = chine_w(t), chine_h(t)
    zc = zk + h * hc
    if z >= zc:
        u = min((z - zc) / (h * (1 - hc)), 1.0)
        x = b * (c + (1 - c) * u ** 0.8)
    else:
        q = max((z - zk) / (h * hc), 0.0) ** (1 / 1.5)
        x = b * c * q
    return max(x - inset, 0.0)


def sheer_at(y):
    """(t, z) of the sheer line at fore-aft position y."""
    lo, hi = 0.0, 1.0
    for _ in range(30):
        m = (lo + hi) / 2
        if hull(m, 1.0).y < y:
            lo = m
        else:
            hi = m
    return lo, sheer(lo)


def t_for_y(y, s):
    lo, hi = 0.0, 1.0
    for _ in range(30):
        m = (lo + hi) / 2
        if hull(m, s).y < y:
            lo = m
        else:
            hi = m
    return lo


INSET = 0.06
STATIONS = [i / (N_ST - 1) for i in range(N_ST)]
# side strakes, chine -> sheer: (fraction of side height, band)
STRAKES = [(0.13, "red"), (0.13, "red"), (0.18, "teal"), (0.18, "teal"),
           (0.26, "cream"), (0.12, "top")]
BAND_COL = {"red": RUST, "teal": TEAL, "cream": CREAM, "top": TEAL_DARK}
BAND_FADE = {"red": mix(RUST, WOOD_GREY, 0.5), "teal": TEAL_FADED,
             "cream": CREAM_FADED, "top": mix(TEAL_DARK, TEAL_FADED, 0.6)}


def strake_bounds():
    out, u = [], 0.0
    for frac, band in STRAKES:
        out.append((u, min(u + frac, 1.0), band))
        u += frac
    return out


def hull_paint(base, fade, zlo_hi, seed):
    """Vertex-colour function for one plank: gradient up the strake,
    blotchy sun-fade, grime near the waterline."""
    def f(p):
        zlo, zhi = zlo_hi
        k = min(max((p.z - zlo) / max(zhi - zlo, 1e-4), 0.0), 1.0)
        # dark seam along the lower (lapped) edge, lighter toward the top
        c = scale(base, 0.58 + 0.47 * min(1.0, k * 2.2))
        n = max(0.0, vnoise((abs(p.x), p.y, p.z), 1.9, seed))
        n2 = max(0.0, vnoise((abs(p.x), p.y * 0.35, p.z * 3.0), 2.2, seed + 7.0))
        c = mix(c, fade, min(0.8, n * 1.3 + n2 * 0.5 + 0.08 * k))
        # tide line: grime and weed just above the water, streaky
        g = smoothstep(0.34, -0.02, p.z) * (0.35 + 0.3 * max(0.0, vnoise(p, 3.5, 2.0)))
        c = mix(c, GRIME, g)
        return c
    return f


def build_side(b: Builder, side: int, rng: random.Random):
    """One side of the outer planking (side=+1 starboard, -1 port) plus the
    inner skin, ribs, gunwale and rubbing strake."""
    bounds = strake_bounds()
    with b.at(S(side, 1, 1)):
        # bottom
        rows = [[hull(t, s) for t in STATIONS] for s in (0.0, S_CH * 0.5, S_CH)]
        b.grid(rows, lambda p: mix(RUST_DARK, GRIME, 0.5), flip=True)
        prev_top = [hull(t, S_CH) for t in STATIONS]
        for k, (u0, u1, band) in enumerate(bounds):
            lo = [hull(t, s_of_u(u0), lap=LAP) for t in STATIONS]
            um = lerp(u0, u1, 0.45)
            mid = [hull(t, s_of_u(um), lap=LAP * 0.55) for t in STATIONS]
            hi = [hull(t, s_of_u(u1)) for t in STATIONS]
            # the dark underside of each lap
            b.grid([prev_top, lo], scale(GRIME, 0.6), flip=True)
            # plank runs with staggered butt joints
            cols = []
            i = -rng.randint(0, 5)
            while len(cols) < N_ST - 1:
                n = rng.randint(7, 13)
                base = vary(rng, BAND_COL[band], 0.16, 0.06)
                fade = BAND_FADE[band]
                roll = rng.random()
                if band in ("teal", "top") and roll < 0.06:
                    base, fade = WOOD_GREY, WOOD_OLD          # paint all gone
                elif band == "teal" and roll < 0.2:
                    base = mix(TEAL, TEAL_DARK, 0.6)           # older, darker coat
                # the newer board: port side, upper teal strake, midships
                if side < 0 and k == 3 and len(cols) + i < 19 <= len(cols) + i + n:
                    base, fade = TEAL_NEW, TEAL_NEW
                # raw replacement plank: starboard quarter
                if side > 0 and k == 2 and len(cols) + i < 9 <= len(cols) + i + n:
                    base, fade = WOOD_NEW, WOOD_NEW
                seed = rng.uniform(0, 50)
                for _ in range(n):
                    if i >= 0 and len(cols) < N_ST - 1:
                        j = len(cols)
                        zr = (min(lo[j].z, lo[j + 1].z), max(hi[j].z, hi[j + 1].z))
                        cols.append(hull_paint(base, fade, zr, seed))
                    i += 1
            b.grid([lo, mid, hi], cols + cols, flip=True)
            prev_top = hi
        # inner skin
        us = [0.0, 0.22, 0.45, 0.72, 1.0]
        rows = [[hull(t, s_of_u(u), inset=INSET) for t in STATIONS] for u in us]
        inner = mix(CREAM, TEAL_FADED, 0.55)

        def inner_col(p):
            c = mix(inner, WOOD_OLD, 0.35 + 0.4 * max(0.0, vnoise(p, 1.6, 3.0)))
            return mix(c, GRIME, smoothstep(0.45, 0.05, p.z) * 0.5)
        b.grid(rows, inner_col)
        # gunwale cap + rubbing strake
        cap = [hull(t, 1.0) + Vector((-0.035, 0, 0.022)) for t in STATIONS]
        b.path(cap, 0, profile=(0.15, 0.055),
               col=lambda p: mix(WOOD_DARK, WOOD_OLD, 0.5 + 0.5 * vnoise(p, 2.0, 5.0)))
        rub = [hull(t, s_of_u(0.885), lap=0.022) for t in STATIONS]
        b.path(rub, 0, profile=(0.05, 0.06),
               col=lambda p: mix(RUST, WOOD_DARK, 0.35 + 0.35 * vnoise(p, 2.5, 9.0)))
        # ribs
        y = -4.45
        while y < 2.8:
            pts = []
            for u in (0.10, 0.32, 0.58, 0.82, 0.985):
                t = t_for_y(y, s_of_u(u))
                pts.append(hull(t, s_of_u(u), inset=INSET + 0.03))
            if pts[0].z < FLOOR_Z:
                pts[0].z = FLOOR_Z - 0.02
            b.path(pts, 0, profile=(0.055, 0.06), up=(0, 1, 0),
                   col=vary(rng, WOOD_OLD, 0.12))
            y += 0.56


def peel_patches(b: Builder, rng: random.Random):
    """Flakes where paint has gone: small polygons just proud of the planks."""
    bounds = strake_bounds()
    for side in (1, -1):
        for _ in range(60):
            k = rng.choice([1, 2, 2, 3, 3, 4, 4, 4, 5])
            u0, u1, band = bounds[k]
            t0 = rng.uniform(0.03, 0.93)
            uc = rng.uniform(u0 + 0.2 * (u1 - u0), u1 - 0.2 * (u1 - u0))
            rad = rng.uniform(0.03, 0.085)
            h = (sheer(t0) - keel(t0)) * (1 - chine_h(t0))
            n = rng.randint(5, 7)
            under = rng.choice([WOOD_GREY, WOOD_OLD, mix(CREAM, WOOD_GREY, 0.4),
                                mix(RUST, WOOD_OLD, 0.5), WOOD_DARK])
            if band == "cream":
                under = rng.choice([WOOD_GREY, TEAL_FADED, mix(TEAL, WOOD_GREY, 0.4), WOOD_OLD])
            if band == "top":
                under = rng.choice([WOOD_GREY, CREAM_FADED])
            under = vary(rng, mix(under, BAND_FADE[band], 0.45), 0.08)
            y0 = hull(t0, s_of_u(uc)).y
            if (k == 4 and 2.1 < y0 < 3.75) or (k == 3 and y0 > 1.5):
                continue                      # keep the name and the teeth clean
            pts = []
            for i in range(n):
                a = 2 * math.pi * i / n + rng.uniform(-0.3, 0.3)
                rr = rad * rng.uniform(0.6, 1.2)
                t = min(max(t0 + rr * 2.6 * math.cos(a) / LEN, 0.0), 1.0)
                u = min(max(uc + rr * 0.55 * math.sin(a) / h, u0 + 0.04), u1 - 0.02)
                lapk = LAP * (1 - (u - u0) / (u1 - u0))
                p = hull(t, s_of_u(u), lap=lapk + 0.005)
                p.x *= side
                pts.append(p)
            b.poly(pts, under, flip=(side < 0))


def tin_patch(b: Builder, rng: random.Random):
    """A riveted tin patch on the starboard bow quarter."""
    bounds = strake_bounds()
    u0, u1 = bounds[2][0] + 0.03, bounds[3][1] - 0.03
    t0, t1 = 0.565, 0.635

    def pt(a, c, off):
        u = lerp(u0, u1, c)
        t = lerp(t0, t1, a)
        return hull(t, s_of_u(u), lap=LAP + off)
    rows = [[pt(a / 3, c / 3, 0.006) for a in range(4)] for c in range(4)]

    def col(p):
        return mix(TIN, TIN_RUST, 0.25 + 0.6 * max(0.0, vnoise(p, 5.0, 2.0)))
    b.grid(rows, col, mat="metal", flip=True)
    for i in range(9):
        for (a, c) in ((i / 8, 0.04), (i / 8, 0.96), (0.03, i / 8), (0.97, i / 8)):
            p = pt(a, c, 0.008)
            with b.at(T(*p)):
                b.box((0.02, 0.026, 0.026), col=scale(TIN, 0.7), chamfer=0.007, mat="metal")


def paint_name(b: Builder, rng: random.Random):
    """PATIENCE hand-painted on the cream strake both sides of the bow."""
    verts, faces, width = sc.text2d("PATIENCE", height=0.125, bold=0.012)
    u0, u1, _ = strake_bounds()[4]
    for side in (1, -1):
        y_start = 2.35 if side > 0 else 2.35 + width
        pts = []
        for (tu, tv) in verts:
            y = y_start + tu * side
            frac = 0.24 + (tv / 0.125) * 0.5
            u = lerp(u0, u1, frac)
            t = t_for_y(y, s_of_u(u))
            p = hull(t, s_of_u(u), lap=LAP * (1 - frac) + 0.007)
            p.x *= side
            pts.append(p)
        ink = mix(RUST_DARK, TEAL_DARK, 0.15)
        b.add(pts, faces, lambda p: mix(ink, CREAM, 0.25 * max(0.0, vnoise(p, 9.0, 1.0))),
              orient=(0, 3.0, 0.5))


def bow_motif(b: Builder, rng: random.Random):
    """A hand-painted row of cream teeth on the teal strake under the name."""
    u0, u1, _ = strake_bounds()[3]
    for side in (1, -1):
        n = 13
        ta, tb = t_for_y(1.75, s_of_u(u1)), 0.985
        for i in range(n):
            a0 = lerp(ta, tb, i / n)
            a1 = lerp(ta, tb, (i + 0.86) / n)
            am = (a0 + a1) / 2 + rng.uniform(-0.002, 0.002)
            ut = u1 - 0.012
            ub = lerp(u1, u0, 0.62 + rng.uniform(-0.06, 0.06))
            pts = [hull(a0, s_of_u(ut), lap=0.006), hull(a1, s_of_u(ut), lap=0.006),
                   hull(am, s_of_u(ub), lap=LAP * 0.6 + 0.006)]
            for q in pts:
                q.x *= side
            c = vary(rng, mix(CREAM, TEAL_FADED, 0.15), 0.08)
            b.add(pts, [[0, 1, 2]], c, orient=(0, pts[0].y, 0.4))


def transom(b: Builder, rng: random.Random):
    bounds = strake_bounds()
    levels = [(0.0, "red"), (S_CH * 0.5, "red"), (S_CH, "red")]
    for (u0, u1, band) in bounds:
        levels.append((s_of_u(u1), band))
    for k in range(len(levels) - 1):
        a = hull(0.0, levels[k][0])
        c = hull(0.0, levels[k + 1][0])
        band = levels[k + 1][1]
        base = vary(rng, BAND_COL[band], 0.1)
        if k == 5:
            base = WOOD_NEW                # a replaced transom board
        col = hull_paint(base, BAND_FADE[band], (a.z, c.z), rng.uniform(0, 30))
        pts = [(-a.x, a.y, a.z), (a.x, a.y, a.z), (c.x, c.y, c.z), (-c.x, c.y, c.z)]
        b.add(pts, [[0, 1, 2, 3]], col)
        # inner face
        yi = a.y + 0.07
        pts = [(-a.x, yi, a.z), (a.x, yi, a.z), (c.x, yi, c.z), (-c.x, yi, c.z)]
        b.add(pts, [[3, 2, 1, 0]], mix(WOOD_OLD, TEAL_FADED, 0.3))
    top = hull(0.0, 1.0)
    b.plank((-top.x - 0.02, Y0 + 0.035, top.z + 0.022), (top.x + 0.02, Y0 + 0.035, top.z + 0.022),
            0.16, 0.055, mix(WOOD_DARK, WOOD_OLD, 0.5), chamfer=0.012)


def stem(b: Builder):
    """Raked stem post, proud of the planking, rising into a samson post."""
    pts = []
    for zf in (0.1, 0.35, 0.7, 1.0, 1.1):
        zk, zs = keel(1.0), sheer(1.0)
        pts.append((0, Y0 + LEN + RAKE * zf + 0.03, zk + (zs - zk) * zf))

    def col(p):
        c = mix(WOOD_OLD, TEAL_DARK, 0.5 + 0.4 * vnoise(p, 2.5, 4.0))
        return mix(c, RUST_DARK, smoothstep(0.75, 0.45, p.z) * 0.8)
    b.path(pts, 0, profile=(0.1, 0.11), up=(1, 0, 0), col=col)
    # iron band on the stem head
    top = Vector(pts[-1])
    with b.at(T(top.x, top.y - 0.05, top.z - 0.09), R("X", -39)):
        b.box((0.112, 0.122, 0.03), col=IRON, mat="metal")


def floor_and_decks(b: Builder, rng: random.Random, fd_y):
    # dark bilge under the boards
    rows = []
    ys = [Y0 + 0.06 + i * (fd_y - Y0 - 0.06) / 16 for i in range(17)]
    for y in ys:
        w = half_width(y, FLOOR_Z - 0.03, INSET)
        rows.append([(-w, y, FLOOR_Z - 0.035), (w, y, FLOOR_Z - 0.035)])
    b.grid(rows, scale(GRIME, 0.5), flip=True)
    # lengthwise floor boards, mismatched
    bw = 0.168
    nb = 13
    for i in range(nb):
        x = (i - (nb - 1) / 2) * bw
        y_a, y_b = None, None
        y = -4.12
        while y < fd_y:
            if half_width(y, FLOOR_Z, INSET) >= abs(x) + bw * 0.45:
                y_a = y if y_a is None else y_a
                y_b = y
            y += 0.04
        if y_a is None or y_b - y_a < 0.3:
            continue
        cuts = [y_a]
        while cuts[-1] < y_b - 0.9:
            cuts.append(min(cuts[-1] + rng.uniform(1.4, 2.8), y_b))
        if cuts[-1] < y_b:
            cuts[-1] = y_b if len(cuts) > 1 and y_b - cuts[-2] < 3.0 else cuts[-1]
            if cuts[-1] < y_b:
                cuts.append(y_b)
        for a, c in zip(cuts[:-1], cuts[1:]):
            roll = rng.random()
            col = vary(rng, DECK, 0.14, 0.04)
            if roll < 0.10:
                col = vary(rng, WOOD_NEW, 0.05)
            elif roll < 0.25:
                col = vary(rng, WOOD_GREY, 0.08)
            elif roll < 0.33:
                col = mix(DECK, TEAL_FADED, 0.45)
            dz = rng.uniform(-0.004, 0.004)
            b.plank((x + rng.uniform(-0.004, 0.004), a + 0.006, FLOOR_Z - 0.0125 + dz),
                    (x + rng.uniform(-0.004, 0.004), c - 0.006, FLOOR_Z - 0.0125 + dz),
                    bw - 0.012, 0.025, col, chamfer=0.006)

    # foredeck
    t_fd = t_for_y(fd_y, 0.97)
    ts = [lerp(t_fd, 1.0, i / 9) for i in range(10)]
    rows = []
    for t in ts:
        p = hull(t, 0.955, inset=INSET - 0.005)
        rows.append([(-p.x, p.y, p.z), (0, p.y, p.z + 0.02 * min(1.0, p.x * 3)), (p.x, p.y, p.z)])
    cols = []
    for i in range(9):
        c = vary(rng, DECK, 0.14, 0.04)
        if i == 3:
            c = vary(rng, WOOD_NEW, 0.04)
        cols += [c, c]
    b.grid(rows, cols, flip=True)
    # bulkhead under the foredeck with a little locker door
    p = hull(t_fd, 0.955, inset=INSET - 0.005)
    wf = half_width(p.y, FLOOR_Z, INSET)
    n = 6
    for i in range(n):
        a0, a1 = i / n, (i + 1) / n
        x0b, x1b = lerp(-wf, wf, a0), lerp(-wf, wf, a1)
        x0t, x1t = lerp(-p.x, p.x, a0), lerp(-p.x, p.x, a1)
        c = vary(rng, mix(CREAM, TEAL_FADED, 0.4), 0.12)
        if i == 4:
            c = vary(rng, TEAL, 0.05)
        b.add([(x0b, p.y, FLOOR_Z - 0.03), (x1b, p.y, FLOOR_Z - 0.03), (x1t, p.y, p.z), (x0t, p.y, p.z)],
              [[0, 1, 2, 3]], lambda q, c=c: mix(c, GRIME, smoothstep(0.5, 0.1, q.z) * 0.4))
    b.plank((-p.x, p.y - 0.02, p.z + 0.005), (p.x, p.y - 0.02, p.z + 0.005), 0.09, 0.05,
            mix(WOOD_DARK, WOOD_OLD, 0.4), chamfer=0.01)
    with b.at(T(-0.2, p.y - 0.018, 0.47)):
        b.box((0.34, 0.03, 0.42), col=vary(rng, RUST, 0.05), chamfer=0.01)
        b.box((0.03, 0.03, 0.06), (0.11, -0.02, 0), col=BRASS_DARK, chamfer=0.008, mat="metal")
    deck_z = p.z

    # aft deck: a raised locker deck over the stern
    ad_y = -4.12
    y = Y0 + 0.16
    i = 0
    while y < ad_y - 0.05:
        w = half_width(y, SEAT_Z, INSET) - 0.01
        c = vary(rng, DECK, 0.14, 0.04)
        if i == 2:
            c = vary(rng, WOOD_GREY, 0.05)
        b.plank((-w, y, SEAT_Z - 0.015), (w, y, SEAT_Z - 0.015), 0.166, 0.03, c, chamfer=0.007)
        y += 0.172
        i += 1
    w = half_width(ad_y, 0.3, INSET)
    for k in range(3):
        z = FLOOR_Z + 0.07 + k * 0.14
        ww = half_width(ad_y, z, INSET)
        b.plank((-ww, ad_y + 0.01, z), (ww, ad_y + 0.01, z), 0.136, 0.025,
                vary(rng, mix(CREAM, TEAL_FADED, 0.5), 0.12), chamfer=0.006, up=(0, -1, 0))
    return deck_z


def benches(b: Builder, rng: random.Random):
    """Two side benches and the forward thwart: three seats."""
    for side in (1, -1):
        ys = [-1.75 + i * 0.36 for i in range(9)]           # -1.75 .. 1.13
        for k, (off, wd) in enumerate(((0.13, 0.2), (0.335, 0.19))):
            pts = [(side * (half_width(y, SEAT_Z, INSET) - off), y, SEAT_Z - 0.0175) for y in ys]
            col = vary(rng, mix(DECK, CREAM, 0.25), 0.12, 0.04)
            if side > 0 and k == 1:
                col = vary(rng, WOOD_NEW, 0.04)                 # replaced board
            b.path(pts, 0, profile=(wd, 0.035), col=col)
        for y in (-1.65, -0.3, 1.03):
            w = half_width(y, SEAT_Z, INSET)
            b.box((0.045, 0.06, SEAT_Z - FLOOR_Z - 0.035),
                  (side * (w - 0.40), y, (SEAT_Z - 0.035 + FLOOR_Z) / 2),
                  col=vary(rng, WOOD_OLD, 0.12), chamfer=0.008)
            b.plank((side * (w - 0.40), y, SEAT_Z - 0.065), (side * (w - 0.02), y, SEAT_Z - 0.065),
                    0.05, 0.05, vary(rng, WOOD_OLD, 0.1), chamfer=0.006)
    # thwart
    for k, y in enumerate((1.80, 2.0)):
        w = half_width(y, SEAT_Z, INSET) - 0.015
        col = vary(rng, DECK, 0.1) if k == 0 else vary(rng, WOOD_GREY, 0.08)
        b.plank((-w, y, SEAT_Z - 0.0175), (w, y, SEAT_Z - 0.0175), 0.19, 0.035, col, chamfer=0.008)
    for x in (-0.33, 0.33):
        b.box((0.05, 0.3, SEAT_Z - FLOOR_Z - 0.035), (x, 1.9, (SEAT_Z - 0.035 + FLOOR_Z) / 2),
              col=vary(rng, WOOD_OLD, 0.1), chamfer=0.008)
        # back rest uprights
        b.plank((x, 2.13, SEAT_Z - 0.03), (x, 2.2, SEAT_Z + 0.46), 0.05, 0.04,
                vary(rng, WOOD_OLD, 0.1), chamfer=0.006, up=(0, 1, 0))
    b.plank((-0.48, 2.175, SEAT_Z + 0.34), (0.48, 2.175, SEAT_Z + 0.34), 0.17, 0.03,
            vary(rng, TEAL, 0.06), chamfer=0.01, up=(0, -1, 0))
    b.plank((-0.48, 2.19, SEAT_Z + 0.16), (0.48, 2.19, SEAT_Z + 0.16), 0.09, 0.025,
            vary(rng, WOOD_GREY, 0.06), chamfer=0.008, up=(0, -1, 0))

    # seat 1 (port): a faded red cushion.  seat 2 (starboard): a blue one
    # with a paler stripe.  seat 3 (thwart, facing aft): bare wood + back rest.
    s1 = (-(half_width(0.45, SEAT_Z, INSET) - 0.23), 0.45)
    s2 = ((half_width(-0.75, SEAT_Z, INSET) - 0.23), -0.75)
    with b.at(T(s1[0], s1[1], SEAT_Z + 0.02), R("Z", -4)):
        b.box((0.36, 0.44, 0.045), col=lambda p: mix(CUSHION_RED, WOOD_GREY, 0.3 + 0.3 * vnoise(p, 6, 0)),
              chamfer=0.016)
        b.box((0.365, 0.06, 0.048), (0, 0.12, 0), col=mix(CREAM, CUSHION_RED, 0.3), chamfer=0.016)
    with b.at(T(s2[0], s2[1], SEAT_Z + 0.02), R("Z", 3)):
        b.box((0.36, 0.44, 0.045), col=lambda p: mix(CUSHION_BLUE, WOOD_GREY, 0.25 + 0.3 * vnoise(p, 6, 4)),
              chamfer=0.016)
        for dy in (-0.11, 0.0, 0.11):
            b.box((0.365, 0.035, 0.048), (0, dy, 0), col=mix(CUSHION_BLUE, CREAM, 0.6), chamfer=0.014)
    return s1, s2


def wheelhouse(b: Builder, roof: Builder, rng: random.Random):
    ya, yf, w = -3.95, -2.75, 0.78
    top = 2.0
    post_c = mix(WOOD_DARK, TEAL_DARK, 0.5)
    for x in (-w, w):
        for y in (ya, yf):
            b.box((0.075, 0.075, top - FLOOR_Z), (x, y, (top + FLOOR_Z) / 2),
                  col=vary(rng, post_c, 0.1), chamfer=0.012)
    # front wall: mismatched vertical boards up to the sill
    n = 9
    for i in range(n):
        x = lerp(-w + 0.04, w - 0.04, (i + 0.5) / n)
        c = vary(rng, CREAM, 0.08)
        roll = rng.random()
        if i == 2:
            c = vary(rng, TEAL, 0.06)
        elif i == 6:
            c = vary(rng, WOOD_NEW, 0.04)
        elif roll < 0.3:
            c = mix(CREAM, WOOD_GREY, 0.5)
        zt = 1.0 + rng.uniform(-0.0, 0.0)
        b.plank((x, yf, FLOOR_Z), (x, yf, zt), (2 * w - 0.08) / n - 0.008, 0.028,
                lambda p, c=c: mix(c, GRIME, smoothstep(0.5, 0.1, p.z) * 0.35),
                chamfer=0.007, up=(0, 1, 0))
    # sill shelf, header, mullion
    b.plank((-w - 0.04, yf - 0.045, 1.015), (w + 0.04, yf - 0.045, 1.015), 0.19, 0.035,
            vary(rng, WOOD_OLD, 0.05), chamfer=0.01)
    b.plank((-w, yf, 1.80), (w, yf, 1.80), 0.09, 0.05, vary(rng, post_c, 0.1), chamfer=0.01, up=(0, 1, 0))
    b.plank((-0.05, yf, 1.03), (-0.05, yf, 1.78), 0.05, 0.045, vary(rng, post_c, 0.1), chamfer=0.008, up=(0, 1, 0))
    # side walls: three horizontal boards, and a top rail
    for x in (-w, w):
        for k in range(3):
            z = FLOOR_Z + 0.15 + k * 0.27
            c = vary(rng, CREAM if k < 2 else TEAL, 0.09)
            if x > 0 and k == 1:
                c = mix(CREAM, WOOD_GREY, 0.6)
            b.plank((x, ya + 0.04, z), (x, yf - 0.04, z), 0.255, 0.028,
                    lambda p, c=c: mix(c, GRIME, smoothstep(0.5, 0.1, p.z) * 0.35),
                    chamfer=0.007, up=(1, 0, 0))
        b.plank((x, ya, 0.93), (x, yf, 0.93), 0.07, 0.04, vary(rng, WOOD_OLD, 0.06), chamfer=0.01)
        b.plank((x, ya - 0.1, top), (x, yf + 0.1, top), 0.06, 0.07, vary(rng, post_c, 0.1), chamfer=0.01)
    for y in (ya, yf):
        b.plank((-w - 0.08, y, top - 0.005), (w + 0.08, y, top - 0.005), 0.06, 0.07,
                vary(rng, post_c, 0.1), chamfer=0.01)
    # diagonal brace (a repair)
    b.plank((w + 0.005, ya + 0.05, 0.98), (w + 0.005, ya + 0.5, 1.9), 0.05, 0.022,
            vary(rng, WOOD_NEW, 0.04), chamfer=0.005, up=(1, 0, 0))

    # aft name board
    by = ya - 0.045
    b.plank((-0.84, by, 1.83), (0.84, by, 1.83), 0.2, 0.025,
            lambda p: mix(CREAM, WOOD_GREY, 0.15 + 0.3 * max(0.0, vnoise(p, 3.0, 6.0))),
            chamfer=0.01, up=(0, -1, 0))
    verts, faces, width = sc.text2d("PATIENCE", height=0.115, bold=0.014)
    pts = [(-width / 2 + u, by - 0.019, 1.772 + v) for (u, v) in verts]
    b.add(pts, faces, lambda p: mix(RUST_DARK, RUST, 0.5 + 0.5 * vnoise(p, 8.0, 2.0)),
          orient=(0, by + 1.0, 1.9))

    # corrugated tin roof, a little crooked, with a patch sheet (own node)
    x0, x1 = -w - 0.2, w + 0.2
    y0, y1 = ya - 0.12, yf + 0.2
    nx = 30
    rows = []
    for j in range(5):
        y = lerp(y0, y1, j / 4)
        row = []
        for i in range(nx + 1):
            x = lerp(x0, x1, i / nx)
            z = top + 0.045 + 0.022 * (i % 2) + 0.06 * (1 - ((x / (w + 0.2)) ** 2)) + 0.025 * (j / 4)
            row.append((x, y, z))
        rows.append(row)

    def tin(p):
        r = max(0.0, vnoise(p, 2.2, 8.0)) * 1.3 + smoothstep(0.75, 1.0, abs(p.x)) * 0.3
        c = mix(scale(TIN, 0.8), TIN_RUST, min(r, 0.85))
        if 0.1 < p.x < 0.62 and p.y < -3.3:
            c = mix(srgb("#bfc8c8"), TEAL_FADED, 0.15)      # newer sheet
        return c
    roof.grid(rows, tin, flip=True, two_sided=lambda p: scale(mix(TIN, WOOD_DARK, 0.5), 0.7))
    # an old tyre holding the tin down
    with roof.at(T(-0.38, -3.2, top + 0.185), R("X", 6), R("Y", 3)):
        roof.torus(0.2, 0.085, 14, 7, col=tyre_col, squash=0.8)
    return ya, yf, w, top


def tyre_col(p):
    return mix(TYRE, TYRE_SCUFF, max(0.0, vnoise(p, 7.0, 1.0)) * 0.9)


def tyres(b: Builder, rng: random.Random):
    spots = [(1, -3.3), (1, -1.0), (1, 1.35), (-1, -2.9), (-1, -0.45), (-1, 1.6)]
    for side, y in spots:
        z = 0.33 + rng.uniform(-0.04, 0.04)
        x = half_width(y, z) + 0.105
        _, zs = sheer_at(y)
        xs = half_width(y, zs)
        tilt = math.degrees(math.atan2(xs - half_width(y, z - 0.2), zs - z + 0.2))
        with b.at(T(side * x, y, z), R("Y", side * (90 - tilt * 0.6)), R("Z", rng.uniform(0, 90))):
            b.torus(0.235, 0.1, 18, 9, col=tyre_col, squash=0.85)
        for dy in (-0.07, 0.07):
            b.rope((side * (x - 0.02), y + dy, z + 0.2), (side * (xs + 0.03), y + dy * 0.5, zs + 0.06),
                   r=0.014, n=2, col=vary(rng, ROPE_OLD, 0.1))
            # the hitch on the gunwale
            b.box((0.05, 0.045, 0.04), (side * (xs - 0.02), y + dy * 0.5, zs + 0.065),
                  col=vary(rng, ROPE_OLD, 0.1), chamfer=0.014)
    # the nose fender
    zs = sheer(1.0)
    with b.at(T(0, Y0 + LEN + RAKE * 0.78 + 0.2, keel(1.0) + (zs - keel(1.0)) * 0.72), R("X", 90 - 38)):
        b.torus(0.22, 0.095, 18, 9, col=tyre_col, squash=0.85)
    yb = Y0 + LEN + RAKE
    for sx in (-1, 1):
        b.path([(sx * 0.09, yb + 0.1, zs - 0.1), (sx * 0.075, yb - 0.02, zs + 0.035),
                (sx * 0.05, yb - 0.4, zs - 0.03), (sx * 0.02, 3.72, zs - 0.2)], 0.014, 5,
               col=vary(rng, ROPE_OLD, 0.08))


def canopy(b: Builder, cv: Builder, fv: Builder, rng: random.Random):
    """Posts, rails and arched ribs are static.  The cloth is the `canopy`
    node; `canopy_furled` is the same tarp rolled up and lashed along the
    port rail.  The engine shows one or the other."""
    py = [-2.42, -0.15, 2.12]
    eave = 1.84
    post_c = mix(WOOD_DARK, TEAL_DARK, 0.35)

    def rail_x(y):
        yc = min(max(y, py[0]), py[-1])
        _, zs = sheer_at(yc)
        return half_width(yc, zs) - 0.13

    for side in (1, -1):
        rail = []
        for i, y in enumerate(py):
            _, zs = sheer_at(y)
            x = half_width(y, zs) - 0.1
            lean = rng.uniform(-0.015, 0.015)
            c = vary(rng, post_c, 0.12)
            if side < 0 and i == 1:
                c = vary(rng, WOOD_NEW, 0.05)          # a replaced post
            b.plank((side * x, y, zs + 0.03), (side * (x - 0.03), y + lean, eave), 0.06, 0.06, c,
                    chamfer=0.01, up=(0, 1, 0))
            # iron strap at the foot
            b.box((0.075, 0.075, 0.03), (side * x, y, zs + 0.1), col=IRON, mat="metal")
        for y in [-2.55] + [lerp(py[0], py[-1], k / 6) for k in range(7)] + [2.24]:
            rail.append((side * rail_x(y), y, eave + 0.02))
        b.path(rail, 0, profile=(0.05, 0.06), col=vary(rng, post_c, 0.1))
    # boat hook stowed along the starboard posts
    b.tube((1.12, -2.3, 1.42), (1.2, 0.05, 1.46), 0.018, 0.016, 6, col=WOOD_NEW)
    b.tube((1.2, 0.05, 1.46), (1.205, 0.2, 1.462), 0.012, 0.006, 5, col=IRON, mat="metal")

    def arch(a):
        return 0.21 * (1 - a * a)

    # arched ribs
    for k in range(7):
        y = lerp(py[0], py[-1], k / 6)
        xw = rail_x(y)
        pts = [((i / 8 * 2 - 1) * xw, y, eave + 0.03 + arch(i / 8 * 2 - 1)) for i in range(9)]
        b.path(pts, 0, profile=(0.04, 0.035), col=vary(rng, WOOD_OLD, 0.1), up=(0, 1, 0))
    b.path([(0, py[0] - 0.1, eave + 0.03 + arch(0) - 0.036), (0, py[-1] + 0.1, eave + 0.03 + arch(0) - 0.036)],
           0, profile=(0.04, 0.035), col=vary(rng, post_c, 0.1))

    # --- the cloth -------------------------------------------------------
    y_a, y_b = -2.6, 2.3
    ny = 14

    def cloth_z(a, y):
        rib_phase = (y - py[0]) / ((py[-1] - py[0]) / 6)
        sag = 0.03 * math.sin(math.pi * rib_phase) ** 2
        return eave + 0.075 + arch(a) - sag * (1 - a * a * 0.7)

    def cloth(p):
        stripe = (math.floor((p.y - y_a) / 0.35) % 3) == 1
        c = CANVAS_STRIPE if stripe else CANVAS
        c = mix(c, WOOD_GREY, 0.15 + 0.3 * max(0.0, vnoise(p, 1.5, 4.0)))
        return mix(c, GRIME, smoothstep(0.85, 1.3, abs(p.x)) * 0.3)

    def under(p):
        return scale(desat(cloth(p), 0.3), 0.6)

    na = 8
    cols_pts = []
    for i in range(-1, na + 2):
        a = min(max(i / na * 2 - 1, -1.0), 1.0)
        line = []
        for j in range(ny + 1):
            y = lerp(y_a, y_b, j / ny)
            xw = rail_x(y) + 0.075
            if i < 0 or i > na:        # valance: hangs from the edge, scalloped
                drop = 0.075 + 0.03 * abs(math.sin(math.pi * j / 2))
                line.append((a * (xw + 0.012), y, cloth_z(a, y) - drop))
            else:
                line.append((a * xw, y, cloth_z(a, y)))
        cols_pts.append(line)
    # one colour per sewn panel (per quad row), so stripes stay crisp
    def panel(j, dark=False):
        base = CANVAS_STRIPE if j % 4 == 1 else (mix(CANVAS, CANVAS_STRIPE, 0.25) if j % 4 == 3 else CANVAS)
        if j == 9:
            base = srgb("#8fa7b5")           # one panel replaced with different cloth
        seed = j * 3.1

        def f(p):
            c = mix(base, WOOD_GREY, 0.10 + 0.32 * max(0.0, vnoise(p, 2.2, seed)))
            c = mix(c, GRIME, smoothstep(0.8, 1.3, abs(p.x)) * 0.3)
            return scale(desat(c, 0.3), 0.6) if dark else c
        return f
    nq = len(cols_pts) - 1
    top_cols = [panel(j) for _ in range(nq) for j in range(ny)]
    bot_cols = [panel(j, True) for _ in range(nq) for j in range(ny)]
    cv.grid(cols_pts, top_cols, smooth=True, flip=True)
    cv.grid(cols_pts, bot_cols, smooth=True, flip=False)
    # end flaps (fore and aft valance)
    for (yy, sgn) in ((y_a, -1), (y_b, 1)):
        top, bot = [], []
        for i in range(na + 1):
            a = i / na * 2 - 1
            xw = rail_x(yy) + 0.075
            top.append((a * xw, yy, cloth_z(a, yy)))
            bot.append((a * xw, yy + sgn * 0.012, cloth_z(a, yy) - 0.07 - 0.025 * (i % 2)))
        cv.grid([bot, top], cloth, smooth=True, flip=(sgn > 0), two_sided=under)
    # patches sewn on
    for (xa, ya_, sx, sy, c) in ((0.35, -0.9, 0.42, 0.5, CANVAS_PATCH), (-0.55, 1.1, 0.34, 0.3, TEAL_FADED)):
        pr = []
        for i in range(4):
            row = []
            for j in range(4):
                x = xa + sx * (i / 3 - 0.5)
                y = ya_ + sy * (j / 3 - 0.5)
                a = x / (rail_x(y) + 0.075)
                row.append((x, y, cloth_z(a, y) + 0.01))
            pr.append(row)
        cv.grid(pr, vary(rng, c, 0.05), smooth=True)

    # --- furled alternative: a lumpy roll lashed to the port rail --------
    rings_ = []
    n = 22
    for j in range(n + 1):
        y = lerp(py[0] - 0.12, py[-1] + 0.1, j / n)
        x = -(rail_x(y) + 0.045)
        r = 0.085 + 0.012 * math.sin(j * 1.9) + 0.008 * math.sin(j * 0.7)
        if j in (0, n):
            r *= 0.6
        zc = eave + 0.02 + 0.03 + r * 0.8
        ring_ = []
        for k in range(8):
            ang = 2 * math.pi * k / 8
            ring_.append((x + r * 1.15 * math.sin(ang), y, zc - r * 0.85 * math.cos(ang)))
        rings_.append(ring_)

    def roll(p):
        stripe = (math.floor((p.y - y_a) / 0.35 + 0.35 * math.sin(p.z * 60)) % 3) == 1
        c = CANVAS_STRIPE if stripe else CANVAS
        return mix(c, WOOD_GREY, 0.2 + 0.3 * max(0.0, vnoise(p, 3.0, 4.0)))
    fv.loft(rings_, roll, smooth=True, flip=True)
    for j in range(2, n, 4):
        y = lerp(py[0] - 0.12, py[-1] + 0.1, j / n)
        x = -(rail_x(y) + 0.045)
        with fv.at(T(x, y, eave + 0.02 + 0.03 + 0.07), R("X", 90)):
            fv.torus(0.105, 0.011, 8, 4, col=vary(rng, ROPE, 0.08), squash=1.0)
    return eave


def deck_gear(b: Builder, rng: random.Random, deck_z):
    # foredeck cleat + coil + mooring line
    cz = deck_z + 0.14
    with b.at(T(0.0, 3.62, cz)):
        b.box((0.07, 0.2, 0.025), (0, 0, 0.0), col=IRON, chamfer=0.006, mat="metal")
        b.box((0.035, 0.035, 0.07), (0, 0.05, 0.04), col=IRON, mat="metal")
        b.box((0.035, 0.035, 0.07), (0, -0.05, 0.04), col=IRON, mat="metal")
        b.tube((0, -0.15, 0.085), (0, 0.15, 0.085), 0.02, 0.02, 7, col=scale(IRON, 1.4), mat="metal")
    b.coil((-0.26, 3.2, deck_z + 0.045), 0.06, 0.2, turns=4, layers=2, r=0.017, col=ROPE)
    b.rope((-0.07, 3.2, deck_z + 0.07), (0.0, 3.56, cz + 0.07), r=0.017, sag=0.02, n=5, col=ROPE)
    # aft deck: cleat, coil, jerry can
    with b.at(T(0.66, -4.5, SEAT_Z + 0.012)):
        b.box((0.06, 0.18, 0.02), col=IRON, chamfer=0.005, mat="metal")
        b.box((0.03, 0.03, 0.06), (0, 0.04, 0.035), col=IRON, mat="metal")
        b.box((0.03, 0.03, 0.06), (0, -0.04, 0.035), col=IRON, mat="metal")
        b.tube((0, -0.13, 0.075), (0, 0.13, 0.075), 0.018, 0.018, 7, col=scale(IRON, 1.4), mat="metal")
    b.coil((0.7, -4.25, SEAT_Z + 0.0), 0.04, 0.13, turns=3.0, layers=2, r=0.015, col=ROPE_OLD)
    # a tin bucket by the port bench
    with b.at(T(-0.72, -2.05, FLOOR_Z), R("Z", 20)):
        b.lathe([(0.0, 0.0), (0.1, 0.0), (0.135, 0.24)], 10,
                col=lambda p: mix(TIN, TIN_RUST, 0.2 + 0.4 * max(0, vnoise(p, 6, 1))), mat="metal")
        b.lathe([(0.125, 0.24), (0.092, 0.012), (0, 0.012)], 10, col=scale(TIN, 0.45), mat="metal")
        b.torus(0.135, 0.008, 10, 4, col=scale(TIN, 0.8), mat="metal")
    # boarding step, starboard
    with b.at(T(half_width(-2.05, 0.3, INSET) - 0.2, -2.05, FLOOR_Z)):
        b.box((0.3, 0.4, 0.2), (0, 0, 0.1), col=vary(rng, WOOD_OLD, 0.05), chamfer=0.014)
        b.box((0.31, 0.12, 0.02), (0, 0.1, 0.2), col=vary(rng, WOOD_NEW, 0.05), chamfer=0.006)
    # life ring on the port wall of the wheelhouse
    cen = Vector((-0.78 - 0.065, -3.35, 0.56))

    def ring_col(p):
        a = math.atan2(p.z - cen.z, p.y - cen.y)
        band = abs(((a / (math.pi / 2)) % 1.0) - 0.5) < 0.16
        return mix(RUST if band else CREAM, WOOD_GREY, 0.2)
    with b.at(T(*cen), R("Y", 90)):
        b.torus(0.19, 0.05, 16, 7, col=ring_col, squash=0.8)


def stern_details(b: Builder):
    """Everything the chase camera stares at: transom framing and repairs, lines, tank, bucket."""
    rng = random.Random(77)           # its own stream, so the rest of the boat does not reshuffle
    yo = Y0 - 0.004                   # just proud of the transom's outer face
    top = hull(0.0, 1.0)

    def hw(z):                        # transom half width at height z
        return half_width(Y0 + 0.001, z)

    # plank seams: a dark line between the boards, and nail heads at the frames
    for (u0, u1, band) in strake_bounds():
        zz = hull(0.0, s_of_u(u1)).z
        if zz > top.z - 0.03:
            continue
        w = hw(zz) - 0.015
        b.box((2 * w, 0.006, 0.012), (0, yo, zz), col=scale(GRIME, 0.55))
        for sx in (-1, 1):
            for fx in (0.36, 0.72):
                if fx * 0.98 < w / 0.98:
                    b.box((0.016, 0.008, 0.016), (sx * fx * w / 0.75 * 0.75, yo - 0.002, zz + 0.045),
                          col=scale(IRON, 1.5), mat="metal")
    # two outside stiffeners, bolted through
    for sx in (-1, 1):
        x = sx * 0.5
        b.plank((x, yo - 0.022, 0.2), (x * 1.04, yo - 0.022, top.z - 0.02), 0.085, 0.04,
                vary(rng, mix(WOOD_OLD, TEAL_DARK, 0.45), 0.08), chamfer=0.01, up=(0, -1, 0))
        for zz in (0.3, 0.52, 0.76):
            b.box((0.03, 0.014, 0.03), (x * (1 + 0.04 * (zz - 0.2) / 0.7), yo - 0.047, zz), col=scale(IRON, 1.5),
                  chamfer=0.006, mat="metal")
    # the engine pad: a doubled board where the clamp bites, newer wood, worn pale at the top
    b.box((0.42, 0.045, 0.4), (0, yo - 0.02, top.z - 0.19),
          col=lambda p: mix(WOOD_NEW, WOOD_GREY, smoothstep(0.62, 0.95, p.z) * 0.6 + 0.2 * vnoise(p, 9, 2)),
          chamfer=0.012)
    b.box((0.42, 0.045, 0.34), (0, Y0 + 0.07 + 0.02, top.z - 0.16), col=vary(rng, WOOD_NEW, 0.06), chamfer=0.012)
    # a tin patch over a sprung plank, port side, with rivets, and a tar smear under it
    px, pz = -0.74, 0.5
    b.box((0.26, 0.008, 0.2), (px, yo - 0.003, pz),
          col=lambda p: mix(TIN, TIN_RUST, 0.25 + 0.5 * max(0, vnoise(p, 14, 4))), mat="metal")
    for ix in range(4):
        for iz in range(3):
            if 0 < ix < 3 and iz == 1:
                continue
            b.box((0.014, 0.006, 0.014), (px - 0.11 + ix * 0.0733, yo - 0.009, pz - 0.08 + iz * 0.08),
                  col=scale(TIN, 0.6), mat="metal")
    b.poly([(px - 0.12, yo - 0.001, pz - 0.1), (px + 0.1, yo - 0.001, pz - 0.1), (px + 0.05, yo - 0.001, pz - 0.2),
            (px - 0.02, yo - 0.001, pz - 0.3), (px - 0.08, yo - 0.001, pz - 0.17)], scale(GRIME, 0.6),
           orient=(px, Y0 + 1, pz))
    # drain bung low on the centreline, and a towing eye
    with b.at(T(0.22, yo, 0.13), R("X", 90)):
        b.lathe([(0.0, 0.03), (0.03, 0.03), (0.036, 0.0)], 8, col=BRASS_DARK, mat="metal")
    with b.at(T(0.74, yo - 0.02, 0.66), R("X", 90)):
        b.box((0.07, 0.07, 0.01), (0, 0, -0.016), col=TIN, chamfer=0.003, mat="metal")
    with b.at(T(0.74, yo - 0.045, 0.64)):
        b.torus(0.035, 0.008, 10, 4, col=scale(TIN, 0.8), mat="metal", squash=1.0)
    # stern line: made off on the cleat, over the cap in a worn groove, a long loop hanging outside
    cl = Vector((0.66, -4.5, SEAT_Z + 0.09))
    capz = top.z + 0.055
    b.rope(tuple(cl), (0.7, Y0 + 0.07, capz + 0.012), r=0.016, sag=0.03, n=5, col=ROPE)
    pts = [(0.7, Y0 + 0.07, capz + 0.012), (0.705, Y0 - 0.03, capz + 0.01), (0.71, Y0 - 0.075, capz - 0.06),
           (0.705, Y0 - 0.085, 0.66), (0.68, Y0 - 0.088, 0.48), (0.63, Y0 - 0.09, 0.37), (0.56, Y0 - 0.09, 0.31),
           (0.48, Y0 - 0.09, 0.3), (0.41, Y0 - 0.09, 0.36), (0.365, Y0 - 0.088, 0.5), (0.34, Y0 - 0.085, 0.68),
           (0.33, Y0 - 0.075, capz - 0.05), (0.33, Y0 - 0.02, capz + 0.012), (0.34, Y0 + 0.09, capz + 0.008),
           (0.4, -4.56, SEAT_Z + 0.03)]
    b.path(pts, 0.016, 5, col=lambda p: mix(ROPE, GRIME, smoothstep(0.5, 0.25, p.z) * 0.6))
    b.box((0.06, 0.17, 0.012), (0.7, Y0 + 0.035, capz - 0.004), col=scale(WOOD_NEW, 0.9))     # chafe board
    # fuel tank: a red outboard tank lashed to the port quarter, with gauge, cap and hose
    tank = Vector((-0.5, -4.42, SEAT_Z))
    red = srgb("#a8382a")
    with b.at(T(*tank), R("Z", 12)):
        b.box((0.3, 0.44, 0.2), (0, 0, 0.1),
              col=lambda p: mix(red, GRIME, 0.12 + 0.3 * max(0, vnoise(p, 7, 1)) + 0.3 * smoothstep(0.62, 0.52, p.z)),
              chamfer=0.035)
        b.box((0.24, 0.3, 0.03), (0, 0.02, 0.2), col=scale(red, 0.85), chamfer=0.012)      # raised top panel
        b.path([(-0.09, -0.08, 0.2), (-0.09, -0.08, 0.26), (0.09, -0.08, 0.26), (0.09, -0.08, 0.2)], 0.013, 5,
               col=scale(red, 0.7), up=(0, 1, 0))                                           # carry handle
        b.lathe([(0.0, 0.25), (0.036, 0.25), (0.04, 0.215)], 8, col=IRON)                   # filler cap
        b.box((0.07, 0.045, 0.012), (0.06, 0.13, 0.219), col=CREAM_FADED)                   # gauge window
        b.box((0.006, 0.03, 0.004), (0.05, 0.13, 0.226), col=RUST)
        b.tube((-0.07, 0.14, 0.2), (-0.07, 0.14, 0.245), 0.014, 0.012, 6, col=BRASS_DARK, mat="metal")  # outlet
    # lashing over the tank
    b.path([(-0.68, -4.33, SEAT_Z + 0.01), (-0.63, -4.36, SEAT_Z + 0.225), (-0.37, -4.42, SEAT_Z + 0.225),
            (-0.33, -4.44, SEAT_Z + 0.01)], 0.011, 4, col=ROPE_OLD)
    # the hose: tank outlet -> primer bulb -> up over the cap to the engine's fuel connector
    o = Vector((-0.5, -4.42, SEAT_Z)) + Vector((-0.098, 0.122, 0.245))
    hose = [o, o + Vector((0.0, 0.02, 0.05)), Vector((-0.42, -4.2, SEAT_Z + 0.06)), Vector((-0.2, -4.24, SEAT_Z + 0.025)),
            Vector((-0.1, -4.42, SEAT_Z + 0.03)), Vector((-0.09, -4.62, SEAT_Z + 0.12)), Vector((-0.1, -4.76, top.z - 0.1)),
            Vector((-0.1, -4.83, top.z + 0.1)), Vector((-0.1, -4.96, top.z + 0.2)), Vector((-0.09, -5.02, top.z + 0.2))]
    b.path(hose, 0.011, 5, col=scale(IRON, 0.9))
    with b.at(align_z(hose[3], hose[4])):
        b.lathe([(0.012, -0.01), (0.03, 0.03), (0.032, 0.08), (0.012, 0.12)], 7, col=scale(IRON, 1.5))    # primer bulb
    # the bailing bucket, on the starboard quarter, its lanyard tied to the cleat
    bk = Vector((0.36, -4.3, SEAT_Z))
    with b.at(T(*bk), R("Z", -25)):
        tin = lambda p: mix(TIN, TIN_RUST, 0.15 + 0.5 * max(0, vnoise(p, 8, 6)))      # noqa: E731
        b.lathe([(0.0, 0.0), (0.1, 0.0), (0.105, 0.012), (0.14, 0.25)], 12, col=tin, mat="metal")
        b.lathe([(0.13, 0.25), (0.097, 0.02), (0, 0.02)], 12, col=scale(TIN, 0.4), mat="metal")
        b.lathe([(0.0, 0.045), (0.1, 0.045)], 12, col=scale(srgb("#1d3a3f"), 0.8), smooth=False, flip=True)  # bilge water
        b.torus(0.106, 0.008, 12, 4, col=scale(TIN, 0.85), mat="metal")
        with b.at(T(0, 0, 0.25)):
            b.torus(0.142, 0.006, 12, 3, col=scale(TIN, 0.7), mat="metal")
        # bail handle fallen to one side
        hp = [Vector((0.14 * math.cos(a), 0.14 * math.sin(a) * 0.35 - 0.05 * math.sin(a), 0.25 + 0.075 * math.sin(a)))
              for a in [math.pi * i / 8 for i in range(9)]]
        b.path(hp, 0.006, 4, col=IRON, mat="metal")
        for sx in (-1, 1):
            b.box((0.02, 0.03, 0.035), (sx * 0.142, 0, 0.235), col=scale(TIN, 0.7), mat="metal")
        # half a plastic jug as a scoop inside
        with b.at(T(0.03, 0.02, 0.19), R("X", 30), R("Y", 25)):
            b.lathe([(0.0, 0.0), (0.05, 0.0), (0.055, 0.12)], 7, col=srgb("#d8d6cc"))
            b.lathe([(0.05, 0.12), (0.045, 0.01), (0, 0.01)], 7, col=srgb("#a8a69c"))
    b.rope((0.47, -4.38, SEAT_Z + 0.26), tuple(cl + Vector((0, 0.05, 0.0))), r=0.009, sag=0.16, n=6, col=ROPE_OLD)
    # an oily rag on the deck by the tank
    b.poly([(-0.2, -4.6, SEAT_Z + 0.006), (-0.02, -4.57, SEAT_Z + 0.006), (0.02, -4.44, SEAT_Z + 0.012),
            (-0.1, -4.4, SEAT_Z + 0.006), (-0.22, -4.47, SEAT_Z + 0.01)], mix(RUST, GRIME, 0.55), orient=(0, -4.5, -5))


def engine(b: Builder, prop: Builder, rng: random.Random):
    """A second-hand outboard clamped to the transom: the thing the player looks at all night."""
    zt = sheer(0.0) + 0.05
    yb = Y0
    steel = scale(IRON, 1.35)
    # transom clamp: saddle over the cap, two thumbscrews biting the inside of the pad
    b.box((0.26, 0.04, 0.26), (0, yb - 0.07, zt - 0.09), col=scale(IRON, 2.0), chamfer=0.014, mat="metal")
    b.box((0.3, 0.26, 0.04), (0, yb + 0.03, zt + 0.045), col=steel, chamfer=0.012, mat="metal")
    for sx in (-1, 1):
        b.box((0.06, 0.04, 0.2), (sx * 0.1, yb + 0.15, zt - 0.05), col=steel, chamfer=0.012, mat="metal")
        b.tube((sx * 0.1, yb + 0.2, zt - 0.11), (sx * 0.1, yb + 0.09, zt - 0.11), 0.012, 0.012, 6, col=IRON, mat="metal")
        b.tube((sx * 0.1 - 0.05, yb + 0.205, zt - 0.11 + sx * 0.02), (sx * 0.1 + 0.05, yb + 0.205, zt - 0.11 - sx * 0.02),
               0.009, 0.009, 5, col=scale(IRON, 1.6), mat="metal")
    # swivel bracket + tilt tube
    b.tube((-0.17, yb - 0.11, zt + 0.02), (0.17, yb - 0.11, zt + 0.02), 0.03, 0.03, 8, col=IRON, mat="metal")
    b.box((0.1, 0.1, 0.34), (0, yb - 0.14, zt - 0.1), col=scale(IRON, 1.8), chamfer=0.03, mat="metal")
    with b.at(T(0, yb - 0.3, 0), R("X", -6)):
        z0 = zt + 0.13

        def cowl(p):
            c = mix(ENGINE_WHITE, WOOD_GREY, 0.18 + 0.3 * max(0.0, vnoise(p, 5.0, 3.0)))
            if z0 + 0.105 < p.z < z0 + 0.175:                   # faded stripe; chipped where a hand lifts it
                c = mix(RUST, c, 0.25 + 0.5 * max(0.0, vnoise(p, 16.0, 9.0)))
            if p.x > 0.06 and p.z < z0 + 0.3 and p.y < 0.0:     # one side panel from another engine
                c = mix(srgb("#7f97a0"), WOOD_GREY, 0.2)
            return mix(c, GRIME, smoothstep(z0 + 0.06, z0 - 0.01, p.z) * 0.6)
        # cowl: flat-sided, rounded shoulders, a raised crown, longer aft than forward
        prof = [(0.84, 0.0, 0.0), (0.98, 0.03, 0.0), (1.0, 0.13, -0.005), (0.985, 0.25, -0.012), (0.93, 0.33, -0.02),
                (0.78, 0.385, -0.03), (0.52, 0.415, -0.04), (0.2, 0.425, -0.045)]
        b.loft([ring(0.19 * k, 0.3 * k, z0 + dz, 16, 3.2, 0, cy) for k, dz, cy in prof], cowl)
        # lower pan
        b.loft([ring(0.168, 0.26, z0 - 0.1, 16, 3.0), ring(0.196, 0.305, z0 - 0.03, 16, 3.0),
                ring(0.196, 0.305, z0 + 0.008, 16, 3.0)],
               lambda p: mix(mix(IRON, TEAL_DARK, 0.35), GRIME, 0.3 * vnoise(p, 8, 2)), caps=(True, False))
        # cowl latch (front) and the rope that really holds it on
        b.box((0.06, 0.022, 0.07), (0, 0.305, z0 + 0.02), col=steel, chamfer=0.008, mat="metal")
        strap = [Vector((q[0], q[1], z0 + 0.225 + 0.02 * math.cos(4 * math.pi * i / 16)))
                 for i, q in enumerate(ring(0.203, 0.313, 0, 16, 3.2, 0, -0.01))]
        strap.append(strap[0])
        b.path(strap, 0.011, 4, col=ROPE_OLD)
        b.box((0.04, 0.04, 0.04), (0.205, -0.01, z0 + 0.245), col=ROPE, chamfer=0.012)         # the knot
        b.tube((0.21, -0.01, z0 + 0.245), (0.235, 0.03, z0 + 0.16), 0.008, 0.006, 4, col=ROPE)
        # air intake louvres on the aft face, and a grab handle moulded under them
        for i in range(4):
            b.box((0.2, 0.012, 0.014), (0, -0.3 + 0.003 * i, z0 + 0.29 - i * 0.03), col=scale(IRON, 0.7))
        b.path([(-0.09, -0.3, z0 + 0.07), (-0.09, -0.345, z0 + 0.085), (0.09, -0.345, z0 + 0.085), (0.09, -0.3, z0 + 0.07)],
               0.013, 5, col=scale(IRON, 1.1), up=(0, 0, 1))
        # recoil starter: housing on top, T-handle and a length of cord at the front
        b.lathe([(0.0, z0 + 0.445), (0.075, z0 + 0.44), (0.085, z0 + 0.41)], 10, col=scale(IRON, 1.1))
        b.box((0.075, 0.028, 0.03), (0.11, 0.3, z0 + 0.2), col=IRON, chamfer=0.01)
        b.tube((0.11, 0.3, z0 + 0.2), (0.1, 0.27, z0 + 0.26), 0.006, 0.006, 4, col=ROPE)
        # choke knob, stop button, fuel connector, tell-tale outlet
        b.tube((-0.09, 0.29, z0 + 0.06), (-0.09, 0.335, z0 + 0.06), 0.014, 0.018, 6, col=IRON)
        b.tube((-0.03, 0.29, z0 + 0.06), (-0.03, 0.32, z0 + 0.06), 0.013, 0.013, 6, col=srgb("#a8382a"))
        b.tube((-0.1, 0.27, z0 - 0.04), (-0.1, 0.33, z0 - 0.035), 0.014, 0.014, 6, col=BRASS_DARK, mat="metal")
        b.tube((0.15, -0.2, z0 - 0.06), (0.2, -0.22, z0 - 0.075), 0.008, 0.008, 4, col=BRASS_DARK, mat="metal")
        # midsection / exhaust housing: tapering leg with a paint line
        legc = lambda p: mix(mix(mix(IRON, TEAL_DARK, 0.45), ENGINE_WHITE, 0.25 * (p.z > zt - 0.2)), GRIME,   # noqa: E731
                             smoothstep(0.35, -0.1, p.z) * 0.75)
        b.loft([ring(0.1, 0.17, z0 - 0.1, 10, 2.6, 0, 0.0), ring(0.075, 0.14, zt - 0.25, 10, 2.6, 0, 0.01),
                ring(0.055, 0.115, zt - 0.7, 10, 2.4, 0, 0.02), ring(0.048, 0.12, -0.14, 10, 2.4, 0, 0.02)], legc,
               caps=(False, False))
        # steering yoke where the tiller meets the leg
        b.box((0.14, 0.16, 0.07), (0, 0.16, z0 - 0.07), col=steel, chamfer=0.02, mat="metal")
        # anti-ventilation plate, splash plate
        b.poly([(-0.02, 0.2, -0.15), (-0.15, 0.1, -0.15), (-0.17, -0.2, -0.15), (-0.06, -0.33, -0.15),
                (0.06, -0.33, -0.15), (0.17, -0.2, -0.15), (0.15, 0.1, -0.15), (0.02, 0.2, -0.15)],
               steel, mat="metal", two_sided=steel)
        b.box((0.2, 0.3, 0.02), (0, 0.0, 0.03), col=steel, chamfer=0.008, mat="metal")
        # gearcase torpedo + skeg + water intake
        with b.at(T(0, 0.14, -0.36), R("X", 90)):
            b.lathe([(0.0, -0.1), (0.045, -0.07), (0.072, 0.0), (0.08, 0.12), (0.07, 0.28), (0.05, 0.36)], 10,
                    col=lambda p: mix(scale(IRON, 1.25), GRIME, 0.3 * vnoise(p, 12, 4)), mat="metal")
        b.loft([ring(0.045, 0.1, -0.15, 8, 2.2, 0, 0.02), ring(0.05, 0.1, -0.3, 8, 2.2, 0, 0.03)],
               scale(IRON, 1.2), mat="metal", caps=(False, False))
        b.poly([(0, 0.12, -0.42), (0, -0.12, -0.42), (0, -0.16, -0.62), (0, -0.04, -0.64)], scale(IRON, 1.1),
               mat="metal", two_sided=scale(IRON, 1.1))
        for i in range(3):
            b.box((0.108, 0.04, 0.008), (0, 0.08, -0.2 - i * 0.022), col=scale(IRON, 0.5))
        # tiller: arm over the transom, twist grip, throttle cable, kill cord
        t0, t1, t2 = Vector((0, 0.2, z0 - 0.04)), Vector((0.04, 0.72, z0 + 0.03)), Vector((0.055, 0.9, z0 + 0.055))
        b.tube(t0, t1, 0.028, 0.022, 7, col=mix(IRON, TEAL_DARK, 0.4))
        b.tube(t1, t2, 0.03, 0.03, 8, col=TYRE)
        for i in range(4):
            q = t1.lerp(t2, 0.15 + i * 0.22)
            b.tube(q, q + (t2 - t1).normalized() * 0.012, 0.033, 0.033, 8, col=scale(TYRE, 1.8))
        b.tube(t2, t2 + (t2 - t1).normalized() * 0.02, 0.022, 0.018, 6, col=srgb("#a8382a"))      # stop button
        b.path([t0 + Vector((0.03, 0.05, 0.03)), t0.lerp(t1, 0.4) + Vector((0.05, 0, 0.05)), t1 + Vector((0.01, -0.03, 0.03))],
               0.006, 4, col=IRON)                                                                 # throttle cable
        cord = [t1 + Vector((0.0, -0.08, -0.03)) + Vector((0.012 * math.cos(i * 1.9), -0.0, -0.022 * i + 0.012 * math.sin(i * 1.9)))
                for i in range(9)]
        b.path(cord, 0.004, 3, col=srgb("#a8382a"))                                                # kill cord, dangling
    # propeller node (pivot on the shaft, spin about glTF Z / Blender Y)
    hub = Vector((0, yb - 0.3 - 0.265, -0.335))
    with prop.at(T(*hub), R("X", 90)):   # axle exactly along glTF Z
        prop.lathe([(0.045, 0.0), (0.04, 0.05), (0.0, 0.1)], 8, col=BRASS_DARK, mat="metal")
        for k in range(3):
            with prop.at(R("Z", 120 * k), T(0.085, 0, 0.03), R("X", 32)):
                prop.box((0.12, 0.1, 0.012), col=BRASS, chamfer=0.004, taper=(1, 1), mat="metal")
    return hub


def ball(b: Builder, center, r, segs=8, rings=5, col=(1, 1, 1), mat="paint"):
    prof = [(r * math.sin(math.pi * i / rings), -r * math.cos(math.pi * i / rings)) for i in range(rings + 1)]
    with b.at(T(*center)):
        b.lathe(prof, segs, col, True, mat)


def lantern_post(b: Builder, rng: random.Random, fd_y, deck_z):
    y = fd_y - 0.05
    b.box((0.085, 0.085, 2.26 - FLOOR_Z), (0, y, (2.26 + FLOOR_Z) / 2),
          col=lambda p: mix(WOOD_DARK, TEAL_DARK, 0.3 + 0.3 * vnoise(p, 2, 1)), chamfer=0.014, taper=(0.85, 0.85))
    # rope lashing to the bulkhead rail
    for dz in (-0.03, 0.0, 0.03):
        with b.at(T(0, y, deck_z + dz)):
            b.torus(0.058, 0.012, 8, 4, col=vary(rng, ROPE, 0.1))
    hook = Vector((0, y - 0.42, 2.17))
    pts = [(0, y - 0.03, 2.12), (0, y - 0.14, 2.27), (0, y - 0.28, 2.31), (0, y - 0.39, 2.26),
           (0, y - 0.42, 2.19), (0, y - 0.405, 2.155), (0, y - 0.375, 2.165)]
    b.path(pts, 0.013, 6, col=scale(IRON, 1.2), mat="metal", up=(1, 0, 0))
    b.path([(0, y - 0.035, 1.9), (0, y - 0.2, 2.26)], 0.01, 5, col=scale(IRON, 1.2), mat="metal", up=(1, 0, 0))
    return hook


def lantern(b: Builder, hook: Vector):
    """Hurricane lantern.  Built hanging straight down from its pivot."""
    metal = lambda p: mix(srgb("#3d5a57"), TIN_RUST, max(0.0, vnoise(p, 9, 2)) * 0.9)  # noqa: E731
    with b.at(T(*hook)):
        with b.at(T(0, 0, -0.022), R("Y", 90)):
            b.torus(0.022, 0.005, 8, 4, col=IRON, mat="metal")
        # bail
        arc = []
        for i in range(9):
            a = math.pi * i / 8
            arc.append((0.088 * math.cos(a), 0, -0.19 + 0.148 * math.sin(a)))
        b.path(arc, 0.0055, 4, col=IRON, mat="metal", up=(0, 1, 0), caps=False)
        # chimney cap
        b.lathe([(0.076, -0.215), (0.08, -0.2), (0.05, -0.172), (0.055, -0.15), (0.034, -0.125), (0, -0.118)],
                10, col=metal, mat="metal")
        b.lathe([(0, -0.215), (0.076, -0.215)], 10, col=metal, mat="metal", smooth=False)
        # globe
        b.lathe([(0.04, -0.39), (0.068, -0.35), (0.08, -0.3), (0.07, -0.25), (0.044, -0.215)],
                12, col=GLASS, mat="lantern_glass")
        # tank
        b.lathe([(0, -0.49), (0.088, -0.49), (0.096, -0.47), (0.09, -0.425), (0.055, -0.405), (0.04, -0.39)],
                10, col=metal, mat="metal")
        # side tubes + guard wires
        for s in (-1, 1):
            b.path([(s * 0.088, 0, -0.44), (s * 0.103, 0, -0.38), (s * 0.103, 0, -0.26), (s * 0.07, 0, -0.19)],
                   0.009, 5, col=metal, mat="metal", up=(0, 1, 0))
        for z in (-0.27, -0.33):
            with b.at(T(0, 0, z)):
                b.torus(0.086, 0.004, 10, 3, col=IRON, mat="metal")
        # filler cap
        b.tube((0.06, 0.04, -0.43), (0.068, 0.046, -0.4), 0.014, 0.014, 6, col=BRASS_DARK, mat="metal")
    return hook + Vector((0, 0, -0.3))


def wheel(b: Builder, hub: Vector):
    """Ship's wheel; local +Z of the build frame is its axle (pointing aft)."""
    with b.at(T(*hub), R("X", 90)):
        wood = lambda p: mix(WOOD_OLD, WOOD_NEW, 0.35 + 0.3 * vnoise(p, 6, 0))  # noqa: E731
        b.torus(0.215, 0.024, 18, 6, col=wood, squash=1.2)
        b.lathe([(0.0, -0.02), (0.06, -0.02), (0.06, 0.03), (0.035, 0.05), (0.0, 0.05)], 10, col=wood)
        b.lathe([(0.0, 0.05), (0.026, 0.05), (0.02, 0.066), (0.0, 0.07)], 8, col=BRASS_DARK)
        for k in range(6):
            with b.at(R("Z", 60 * k + 15)):
                b.tube((0.05, 0, 0.012), (0.24, 0, 0.012), 0.016, 0.013, 6, col=wood)
                b.tube((0.235, 0, 0.012), (0.325, 0, 0.012), 0.014, 0.019, 6,
                       col=mix(WOOD_DARK, WOOD_OLD, 0.5) if k else RUST)   # king spoke marked


def radio(b: Builder, base: Vector):
    """Old transistor radio; its face (dial, speaker) looks aft at the pilot."""
    with b.at(T(*base), R("Z", -7)):
        b.box((0.33, 0.11, 0.19), (0, 0, 0.095), col=lambda p: mix(BAKELITE, WOOD_DARK, 0.3 * vnoise(p, 8, 0)),
              chamfer=0.016)
        # face plate
        b.box((0.3, 0.012, 0.16), (0, -0.056, 0.095), col=mix(CREAM, WOOD_GREY, 0.35), chamfer=0.004)
        # speaker slats
        for i in range(5):
            b.box((0.13, 0.008, 0.012), (-0.07, -0.064, 0.04 + i * 0.027), col=scale(BAKELITE, 0.6))
        # dial
        b.box((0.125, 0.008, 0.05), (0.075, -0.064, 0.125), col=GLASS, mat="radio_dial")
        b.box((0.006, 0.01, 0.05), (0.095, -0.066, 0.125), col=RUST)
        # knobs
        for x in (0.04, 0.11):
            b.tube((x, -0.06, 0.055), (x, -0.085, 0.055), 0.018, 0.016, 8, col=scale(BAKELITE, 0.5))
        # handle + aerial (bent, taped)
        b.path([(-0.12, 0, 0.19), (-0.1, 0, 0.225), (0.1, 0, 0.225), (0.12, 0, 0.19)], 0.007, 4,
               col=IRON, up=(0, 1, 0))
        b.path([(0.14, 0.03, 0.18), (0.16, 0.035, 0.42), (0.2, 0.05, 0.6)], 0.004, 4, col=TIN, up=(0, 1, 0))
        b.box((0.016, 0.016, 0.03), (0.16, 0.035, 0.42), col=TEAL_FADED)


def bell(b: Builder, pivot: Vector):
    """Brass bell hanging from its pivot, with clapper and pull cord."""
    def brass(p):
        return mix(BRASS, BRASS_DARK, 0.25 + 0.5 * max(0.0, vnoise(p, 12, 0)))
    with b.at(T(*pivot)):
        with b.at(T(0, 0, -0.02), R("X", 90)):
            b.torus(0.02, 0.006, 8, 4, col=brass, mat="metal")
        b.lathe([(0.098, -0.2), (0.085, -0.178), (0.068, -0.12), (0.058, -0.075), (0.04, -0.048), (0, -0.04)],
                12, col=brass, mat="metal")
        b.lathe([(0, -0.055), (0.035, -0.062), (0.055, -0.09), (0.062, -0.13), (0.078, -0.18), (0.098, -0.2)],
                12, col=scale(BRASS_DARK, 0.6), mat="metal", flip=False)
        with b.at(T(0, 0, -0.2)):
            b.torus(0.098, 0.008, 12, 4, col=brass, mat="metal")
        b.tube((0, 0, -0.06), (0, 0, -0.2), 0.006, 0.006, 4, col=IRON, mat="metal")
        ball(b, (0, 0, -0.205), 0.022, 6, 4, col=IRON, mat="metal")
        # pull cord with a knot
        b.path([(0, 0, -0.22), (0.004, 0.0, -0.33), (-0.003, 0.004, -0.44), (0.0, 0.0, -0.53)], 0.008, 4,
               col=ROPE, mat="metal", up=(0, 1, 0))
        ball(b, (0, 0, -0.545), 0.02, 6, 4, col=ROPE_OLD, mat="metal")


# ----------------------------------------------------------------------------


def build(args):
    sc.reset_scene()
    mats = sc.standard_materials()
    rng = random.Random(1140)       # the last ferry leaves at 11:40

    hullb = Builder(1)
    roofb = Builder(2)
    canb = Builder(3)
    propb = Builder(4)
    lanb = Builder(5)
    whb = Builder(6)
    radb = Builder(7)
    bellb = Builder(8)
    furlb = Builder(9)
    canb.ao_scale = 0.45

    fd_y = 2.9
    build_side(hullb, 1, rng)
    build_side(hullb, -1, rng)
    peel_patches(hullb, rng)
    tin_patch(hullb, rng)
    paint_name(hullb, rng)
    bow_motif(hullb, rng)
    transom(hullb, rng)
    stem(hullb)
    deck_z = floor_and_decks(hullb, rng, fd_y)
    s1, s2 = benches(hullb, rng)
    ya, yf, w, top = wheelhouse(hullb, roofb, rng)
    tyres(hullb, rng)
    canopy(hullb, canb, furlb, rng)
    deck_gear(hullb, rng, deck_z)
    prop_hub = engine(hullb, propb, rng)
    stern_details(hullb)
    hook = lantern_post(hullb, rng, fd_y, deck_z)
    light_pos = lantern(lanb, hook)
    wheel_hub = Vector((0.2, yf - 0.2, 0.9))
    # wheel boss on the front wall
    hullb.tube((wheel_hub.x, yf - 0.01, wheel_hub.z), (wheel_hub.x, wheel_hub.y + 0.02, wheel_hub.z),
               0.05, 0.04, 8, col=WOOD_DARK)
    wheel(whb, wheel_hub)
    radio_base = Vector((-0.42, yf - 0.075, 1.0325))
    radio(radb, radio_base)
    bell_pivot = Vector((0.97, ya + 0.02, 1.8))
    hullb.path([(0.8, ya, 1.74), (0.88, ya + 0.01, 1.83), (0.97, ya + 0.02, 1.82)], 0.011, 5,
               col=scale(IRON, 1.2), mat="metal")
    bell(bellb, bell_pivot)

    parts = [hullb, roofb, canb, propb, lanb, whb, radb, bellb]
    extra = [furlb]
    if not args.no_ao:
        bake_ao(parts, dist=0.75, strength=0.85, rays=12)
        # the furled roll only exists when the cloth is hidden: bake it alone
        bake_ao([hullb, furlb], only=[furlb], dist=0.5, strength=0.7, rays=10)
    for p in parts + extra:
        p.weather(0.05, 2.3, 3.0)

    objs = {}
    objs["patience"] = hullb.to_object("patience", mats)
    objs["wheelhouse_roof"] = sc.with_pivot(roofb.to_object("wheelhouse_roof_mesh", mats, origin=(0, (ya + yf) / 2, top)),
                                            "wheelhouse_roof", "tin roof; hide to see the pilot from above")
    objs["canopy"] = sc.with_pivot(canb.to_object("canopy_mesh", mats, origin=(0, 0, 1.84)), "canopy",
                                   "tarp spread over the ribs. Show this OR canopy_furled, never both")
    objs["canopy_furled"] = sc.with_pivot(furlb.to_object("canopy_furled_mesh", mats, origin=(0, 0, 1.84)),
                                          "canopy_furled",
                                          "tarp rolled up along the port rail (passengers visible from above)")
    objs["canopy_furled"]["default_hidden"] = True
    objs["engine_prop"] = sc.with_pivot(propb.to_object("engine_prop_mesh", mats, origin=prop_hub), "engine_prop",
                                   "spin about local Z (glTF) = the shaft")
    objs["lantern"] = sc.with_pivot(lanb.to_object("lantern_mesh", mats, origin=hook), "lantern",
                                   "pivot at the hook; swing about local X / Z")
    objs["wheel"] = sc.with_pivot(whb.to_object("wheel_mesh", mats, origin=wheel_hub), "wheel",
                                   "pivot at the hub; spin about local Z (glTF)")
    objs["radio"] = sc.with_pivot(radb.to_object("radio_mesh", mats, origin=radio_base), "radio",
                                   "pivot at the base")
    objs["bell"] = sc.with_pivot(bellb.to_object("bell_mesh", mats, origin=bell_pivot), "bell",
                                   "pivot at the top ring; swing about local X / Z")

    # anchors.  Unrotated = facing aft (glTF +Z).  rot 180 = facing the bow.
    sc.add_empty("seat_1", (s1[0], s1[1], SEAT_Z + 0.045), 90, note="port bench, faces starboard; red cushion")
    sc.add_empty("seat_2", (s2[0], s2[1], SEAT_Z + 0.045), -90, note="starboard bench, faces port; blue cushion")
    sc.add_empty("seat_3", (0, 1.88, SEAT_Z), 0, note="forward thwart, faces aft toward the pilot")
    sc.add_empty("pilot", (wheel_hub.x, yf - 0.72, FLOOR_Z), 180, note="standing, feet on the floor, faces the bow")
    sc.add_empty("lantern_light", light_pos, 0, parent=objs["lantern"], note="child of lantern: swings with it")
    sc.add_empty("bell_anchor", bell_pivot, 0, note="bell pivot (static)")
    sc.add_empty("radio_anchor", radio_base + Vector((0, -0.06, 0.1)), 0, note="radio speaker (static)")
    sc.add_empty("wake_origin", (0, prop_hub.y - 0.1, 0), 0, note="prop wash at the waterline")
    yb = Y0 + LEN + RAKE * (0 - keel(1.0)) / (sheer(1.0) - keel(1.0))
    t0 = t_for_y(3.6, 0.0)
    # stem at the waterline: where the keel line crosses z = 0
    lo, hi = 0.6, 1.0
    for _ in range(30):
        m = (lo + hi) / 2
        if keel(m) < 0:
            lo = m
        else:
            hi = m
    sc.add_empty("bow", (0, hull(lo, 0).y + 0.05, 0.0), 180, note="stem at the waterline (bow wave)")
    sc.add_empty("bow_top", (0, Y0 + LEN + RAKE + 0.03, sheer(1.0) + 0.2), 180, note="stem head")
    _, zs = sheer_at(-2.05)
    sc.add_empty("board_point", (half_width(-2.05, zs) - 0.07, -2.05, zs + 0.05), -90,
                 note="starboard gunwale where passengers step aboard; faces inboard")
    sc.add_empty("engine_anchor", (0, Y0 - 0.3, sheer(0.0) + 0.35), 0, note="outboard cowl (engine sound)")
    del yb, t0

    stats = sc.scene_stats()
    size = sc.export_glb(args.out, compress=args.compress)
    stats["bytes"] = size
    return stats


if __name__ == "__main__":
    a = sc.parse_args(dict(out=os.path.join(REPO, "public", "models", "ferry.glb"),
                           compress="draco", no_ao=False))
    st = build(a)
    print("FERRY", st)
