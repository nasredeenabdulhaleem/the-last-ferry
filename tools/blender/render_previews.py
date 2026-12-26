"""Render turnaround previews of an exported GLB (so we judge the real file).

    python tools/blender/render_previews.py --glb public/models/ferry.glb \
        --out tools/blender/previews --prefix ferry --preset ferry

Presets: `ferry` (boat-sized turnaround + night + close-ups) and `person`
(seated character turnaround).  Eevee, headless.
"""
from __future__ import annotations

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

from lib import scene as sc  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))

# name: (camera position, look-at, lens mm, lighting, ortho scale or None)
PRESETS = {
    "ferry": {
        "front34": ((6.5, 11.0, 3.6), (0, 0.3, 0.7), 50, "day", None),
        "side": ((15.0, 0.0, 1.4), (0, 0, 0.8), 55, "day", None),
        "rear34": ((5.2, -10.5, 4.2), (0, -0.2, 0.8), 50, "day", None),
        "gameplay": ((0.0, -12.5, 5.6), (0, -0.6, 0.9), 35, "day", None),
        "gameplay_furled": ((0.0, -12.5, 5.6), (0, -0.6, 0.9), 35, "day", None),
        "night_furled": ((0.0, -12.5, 5.6), (0, -0.6, 0.9), 35, "night", None),
        "gameplay_open": ((0.0, -12.5, 5.6), (0, -0.6, 0.9), 35, "day", None),
        "night_open": ((0.0, -12.5, 5.6), (0, -0.6, 0.9), 35, "night", None),
        "low_stern": ((0.6, -9.5, 2.6), (0, -0.5, 1.1), 35, "night", None),
        "top_furled": ((0.0, 0.0, 20.0), (0, 0, 0), 50, "day", 11.5),
        "detail_name": ((0.5, -7.5, 2.2), (0, -3.9, 1.5), 50, "day", None),
        "top": ((0.0, 0.0, 20.0), (0, 0, 0), 50, "day", 11.5),
        "night": ((0.0, -12.5, 5.6), (0, -0.6, 0.9), 35, "night", None),
        "night_side": ((9.5, -6.5, 2.2), (0, 0.2, 0.9), 50, "night", None),
        "detail_wheelhouse": ((1.3, -6.9, 2.7), (0, -3.2, 1.2), 50, "day", None),
        "detail_seats_furled": ((2.2, -3.2, 3.4), (0, 0.9, 0.5), 35, "day", None),
        "detail_bow": ((3.6, 7.2, 2.2), (0, 3.2, 0.9), 50, "day", None),
        "detail_stern": ((1.5, -7.6, 1.9), (0, -4.9, 0.75), 50, "day", None),
        "detail_stern_port": ((-2.0, -7.0, 1.2), (0, -4.9, 0.6), 50, "day", None),
        "detail_aft_deck_open": ((1.5, -2.6, 2.7), (0, -4.6, 0.6), 45, "day", None),
    },
    "person": {
        "front": ((0.0, -3.0, 0.55), (0, 0, 0.3), 60, "day", None),
        "front34": ((1.9, -2.4, 0.9), (0, 0, 0.3), 60, "day", None),
        "side": ((3.0, 0.0, 0.5), (0, 0, 0.3), 60, "day", None),
        "back34": ((-1.8, 2.5, 1.0), (0, 0, 0.3), 60, "day", None),
        "night": ((1.5, -2.6, 0.8), (0, 0, 0.3), 60, "night", None),
    },
}


def look_at(cam, target):
    d = Vector(target) - cam.location
    cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()


def setup_world(mode):
    w = bpy.context.scene.world or bpy.data.worlds.new("w")
    bpy.context.scene.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes["Background"]
    if mode == "day":
        bg.inputs[0].default_value = (0.55, 0.66, 0.72, 1)
        bg.inputs[1].default_value = 0.75
    else:
        bg.inputs[0].default_value = (0.010, 0.030, 0.038, 1)
        bg.inputs[1].default_value = 1.0


def add_light(kind, name, loc, energy, color, rot=None, radius=0.1):
    ld = bpy.data.lights.new(name, kind)
    ld.energy = energy
    ld.color = color
    if kind == "SUN":
        ld.angle = math.radians(8)
    else:
        ld.shadow_soft_size = radius
    ob = bpy.data.objects.new(name, ld)
    ob.location = loc
    if rot:
        ob.rotation_euler = [math.radians(a) for a in rot]
    bpy.context.scene.collection.objects.link(ob)
    return ob


def water(mode, size=60):
    me = bpy.data.meshes.new("water")
    s = size
    me.from_pydata([(-s, -s, 0), (s, -s, 0), (s, s, 0), (-s, s, 0)], [], [(0, 1, 2, 3)])
    ob = bpy.data.objects.new("water", me)
    m = bpy.data.materials.new("water")
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (0.02, 0.07, 0.08, 1) if mode == "day" else (0.004, 0.014, 0.018, 1)
    b.inputs["Roughness"].default_value = 0.18
    me.materials.append(m)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def main():
    a = sc.parse_args(dict(glb=os.path.join(REPO, "public", "models", "ferry.glb"),
                           out=os.path.join(HERE, "previews"), prefix="ferry", preset="ferry",
                           only="", width=1120, height=700, no_water=False, pose=""))
    views = PRESETS[a.preset]
    os.makedirs(a.out, exist_ok=True)
    for mode in ("day", "night"):
        names = [n for n, v in views.items() if v[3] == mode and (not a.only or n in a.only.split(","))]
        if not names:
            continue
        sc.reset_scene()
        scn = bpy.context.scene
        bpy.ops.import_scene.gltf(filepath=a.glb)
        if a.pose:      # "head:0,30,0;arm_l:-15,0,0"  (bone-local XYZ degrees; Y = turn)
            for item in a.pose.split(";"):
                bn, rot = item.split(":")
                for ob in scn.objects:
                    if ob.type == "ARMATURE" and bn in ob.pose.bones:
                        pb = ob.pose.bones[bn]
                        pb.rotation_mode = "XYZ"
                        pb.rotation_euler = [math.radians(float(v)) for v in rot.split(",")]
        scn.render.engine = "BLENDER_EEVEE"
        scn.render.resolution_x, scn.render.resolution_y = a.width, a.height
        scn.view_settings.view_transform = "Standard"
        # keep the PNGs small enough to commit: no dither noise, RGB, max zip
        scn.render.dither_intensity = 0.0
        scn.render.image_settings.file_format = "PNG"
        scn.render.image_settings.color_mode = "RGB"
        scn.render.image_settings.compression = 100
        try:
            scn.eevee.taa_render_samples = 32
            scn.eevee.use_shadows = True
            scn.eevee.use_raytracing = False
        except Exception:
            pass
        setup_world(mode)
        if not a.no_water and a.preset == "ferry":
            water(mode)
        if mode == "day":
            add_light("SUN", "sun", (0, 0, 10), 3.2, (1.0, 0.95, 0.86), rot=(52, 0, 140))
            add_light("SUN", "fill", (0, 0, 10), 0.7, (0.7, 0.85, 1.0), rot=(60, 0, -60))
        else:
            add_light("SUN", "moon", (0, 0, 10), 0.22, (0.45, 0.75, 0.9), rot=(50, 0, 60))
            lan = bpy.data.objects.get("lantern")
            for o in ([lan] + list(lan.children_recursive)) if lan else []:
                o.visible_shadow = False        # the lamp sits inside the globe
            ll = bpy.data.objects.get("lantern_light")
            pos = ll.matrix_world.translation if ll else Vector((0.6, -0.9, 1.2))
            add_light("POINT", "lantern_lamp", pos, 1400 if a.preset == "ferry" else 60,
                      (1.0, 0.62, 0.26), radius=0.07)
            for m in bpy.data.materials:
                if m.use_nodes:
                    for n in m.node_tree.nodes:
                        if n.type == "BSDF_PRINCIPLED" and n.inputs["Emission Strength"].default_value > 0:
                            n.inputs["Emission Strength"].default_value = 6.0
        cam_d = bpy.data.cameras.new("cam")
        cam = bpy.data.objects.new("cam", cam_d)
        scn.collection.objects.link(cam)
        scn.camera = cam
        for n in names:
            pos, tgt, lens, _, ortho = views[n]
            cam.location = pos
            cam_d.type = "ORTHO" if ortho else "PERSP"
            if ortho:
                cam_d.ortho_scale = ortho
            cam_d.lens = lens
            cam_d.clip_end = 500
            look_at(cam, tgt)
            if ortho:                       # plan view: bow to the right
                cam.rotation_euler = (0, 0, math.radians(-90))
            # *_furled: tarp rolled up.  *_open: tarp rolled up and tin roof hidden.
            is_open = n.endswith("_open")
            furled = n.endswith("_furled") or is_open
            for nm, hide in (("canopy", furled), ("canopy_furled", not furled),
                             ("wheelhouse_roof", is_open or (furled and "top" in n))):
                ob = bpy.data.objects.get(nm)
                if ob:
                    for o in [ob] + list(ob.children_recursive):
                        o.hide_render = hide
            scn.render.filepath = os.path.join(a.out, f"{a.prefix}_{n}.png")
            bpy.ops.render.render(write_still=True)
            print("RENDERED", scn.render.filepath)


if __name__ == "__main__":
    main()
