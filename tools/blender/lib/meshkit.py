"""meshkit: a tiny procedural mesh builder for The Last Ferry's models.

Everything is plain Python lists + mathutils, so it is deterministic and does
not depend on Blender operators or UI context.  A ``Builder`` collects
vertices, faces, per-corner vertex colours, smooth flags and material names;
``Builder.to_object`` turns it into one Blender mesh object (one glTF mesh,
one primitive per material).

Conventions (Blender space, metres):  +X starboard / right, +Y forward,
+Z up.  The glTF exporter turns that into +Y up, forward = -Z.

Colours are linear RGB tuples.  Use ``srgb("#rrggbb")`` to author them.
"""
from __future__ import annotations

import math
import random
from contextlib import contextmanager

import bpy  # noqa: F401  (pip's bpy must be imported before mathutils)
from mathutils import Matrix, Vector, noise

# ----------------------------------------------------------------------------
# colour helpers
# ----------------------------------------------------------------------------


def _s2l(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def srgb(hexstr: str):
    """'#rrggbb' (sRGB) -> linear (r, g, b)."""
    h = hexstr.lstrip("#")
    return tuple(_s2l(int(h[i:i + 2], 16) / 255.0) for i in (0, 2, 4))


def mix(a, b, t: float):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def scale(c, k: float):
    return tuple(min(max(v * k, 0.0), 1.0) for v in c)


def luma(c) -> float:
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]


def desat(c, t: float):
    l = luma(c)
    return mix(c, (l, l, l), t)


def vary(rng: random.Random, c, value=0.08, hue=0.03):
    """Per-element painterly jitter: brightness and a slight channel drift."""
    k = 1.0 + rng.uniform(-value, value)
    return tuple(
        min(max(v * k * (1.0 + rng.uniform(-hue, hue)), 0.0), 1.0) for v in c
    )


def smoothstep(a: float, b: float, x: float) -> float:
    if a == b:
        return 0.0 if x < a else 1.0
    t = min(max((x - a) / (b - a), 0.0), 1.0)
    return t * t * (3 - 2 * t)


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def vnoise(p, freq=1.0, seed=0.0) -> float:
    """Smooth noise in roughly [-1, 1] at world position p."""
    return noise.noise(Vector((p[0] * freq + seed, p[1] * freq - seed * 0.7,
                               p[2] * freq + seed * 1.3)))


# ----------------------------------------------------------------------------
# transforms
# ----------------------------------------------------------------------------


def T(x=0.0, y=0.0, z=0.0) -> Matrix:
    return Matrix.Translation((x, y, z))


def R(axis: str, deg: float) -> Matrix:
    return Matrix.Rotation(math.radians(deg), 4, axis.upper())


def S(x=1.0, y=None, z=None) -> Matrix:
    y = x if y is None else y
    z = x if z is None else z
    return Matrix.Diagonal((x, y, z, 1.0))


def align_z(p0, p1) -> Matrix:
    """Matrix moving the local origin to p0 with local +Z pointing at p1."""
    p0, p1 = Vector(p0), Vector(p1)
    d = (p1 - p0)
    if d.length < 1e-9:
        return T(*p0)
    q = Vector((0, 0, 1)).rotation_difference(d.normalized())
    return Matrix.Translation(p0) @ q.to_matrix().to_4x4()


def ring(rx, ry, z=0.0, n=12, power=2.0, cx=0.0, cy=0.0, rot=0.0):
    """A superellipse ring in the XY plane at height z, counter-clockwise.
    power 2 = ellipse, 4+ = rounded box.  For `Builder.loft`."""
    out = []
    for j in range(n):
        a = 2 * math.pi * j / n + rot
        c, s_ = math.cos(a), math.sin(a)
        e = 2.0 / power
        out.append((cx + rx * abs(c) ** e * (1 if c >= 0 else -1),
                    cy + ry * abs(s_) ** e * (1 if s_ >= 0 else -1), z))
    return out


def ring_frame(center, tangent, side, rx, ry, n=12, power=2.0):
    """A superellipse ring perpendicular to `tangent`; rx along `side`.
    Counter-clockwise seen from +tangent, so rings stacked along a path can
    go straight into `Builder.loft`."""
    c = Vector(center)
    t = Vector(tangent).normalized()
    sd = Vector(side)
    sd = (sd - t * sd.dot(t)).normalized()
    up = t.cross(sd)
    out = []
    e = 2.0 / power
    for j in range(n):
        a = 2 * math.pi * j / n
        ca, sa = math.cos(a), math.sin(a)
        out.append(c + sd * (rx * abs(ca) ** e * (1 if ca >= 0 else -1))
                   + up * (ry * abs(sa) ** e * (1 if sa >= 0 else -1)))
    return out


class Stack:
    """A lofted body described as superellipse sections up the Z axis:
    spec = [(z, rx, ry, cx, cy), ...].  Besides giving the rings, it can
    answer "where is the surface?", so details (buttons, lapels, eyes,
    belts) can be laid on it.  Angles: 0 = +X, -90 = front (-Y)."""

    def __init__(self, spec, power=2.5):
        self.spec = sorted(spec)
        self.power = power

    def at(self, z):
        sp = self.spec
        if z <= sp[0][0]:
            return sp[0][1:]
        for a, c in zip(sp[:-1], sp[1:]):
            if a[0] <= z <= c[0]:
                t = (z - a[0]) / max(c[0] - a[0], 1e-9)
                return tuple(lerp(a[i], c[i], t) for i in range(1, 5))
        return sp[-1][1:]

    def rings(self, n=14, out=0.0):
        return [ring(rx + out, ry + out, z, n, self.power, cx, cy) for z, rx, ry, cx, cy in self.spec]

    def pt(self, ang, z, out=0.0):
        rx, ry, cx, cy = self.at(z)
        a = math.radians(ang)
        c, s_ = math.cos(a), math.sin(a)
        e = 2.0 / self.power
        return Vector((cx + (rx + out) * abs(c) ** e * (1 if c >= 0 else -1),
                       cy + (ry + out) * abs(s_) ** e * (1 if s_ >= 0 else -1), z))

    def front(self, x, z, out=0.0):
        rx, ry, cx, cy = self.at(z)
        k = min(abs((x - cx) / max(rx, 1e-6)), 1.0)
        q = max(0.0, 1 - k ** self.power) ** (1 / self.power)
        return Vector((x, cy - (ry + out) * q, z))

    def band(self, b, z0, z1, col, out=0.006, n=14, a0=None, a1=None, steps=1,
             mat="paint", two_sided=None, smooth=True, taper=0.0):
        """A strip of cloth/metal hugging the body between z0 and z1.
        Closed all round, or only from angle a0 to a1 (degrees)."""
        zs = [lerp(z0, z1, i / steps) for i in range(steps + 1)]
        if a0 is None:
            rings_ = []
            for i, z in enumerate(zs):
                rx, ry, cx, cy = self.at(z)
                o = out + taper * (i / steps)
                rings_.append(ring(rx + o, ry + o, z, n, self.power, cx, cy))
            b.loft(rings_, col, smooth=smooth, mat=mat, caps=(False, False))
            if two_sided is not None:
                b.loft(rings_, two_sided, smooth=smooth, mat=mat, caps=(False, False), flip=True)
            return
        rows = [[self.pt(lerp(a0, a1, j / n), z, out + taper * (i / steps)) for j in range(n + 1)]
                for i, z in enumerate(zs)]
        b.grid(rows, col, smooth=smooth, mat=mat, flip=True, two_sided=two_sided)


# ----------------------------------------------------------------------------
# builder
# ----------------------------------------------------------------------------


class Builder:
    def __init__(self, seed=0):
        self.v: list[Vector] = []
        self.f: list[tuple] = []
        self.fc: list[list] = []      # per face: list of per-corner colours
        self.fs: list[bool] = []      # smooth flag
        self.fm: list[str] = []       # material name
        self.vg: list = []            # per vertex: bone / vertex-group name
        self._group = None
        self._col_inv = None          # world -> colour-function frame
        self.rng = random.Random(seed)
        self._stack = [Matrix.Identity(4)]

    # -- transform stack ------------------------------------------------------
    @property
    def M(self) -> Matrix:
        return self._stack[-1]

    @contextmanager
    def at(self, *mats):
        m = self.M
        for x in mats:
            m = m @ x
        self._stack.append(m)
        try:
            yield self
        finally:
            self._stack.pop()

    @contextmanager
    def frame(self):
        """Colour functions called inside get positions in the CURRENT local
        frame (not world), whatever further transforms are nested."""
        prev, self._col_inv = self._col_inv, self.M.inverted()
        try:
            yield self
        finally:
            self._col_inv = prev

    @contextmanager
    def group(self, name):
        """Everything added inside belongs to vertex group / bone `name`
        (rigid skinning, weight 1)."""
        prev, self._group = self._group, name
        try:
            yield self
        finally:
            self._group = prev

    # -- core -------------------------------------------------------------
    def add(self, pts, faces, col, smooth=False, mat="paint", orient=None,
            flip=False):
        """Add raw geometry (local coords, run through the transform stack).

        col: (r,g,b) | callable(world_pos)->(r,g,b) | list (one per face,
             each a tuple or callable).
        orient: local point; faces are wound to face away from it.
        """
        M = self.M
        mirrored = M.to_3x3().determinant() < 0
        base = len(self.v)
        world = [M @ Vector(p) for p in pts]
        self.v.extend(world)
        self.vg.extend([self._group] * len(world))
        oc = (M @ Vector(orient)) if orient is not None else None
        for i, f in enumerate(faces):
            f = list(f)
            # drop repeated indices (degenerate quads from lathes etc.)
            g = []
            for a in f:
                if not g or (world[a] - world[g[-1]]).length > 1e-7:
                    g.append(a)
            if len(g) > 1 and (world[g[0]] - world[g[-1]]).length <= 1e-7:
                g.pop()
            if len(g) < 3:
                continue
            f = g
            if oc is not None:
                n = _poly_normal([world[a] for a in f])
                c = sum((world[a] for a in f), Vector()) / len(f)
                if n.dot(c - oc) < 0:
                    f.reverse()
            elif mirrored != flip:
                f.reverse()
            c_i = col[i] if isinstance(col, list) else col
            if callable(c_i):
                if self._col_inv is not None:
                    cols = [tuple(c_i(self._col_inv @ world[a])) for a in f]
                else:
                    cols = [tuple(c_i(world[a])) for a in f]
            else:
                cols = [tuple(c_i)] * len(f)
            self.f.append(tuple(base + a for a in f))
            self.fc.append(list(cols))
            self.fs.append(smooth)
            self.fm.append(mat)

    # -- primitives -------------------------------------------------------
    def box(self, size, center=(0, 0, 0), col=(1, 1, 1), chamfer=0.0,
            mat="paint", taper=(1.0, 1.0)):
        """Axis-aligned (in local space) box.  chamfer > 0 gives the chunky,
        hand-cut 1-segment bevel.  taper scales the +Z end in (x, y)."""
        hx, hy, hz = size[0] / 2, size[1] / 2, size[2] / 2
        cx, cy, cz = center
        r = min(chamfer, hx * 0.49, hy * 0.49, hz * 0.49)
        h = (hx, hy, hz)

        def tp(p):
            k = (p[2] / hz + 1) / 2 if hz else 0
            return (cx + p[0] * lerp(1, taper[0], k),
                    cy + p[1] * lerp(1, taper[1], k), cz + p[2])

        if r <= 0:
            pts, idx = [], {}
            for sx in (-1, 1):
                for sy in (-1, 1):
                    for sz in (-1, 1):
                        idx[(sx, sy, sz)] = len(pts)
                        pts.append(tp((sx * hx, sy * hy, sz * hz)))
            faces = []
            for k in range(3):
                i, j = (k + 1) % 3, (k + 2) % 3
                for s in (-1, 1):
                    q = []
                    for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                        key = [0, 0, 0]
                        key[k], key[i], key[j] = s, a, b
                        q.append(idx[tuple(key)])
                    faces.append(q)
            self.add(pts, faces, col, False, mat, orient=center)
            return
        pts, idx = [], {}
        for sx in (-1, 1):
            for sy in (-1, 1):
                for sz in (-1, 1):
                    s = (sx, sy, sz)
                    for k in range(3):
                        p = [s[a] * (h[a] - r) for a in range(3)]
                        p[k] = s[k] * h[k]
                        idx[(s, k)] = len(pts)
                        pts.append(tp(p))
        faces = []
        for k in range(3):
            i, j = (k + 1) % 3, (k + 2) % 3
            for s in (-1, 1):
                q = []
                for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                    key = [0, 0, 0]
                    key[k], key[i], key[j] = s, a, b
                    q.append(idx[(tuple(key), k)])
                faces.append(q)
        for m in range(3):                       # edge bevels
            i, j = (m + 1) % 3, (m + 2) % 3
            for a in (-1, 1):
                for b in (-1, 1):
                    lo, hi = [0, 0, 0], [0, 0, 0]
                    lo[m], lo[i], lo[j] = -1, a, b
                    hi[m], hi[i], hi[j] = 1, a, b
                    lo, hi = tuple(lo), tuple(hi)
                    faces.append([idx[(lo, i)], idx[(hi, i)],
                                  idx[(hi, j)], idx[(lo, j)]])
        for s in [k[0] for k in idx if k[1] == 0]:  # corner triangles
            faces.append([idx[(s, 0)], idx[(s, 1)], idx[(s, 2)]])
        self.add(pts, faces, col, False, mat, orient=center)

    def plank(self, p0, p1, w, t, col, chamfer=0.008, up=(0, 0, 1), mat="paint"):
        """Chamfered board from p0 to p1; w across, t along `up`."""
        p0, p1 = Vector(p0), Vector(p1)
        d = p1 - p0
        L = d.length
        y = d.normalized()
        upv = Vector(up)
        x = y.cross(upv)
        if x.length < 1e-6:
            x = y.cross(Vector((1, 0, 0)))
        x.normalize()
        z = x.cross(y)
        m = Matrix((
            (x.x, y.x, z.x, (p0.x + p1.x) / 2),
            (x.y, y.y, z.y, (p0.y + p1.y) / 2),
            (x.z, y.z, z.z, (p0.z + p1.z) / 2),
            (0, 0, 0, 1)))
        with self.at(m):
            self.box((w, L, t), col=col, chamfer=chamfer, mat=mat)

    def lathe(self, profile, segs=12, col=(1, 1, 1), smooth=True, mat="paint",
              flip=False, arc=360.0):
        """Revolve (r, z) profile about local Z.  Walk the profile with the
        solid on your left (e.g. bottom->top for an outside wall)."""
        full = abs(arc - 360.0) < 1e-6
        n = segs if full else segs + 1
        pts = []
        for r, z in profile:
            for j in range(n):
                a = math.radians(arc) * j / segs
                pts.append((r * math.cos(a), r * math.sin(a), z))
        faces = []
        for i in range(len(profile) - 1):
            for j in range(segs):
                j2 = (j + 1) % n if full else j + 1
                faces.append([i * n + j, i * n + j2, (i + 1) * n + j2,
                              (i + 1) * n + j])
        self.add(pts, faces, col, smooth, mat, flip=flip)

    def tube(self, p0, p1, r0, r1=None, segs=8, col=(1, 1, 1), caps=True,
             smooth=True, mat="paint"):
        r1 = r0 if r1 is None else r1
        L = (Vector(p1) - Vector(p0)).length
        with self.at(align_z(p0, p1)):
            self.lathe([(r0, 0), (r1, L)], segs, col, smooth, mat)
            if caps:
                self.lathe([(0, 0), (r0, 0)], segs, col, False, mat)
                self.lathe([(r1, L), (0, L)], segs, col, False, mat)

    def torus(self, R_, r, segs=14, sides=7, col=(1, 1, 1), smooth=True,
              mat="paint", arc=360.0, squash=1.0):
        """Torus in the local XY plane (axis = local Z)."""
        full = abs(arc - 360.0) < 1e-6
        n = segs if full else segs + 1
        pts = []
        for i in range(n):
            a = math.radians(arc) * i / segs
            for j in range(sides):
                b = 2 * math.pi * j / sides
                rr = R_ + r * math.cos(b)
                pts.append((rr * math.cos(a), rr * math.sin(a),
                            r * squash * math.sin(b)))
        faces = []
        for i in range(segs):
            i2 = (i + 1) % n if full else i + 1
            for j in range(sides):
                j2 = (j + 1) % sides
                faces.append([i * sides + j, i2 * sides + j,
                              i2 * sides + j2, i * sides + j2])
        self.add(pts, faces, col, smooth, mat)

    def path(self, points, r, sides=6, col=(1, 1, 1), smooth=True,
             mat="paint", closed=False, caps=True, profile=None, up=(0, 0, 1)):
        """Sweep a round (or rectangular: profile=(w, h)) section along a
        polyline.  `up` fixes the frame so rails do not twist."""
        P = [Vector(p) for p in points]
        n = len(P)
        upv = Vector(up).normalized()
        if profile:
            w, h = profile
            ring = [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2),
                    (-w / 2, h / 2)]
            smooth = False
        else:
            r0 = 1.0 if callable(r) else r      # r may be f(0..1) along the path
            ring = [(r0 * math.cos(2 * math.pi * j / sides),
                     r0 * math.sin(2 * math.pi * j / sides))
                    for j in range(sides)]
        # (side, up2) is a left-handed pair about the tangent, so mirror the
        # ring to keep it counter-clockwise seen from the far end
        ring = [(a_, -b_) for a_, b_ in ring]
        m = len(ring)
        pts = []
        prev_side = None
        for i in range(n):
            a = P[i - 1] if (i > 0 or closed) else P[i]
            b = P[(i + 1) % n] if (i < n - 1 or closed) else P[i]
            t = (b - a)
            if t.length < 1e-9:
                t = Vector((0, 1, 0))
            t.normalize()
            side = t.cross(upv)
            if side.length < 1e-4:
                side = prev_side if prev_side is not None else t.cross(Vector((1, 0, 0)))
            side.normalize()
            if prev_side is not None and side.dot(prev_side) < 0:
                side = -side
            prev_side = side
            u2 = side.cross(t).normalized()
            rr = r(i / (n - 1)) if callable(r) else 1.0
            for (a_, b_) in ring:
                k = rr if callable(r) else 1.0
                pts.append(P[i] + side * a_ * k + u2 * b_ * k)
        faces = []
        segs = n if closed else n - 1
        for i in range(segs):
            i2 = (i + 1) % n
            for j in range(m):
                j2 = (j + 1) % m
                faces.append([i * m + j, i * m + j2, i2 * m + j2, i2 * m + j])
        self.add(pts, faces, col, smooth, mat)
        if caps and not closed:
            self.add(pts, [list(range(m - 1, -1, -1))], col, False, mat)
            self.add(pts, [[(n - 1) * m + j for j in range(m)]], col, False, mat)

    def grid(self, rows, col, smooth=False, mat="paint", flip=False,
             two_sided=None):
        """rows: list of equal-length lists of points.  With flip=False the
        face normal is (row direction) x (column direction).
        two_sided: colour (or callable) for a flipped copy of every face."""
        nr, nc = len(rows), len(rows[0])
        pts = [p for row in rows for p in row]
        faces = []
        for i in range(nr - 1):
            for j in range(nc - 1):
                faces.append([i * nc + j, (i + 1) * nc + j,
                              (i + 1) * nc + j + 1, i * nc + j + 1])
        self.add(pts, faces, col, smooth, mat, flip=flip)
        if two_sided is not None:
            self.add(pts, faces, two_sided, smooth, mat, flip=not flip)

    def loft(self, rings, col, smooth=True, mat="paint", caps=(True, True),
             flip=False):
        """Skin a stack of closed rings (equal point counts).  Rings run
        bottom -> top and each ring is counter-clockwise seen from the top
        (use `ring()`), giving outward normals."""
        n = len(rings[0])
        pts = [p for r in rings for p in r]
        faces = []
        for i in range(len(rings) - 1):
            for j in range(n):
                j2 = (j + 1) % n
                faces.append([i * n + j, i * n + j2, (i + 1) * n + j2, (i + 1) * n + j])
        self.add(pts, faces, col, smooth, mat, flip=flip)
        if caps[0]:
            self.poly(list(reversed(rings[0])), col, mat=mat, flip=flip, smooth=smooth)
        if caps[1]:
            self.poly(rings[-1], col, mat=mat, flip=flip, smooth=smooth)

    def poly(self, pts, col, mat="paint", flip=False, two_sided=None, smooth=False,
             orient=None):
        """Convex polygon as a triangle fan about its centroid."""
        P = [Vector(p) for p in pts]
        c = sum(P, Vector()) / len(P)
        allp = P + [c]
        n = len(P)
        faces = [[i, (i + 1) % n, n] for i in range(n)]
        if orient is not None:
            self.add(allp, faces, col, smooth, mat, orient=orient)
            return
        self.add(allp, faces, col, smooth, mat, flip=flip)
        if two_sided is not None:
            self.add(allp, faces, two_sided, smooth, mat, flip=not flip)

    def rope(self, p0, p1, r=0.012, sag=0.0, n=6, sides=5, col=(1, 1, 1),
             mat="paint"):
        p0, p1 = Vector(p0), Vector(p1)
        pts = []
        for i in range(n + 1):
            t = i / n
            p = p0.lerp(p1, t)
            p.z -= sag * 4 * t * (1 - t)
            pts.append(p)
        self.path(pts, r, sides, col, mat=mat, up=(0.31, 0.2, 0.93))

    def coil(self, center, r_in, r_out, turns=4, layers=1, r=0.016, col=(1, 1, 1),
             sides=5, mat="paint"):
        """Flat spiral coil of rope lying on a deck."""
        cx, cy, cz = center
        for layer in range(layers):
            pts = []
            n = int(turns * 12)
            for i in range(n + 1):
                t = i / n
                a = t * turns * 2 * math.pi + layer * 1.3
                rr = lerp(r_in, r_out - layer * r * 1.5, t)
                pts.append((cx + rr * math.cos(a), cy + rr * math.sin(a),
                            cz + r + layer * r * 1.7 + 0.004 * math.sin(a * 3)))
            self.path(pts, r, sides, col, mat=mat)

    # -- stats / output -------------------------------------------------------
    def tri_count(self) -> int:
        return sum(len(f) - 2 for f in self.f)

    def weather(self, amount=0.07, freq=1.7, seed=0.0, fade=None, fade_amt=0.0):
        """Low-frequency value noise on every corner colour (painterly
        blotches); optional fade toward a colour by a second noise."""
        for fi, f in enumerate(self.f):
            if self.fm[fi] not in ("paint", "metal"):
                continue
            cs = self.fc[fi]
            for k, vi in enumerate(f):
                p = self.v[vi]
                k1 = 1.0 + amount * vnoise(p, freq, seed)
                c = scale(cs[k], k1)
                if fade is not None and fade_amt > 0:
                    t = max(0.0, vnoise(p, freq * 0.6, seed + 11.3)) * fade_amt
                    c = mix(c, fade, t)
                cs[k] = c

    def to_object(self, name, materials, origin=(0, 0, 0), collection=None):
        """Create a mesh object.  `materials`: dict name -> bpy material."""
        import bpy
        o = Vector(origin)
        me = bpy.data.meshes.new(name)
        mats = []
        for m in self.fm:
            if m not in mats:
                mats.append(m)
        me.from_pydata([tuple(p - o) for p in self.v], [], self.f)
        for m in mats:
            me.materials.append(materials[m])
        attr = me.color_attributes.new("Color", "FLOAT_COLOR", "CORNER")
        data = attr.data
        li = 0
        for fi, poly in enumerate(me.polygons):
            poly.use_smooth = self.fs[fi]
            poly.material_index = mats.index(self.fm[fi])
            cs = self.fc[fi]
            for k in range(len(self.f[fi])):
                c = cs[k]
                data[poly.loop_start + k].color = (c[0], c[1], c[2], 1.0)
                li += 1
        me.color_attributes.active_color = attr
        me.color_attributes.render_color_index = 0
        me.update()
        me.validate()
        ob = bpy.data.objects.new(name, me)
        groups = {}
        for i, g in enumerate(self.vg):
            if g is not None:
                groups.setdefault(g, []).append(i)
        for g, idx in groups.items():
            ob.vertex_groups.new(name=g).add(idx, 1.0, "REPLACE")
        ob.location = o
        (collection or bpy.context.scene.collection).objects.link(ob)
        return ob


def _poly_normal(P):
    n = Vector()
    for i in range(len(P)):
        a, b = P[i], P[(i + 1) % len(P)]
        n.x += (a.y - b.y) * (a.z + b.z)
        n.y += (a.z - b.z) * (a.x + b.x)
        n.z += (a.x - b.x) * (a.y + b.y)
    return n


# ----------------------------------------------------------------------------
# baked vertex ambient occlusion (painterly depth with zero runtime cost)
# ----------------------------------------------------------------------------


def bake_ao(builders, dist=0.7, strength=0.8, rays=10, seed=7,
            tint=(0.30, 0.48, 0.55), skip_mats=("lantern_glass", "radio_dial"),
            floor_z=None, only=None):
    """Darken corner colours by hemisphere occlusion against all builders.

    Shadows are pulled toward `tint` (a cool blue-green) instead of black, so
    creases read as painted shade.  Deterministic.
    """
    from mathutils.bvhtree import BVHTree
    verts, polys = [], []
    for b in builders:
        base = len(verts)
        verts.extend(b.v)
        polys.extend([tuple(base + i for i in f) for f in b.f])
    tree = BVHTree.FromPolygons([tuple(v) for v in verts], polys, epsilon=0.0)
    rng = random.Random(seed)
    dirs = []
    while len(dirs) < rays:
        d = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(0.15, 1)))
        if 0.1 < d.length <= 1.0:
            dirs.append(d.normalized())
    cache = {}
    for b in (only if only is not None else builders):
        # smooth faces need a vertex normal: average the face normals
        vn = {}
        fn = []
        k_ao = getattr(b, "ao_scale", 1.0)
        for fi, f in enumerate(b.f):
            n = _poly_normal([b.v[i] for i in f])
            if n.length > 1e-12:
                n.normalize()
            fn.append(n)
            if b.fs[fi]:
                for i in f:
                    key = (round(b.v[i].x, 4), round(b.v[i].y, 4), round(b.v[i].z, 4))
                    vn.setdefault(key, []).append(n)
        for fi, f in enumerate(b.f):
            if b.fm[fi] in skip_mats:
                continue
            cen = sum((b.v[i] for i in f), Vector()) / len(f)
            for k, vi in enumerate(f):
                p = b.v[vi]
                pk = (round(p.x, 4), round(p.y, 4), round(p.z, 4))
                if b.fs[fi]:
                    n = Vector()
                    for m in vn[pk]:
                        if m.dot(fn[fi]) > 0.2:
                            n += m
                    n = n.normalized() if n.length > 1e-9 else fn[fi]
                else:
                    n = fn[fi]
                key = pk + (round(n.x, 2), round(n.y, 2), round(n.z, 2))
                ao = cache.get(key)
                if ao is None:
                    # nudge toward the face centre so shared corners sample
                    # their own face, then lift off the surface
                    o = p + (cen - p) * 0.12 + n * 0.012
                    q = Vector((0, 0, 1)).rotation_difference(n)
                    occ = 0.0
                    for d in dirs:
                        w = q @ d
                        hit = tree.ray_cast(o, w, dist)
                        if hit[0] is not None:
                            occ += 1.0 - (hit[3] / dist) ** 1.5
                        elif floor_z is not None and w.z < -0.05:
                            dd = (o.z - floor_z) / -w.z
                            if 0 < dd < dist:
                                occ += 1.0 - (dd / dist) ** 1.5
                    ao = occ / len(dirs)
                    cache[key] = ao
                ao = 1.0 - strength * k_ao * ao
                c = b.fc[fi][k]
                b.fc[fi][k] = (c[0] * (ao + (1 - ao) * tint[0] * 0.35),
                               c[1] * (ao + (1 - ao) * tint[1] * 0.35),
                               c[2] * (ao + (1 - ao) * tint[2] * 0.35))
