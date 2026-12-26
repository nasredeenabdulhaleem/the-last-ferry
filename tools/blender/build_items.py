"""The things Tari keeps in the ledger -> public/models/items/<item>.glb

    python tools/blender/build_items.py                 # all
    python tools/blender/build_items.py --which watch,cap

One GLB per `item_*` in story/state.ink.  Real-world size in metres, lying
flat: origin at the centre of the footprint, resting on y = 0 (glTF), the
"top" of a paper item towards -Z in glTF (Blender +Y), so an unrotated item
reads the right way up to a camera looking down with -Z as screen-up.

Every item is one mesh `<item>` (vertex colours, no textures).  Where the
story needs the engine to write something that changes, the item has a child
plane with UVs (0..1, u along the writing) and its own material `decal`:

    banknote   year_decal     the small-print year
    wristband  date_decal     the date in Ese's square hand
    ticket     date_decal     the stamped date on H. Sani's own ticket (the night after)
               date_decal_tonight   the stamped date on the ticket torn that night

Draw the text into a small canvas texture and set it as that material's map.
"""
from __future__ import annotations

import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

from lib import scene as sc  # noqa: E402
from lib.meshkit import (Builder, R, S, T, align_z, bake_ao, lerp, mix, ring,  # noqa: E402,F401
                         scale, smoothstep, srgb, vary, vnoise)

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))

PAPER = srgb("#e6dfcb")
PAPER_OLD = srgb("#d3c3a0")
INK = srgb("#1c2430")
INK_BLUE = srgb("#27407a")
PENCIL = srgb("#4a4a4c")
RED_INK = srgb("#9a2f2a")
TEAL = srgb("#1f5a5c")
BRASS = srgb("#b58d42")
BRASS_DARK = srgb("#6e5326")
IRON = srgb("#2a2e31")
STEEL = srgb("#8f989a")
SOOT = srgb("#15130f")
LEATHER = srgb("#5a3b2a")


class Paper:
    """Draws flat marks on a sheet whose surface is z = zf(x, y)."""

    def __init__(self, b: Builder, w, h, zf=None, seg=0.02):
        self.b, self.w, self.h = b, w, h
        self.zf = zf or (lambda x, y: 0.0)
        self.curved = zf is not None
        self.seg = seg

    def p(self, x, y, lift):
        return (x, y, self.zf(x, y) + lift)

    def sheet(self, col, back=None, nx=1, ny=1, thick=0.0, edge=None):
        """The paper itself: top (and bottom) faces; `edge(x, y)` may pull the outline in (tears)."""
        w, h = self.w, self.h
        rows = []
        for j in range(ny + 1):
            row = []
            for i in range(nx + 1):
                x, y = -w / 2 + w * i / nx, -h / 2 + h * j / ny
                if edge:
                    x, y = edge(x, y, i, j, nx, ny)
                row.append((x, y, self.zf(x, y) + thick))
            rows.append(row)
        # grid normal = row dir x column dir: rows run +y, columns +x -> -z, so flip for the top
        self.b.grid(rows, col, flip=True)
        rows_b = [[(x, y, z - thick) for (x, y, z) in row] for row in rows]
        self.b.grid(rows_b, back if back is not None else col, flip=False)

    def poly(self, pts, col, lift=0.0004, mat="paint"):
        P = [self.p(x, y, lift) for x, y in pts]
        cx = sum(q[0] for q in P) / len(P)
        cy = sum(q[1] for q in P) / len(P)
        self.b.poly(P, col, mat=mat, orient=(cx, cy, -1.0))

    def rect(self, x0, y0, x1, y1, col, lift=0.0004, mat="paint"):
        if self.curved:
            nx = max(1, int(abs(x1 - x0) / self.seg))
            ny = max(1, int(abs(y1 - y0) / self.seg))
            rows = [[self.p(lerp(x0, x1, i / nx), lerp(y0, y1, j / ny), lift) for i in range(nx + 1)]
                    for j in range(ny + 1)]
            self.b.grid(rows, col, flip=(x1 - x0) * (y1 - y0) > 0, mat=mat)
        else:
            self.b.add([self.p(x0, y0, lift), self.p(x1, y0, lift), self.p(x1, y1, lift), self.p(x0, y1, lift)],
                       [[0, 1, 2, 3]], col, mat=mat, orient=((x0 + x1) / 2, (y0 + y1) / 2, -1.0))

    def line(self, p0, p1, wd, col, lift=0.0004):
        (x0, y0), (x1, y1) = p0, p1
        L = math.hypot(x1 - x0, y1 - y0) or 1e-9
        nx_, ny_ = -(y1 - y0) / L * wd / 2, (x1 - x0) / L * wd / 2
        n = max(1, int(L / self.seg)) if self.curved else 1
        for k in range(n):
            a, c = k / n, (k + 1) / n
            ax, ay, bx, by = lerp(x0, x1, a), lerp(y0, y1, a), lerp(x0, x1, c), lerp(y0, y1, c)
            self.b.add([self.p(ax - nx_, ay - ny_, lift), self.p(bx - nx_, by - ny_, lift),
                        self.p(bx + nx_, by + ny_, lift), self.p(ax + nx_, ay + ny_, lift)],
                       [[0, 1, 2, 3]], col, orient=((ax + bx) / 2, (ay + by) / 2, -1.0))

    def stroke(self, pts, wd, col, lift=0.0004):
        for a, c in zip(pts[:-1], pts[1:]):
            self.line(a, c, wd, col, lift)

    def scribble(self, x0, x1, y, col, rng, size=0.0035, wd=0.0006, lift=0.0004, gap=0.6):
        """A line of handwriting that is not quite readable."""
        x = x0
        while x < x1 - size:
            wl = min(rng.uniform(1.2, 3.6) * size, x1 - x)
            n = max(2, int(wl / (size * 0.55)))
            pts = [(x + wl * i / n, y + (rng.uniform(0.15, 1.0) * size if i % 2 else rng.uniform(-0.1, 0.25) * size))
                   for i in range(n + 1)]
            self.stroke(pts, wd, col, lift)
            x += wl + size * gap * rng.uniform(0.8, 1.6)

    def text(self, body, x, y, height, col, lift=0.0004, bold=0.0, align="l", rot=0.0, res=1):
        verts, faces, width = sc.text2d(body, height=height, bold=bold, resolution=res)
        ox = {"l": 0.0, "c": -width / 2, "r": -width}[align]
        ca, sa = math.cos(math.radians(rot)), math.sin(math.radians(rot))
        P = []
        for u, v in verts:
            u += ox
            P.append(self.p(x + u * ca - v * sa, y + u * sa + v * ca, lift))
        self.b.add(P, faces, col, orient=(x, y, -1.0))
        return width

    def ngon(self, cx, cy, rx, ry, n, col, lift=0.0004, rot=0.0):
        self.poly([(cx + rx * math.cos(rot + 2 * math.pi * i / n), cy + ry * math.sin(rot + 2 * math.pi * i / n))
                   for i in range(n)], col, lift)

    def ring(self, cx, cy, r, wd, n, col, lift=0.0004, a0=0.0, a1=360.0, ry=None):
        ry = r if ry is None else ry
        for i in range(n):
            a = math.radians(lerp(a0, a1, i / n))
            c = math.radians(lerp(a0, a1, (i + 1) / n))
            self.line((cx + r * math.cos(a), cy + ry * math.sin(a)), (cx + r * math.cos(c), cy + ry * math.sin(c)),
                      wd, col, lift)


DECALS = []     # (name, corners[4] in Blender coords: bl, br, tr, tl, base colour, note)


def decal(name, x0, y0, x1, y1, z, base, note):
    DECALS.append((name, [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], base, note))


# ----------------------------------------------------------------------------

def banknote(b, rng):
    """An invented note: Kelewe Lagoon Bank, five hundred.  Stiff, sharp at the corners.

    The one design of the note, for the ledger's viewer and for the hand that
    holds it out.  No real bank, no real currency, no unit named.  Nothing on
    it is Nengi's yellow (NENGI_YELLOW in build_passenger_base.py): the foil is an old brass, the thread grey.
    The small print along the bottom left ("Lagoon Press · Series C · Printed
    <year>") is the `year_decal` the engine writes.
    """
    w, h = 0.150, 0.072
    paper = srgb("#b7d0bd")
    pp = Paper(b, w, h)
    pp.sheet(lambda q: mix(paper, srgb("#cfd8bc"), 0.5 + 0.5 * vnoise(q, 60, 3)), thick=0.0003)
    L = 0.0006
    ink, gold = TEAL, srgb("#a8842f")
    # borders
    for m, wd in ((0.004, 0.0012), (0.0065, 0.0004)):
        x, y = w / 2 - m, h / 2 - m
        pp.stroke([(-x, -y), (x, -y), (x, y), (-x, y), (-x, -y)], wd, ink, L)
    # the lagoon across the middle: three wave lines, engraved
    for k in range(4):
        y0 = -0.012 + k * 0.0042
        pp.stroke([(-0.03 + i * 0.006, y0 + 0.0011 * math.sin(i * 1.3 + k)) for i in range(13)], 0.0005,
                  mix(ink, paper, 0.35), L)
    # the boat on it, a low hull with a canopy and a lantern post: nobody's portrait
    pp.poly([(-0.012, -0.004), (0.016, -0.004), (0.021, 0.0008), (-0.016, 0.0008)], ink, L)
    pp.rect(-0.009, 0.0008, 0.008, 0.0016, ink, L)
    pp.poly([(-0.011, 0.006), (0.009, 0.006), (0.0075, 0.0076), (-0.0095, 0.0076)], ink, L)
    for x in (-0.009, -0.001, 0.007):
        pp.line((x, 0.0016), (x, 0.006), 0.0005, ink, L)
    pp.line((0.016, 0.0008), (0.016, 0.0105), 0.0005, ink, L)
    pp.ngon(0.0143, 0.009, 0.0013, 0.0017, 6, gold, L + 0.0001)
    # left: a medallion with the lantern, in gold foil
    with b.at(T(-0.05, -0.0045, 0.0), S(0.8), T(0.05, 0.0, 0.0)):
        pp.ring(-0.05, 0.0, 0.0155, 0.0009, 18, ink, L, ry=0.0215)
        pp.ring(-0.05, 0.0, 0.0135, 0.0004, 18, ink, L, ry=0.0192)
        pp.poly([(-0.0545, -0.008), (-0.0455, -0.008), (-0.0445, 0.004), (-0.0555, 0.004)], gold, L, mat="metal")
        pp.poly([(-0.056, 0.004), (-0.044, 0.004), (-0.047, 0.0075), (-0.053, 0.0075)], scale(gold, 0.8), L, mat="metal")
        pp.rect(-0.0565, -0.0095, -0.0435, -0.008, scale(gold, 0.8), L, mat="metal")
        pp.ring(-0.05, 0.0075, 0.004, 0.0006, 8, scale(gold, 0.8), L, 0, 180, ry=0.006)
        pp.ngon(-0.05, -0.002, 0.002, 0.0036, 6, srgb("#f1e2b8"), L + 0.0002)
    # right: a rosette, and the wide security thread
    for k in range(8):
        a = math.pi * k / 8
        pp.ring(0.05 + 0.004 * math.cos(a), 0.004 + 0.004 * math.sin(a), 0.0095, 0.00035, 12, mix(ink, paper, 0.25), L)
    pp.rect(0.0295, -h / 2 + 0.0002, 0.0318, h / 2 - 0.0002, srgb("#8f9a8a"), L - 0.0002, mat="metal")
    # numerals and lettering
    pp.text("500", -w / 2 + 0.0095, h / 2 - 0.0185, 0.0085, ink, L, bold=0.03, res=3)
    pp.text("500", w / 2 - 0.0095, -h / 2 + 0.0095, 0.0085, ink, L, bold=0.03, align="r", res=3)
    pp.text("KELEWE LAGOON BANK", 0.0, h / 2 - 0.0152, 0.0036, ink, L, bold=0.01, align="c", res=2)
    pp.text("OLD JETTY  -  FAR SHORE", 0.0, h / 2 - 0.0196, 0.0016, mix(ink, paper, 0.15), L, align="c")
    pp.text("FIVE HUNDRED", 0.0, -0.0225, 0.0042, ink, L, bold=0.02, align="c", res=2)
    # serial, in red
    pp.text("KL 4471908 C", -0.03, 0.0118, 0.0021, RED_INK, L, bold=0.01)
    # the cashier's signature, and the line it stands on
    sx = 0.0338
    pp.stroke([(sx + 0.0011 * i, -h / 2 + 0.0098 + 0.0016 * math.sin(i * 1.9) * (1.0 if i % 3 else 0.4))
               for i in range(10)], 0.00035, ink, L)
    pp.line((sx - 0.0005, -h / 2 + 0.0079), (sx + 0.0105, -h / 2 + 0.0079), 0.00025, mix(ink, paper, 0.3), L)
    # small print, bottom left: the printer's line and the year.  The engine writes it (one line,
    # letters about a millimetre tall: it cannot be read until the note is brought close).
    decal("year_decal", -w / 2 + 0.0095, -h / 2 + 0.0079, -w / 2 + 0.0435, -h / 2 + 0.0095, L + 0.0001, paper,
          "small print: 'Lagoon Press · Series C · Printed <year>'; draw dark ink on transparent")
    # back: plainer.  Border, a big compass rose of rings, the number
    Lb = -0.0003
    bb = Paper(b, w, h)

    def back_line(p0, p1, wd, col):
        (x0, y0), (x1, y1) = p0, p1
        Ln = math.hypot(x1 - x0, y1 - y0) or 1e-9
        nx_, ny_ = -(y1 - y0) / Ln * wd / 2, (x1 - x0) / Ln * wd / 2
        b.add([(x0 - nx_, y0 - ny_, Lb), (x1 - nx_, y1 - ny_, Lb), (x1 + nx_, y1 + ny_, Lb), (x0 + nx_, y0 + ny_, Lb)],
              [[0, 1, 2, 3]], ink, orient=((x0 + x1) / 2, (y0 + y1) / 2, 1.0))
    x, y = w / 2 - 0.004, h / 2 - 0.004
    for a, c in zip([(-x, -y), (x, -y), (x, y), (-x, y)], [(x, -y), (x, y), (-x, y), (-x, -y)]):
        back_line(a, c, 0.0012, ink)
    for r in (0.02, 0.0165, 0.006):
        for i in range(16):
            a0, a1 = 2 * math.pi * i / 16, 2 * math.pi * (i + 1) / 16
            back_line((r * math.cos(a0), r * math.sin(a0)), (r * math.cos(a1), r * math.sin(a1)), 0.0006, ink)
    for i in range(8):
        a0 = math.pi * i / 4
        back_line((0.006 * math.cos(a0), 0.006 * math.sin(a0)), (0.0165 * math.cos(a0), 0.0165 * math.sin(a0)), 0.0005, ink)
    for sx in (-1, 1):
        for k in range(1, 4):
            back_line((sx * 0.03, -0.02 + k * 0.01), (sx * 0.064, -0.02 + k * 0.01), 0.0005, ink)

    def back_text(body, x, y, height, col, bold=0.0, align="l", res=1):
        """Lettering on the underside: mirrored in x, so it reads when the note is turned over."""
        verts, faces, width = sc.text2d(body, height=height, bold=bold, resolution=res)
        ox = {"l": 0.0, "c": -width / 2, "r": -width}[align]
        b.add([(-(x + u + ox), y + v, Lb) for u, v in verts], faces, col, orient=(-x, y, 1.0))
    back_text("500", -w / 2 + 0.0095, h / 2 - 0.0165, 0.0072, ink, bold=0.03, res=3)
    back_text("500", w / 2 - 0.0095, -h / 2 + 0.0095, 0.0072, ink, bold=0.03, align="r", res=3)
    back_text("FIVE HUNDRED", 0.0, h / 2 - 0.0125, 0.0034, ink, bold=0.015, align="c")
    back_text("PAYABLE TO THE BEARER AT ANY COUNTER ON THE LAGOON", 0.0, -h / 2 + 0.0085, 0.0016,
              mix(ink, paper, 0.15), align="c")
    del bb


def old_page(b, rng):
    """A loose ledger page, soft as cloth.  The ruled lines are drawn by hand."""
    w, h = 0.19, 0.27

    def zf(x, y):
        return (0.004 * math.sin(x * 21 + 0.6) * math.sin(y * 13 + 1.0) + 0.0045
                + 0.012 * smoothstep(0.07, 0.13, x + y * 0.55 - 0.02)          # one corner lifts
                + 0.003 * math.cos(y * 23.3))                                    # old fold lines

    def edge(x, y, i, j, nx, ny):
        if i == 0:                         # torn out of the binding
            x += 0.004 + 0.004 * vnoise(Vector((0, y, 0)), 55, 4) + (0.003 if j % 2 else 0)
        if j == 0 and i > nx - 3:          # a corner gone
            y += 0.012 * (i - (nx - 3))
        return x, y
    pp = Paper(b, w, h, zf, seg=0.024)
    col = lambda q: mix(mix(PAPER_OLD, srgb("#b9a57c"), 0.5 + 0.5 * vnoise(q, 14, 2)), srgb("#8a6a45"),   # noqa: E731
                        0.5 * smoothstep(0.11, 0.2, math.hypot(q.x + 0.03, q.y + 0.06) * 1.2) * max(0, vnoise(q, 9, 7)))
    pp.sheet(col, back=scale(PAPER_OLD, 0.8), nx=9, ny=12, edge=edge)
    L = 0.0005
    faded = mix(INK_BLUE, PAPER_OLD, 0.35)
    # hand-ruled lines: not parallel, not the same length
    ys = [0.105 - k * 0.0185 for k in range(12)]
    for k, y in enumerate(ys):
        t1, t2 = rng.uniform(-0.0015, 0.0015), rng.uniform(-0.0015, 0.0015)
        pp.line((-w / 2 + 0.014, y + t1), (w / 2 - rng.uniform(0.006, 0.016), y + t2), 0.0006, mix(PENCIL, PAPER_OLD, 0.4), L)
    for x in (-0.052, 0.05):
        pp.line((x + rng.uniform(-0.001, 0.001), 0.118), (x + rng.uniform(-0.002, 0.002), -0.105), 0.0006,
                mix(RED_INK, PAPER_OLD, 0.35), L)
    # heading, then the fares: name, count, a tick
    pp.scribble(-0.07, 0.06, 0.111, faded, rng, size=0.0062, wd=0.0009, lift=L)
    for k, y in enumerate(ys[:8]):
        pp.scribble(-0.048, rng.uniform(0.0, 0.04), y + 0.003, faded, rng, size=0.0048, wd=0.0008, lift=L)
        pp.scribble(-0.078, -0.058, y + 0.003, faded, rng, size=0.004, wd=0.0008, lift=L)
        if k != 5:
            pp.stroke([(0.06, y + 0.006), (0.063, y + 0.003), (0.07, y + 0.011)], 0.0008, faded, L)
    # the line that matters, pressed harder, and underlined
    y = ys[9]
    pp.scribble(-0.048, 0.045, y + 0.003, INK_BLUE, rng, size=0.0052, wd=0.0011, lift=L)
    pp.line((-0.05, y - 0.0008), (0.048, y - 0.0016), 0.0009, INK_BLUE, L)
    # a ring left by a mug or a lamp base
    pp.ring(0.035, -0.07, 0.022, 0.0016, 18, mix(srgb("#7a5a35"), PAPER_OLD, 0.45), L, 20, 330)


def burned_key(b, rng):
    """A door key, black, and bent by heat."""
    def col(q):
        t = smoothstep(-0.02, 0.035, q.y)
        c = mix(SOOT, srgb("#5a4a3a"), 0.5 * max(0, vnoise(q, 160, 2)))
        c = mix(c, srgb("#7a4a2a"), 0.35 * max(0, vnoise(q, 90, 8)))               # scale and rust bloom
        return mix(c, srgb("#3d4a55"), 0.35 * t * max(0, vnoise(q, 40, 5)))         # heat blueing on the bow
    z = 0.0035

    def bend(y):            # the shank sags where it softened
        return z + 0.0045 * smoothstep(-0.01, -0.045, y) ** 1.5
    # bow: a ring with a flattened top
    with b.at(T(0, 0.033, z)):
        b.torus(0.0125, 0.0032, 14, 6, col=col, mat="metal", squash=0.62)
        b.box((0.008, 0.007, 0.0042), (0, -0.0135, 0), col=col, chamfer=0.0012, mat="metal")
    # collar + shank, along -Y, sagging
    b.tube((0, 0.0165, z), (0, 0.0135, z), 0.0042, 0.0042, 8, col=col, mat="metal")
    pts = [(0.0008 * math.sin(i * 0.9), 0.015 - i * 0.0085, bend(0.015 - i * 0.0085)) for i in range(8)]
    b.path(pts, 0.0027, 7, col=col, mat="metal")
    # the bit: two wards and a notch
    y0 = pts[-1][1]
    zb = bend(y0 + 0.006)
    for k, (dy, ln, th) in enumerate(((0.002, 0.0105, 0.0024), (0.0075, 0.008, 0.0024), (0.0125, 0.0105, 0.0024))):
        b.box((ln, 0.0042, th), (ln / 2 + 0.0015, y0 + dy, bend(y0 + dy)), col=col, chamfer=0.0006, mat="metal")
    b.box((0.003, 0.0155, 0.0024), (0.003, y0 + 0.0072, zb), col=col, mat="metal")
    # what is left of the tag: a twist of wire and a curl of burned card
    with b.at(T(0.0105, 0.041, 0.002), R("Z", 30)):
        b.torus(0.0045, 0.0005, 8, 3, col=scale(STEEL, 0.5), mat="metal")
    rows = []
    for i in range(5):
        a = i / 4
        rows.append([(0.017 + a * 0.016, 0.04 + a * 0.008 + s_ * 0.006, 0.0008 + 0.006 * a * a) for s_ in (-1, 1)])
    b.grid(rows, lambda q: mix(srgb("#8a7a5a"), SOOT, smoothstep(0.02, 0.03, q.x)), flip=True,
           two_sided=scale(SOOT, 1.3))
    # ash it has shed
    for _ in range(9):
        x, y = rng.uniform(-0.012, 0.016), rng.uniform(-0.045, 0.03)
        r = rng.uniform(0.0008, 0.002)
        b.poly([(x + r * math.cos(a) * rng.uniform(0.6, 1.2), y + r * math.sin(a), 0.0002)
                for a in [2 * math.pi * i / 5 for i in range(5)]], scale(SOOT, rng.uniform(1.0, 2.2)), orient=(x, y, -1))


def letter(b, rng):
    """Kunle's letter: an envelope that has been opened and closed too many times, the page coming out."""
    w, h = 0.162, 0.114
    env = srgb("#d9cfae")
    pp = Paper(b, w, h)
    # the page, pulled half out to the upper right
    with b.at(T(0.012, 0.03, 0.0012), R("Z", -7)):
        pg = Paper(b, 0.148, 0.1)
        pg.sheet(PAPER, back=scale(PAPER, 0.85), thick=0.0004)
        for k in range(6):
            pg.scribble(-0.066, 0.066 - rng.uniform(0, 0.03), 0.036 - k * 0.0085, INK_BLUE, rng, size=0.0042, wd=0.0007,
                        lift=0.0008)
        pg.line((-0.074, -0.0008), (0.074, 0.0002), 0.0006, scale(PAPER, 0.7), 0.0008)        # fold
    # envelope body
    b.box((w, h, 0.001), (0, 0, 0.0005), col=lambda q: mix(env, srgb("#b9a880"), 0.5 * max(0, vnoise(q, 30, 3))))
    L = 0.0013
    # seams of the back, and the opened flap lying back (torn edge)
    pp.line((-w / 2, -h / 2), (0, 0.004), 0.0005, scale(env, 0.72), L)
    pp.line((w / 2, -h / 2), (0, 0.004), 0.0005, scale(env, 0.72), L)
    flap = [(-w / 2, h / 2, 0.001)]
    n = 12
    for i in range(1, n):
        x = -w / 2 + w * i / n
        d = 0.05 * (1 - abs(x) / (w / 2))
        flap.append((x, h / 2 - d * 0.0 + 0.0, 0.001))
    flap.append((w / 2, h / 2, 0.001))
    rows = [[(x, y, z) for (x, y, z) in flap],
            [(x, h / 2 + 0.048 * (1 - abs(x) / (w / 2)) ** 0.8 + (0.002 * (i % 2) if 0 < i < n else 0),
              0.004 + 0.012 * (1 - abs(x) / (w / 2))) for i, (x, y, z) in enumerate(flap)]]
    b.grid(rows, scale(env, 0.82), flip=True, two_sided=scale(env, 0.95))
    # front is face down; on this side: a thumb-dirty patch, and the name written small across the seam
    pp.scribble(-0.03, 0.03, -0.03, INK_BLUE, rng, size=0.005, wd=0.0008, lift=L)
    pp.ngon(-0.05, -0.02, 0.012, 0.009, 7, mix(env, srgb("#8a7a5a"), 0.35), L - 0.0001)
    # the face-down front: address lines and a stamp, for when the player turns it over
    Lb = -0.0002
    for k in range(3):
        y = 0.005 - k * 0.012
        b.add([(-0.04, y, Lb), (0.03 - k * 0.01, y, Lb), (0.03 - k * 0.01, y + 0.0012, Lb), (-0.04, y + 0.0012, Lb)],
              [[0, 1, 2, 3]], INK_BLUE, orient=(0, y, 1))
    b.add([(0.05, 0.02, Lb), (0.072, 0.02, Lb), (0.072, 0.047, Lb), (0.05, 0.047, Lb)], [[0, 1, 2, 3]],
          srgb("#3f7d6a"), orient=(0.06, 0.03, 1))
    b.add([(0.054, 0.025, Lb * 2), (0.068, 0.025, Lb * 2), (0.061, 0.042, Lb * 2)], [[0, 1, 2]], srgb("#d9cfae"),
          orient=(0.06, 0.03, 1))


def coins(b, rng):
    """A fare paid in small coins: counted twice.  Invented coinage: a fish, a wave, a number."""
    kinds = [(0.0125, 0.0019, srgb("#b08a4a"), 10), (0.0105, 0.0016, srgb("#a8aaa6"), 12), (0.0088, 0.0015, srgb("#9a6a48"), 10)]

    def coin(k, face):
        r, t, col, n = kinds[k]
        cc = lambda q: mix(col, scale(col, 0.45), 0.5 * max(0, vnoise(q, 300, k)))     # noqa: E731
        b.lathe([(0, 0), (r, 0), (r, t), (r - 0.0012, t), (r - 0.0016, t * 0.72), (0, t * 0.72)], n, col=cc, mat="metal")
        z = t * 0.72 + 0.0002
        dark = scale(col, 0.55)
        if face == 0:      # a fish
            b.poly([(-r * 0.5, 0, z), (-r * 0.1, -r * 0.24, z), (r * 0.35, 0, z), (-r * 0.1, r * 0.24, z)], dark,
                   mat="metal", orient=(0, 0, -1))
            b.poly([(r * 0.3, 0, z), (r * 0.58, -r * 0.22, z), (r * 0.58, r * 0.22, z)], dark, mat="metal",
                   orient=(0, 0, -1))
        elif face == 1:    # waves
            for j in (-1, 0, 1):
                pts = [(-r * 0.55 + i * r * 0.22, j * r * 0.26 + r * 0.07 * (1 if i % 2 else -1)) for i in range(6)]
                for a, c in zip(pts[:-1], pts[1:]):
                    d = Vector((c[0] - a[0], c[1] - a[1])).normalized() * 0.0003
                    b.add([(a[0] + d.y, a[1] - d.x, z), (c[0] + d.y, c[1] - d.x, z), (c[0] - d.y, c[1] + d.x, z),
                           (a[0] - d.y, a[1] + d.x, z)], [[0, 1, 2, 3]], dark, mat="metal", orient=(0, 0, -1))
        else:              # a hole-punched centre, an old trade coin
            b.lathe([(0, z), (r * 0.25, z)], 6, col=scale(col, 0.3), mat="metal", smooth=False, flip=True)
    # a leaning stack, a spill, one on its edge against the stack
    z = 0.0
    for i in range(5):
        k = (0, 0, 1, 0, 1)[i]
        with b.at(T(-0.012 + rng.uniform(-0.0012, 0.0012), 0.004 + rng.uniform(-0.0012, 0.0012), z), R("Z", rng.uniform(0, 360))):
            coin(k, i % 2)
        z += kinds[k][1]
    spots = [(0.013, 0.012, 2, 0), (0.019, -0.008, 1, 1), (0.001, -0.018, 0, 0), (-0.028, -0.014, 2, 2),
             (0.033, 0.006, 2, 1), (-0.03, 0.016, 1, 0)]
    for x, y, k, f in spots:
        with b.at(T(x, y, 0), R("Z", rng.uniform(0, 360))):
            coin(k, f)
    with b.at(T(0.006, -0.011, 0.0003), R("Z", 35), R("X", 14)):       # overlapping its neighbour
        coin(1, 1)
    with b.at(T(-0.0005, 0.0045, 0.0102), R("Z", 12), R("Y", 62)):
        coin(0, 1)


def photos(b, rng):
    """Three prints, fanned.  Enough in each to recognise a place, never a face."""
    w, h = 0.1, 0.075
    scenes = []

    def night_water(pp, L):
        pp.rect(-0.045, -0.0295, 0.045, 0.0325, srgb("#16303a"), L)
        pp.rect(-0.045, -0.0295, 0.045, -0.002, srgb("#0f2229"), L + 0.0001)
        for x in (-0.03, -0.012, 0.004, 0.022, 0.035):
            pp.rect(x, -0.001, x + 0.003, 0.002, srgb("#e9b866"), L + 0.0002)
            pp.rect(x + 0.0008, -0.012, x + 0.0022, -0.003, srgb("#8a6a3a"), L + 0.0002)
        pp.poly([(-0.045, -0.002), (-0.02, 0.004), (0.01, 0.0015), (0.045, 0.005), (0.045, -0.002)], srgb("#0a161b"), L + 0.00015)

    def gate(pp, L):
        pp.rect(-0.045, -0.0295, 0.045, 0.0325, srgb("#9fb0b0"), L)
        pp.rect(-0.045, -0.0295, 0.045, -0.012, srgb("#4a6068"), L + 0.0001)
        for x in (-0.03, 0.022):
            pp.rect(x, -0.016, x + 0.008, 0.024, srgb("#5a5f60"), L + 0.0002)
        pp.rect(-0.022, 0.012, 0.022, 0.018, srgb("#5a5f60"), L + 0.0002)
        pp.rect(-0.02, -0.014, 0.02, 0.004, srgb("#3a2f2a"), L + 0.0002)
        pp.line((-0.02, -0.006), (0.02, -0.006), 0.0012, srgb("#c9c2a8"), L + 0.0003)      # the water mark, chalked

    def boat(pp, L):
        pp.rect(-0.045, -0.0295, 0.045, 0.0325, srgb("#c9a884"), L)
        pp.rect(-0.045, -0.0295, 0.045, -0.008, srgb("#6a8a8a"), L + 0.0001)
        pp.poly([(-0.028, -0.012), (0.026, -0.012), (0.034, -0.002), (-0.034, -0.002)], srgb("#2f6a66"), L + 0.0002)
        pp.rect(-0.022, -0.002, -0.004, 0.012, srgb("#e0d6b8"), L + 0.0002)
        pp.rect(-0.024, 0.012, -0.002, 0.014, srgb("#4a3a2e"), L + 0.0002)
        for x, hh in ((0.006, 0.011), (0.015, 0.008)):       # two figures: a tall one and a small one
            pp.rect(x, -0.002, x + 0.004, -0.002 + hh, srgb("#2a2420"), L + 0.0003)
            pp.ngon(x + 0.002, -0.002 + hh + 0.0022, 0.002, 0.0022, 6, srgb("#2a2420"), L + 0.0003)
    scenes = [(night_water, -0.012, 0.012, 14, 0.0), (gate, 0.012, 0.004, -5, 0.0012), (boat, -0.004, -0.012, 4, 0.0024)]
    for fn, x, y, rot, z in scenes:
        curl = (fn is boat)

        def zf(px, py, curl=curl):
            return 0.006 * smoothstep(0.02, 0.055, px + py * 0.6) ** 2 if curl else 0.0
        with b.at(T(x, y, z), R("Z", rot)):
            pp = Paper(b, w, h, zf if curl else None, seg=0.02)
            white = srgb("#e9e6dc")
            pp.sheet(white, back=lambda q: mix(srgb("#d6d0bc"), srgb("#b9b09a"), 0.5 * max(0, vnoise(q, 40, 1))),
                     nx=6 if curl else 1, ny=5 if curl else 1, thick=0.0005)
            fn(pp, 0.0008)
            # date printed on the border; a crease
            pp.rect(0.02, -0.0355, 0.044, -0.0325, mix(white, PENCIL, 0.35), 0.0008)
    # paper clip holding the top two
    with b.at(T(-0.03, 0.045, 0.0032), R("Z", 20)):
        pts = [(0, -0.014, 0), (0, 0.012, 0), (0.003, 0.015, 0), (0.006, 0.012, 0), (0.006, -0.01, 0),
               (0.0035, -0.012, 0), (0.0015, -0.01, 0), (0.0015, 0.008, 0)]
        b.path(pts, 0.0005, 3, col=STEEL, mat="metal")


def gate_log(b, rng):
    """The tide gate's log: a clipboard gone soft at the corners, columns of times, one line different."""
    w, h = 0.23, 0.32
    board = srgb("#7a5a3a")
    b.box((w, h, 0.004), (0, 0, 0.002), col=lambda q: mix(board, scale(board, 0.6), 0.5 * max(0, vnoise(q, 12, 3))),
          chamfer=0.0015)
    with b.at(T(0.0, -0.008, 0.004)):
        # two sheets under the top one, squint
        for k, (rot, sh) in enumerate(((2.2, 0.0), (-1.4, 0.0006))):
            with b.at(T(0.002 * (k + 1), -0.002, sh), R("Z", rot)):
                b.box((0.208, 0.29, 0.0005), (0, 0, 0.0003), col=scale(PAPER, 0.86 + 0.06 * k))
        pp = Paper(b, 0.208, 0.29)
        with b.at(T(0, 0, 0.0013)):
            pp.sheet(lambda q: mix(PAPER, srgb("#c9c0a0"), 0.5 * max(0, vnoise(q, 20, 6))), thick=0.0004)
            L = 0.0008
            green = srgb("#5a7a6a")
            pp.rect(-0.098, 0.098, 0.098, 0.112, mix(green, PAPER, 0.3), L)                   # printed header band
            pp.text("TIDE GATE  ·  LOG", -0.092, 0.1015, 0.0062, PAPER, L + 0.0002, bold=0.02)
            cols = (-0.098, -0.066, -0.03, 0.006, 0.05, 0.098)
            for x in cols:
                pp.line((x, 0.098), (x, -0.135), 0.0005, green, L)
            ys = [0.098 - k * 0.0155 for k in range(16)]
            for y in ys:
                pp.line((-0.098, y), (0.098, y), 0.0005, green, L)
            for k, y in enumerate(ys[1:12]):
                ink = INK_BLUE if k != 7 else INK
                for c0, c1 in zip(cols[:-1], cols[1:]):
                    if k == 7 and c0 > 0:
                        continue           # the night somebody left the last columns empty
                    pp.scribble(c0 + 0.003, c1 - 0.004, y + 0.004, ink, rng, size=0.0042, wd=0.0007, lift=L)
            # the empty cells ringed in red, later, by someone else
            pp.ring(0.052, ys[8] + 0.0075, 0.05, 0.0011, 16, RED_INK, L + 0.0002, ry=0.0115)
            # a water stain up from the bottom edge
            pp.poly([(-0.104, -0.145), (0.104, -0.145), (0.104, -0.11), (0.05, -0.122), (-0.01, -0.108), (-0.06, -0.125),
                     (-0.104, -0.112)], mix(PAPER, srgb("#8a8a6a"), 0.35), L - 0.0002)
    # bulldog clip
    with b.at(T(0, h / 2 - 0.022, 0.004)):
        b.box((0.11, 0.03, 0.007), (0, 0, 0.0045), col=scale(STEEL, 0.75), chamfer=0.002, mat="metal")
        b.tube((-0.055, 0.012, 0.007), (0.055, 0.012, 0.007), 0.0055, 0.0055, 6, col=STEEL, mat="metal")
        b.path([(-0.03, 0.012, 0.011), (-0.02, 0.03, 0.013), (0.02, 0.03, 0.013), (0.03, 0.012, 0.011)], 0.0013, 4,
               col=STEEL, mat="metal")
    # pencil stub on a string
    with b.at(T(w / 2 - 0.016, -0.03, 0.0085), R("Z", 8), R("X", 90)):
        b.lathe([(0, -0.035), (0.0036, -0.035), (0.0036, 0.025)], 6, col=srgb("#b9892f"), smooth=False)
        b.lathe([(0.0036, 0.025), (0.0012, 0.034)], 6, col=srgb("#d9c09a"), smooth=False)
        b.lathe([(0.0012, 0.034), (0, 0.038)], 6, col=PENCIL, smooth=False)
        b.lathe([(0, -0.041), (0.0038, -0.041), (0.0038, -0.035)], 6, col=STEEL, mat="metal", smooth=False)
    b.path([(w / 2 - 0.02, -0.065, 0.0085), (w / 2 - 0.006, -0.03, 0.005), (w / 2 - 0.012, 0.06, 0.0048),
            (0.05, h / 2 - 0.012, 0.011)], 0.0006, 3, col=srgb("#c9bca0"))


def old_ledger(b, rng):
    """Captain Preye's ledger: cloth boards, leather corners, swollen with damp, tied shut."""
    w, h, t = 0.2, 0.3, 0.036
    cloth = srgb("#2f4a4a")
    cover = lambda q: mix(mix(cloth, srgb("#4a6a62"), 0.5 * max(0, vnoise(q, 22, 3))), srgb("#1f2a2a"),     # noqa: E731
                          0.5 * smoothstep(0.06, 0.15, abs(q.y)) * max(0, vnoise(q, 9, 8)))
    # boards (overhanging the block) and spine
    b.box((w, h, 0.004), (0.003, 0, 0.002), col=cover, chamfer=0.0012)
    b.box((w, h, 0.004), (0.003, 0, t - 0.002), col=cover, chamfer=0.0012)
    with b.at(T(-w / 2 + 0.004, 0, t / 2)):
        b.loft([[(0.006 - 0.012 * math.cos(a) * 1.0, y, (t / 2) * math.sin(a)) for a in
                 [math.radians(-90 + 180 * i / 6) for i in range(7)]][::-1] + [(0.008, y, t / 2 - 0.0005), (0.008, y, -t / 2 + 0.0005)]
                for y in (-h / 2, h / 2)], LEATHER, caps=(True, True), smooth=False)
    for y in (-0.1, -0.035, 0.035, 0.1):          # raised bands
        b.path([(-w / 2 + 0.012, y, 0.0008), (-w / 2 - 0.0025, y, t * 0.25), (-w / 2 - 0.0025, y, t * 0.75),
                (-w / 2 + 0.012, y, t - 0.0008)], 0.0022, 4, col=scale(LEATHER, 1.25))
    # page block: wavy fore-edge, darker at the bottom where it stood in water
    def pagecol(q):
        stripe = 0.5 + 0.5 * math.sin(q.z * 1900)
        c = mix(srgb("#d6c9a6"), srgb("#a8966a"), 0.25 + 0.3 * stripe)
        return mix(c, srgb("#6a5a3a"), 0.6 * smoothstep(-0.09, -0.15, q.y))
    rows = []
    for j in range(13):
        y = -h / 2 + 0.006 + (h - 0.012) * j / 12
        x = w / 2 - 0.004 + 0.0018 * math.sin(j * 1.7)
        rows.append([(x, y, 0.004), (x + 0.0012 * math.sin(j * 2.9), y, t / 2), (x, y, t - 0.004)])
    b.grid(rows, pagecol, flip=False)
    for sy in (-1, 1):
        y = sy * (h / 2 - 0.006)
        b.add([(-w / 2 + 0.01, y, 0.004), (w / 2 - 0.004, y, 0.004), (w / 2 - 0.004, y, t - 0.004), (-w / 2 + 0.01, y, t - 0.004)],
              [[0, 1, 2, 3]], pagecol, orient=(0, 0, t / 2))
    # leather corners on the top board, a paper label, the ribbon
    z = t + 0.0003
    for sy in (-1, 1):
        x1, y1 = w / 2 + 0.003, sy * h / 2
        b.poly([(x1, y1, z), (x1 - 0.045, y1, z), (x1, y1 - sy * 0.045, z)], LEATHER, orient=(x1 - 0.01, y1 - sy * 0.01, -1))
    pp = Paper(b, w, h)
    with b.at(T(0.008, 0.05, z)):
        pp.rect(-0.05, -0.028, 0.05, 0.028, lambda q: mix(PAPER_OLD, srgb("#a8966a"), 0.5 * max(0, vnoise(q, 30, 2))), 0.0002)
        pp.stroke([(-0.046, -0.024), (0.046, -0.024), (0.046, 0.024), (-0.046, 0.024), (-0.046, -0.024)], 0.0007,
                  mix(INK, PAPER_OLD, 0.3), 0.0005)
        pp.text("M.V. PATIENCE", 0.0, 0.006, 0.0075, mix(INK, PAPER_OLD, 0.15), 0.0005, bold=0.01, align="c")
        pp.scribble(-0.03, 0.03, -0.012, mix(INK_BLUE, PAPER_OLD, 0.2), rng, size=0.0055, wd=0.0008, lift=0.0005)
    b.path([(0.03, -h / 2 + 0.02, t / 2 + 0.002), (0.031, -h / 2 - 0.012, t / 2), (0.034, -h / 2 - 0.03, 0.002),
            (0.03, -h / 2 - 0.046, 0.0008)], 0.003, 4, col=RED_INK, profile=(0.007, 0.0008))
    # tied shut with net twine, knotted on top
    tw = srgb("#b9a57c")
    for x in (0.045,):
        b.path([(x, -h / 2 - 0.001, 0.0), (x, -h / 2 - 0.001, t + 0.001), (x, h / 2 + 0.001, t + 0.001), (x, h / 2 + 0.001, 0.0)],
               0.0011, 4, col=tw)
    b.path([(-w / 2 - 0.004, -0.07, 0.0), (-w / 2 - 0.004, -0.07, t + 0.001), (w / 2 + 0.005, -0.07, t + 0.001),
            (w / 2 + 0.005, -0.07, 0.0)], 0.0011, 4, col=tw)
    b.box((0.006, 0.006, 0.004), (0.045, -0.07, t + 0.003), col=tw, chamfer=0.0015)
    b.path([(0.045, -0.07, t + 0.004), (0.06, -0.058, t + 0.002), (0.066, -0.05, t + 0.0012)], 0.001, 3, col=tw)
    b.path([(0.045, -0.07, t + 0.004), (0.034, -0.086, t + 0.002), (0.03, -0.094, t + 0.0012)], 0.001, 3, col=tw)


def ticket(b, rng):
    """Two ferry tickets from Dauda's book, pinned together: tonight's, and under the pin the one
    H. Sani paid with.  Same booth, same stamp, the dates one day apart (night06.ink, ledger/n06.ink).

    `date_decal` is hers (the night after); `date_decal_tonight` is the one Tari tore that night.
    """
    w, h = 0.09, 0.048
    card = srgb("#d9b98a")
    ink = srgb("#5a2a22")
    L = 0.0008

    def edge(x, y, i, j, nx, ny):
        if i == 0:
            x += 0.0012 * (j % 2)             # the perforation, torn
        return x, y

    def one(dx, dy, dz, deg, tint, serial, name, note):
        with b.at(T(dx, dy, dz), R("Z", deg)):
            pp = Paper(b, w, h)
            pp.sheet(lambda q: mix(tint, srgb("#b9945a"), 0.5 * max(0, vnoise(q, 50, 2))), back=scale(tint, 0.85),
                     nx=1, ny=12, thick=0.0005, edge=edge)
            pp.stroke([(-0.038, -0.02), (0.041, -0.02), (0.041, 0.02), (-0.038, 0.02), (-0.038, -0.02)], 0.0008, ink, L)
            pp.text("M.V. PATIENCE", 0.002, 0.0095, 0.0058, ink, L, bold=0.02, align="c")
            pp.text("ONE CROSSING", 0.002, 0.0015, 0.0036, ink, L, bold=0.01, align="c")
            pp.line((-0.03, -0.0015), (0.034, -0.0015), 0.0005, ink, L)
            # number, printed crooked in another ink
            pp.text(serial, -0.026, -0.0142, 0.0042, RED_INK, L, bold=0.01, rot=1.5, res=2)
            # the punch: a hole (dark, both sides) with a raised lip
            pp.ngon(0.033, 0.013, 0.0024, 0.0024, 8, scale(tint, 0.18), L + 0.0002)
            pp.ring(0.033, 0.013, 0.0027, 0.0005, 8, scale(tint, 0.7), L + 0.0003)
            # thumb crease across a corner
            pp.line((-0.04, -0.008), (-0.024, -0.024), 0.0007, scale(tint, 0.75), L)
        ca, sa = math.cos(math.radians(deg)), math.sin(math.radians(deg))
        z = dz + L + 0.0001
        DECALS.append((name, [(dx + x * ca - y * sa, dy + x * sa + y * ca, z)
                              for x, y in ((0.004, -0.016), (0.036, -0.016), (0.036, -0.0065), (0.004, -0.0065))],
                       tint, note))
    # tonight's lies underneath, lower: its number and date show below the other
    one(0.003, -0.0135, 0.0, 3.0, scale(card, 0.94), "0412", "date_decal_tonight",
        "rubber-stamped date of the night itself; draw violet ink")
    one(-0.003, 0.0135, 0.0016, -4.0, card, "0431", "date_decal",
        "rubber-stamped date, the night after; draw violet ink")
    # the pin: through both, top left, lying across the card
    b.tube((-0.0408, -0.0042, 0.0031), (-0.0402, 0.0062, 0.0031), 0.00035, 0.00035, 5, col=STEEL, mat="metal")
    with b.at(T(-0.0409, -0.0052, 0.0033)):
        b.torus(0.0011, 0.0007, 8, 5, col=STEEL, mat="metal")


def report(b, rng):
    """Halima's inspection report: typed, stapled, stamped, signed."""
    w, h = 0.21, 0.297
    for k, (rot, dx) in enumerate(((1.6, 0.003), (-0.8, 0.0015))):
        with b.at(T(dx, -0.002, k * 0.0005), R("Z", rot)):
            b.box((w, h, 0.0004), (0, 0, 0.0002), col=scale(PAPER, 0.85 + 0.07 * k))

    def zf(x, y):
        return 0.0012 + 0.014 * smoothstep(0.1, 0.19, x - y * 0.75 - 0.02) ** 2        # bottom-right corner lifting
    pp = Paper(b, w, h, zf, seg=0.03)
    white = srgb("#ebe8dc")
    pp.sheet(lambda q: mix(white, srgb("#cfcab4"), 0.4 * max(0, vnoise(q, 16, 4))), back=scale(white, 0.8), nx=7, ny=10)
    L = 0.0005
    navy = srgb("#1f3a5a")
    pp.rect(-0.085, 0.118, 0.085, 0.132, navy, L)
    pp.text("LAGOON SAFETY BOARD", 0.0, 0.1215, 0.0062, white, L + 0.0003, bold=0.015, align="c")
    pp.text("INSPECTION  REPORT", -0.085, 0.1, 0.0075, INK, L, bold=0.02)
    pp.line((-0.085, 0.095), (0.085, 0.095), 0.0008, INK, L)
    # typed body: even grey lines, with paragraph breaks; one paragraph marked in the margin
    y = 0.082
    k = 0
    while y > -0.055:
        if k % 6 == 5:
            y -= 0.0075
        else:
            x1 = 0.085 - (rng.uniform(0.02, 0.07) if k % 6 == 4 else rng.uniform(0, 0.004))
            pp.line((-0.085, y), (x1, y), 0.0018, mix(INK, white, 0.42), L)
            y -= 0.0062
        k += 1
    pp.line((-0.092, 0.012), (-0.092, -0.02), 0.0012, RED_INK, L)
    pp.stroke([(-0.098, -0.004), (-0.094, -0.008), (-0.099, -0.012)], 0.001, RED_INK, L)
    # findings table
    for i in range(4):
        yy = -0.062 - i * 0.011
        pp.line((-0.085, yy), (0.03, yy), 0.0005, INK, L)
        if i < 3:
            pp.rect(0.012, yy - 0.0085, 0.019, yy - 0.0025, [mix(RED_INK, white, 0.15), INK, INK][i], L)
    for x in (-0.085, 0.004, 0.03):
        pp.line((x, -0.062), (x, -0.095), 0.0005, INK, L)
    # the stamp: round, violet, not quite square on the page, and a signature through it
    violet = srgb("#5a3f8a")
    pp.ring(0.055, -0.098, 0.021, 0.0014, 18, violet, L + 0.0001)
    pp.ring(0.055, -0.098, 0.015, 0.0006, 14, violet, L + 0.0001)
    pp.text("PASSED", 0.055, -0.1005, 0.0058, violet, L + 0.0001, bold=0.02, align="c", rot=-12)
    pp.stroke([(0.02, -0.112), (0.03, -0.1), (0.034, -0.113), (0.044, -0.102), (0.05, -0.114), (0.062, -0.108), (0.085, -0.112)],
              0.0011, INK_BLUE, L + 0.0002)
    # staple, top left, and the rust it has left
    b.box((0.012, 0.0012, 0.0008), (-0.09, 0.136, zf(-0.09, 0.136) + 0.0009), col=STEEL, mat="metal")
    pp.ngon(-0.09, 0.134, 0.004, 0.0025, 6, mix(white, srgb("#a2652c"), 0.3), L - 0.0002)


def sunny_note(b, rng):
    """Torn from a spiral pad, folded in four and unfolded: the times the water takes a new mark."""
    w, h = 0.1, 0.148

    def zf(x, y):
        return 0.0008 + 0.0035 * (1 - abs(math.cos(x * math.pi / w * 1.0)) ** 0.6) * 0 + 0.004 * abs(math.sin(x * math.pi / w)) ** 3 \
            + 0.003 * abs(math.sin(y * math.pi / h)) ** 3

    def edge(x, y, i, j, nx, ny):
        if j == ny:                         # ripped out of the coil: a ragged top
            y -= 0.003 * (i % 2) + 0.002 * vnoise(Vector((x, 0, 0)), 80, 3)
        return x, y
    pp = Paper(b, w, h, zf, seg=0.014)
    paper = srgb("#e9e4c8")
    pp.sheet(paper, back=scale(paper, 0.82), nx=8, ny=10, edge=edge)
    L = 0.0005
    rule = mix(srgb("#7fa0c0"), paper, 0.3)
    for k in range(11):
        y = 0.052 - k * 0.011
        pp.line((-w / 2 + 0.002, y), (w / 2 - 0.002, y), 0.0004, rule, L)
    pp.line((-0.034, h / 2 - 0.008), (-0.034, -h / 2 + 0.002), 0.0004, mix(RED_INK, paper, 0.4), L)
    # a column of nights and times, each time a little later, the last one underlined twice
    ink = srgb("#a2452c")       # his red felt pen
    for k in range(8):
        y = 0.054 - k * 0.011
        pp.scribble(-0.046, -0.037, y, ink, rng, size=0.0042, wd=0.0009, lift=L)
        pp.scribble(-0.03, -0.004 + k * 0.001, y, ink, rng, size=0.0046, wd=0.0009, lift=L)
        # a little tide mark climbing a post, drawn for each night
        x = 0.02 + k * 0.0028
        pp.line((x, y - 0.001), (x, y + 0.0015 + k * 0.0009), 0.0011, ink, L)
    pp.line((0.016, 0.052), (0.045, 0.052 - 7 * 0.011 + 0.01), 0.0007, ink, L)
    y = 0.054 - 7 * 0.011
    pp.line((-0.031, y - 0.0015), (0.004, y - 0.0015), 0.0009, ink, L)
    pp.line((-0.031, y - 0.0032), (0.004, y - 0.0032), 0.0009, ink, L)
    pp.scribble(-0.03, 0.036, -0.047, ink, rng, size=0.006, wd=0.0011, lift=L)
    pp.text("?", 0.036, -0.052, 0.011, ink, L, bold=0.03)
    # fold lines
    pp.line((0.0, h / 2 - 0.006), (0.0, -h / 2), 0.0005, scale(paper, 0.78), L - 0.0001)
    pp.line((-w / 2, 0.0), (w / 2, 0.0), 0.0005, scale(paper, 0.78), L - 0.0001)
    # the coil holes along the torn edge
    for i in range(9):
        x = -0.04 + i * 0.01
        pp.ngon(x, h / 2 - 0.0085, 0.0015, 0.0015, 5, scale(paper, 0.25), L)


def transmitter(b, rng):
    """Radio Kelewe's old transmitter: a heavy steel chassis, valves under a cage, dust."""
    w, d, h = 0.3, 0.2, 0.15            # the largest item: 30 cm wide
    grey = srgb("#5a6a66")

    def body(q):
        c = mix(grey, srgb("#3f4a48"), 0.5 * max(0, vnoise(q, 14, 2)))
        c = mix(c, srgb("#8a5333"), 0.5 * max(0, vnoise(q, 22, 9) - 0.25) * 2)         # rust at the seams
        return mix(c, srgb("#a89f8a"), 0.35 * smoothstep(h * 0.8, h, q.z))               # dust lying on top
    b.box((w, d, h * 0.62), (0, 0, h * 0.31), col=body, chamfer=0.006)
    # front panel (faces -Y): meter, big tuning dial, two knobs, toggle, lamp
    yf = -d / 2
    b.box((w - 0.016, 0.004, h * 0.62 - 0.016), (0, yf - 0.001, h * 0.31), col=srgb("#2a3230"), chamfer=0.001)
    with b.at(T(-0.09, yf - 0.003, h * 0.38), R("X", 90)):
        b.box((0.07, 0.045, 0.004), col=srgb("#d9cfae"), chamfer=0.001)
        for k in range(7):
            a = math.radians(40 + k * 100 / 6)
            b.box((0.0012, 0.006, 0.001), (0.022 * math.cos(a), -0.012 + 0.022 * math.sin(a) - 0.004, 0.0026), col=INK)
        with b.at(T(0, -0.016, 0.003), R("Z", 28)):
            b.box((0.0012, 0.026, 0.0008), (0, 0.013, 0), col=RED_INK)          # the needle, resting at nothing
    with b.at(T(0.02, yf - 0.003, h * 0.34), R("X", 90)):
        b.lathe([(0.0, 0.016), (0.03, 0.016), (0.036, 0.004), (0.036, 0.0)], 14, col=srgb("#15171a"))
        for k in range(12):
            a = 2 * math.pi * k / 12
            b.box((0.0016, 0.007, 0.001), (0.043 * math.cos(a), 0.043 * math.sin(a), 0.0006), col=srgb("#d9cfae"))
        b.box((0.003, 0.02, 0.002), (0, 0.02, 0.017), col=srgb("#d9cfae"))
    for i, x in enumerate((0.09, 0.125)):
        with b.at(T(x, yf - 0.003, h * 0.2), R("X", 90)):
            b.lathe([(0.0, 0.014), (0.011, 0.014), (0.013, 0.0)], 8, col=srgb("#15171a"))
            b.box((0.002, 0.009, 0.002), (0, 0.006, 0.0145), col=BRASS)
    with b.at(T(0.09, yf - 0.003, h * 0.47)):
        b.box((0.016, 0.004, 0.02), col=STEEL, mat="metal")
        b.tube((0, -0.002, 0), (0, -0.016, 0.008), 0.003, 0.0025, 6, col=STEEL, mat="metal")
    with b.at(T(0.125, yf - 0.004, h * 0.47), R("X", 90)):
        b.lathe([(0.0, 0.006), (0.006, 0.004), (0.007, 0.0)], 7, col=srgb("#7a2a22"))       # the lamp, dead
    # valve deck on top, under a wire cage
    z0 = h * 0.62
    for i, (x, y, r, hh) in enumerate(((-0.09, 0.02, 0.018, 0.07), (-0.04, 0.03, 0.014, 0.055), (0.005, 0.02, 0.014, 0.055),
                                       (-0.065, -0.04, 0.011, 0.04))):
        with b.at(T(x, y, z0)):
            b.lathe([(r * 1.05, 0), (r * 1.05, 0.008), (r, 0.01), (r, hh * 0.8), (r * 0.55, hh), (0, hh + 0.004)], 8,
                    col=lambda q: mix(srgb("#3a4648"), srgb("#8a8f8a"), smoothstep(z0 + 0.02, z0 + 0.08, q.z) * 0.6))
    with b.at(T(0.09, 0.0, z0)):        # transformer block + can capacitor
        b.box((0.075, 0.09, 0.06), (0, 0, 0.03), col=srgb("#1f2224"), chamfer=0.004)
        for sy in (-1, 1):
            b.box((0.085, 0.012, 0.045), (0, sy * 0.05, 0.026), col=BRASS_DARK, chamfer=0.003, mat="metal")
    b.tube((0.03, -0.055, z0), (0.03, -0.055, z0 + 0.05), 0.014, 0.014, 8, col=STEEL, mat="metal")
    # the cage: corner posts, top frame, cross wires
    cz = z0 + 0.09
    cx, cy = w / 2 - 0.01, d / 2 - 0.01
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.tube((sx * cx, sy * cy, z0), (sx * cx, sy * cy, cz), 0.003, 0.003, 4, col=scale(STEEL, 0.6), mat="metal")
    b.path([(-cx, -cy, cz), (cx, -cy, cz), (cx, cy, cz), (-cx, cy, cz)], 0.003, 4, col=scale(STEEL, 0.6), mat="metal",
           closed=True)
    for k in range(5):
        x = -cx + 2 * cx * (k + 1) / 6
        b.tube((x, -cy, cz), (x, cy, cz), 0.0016, 0.0016, 3, col=scale(STEEL, 0.5), mat="metal", caps=False)
    for sy in (-1, 1):
        b.tube((-cx, sy * cy, z0 + 0.045), (cx, sy * cy, z0 + 0.045), 0.0016, 0.0016, 3, col=scale(STEEL, 0.5), mat="metal",
               caps=False)
    # carrying handles, aerial terminal with a frayed lead, mains flex wound round a foot
    for sx in (-1, 1):
        b.path([(sx * w / 2, -0.04, h * 0.42), (sx * (w / 2 + 0.022), -0.04, h * 0.42), (sx * (w / 2 + 0.022), 0.04, h * 0.42),
                (sx * w / 2, 0.04, h * 0.42)], 0.0045, 5, col=STEEL, mat="metal")
    with b.at(T(-0.125, d / 2 - 0.03, z0)):
        b.lathe([(0.012, 0), (0.012, 0.012), (0.006, 0.016), (0.006, 0.03), (0, 0.032)], 7, col=srgb("#c9c2a8"))
    b.path([(-0.125, d / 2 - 0.03, z0 + 0.026), (-0.14, d / 2 + 0.01, z0 + 0.02), (-0.16, d / 2 + 0.03, 0.03),
            (-0.13, d / 2 + 0.05, 0.004), (-0.07, d / 2 + 0.045, 0.004)], 0.0025, 4, col=srgb("#7a2a22"))
    b.path([(0.12, d / 2, 0.03), (0.13, d / 2 + 0.03, 0.005), (0.08, d / 2 + 0.05, 0.004), (0.02, d / 2 + 0.035, 0.004),
            (0.03, d / 2 + 0.015, 0.004), (0.07, d / 2 + 0.02, 0.006)], 0.003, 4, col=srgb("#15171a"))
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.box((0.02, 0.02, 0.006), (sx * (w / 2 - 0.02), sy * (d / 2 - 0.02), -0.002 + 0.003), col=srgb("#15171a"))
    # maker's plate, rubbed blank, and a paper tag tied to a handle
    b.box((0.05, 0.002, 0.016), (-0.09, yf - 0.003, h * 0.14), col=BRASS, mat="metal")
    with b.at(T(w / 2 + 0.03, -0.05, 0.0015), R("Z", -20)):
        tg = Paper(b, 0.05, 0.026)
        tg.sheet(PAPER_OLD, thick=0.0004)
        tg.scribble(-0.02, 0.02, 0.002, INK_BLUE, rng, size=0.004, wd=0.0007, lift=0.0007)
        tg.scribble(-0.02, 0.01, -0.006, INK_BLUE, rng, size=0.004, wd=0.0007, lift=0.0007)
    b.path([(w / 2 + 0.022, -0.03, h * 0.42), (w / 2 + 0.03, -0.035, 0.03), (w / 2 + 0.012, -0.042, 0.002)], 0.0008, 3,
           col=srgb("#c9bca0"))


def watch(b, rng):
    """Mr Wariso's watch: gold, heavy, a good one.  Lying on its side strap, face up."""
    gold = srgb("#c9a04a")
    gc = lambda q: mix(gold, scale(gold, 0.6), 0.4 * max(0, vnoise(q, 200, 1)))     # noqa: E731
    r = 0.0195
    # case
    b.lathe([(0, 0.0), (r * 0.86, 0.0), (r, 0.0025), (r, 0.0085), (r * 0.93, 0.0105), (r * 0.86, 0.0105)], 20, col=gc,
            mat="metal")
    # dial: cream, with a darker chapter ring, applied gold batons, date window
    zd = 0.0092
    b.lathe([(0, zd), (r * 0.86, zd)], 20, col=lambda q: mix(srgb("#efe6cf"), srgb("#d6c9a6"), smoothstep(0.011, 0.017, math.hypot(q.x, q.y))),
            smooth=False, flip=True)
    for k in range(12):
        a = math.radians(90 - k * 30)
        ln = 0.0034 if k % 3 == 0 else 0.0022
        with b.at(T((r * 0.74 - ln / 2) * math.cos(a), (r * 0.74 - ln / 2) * math.sin(a), zd + 0.0003), R("Z", math.degrees(a))):
            b.box((ln, 0.0011 if k % 3 == 0 else 0.0007, 0.0005), col=scale(gold, 0.8), mat="metal")
    b.box((0.0032, 0.0026, 0.0003), (r * 0.5, 0, zd + 0.0002), col=srgb("#f6f3ea"))
    b.box((0.0016, 0.0016, 0.0003), (r * 0.5, 0, zd + 0.0004), col=INK)
    b.box((0.006, 0.0008, 0.0003), (0, r * 0.36, zd + 0.0002), col=mix(INK, srgb("#efe6cf"), 0.3))            # maker's line
    # hands: ten past ten would be an advert; these are at the hour of the last crossing, 11:40
    for ang, ln, wd in ((90 - (11 + 40 / 60) * 30, 0.0085, 0.0013), (90 - 40 * 6, 0.0135, 0.0009)):
        with b.at(T(0, 0, zd + 0.0007), R("Z", ang)):
            b.box((ln, wd, 0.0004), (ln / 2 - 0.0015, 0, 0), col=srgb("#2a2420"), taper=(1, 1))
    with b.at(T(0, 0, zd + 0.0012), R("Z", 90 - 17 * 6)):
        b.box((0.016, 0.0003, 0.0003), (0.0055, 0, 0), col=RED_INK)
    b.lathe([(0, zd + 0.0017), (0.0011, zd + 0.0015), (0.0011, zd + 0.0003)], 6, col=gold, mat="metal", flip=True)
    # bezel ring (fluted), crown, lugs
    with b.at(T(0, 0, 0.0105)):
        b.torus(r * 0.93, 0.0013, 20, 4, col=gc, mat="metal")
    with b.at(T(r, 0, 0.0052), R("Y", 90)):
        b.lathe([(0, 0), (0.0028, 0), (0.0032, 0.0012), (0.0032, 0.0036), (0, 0.004)], 8, col=gc, mat="metal")
    for sy in (-1, 1):
        for sx in (-1, 1):
            b.box((0.0042, 0.009, 0.0055), (sx * 0.0125, sy * (r + 0.0015), 0.004), col=gc, chamfer=0.0012, mat="metal")
    # bracelet: three-row links, curving down to the table each side; one side longer, clasp open
    def strap(sy, n, clasp):
        y, z, ang = sy * (r + 0.003), 0.0045, 0.0
        for i in range(n):
            ang = min(ang + (22 if i < 2 else 0), 38) if z > 0.0026 else 0.0
            ln = 0.0085
            dy = sy * ln * math.cos(math.radians(ang))
            dz = -ln * math.sin(math.radians(ang))
            if z + dz < 0.0018:
                dz = 0.0018 - z
            with b.at(T(0, y + dy / 2, z + dz / 2), R("X", -sy * math.degrees(math.atan2(-dz, abs(dy))))):
                tap = 1.0 - 0.012 * i
                b.box((0.018 * tap, ln * 0.92, 0.003), col=gc, mat="metal")
                for sx in (-1, 1):
                    b.box((0.0006, ln * 0.94, 0.0032), (sx * 0.0036 * tap, 0, 0.0001), col=scale(gold, 0.45), mat="metal")
            y, z = y + dy, z + dz
        if clasp:
            with b.at(T(0, y + sy * 0.011, 0.0022), R("Z", 9)):
                b.box((0.017, 0.022, 0.0016), col=scale(gold, 0.9), chamfer=0.0005, mat="metal")
                b.box((0.012, 0.004, 0.0012), (0, sy * 0.009, 0.0012), col=scale(gold, 0.7), mat="metal")
    strap(1, 7, False)
    strap(-1, 6, True)
    # a scratch across the crystal: a pale hairline, and a nick out of the bezel
    b.add([(-0.011, -0.004, 0.0111), (0.006, 0.009, 0.0111), (0.0063, 0.0087, 0.0111), (-0.0107, -0.0043, 0.0111)],
          [[0, 1, 2, 3]], srgb("#f6f3ea"), orient=(0, 0, -1))


def recording(b, rng):
    """One tape.  A cassette, labelled in a hurry."""
    w, h, t = 0.1, 0.064, 0.009
    shell = srgb("#2a2d30")
    sc_ = lambda q: mix(shell, srgb("#4a4d50"), 0.4 * max(0, vnoise(q, 90, 2)))        # noqa: E731
    b.box((w, h, t), (0, 0, t / 2), col=sc_, chamfer=0.0012)
    # the thicker head end (toward -Y), with its guide holes
    b.loft([[(-0.036, -h / 2, 0.0), (0.036, -h / 2, 0.0), (0.03, -h / 2 + 0.014, 0.0), (-0.03, -h / 2 + 0.014, 0.0)][::1],
            [(-0.036, -h / 2, t + 0.0012), (0.036, -h / 2, t + 0.0012), (0.03, -h / 2 + 0.014, t + 0.0012),
             (-0.03, -h / 2 + 0.014, t + 0.0012)]], sc_, smooth=False)
    z = t + 0.0003
    pp = Paper(b, w, h)
    with b.at(T(0, 0, z)):
        # paper label over the top two thirds
        lab = srgb("#e6dcc0")
        pp.rect(-0.045, -0.006, 0.045, 0.028, lambda q: mix(lab, srgb("#c9b98a"), 0.4 * max(0, vnoise(q, 40, 3))), 0.0)
        pp.rect(-0.045, 0.02, 0.045, 0.028, srgb("#a2452c"), 0.0002)
        pp.text("A", -0.041, 0.0215, 0.0048, lab, 0.0004, bold=0.03)
        for y in (0.0145, 0.0085):
            pp.line((-0.04, y), (0.04, y), 0.0004, mix(INK, lab, 0.5), 0.0002)
        pp.scribble(-0.038, 0.03, 0.0153, INK_BLUE, rng, size=0.0042, wd=0.0008, lift=0.0004)
        pp.scribble(-0.038, 0.004, 0.0093, INK_BLUE, rng, size=0.0042, wd=0.0008, lift=0.0004)
        # the window: tape packs of different sizes (it stopped part-way), hubs with teeth
        pp.rect(-0.03, -0.0105, 0.03, 0.0045, srgb("#15171a"), 0.0003)
        for sx, pack in ((-1, 0.0125), (1, 0.0068)):
            cx = sx * 0.021
            pp.ngon(cx, -0.003, min(pack, 0.0085), min(pack, 0.0072), 12, srgb("#3d2f26"), 0.0005)
            pp.ngon(cx, -0.003, 0.0052, 0.0052, 10, srgb("#d9d6cc"), 0.0007)
            pp.ngon(cx, -0.003, 0.0034, 0.0034, 6, srgb("#15171a"), 0.0009, rot=0.4 * sx)
            for k in range(6):
                a = 2 * math.pi * k / 6 + 0.4 * sx
                pp.line((cx + 0.0034 * math.cos(a), -0.003 + 0.0034 * math.sin(a)),
                        (cx + 0.0022 * math.cos(a), -0.003 + 0.0022 * math.sin(a)), 0.0009, srgb("#d9d6cc"), 0.0011)
        # screws
        for sx in (-1, 1):
            for sy in (-1, 1):
                pp.ngon(sx * 0.0455, sy * 0.0275, 0.0015, 0.0015, 6, STEEL, 0.0002, )
        # head-end holes
        for x, r in ((-0.024, 0.002), (-0.013, 0.0028), (0.013, 0.0028), (0.024, 0.002)):
            pp.ngon(x, -0.0255, r, r, 6, srgb("#0a0b0c"), 0.0011)
    # a loop of tape pulled out at the head end, and the record tabs: one snapped out, so it cannot be wiped
    tape = srgb("#3d2a20")
    pts = [(-0.01, -h / 2, 0.004), (-0.02, -h / 2 - 0.012, 0.003), (-0.006, -h / 2 - 0.024, 0.002), (0.012, -h / 2 - 0.017, 0.003),
           (0.004, -h / 2 - 0.006, 0.004), (0.01, -h / 2, 0.004)]
    b.path(pts, 0.002, 4, col=tape, profile=(0.0038, 0.0003), up=(0, 0, 1))
    b.box((0.006, 0.002, 0.004), (-0.04, h / 2 - 0.0005, t / 2), col=srgb("#0a0b0c"))
    b.box((0.006, 0.0015, 0.004), (0.04, h / 2 + 0.0002, t / 2), col=scale(shell, 1.3))


def cap(b, rng):
    """Captain Preye's cap: navy, the peak cracked, the badge worn to brass, a tide line of salt."""
    navy = srgb("#27364a")

    def cloth(q):
        c = mix(navy, srgb("#3f5068"), 0.5 * max(0, vnoise(q, 40, 3)))
        c = mix(c, srgb("#9aa6a8"), 0.5 * smoothstep(0.012, 0.0, abs(q.z - 0.062 - 0.006 * vnoise(q, 30, 5))))   # salt line
        return mix(c, srgb("#1a2230"), 0.4 * smoothstep(0.05, 0.02, q.z))
    rx, ry = 0.088, 0.1
    # band, then the crown flaring out and over, soft: dented on one side
    def rr(kx, ky, z, cy=0.0, dent=0.0):
        pts = ring(rx * kx, ry * ky, z, 16, 2.2, 0, cy)
        return [(x, y, zz - dent * smoothstep(0.02, 0.09, x) * smoothstep(-0.02, 0.06, -y)) for (x, y, zz) in pts]
    b.loft([rr(1.0, 1.0, 0.0), rr(1.0, 1.0, 0.038)], srgb("#141a22"), caps=(False, False))
    b.loft([rr(1.0, 1.0, 0.038), rr(1.2, 1.17, 0.07, 0.004, 0.006), rr(1.27, 1.22, 0.086, 0.008, 0.012),
            rr(1.05, 1.02, 0.098, 0.01, 0.02), rr(0.5, 0.5, 0.101, 0.01, 0.02)], cloth, caps=(False, True))
    # inside: sweatband and lining, so it can be turned over
    b.loft([rr(0.97, 0.97, 0.0), rr(0.97, 0.97, 0.034), rr(0.9, 0.9, 0.06), rr(0.4, 0.4, 0.07)],
           lambda q: mix(srgb("#8a6a45"), srgb("#3a2a20"), smoothstep(0.0, 0.03, q.z)) if q.z < 0.036 else srgb("#b9a57c"),
           caps=(False, True), flip=True)
    b.loft([rr(1.0, 1.0, 0.0), rr(0.97, 0.97, 0.0)][::-1], srgb("#141a22"), caps=(False, False), flip=True)
    # piping, chin strap with two buttons
    with b.at(T(0, 0.0, 0.038)):
        b.path([(x, y, 0) for (x, y, z) in ring(rx * 1.005, ry * 1.005, 0, 16, 2.2)], 0.0022, 4, col=srgb("#b58d42"), closed=True)
    strap = [(x, y, 0.014) for (x, y, z) in ring(rx * 1.01, ry * 1.01, 0, 16, 2.2)]
    front = [p for p in strap if p[1] < -0.01]
    front.sort(key=lambda p: p[0])
    b.path(front, 0.003, 4, col=srgb("#0f1217"), profile=(0.002, 0.011), up=(0, 0, 1))
    for p in (front[0], front[-1]):
        with b.at(T(p[0] * 1.02, p[1], p[2]), R("Y", 90 if p[0] > 0 else -90)):
            b.lathe([(0, 0.003), (0.006, 0.0015), (0.0065, 0)], 7, col=BRASS, mat="metal", flip=True)
    # peak: stiff, tilted down, cracked across
    def peak(q):
        c = mix(srgb("#0f1217"), srgb("#2a2d30"), 0.5 * max(0, vnoise(q, 60, 2)))
        return mix(c, srgb("#6a6f70"), 0.8 * smoothstep(0.0025, 0.0, abs(q.x * 0.55 + q.y + 0.128)))
    rows = []
    for j in range(4):
        f = j / 3
        row = []
        for i in range(11):
            a = math.radians(-90 - 78 + 156 * i / 10)
            ex = 1.0 + 0.5 * f * (1 - abs(i - 5) / 5) ** 0.7
            x, y = rx * 1.0 * math.cos(a) * (1 + 0.1 * f), ry * math.sin(a) * ex
            row.append((x, y, 0.012 - 0.03 * f * (1 - abs(i - 5) / 5) ** 0.5))
        rows.append(row)
    b.grid(rows, peak, smooth=True, flip=False, two_sided=srgb("#3a4a3a"))
    # the badge: an anchor in a rope oval, worn
    with b.at(T(0, -ry * 1.02, 0.05), R("X", 80)):
        bd = Paper(b, 0.04, 0.04)
        bd.ngon(0, 0, 0.017, 0.021, 12, srgb("#141a22"), 0.0002)
        bd.ring(0, 0, 0.0165, 0.002, 12, BRASS, 0.0006, ry=0.0205)
        bd.line((0, -0.012), (0, 0.011), 0.0024, BRASS, 0.0006)
        bd.line((-0.006, 0.0065), (0.006, 0.0065), 0.002, BRASS, 0.0006)
        bd.ring(0, 0.0135, 0.0028, 0.0014, 6, BRASS, 0.0006)
        bd.ring(0, -0.004, 0.009, 0.0022, 8, BRASS, 0.0006, 200, 340)


def wristband(b, rng):
    """A clinic's paper band, cut down to fit a wrist like a twig.  Lying in its loop."""
    wd = 0.019
    paper = srgb("#e9e6da")
    # the loop: an oval, overlapping where the sticky tab closes it, a tail cut off at an angle
    n = 22
    rx, ry = 0.0215, 0.0165
    outer, inner = [], []
    for i in range(n + 1):
        a = math.radians(110 + 372 * i / n)
        k = 1.0 + 0.045 * i / n                # spirals out so the end overlaps the start
        outer.append((rx * k * math.cos(a), ry * k * math.sin(a)))

    def colf(q):
        c = mix(paper, srgb("#c9c6b4"), 0.4 * max(0, vnoise(q, 120, 2)))
        return c
    rows = [[(x, y, 0.0), (x, y, wd * 0.33), (x, y, wd * 0.66), (x, y, wd)] for (x, y) in outer]
    b.grid(rows, colf, smooth=True, flip=False, two_sided=scale(paper, 0.8))
    # the cut end: a short tail standing off, snipped on the slant
    x, y = outer[-1]
    b.add([(x, y, 0.0), (x - 0.007, y + 0.0085, 0.0), (x - 0.0055, y + 0.0065, wd), (x, y, wd)], [[0, 1, 2, 3]], paper,
          orient=(0, 0, wd / 2))
    b.add([(x, y, 0.0), (x - 0.007, y + 0.0085, 0.0), (x - 0.0055, y + 0.0065, wd), (x, y, wd)], [[3, 2, 1, 0]],
          scale(paper, 0.8), orient=(x * 3, y * 3, wd / 2))
    # the writing is on the outside, facing -Y (the long front of the oval): stamp, name, date
    def on_band(u, v, out=0.0004):
        """u in metres along the front (0 = centre), v = height."""
        a = -math.pi / 2 + u / ((rx + ry) / 2) * 0.86
        deg = math.degrees(a) % 360.0
        deg += 360.0 if deg < 122.0 else 0.0
        i = (deg - 110.0) / 372 * n
        k = 1.0 + 0.045 * i / n
        return Vector(((rx * k + out) * math.cos(a), (ry * k + out) * math.sin(a), v))

    def mark(u0, u1, v0, v1, col, out=0.0005, seg=3):
        rows_ = [[on_band(lerp(u0, u1, i / seg), v, out) for v in (v0, v1)] for i in range(seg + 1)]
        b.grid(rows_, col, smooth=True, flip=False, two_sided=col)
    mark(-0.03, 0.03, wd * 0.8, wd * 0.93, srgb("#6a9ac0"), out=0.0003, seg=10)      # the clinic's blue stripe
    violet = srgb("#5a3f8a")
    # clinic stamp: a ring of blocks with a cross
    for k in range(8):
        a = 2 * math.pi * k / 8
        mark(-0.014 + 0.0034 * math.cos(a) - 0.0007, -0.014 + 0.0034 * math.cos(a) + 0.0007,
             0.0085 + 0.0034 * math.sin(a) - 0.0007, 0.0085 + 0.0034 * math.sin(a) + 0.0007, violet, seg=1)
    mark(-0.0146, -0.0134, 0.0065, 0.0105, violet, seg=1)
    mark(-0.016, -0.012, 0.0079, 0.0091, violet, seg=1)
    # the mother's name: a line of square handwriting
    u = -0.008
    while u < 0.016:
        ln = rng.uniform(0.0012, 0.0026)
        mark(u, u + ln, 0.0098, 0.0098 + rng.uniform(0.0016, 0.003), INK_BLUE, seg=1)
        u += ln + 0.0007
    mark(-0.008, 0.016, 0.0088, 0.0092, mix(INK, paper, 0.5), seg=4)
    # the date goes on a decal the engine writes
    p0, p1 = on_band(-0.006, 0.0025, 0.0006), on_band(0.013, 0.0025, 0.0006)
    DECALS.append(("date_decal", [tuple(on_band(-0.006, 0.0025, 0.0006)), tuple(on_band(0.013, 0.0025, 0.0006)),
                                  tuple(on_band(0.013, 0.0078, 0.0006)), tuple(on_band(-0.006, 0.0078, 0.0006))],
                   paper, "the date in Ese's square hand; flat plane across the front of the band"))
    del p0, p1
    # the adhesive tab
    mark(0.0175, 0.0225, 0.0, wd, srgb("#c9c6b4"), out=0.0008, seg=2)


ITEMS = {
    "banknote": (banknote, False), "old_page": (old_page, False), "burned_key": (burned_key, True),
    "letter": (letter, False), "coins": (coins, True), "photos": (photos, False), "gate_log": (gate_log, True),
    "old_ledger": (old_ledger, True), "ticket": (ticket, False), "report": (report, False),
    "sunny_note": (sunny_note, False), "transmitter": (transmitter, True), "watch": (watch, True),
    "recording": (recording, True), "cap": (cap, True), "wristband": (wristband, False),
}


def build_item(name, out, compress="draco"):
    fn, ao = ITEMS[name]
    sc.reset_scene()
    mats = sc.standard_materials()
    DECALS.clear()
    b = Builder()
    fn(b, random.Random(sum(map(ord, name))))
    if ao:
        xs = [abs(c) for v in b.verts for c in v[:2]] if hasattr(b, "verts") else [0.1]
        size = max(xs) if xs else 0.1
        bake_ao([b], dist=size * 0.35, strength=0.7, rays=10, tint=(0.35, 0.28, 0.25), floor_z=0.0)
    used = {m: mats[m] for m in ("paint", "metal")}
    ob = b.to_object(name, used)
    ob["note"] = (fn.__doc__ or "").strip()
    tris = b.tri_count()
    for dn, corners, base, note in DECALS:
        me = bpy.data.meshes.new(dn)
        me.from_pydata([Vector(c) for c in corners], [], [(0, 1, 2, 3)])
        uv = me.uv_layers.new(name="UVMap")
        for li, (u, v) in enumerate(((0, 0), (1, 0), (1, 1), (0, 1))):
            uv.data[li].uv = (u, v)
        m = sc.make_material("decal", roughness=0.9, base=base, vertex_color=False)
        m.use_backface_culling = False
        me.materials.append(m)
        d = bpy.data.objects.new(dn, me)
        bpy.context.scene.collection.objects.link(d)
        d.parent = ob
        d["note"] = note
        d["decal"] = True
        tris += 2
    size = sc.export_glb(out, compress=compress, texcoords=bool(DECALS))
    return {"triangles": tris, "bytes": size, "decals": [d[0] for d in DECALS]}


if __name__ == "__main__":
    a = sc.parse_args(dict(which="all", out=os.path.join(REPO, "public", "models", "items"), compress="draco"))
    names = list(ITEMS) if a.which == "all" else a.which.split(",")
    for n in names:
        st = build_item(n, os.path.join(a.out, n + ".glb"), a.compress)
        print("ITEM", n, st)
