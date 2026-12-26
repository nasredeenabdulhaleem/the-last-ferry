"""Contact sheets and group shots of the exported people and items.

    python tools/blender/render_cast.py --what people      # previews/people/<id>.png + cast sheets
    python tools/blender/render_cast.py --what group       # four of them aboard Patience at night
    python tools/blender/render_cast.py --what items       # previews/items/<id>.png + sheet

Everything is rendered from the GLBs in public/models, not from the build
scripts' memory.
"""
from __future__ import annotations

import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

from lib import scene as sc  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
MODELS = os.path.join(REPO, "public", "models")
OUT = os.path.join(HERE, "previews")

ORDER = ["tari", "dauda", "risi", "girl", "nengi", "boma", "kunle", "ifeoma", "ese", "halima", "sunny", "wariso",
         "blessing", "ebi", "zainab", "felix", "tonye", "captain_preye"]
# (file, label, variants shown {node: bool}, pose)
VARIANT_ROW = [
    ("tari", "tari2", {"cap": True, "var_soaked": True}, "sit_tired"),
    ("tari", "tari_cap", {"cap": True}, "stand"),
    ("kunle", "kunle2", {"var_mud": True}, "sit"),
    ("halima", "halima2", {"var_coat": False, "var_tired": True}, "sit"),
    ("halima", "halima_coat", {"var_coat": True}, "sit"),
    ("wariso", "wariso2", {"var_soaked": True, "shoe_l": False}, "sit"),
    ("blessing", "blessing2", {"var_belly": False, "var_newborn": True}, "sit"),
    ("dauda", "dauda_bandaged", {"var_bandages": True}, "sit"),
    ("ese", "ese_wet", {"var_wet_sleeves": True}, "sit"),
    ("nengi", "nengi_no_dinner", {"var_dinner": False}, "stand"),
]


def load(path):
    """Import a GLB; return (root objects, all new objects)."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    roots = [o for o in new if o.parent is None]
    return roots, new


def place_person(pid, M, variants=None, pose="sit"):
    roots, new = load(os.path.join(MODELS, "people", pid + ".glb"))
    arm = next(o for o in new if o.type == "ARMATURE")
    for o in new:
        if o.animation_data:
            o.animation_data_clear()
    for o in roots:
        o.matrix_world = M @ o.matrix_world
    for o in new:
        if o.type == "MESH" and "default_visible" in o.keys():
            vis = bool(o["default_visible"])
            if variants and o.name.split(".")[0] in variants:
                vis = variants[o.name.split(".")[0]]
            o.hide_render = not vis
    poses = json.loads(arm["poses"]) if "poses" in arm.keys() else {}
    sc.apply_pose(arm, poses.get(pose, {}))
    return arm, new


def setup_render(w, h, samples=24):
    scn = bpy.context.scene
    scn.render.engine = "BLENDER_EEVEE"
    scn.render.resolution_x, scn.render.resolution_y = w, h
    scn.view_settings.view_transform = "Standard"
    scn.render.dither_intensity = 0.0
    scn.render.image_settings.file_format = "PNG"
    scn.render.image_settings.color_mode = "RGB"
    scn.render.image_settings.compression = 100
    try:
        scn.eevee.taa_render_samples = samples
    except Exception:
        pass
    return scn


def world(color, strength=1.0):
    w = bpy.data.worlds.new("w")
    bpy.context.scene.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (*color, 1)
    bg.inputs[1].default_value = strength


def light(kind, loc, energy, color, rot=None, radius=0.1):
    ld = bpy.data.lights.new("l", kind)
    ld.energy, ld.color = energy, color
    if kind == "SUN":
        ld.angle = math.radians(8)
    else:
        ld.shadow_soft_size = radius
    ob = bpy.data.objects.new("l", ld)
    ob.location = loc
    if rot:
        ob.rotation_euler = [math.radians(a) for a in rot]
    bpy.context.scene.collection.objects.link(ob)
    return ob


def camera(pos, tgt, ortho=None, lens=50):
    cd = bpy.data.cameras.new("cam")
    cam = bpy.data.objects.new("cam", cd)
    bpy.context.scene.collection.objects.link(cam)
    bpy.context.scene.camera = cam
    cam.location = pos
    d = Vector(tgt) - Vector(pos)
    cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    if ortho:
        cd.type = "ORTHO"
        cd.ortho_scale = ortho
    cd.lens = lens
    cd.clip_end = 500
    return cam


def stool(x, y):
    me = bpy.data.meshes.new("stool")
    s, h = 0.26, 0.42
    v = [(-s, -s * 0.6, -h), (s, -s * 0.6, -h), (s, s, -h), (-s, s, -h),
         (-s, -s * 0.6, 0), (s, -s * 0.6, 0), (s, s, 0), (-s, s, 0)]
    me.from_pydata(v, [], [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)])
    ob = bpy.data.objects.new("stool", me)
    m = bpy.data.materials.get("stool")
    if not m:
        m = bpy.data.materials.new("stool")
        m.use_nodes = True
        bs = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        bs.inputs["Base Color"].default_value = (0.30, 0.34, 0.37, 1)
        bs.inputs["Roughness"].default_value = 0.9
    me.materials.append(m)
    ob.location = (x, y, 0)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def black_override(on):
    vl = bpy.context.view_layer
    if not on:
        vl.material_override = None
        return
    m = bpy.data.materials.get("_black") or bpy.data.materials.new("_black")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs[0].default_value = (0, 0, 0, 1)
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(em.outputs[0], out.inputs[0])
    vl.material_override = m


def people(a):
    sc.reset_scene()
    ids = [i for i in ORDER if os.path.exists(os.path.join(MODELS, "people", i + ".glb"))]
    if a.only:
        ids = [i for i in ids if i in a.only.split(",")]
    cols = 6
    dx, dz = 1.6, 2.15
    cells = []
    stools = []
    for n, pid in enumerate(ids):
        x, row = (n % cols) * dx, n // cols
        y = row * 30.0            # rows far apart in depth; the camera is orthographic
        place_person(pid, Matrix.Translation((x, y, -row * dz)))
        st = stool(x, y)
        st.location.z = -row * dz
        stools.append(st)
        cells.append((pid, x, y, -row * dz, "sit"))
    base_rows = (len(ids) + cols - 1) // cols
    if not a.only:
        for n, (pid, label, var, pose) in enumerate(VARIANT_ROW):
            if pid not in ids:
                continue
            row = base_rows + n // cols
            x, y = (n % cols) * dx, row * 30.0
            place_person(pid, Matrix.Translation((x, y, -row * dz)), var, pose)
            if pose != "stand":
                st = stool(x, y)
                st.location.z = -row * dz
                stools.append(st)
            cells.append((label, x, y, -row * dz, pose))
    rows = int(round(min(c[3] for c in cells) / -dz)) + 1
    world((0.62, 0.68, 0.72), 0.8)
    light("SUN", (0, 0, 10), 3.0, (1.0, 0.95, 0.86), rot=(55, 0, 25))
    light("SUN", (0, 0, 10), 0.8, (0.7, 0.85, 1.0), rot=(60, 0, -120))
    os.makedirs(os.path.join(OUT, "people"), exist_ok=True)
    # individual front 3/4 tiles
    scn = setup_render(520, 760)
    view = Vector((0.9, -2.2, 0.75)).normalized()
    for (label, x, y, z, pose) in cells:
        up = 0.5 if pose == "stand" else 0.28
        tgt = Vector((x, y - 0.1, z + up))
        camera(tgt + view * 12, tgt, ortho=2.05 if pose != "stand" else 2.4)
        scn.render.filepath = os.path.join(OUT, "people", label + ".png")
        bpy.ops.render.render(write_still=True)
    # sheets: everything at once, colour then pure black
    if not a.only:
        w = cols * dx
        for name, vdir, sil in (("cast_sheet", Vector((0.55, -2.2, 0.45)), False),
                                ("cast_silhouettes", Vector((0.0, -1.0, 0.0)), True),
                                ("cast_silhouettes_side", Vector((0.55, -2.2, 0.45)), True)):
            scn = setup_render(int(cols * 300), int(rows * 500))
            # one orthographic camera cannot see rows at different depths in 3/4 view without
            # shear, so bring the rows to the same depth for the sheet
            tgt = Vector((w / 2 - dx / 2, 0, -(rows - 1) * dz / 2 + 0.25))
            for o in bpy.data.objects:
                if o.parent is None and o.type != "CAMERA" and o.type != "LIGHT":
                    o.location.y = o.location.y % 30.0 if o.location.y >= 29 else o.location.y
            bpy.context.view_layer.update()
            if sil:
                world((1, 1, 1), 1.0)
                for st in stools:
                    st.hide_render = True
            black_override(sil)
            camera(tgt + vdir.normalized() * 40, tgt, ortho=max(rows * dz, w * (rows * 500) / (cols * 300)) * 1.04)
            scn.render.filepath = os.path.join(OUT, name + ".png")
            bpy.ops.render.render(write_still=True)
            print("RENDERED", scn.render.filepath)


def group(a):
    sc.reset_scene()
    load(os.path.join(MODELS, "ferry.glb"))
    for nm in ("canopy_furled",):
        ob = bpy.data.objects.get(nm)
        for o in [ob] + list(ob.children_recursive):
            o.hide_render = True
    lan = bpy.data.objects.get("lantern")
    for o in [lan] + list(lan.children_recursive):
        o.visible_shadow = False
    seats = a.seats.split(",")
    for i, pid in enumerate(seats):
        anchor = bpy.data.objects["seat_%d" % (i + 1)]
        place_person(pid, anchor.matrix_world.copy())
    pilot = bpy.data.objects["pilot"]
    place_person("tari", pilot.matrix_world @ Matrix.Translation((0, 0, 0.42)), pose="stand")
    # water
    me = bpy.data.meshes.new("water")
    s = 80
    me.from_pydata([(-s, -s, 0), (s, -s, 0), (s, s, 0), (-s, s, 0)], [], [(0, 1, 2, 3)])
    wob = bpy.data.objects.new("water", me)
    m = bpy.data.materials.new("water")
    m.use_nodes = True
    bs = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bs.inputs["Roughness"].default_value = 0.18
    me.materials.append(m)
    bpy.context.scene.collection.objects.link(wob)
    os.makedirs(OUT, exist_ok=True)
    shots = {
        "group_night_seats": ((2.3, -3.6, 2.5), (0.0, 0.5, 0.95), 32, "night", ("canopy",)),
        "group_night_low_stern": ((0.9, -8.6, 2.5), (0, -0.6, 1.2), 35, "night", ()),
        "group_night_side": ((7.5, -1.5, 1.9), (0, -0.4, 1.1), 40, "night", ()),
        "group_day_open": ((3.2, -6.0, 4.2), (0, -0.6, 0.8), 35, "day", ("canopy", "wheelhouse_roof")),
        "group_day_side": ((8.0, -1.0, 2.0), (0, -0.6, 1.0), 40, "day", ()),
    }
    for mode in ("night", "day"):
        for o in [o for o in bpy.data.objects if o.type == "LIGHT"]:
            bpy.data.objects.remove(o)
        if mode == "night":
            world((0.010, 0.030, 0.038), 1.0)
            bs.inputs["Base Color"].default_value = (0.004, 0.014, 0.018, 1)
            light("SUN", (0, 0, 10), 0.25, (0.45, 0.75, 0.9), rot=(50, 0, 60))
            ll = bpy.data.objects.get("lantern_light")
            light("POINT", ll.matrix_world.translation, 1300, (1.0, 0.62, 0.26), radius=0.07)
            em = 6.0
        else:
            world((0.55, 0.66, 0.72), 0.75)
            bs.inputs["Base Color"].default_value = (0.02, 0.07, 0.08, 1)
            light("SUN", (0, 0, 10), 3.2, (1.0, 0.95, 0.86), rot=(52, 0, 140))
            light("SUN", (0, 0, 10), 0.7, (0.7, 0.85, 1.0), rot=(60, 0, -60))
            em = 1.0
        for mat in bpy.data.materials:
            if mat.use_nodes and ("lantern_glass" in mat.name or "radio_dial" in mat.name):
                for n in mat.node_tree.nodes:
                    if n.type == "BSDF_PRINCIPLED":
                        n.inputs["Emission Strength"].default_value = em
        scn = setup_render(1120, 700, 32)
        for name, (pos, tgt, lens, md, hide) in shots.items():
            if md != mode:
                continue
            for nm in ("canopy", "wheelhouse_roof"):
                ob = bpy.data.objects.get(nm)
                for o in [ob] + list(ob.children_recursive):
                    o.hide_render = nm in hide
            camera(pos, tgt, lens=lens)
            scn.render.filepath = os.path.join(OUT, name + ".png")
            bpy.ops.render.render(write_still=True)
            print("RENDERED", scn.render.filepath)


def items(a):
    sc.reset_scene()
    d = os.path.join(MODELS, "items")
    ids = sorted(f[:-4] for f in os.listdir(d) if f.endswith(".glb"))
    if a.only:
        ids = [i for i in ids if i in a.only.split(",")]
    cols = 4
    step = 0.42
    cells = []
    for n, iid in enumerate(ids):
        x, y = (n % cols) * step, -(n // cols) * step
        roots, new = load(os.path.join(d, iid + ".glb"))
        bpy.context.view_layer.update()
        pts = [o.matrix_world @ Vector(c) for o in new if o.type == "MESH" for c in o.bound_box]
        ext = max(max(q[i] for q in pts) - min(q[i] for q in pts) for i in range(3))
        k = 0.3 / ext                      # every item fills its tile; sizes are in the README
        for o in roots:
            o.matrix_world = Matrix.Translation((x, y, 0)) @ Matrix.Scale(k, 4) @ o.matrix_world
        cells.append((iid, x, y))
    # a table to lie on
    me = bpy.data.meshes.new("table")
    me.from_pydata([(-2, -4, -0.002), (4, -4, -0.002), (4, 2, -0.002), (-2, 2, -0.002)], [], [(0, 1, 2, 3)])
    t = bpy.data.objects.new("table", me)
    m = bpy.data.materials.new("table")
    m.diffuse_color = (0.16, 0.13, 0.11, 1)
    me.materials.append(m)
    bpy.context.scene.collection.objects.link(t)
    world((0.35, 0.33, 0.3), 0.6)
    light("SUN", (0, 0, 10), 2.6, (1.0, 0.86, 0.66), rot=(48, 0, 35))
    light("SUN", (0, 0, 10), 0.6, (0.6, 0.8, 1.0), rot=(60, 0, -140))
    os.makedirs(os.path.join(OUT, "items"), exist_ok=True)
    scn = setup_render(640, 520)
    for iid, x, y in cells:
        tgt = Vector((x, y, 0.03))
        camera(tgt + Vector((0.12, -0.3, 0.36)).normalized() * 3, tgt, ortho=0.42)
        scn.render.filepath = os.path.join(OUT, "items", iid + ".png")
        bpy.ops.render.render(write_still=True)
    if not a.only:
        rows = (len(ids) + cols - 1) // cols
        scn = setup_render(cols * 380, rows * 380)
        tgt = Vector(((cols - 1) * step / 2, -(rows - 1) * step / 2, 0))
        camera(tgt + Vector((0.0, -0.22, 1.0)).normalized() * 5, tgt, ortho=max(cols, rows) * step * 1.04)
        scn.render.filepath = os.path.join(OUT, "items_sheet.png")
        bpy.ops.render.render(write_still=True)
        print("RENDERED", scn.render.filepath)


if __name__ == "__main__":
    a = sc.parse_args(dict(what="people", only="", seats="risi,dauda,girl"))
    {"people": people, "group": group, "items": items}[a.what](a)
