"""Scene, material and GLB export helpers shared by all model build scripts."""
from __future__ import annotations

import os

import bpy
from mathutils import Euler, Vector


def reset_scene():
    """Empty file, no default cube/camera/light, metric units."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.unit_settings.system = "METRIC"
    return sc


def make_material(name, roughness=0.85, metallic=0.0, emissive=None,
                  emissive_strength=1.0, base=(1, 1, 1), vertex_color=True):
    """Principled material driven by the mesh's `Color` attribute.

    Exports as a glTF PBR material whose baseColor is white x COLOR_0, so
    three.js needs no textures.  Back-face culling on => single-sided in glTF.
    """
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = True
    nt = m.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*base, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if vertex_color:
        vc = nt.nodes.new("ShaderNodeVertexColor")
        vc.layer_name = "Color"
        vc.location = (-300, 200)
        nt.links.new(vc.outputs["Color"], bsdf.inputs["Base Color"])
    if emissive is not None:
        bsdf.inputs["Emission Color"].default_value = (*emissive, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emissive_strength
    return m


def standard_materials(prefix=""):
    """The shared material set.  Keep this list short: every material used by
    a mesh is one draw call."""
    return {
        "paint": make_material(prefix + "paint", roughness=0.86),
        "metal": make_material(prefix + "metal", roughness=0.42, metallic=0.85),
        "lantern_glass": make_material(
            prefix + "lantern_glass", roughness=0.35,
            emissive=(1.0, 0.56, 0.16), emissive_strength=1.0),
        "radio_dial": make_material(
            prefix + "radio_dial", roughness=0.4,
            emissive=(1.0, 0.62, 0.22), emissive_strength=1.0),
    }


def add_empty(name, location, rot_z_deg=0.0, parent=None, note=None, size=0.15):
    """A named, exported anchor node.  rot_z_deg turns it about Blender Z
    (= glTF Y).  An unrotated anchor 'faces' Blender -Y = glTF +Z, which is
    the direction three.js objects face by default."""
    import math
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = "ARROWS"
    e.empty_display_size = size
    bpy.context.scene.collection.objects.link(e)
    if parent is not None:
        e.parent = parent
        e.location = Vector(location) - Vector(parent.location)
    else:
        e.location = Vector(location)
    e.rotation_euler = Euler((0, 0, math.radians(rot_z_deg)))
    e["anchor"] = True
    if note:
        e["note"] = note
    return e


def with_pivot(mesh_ob, name, note=None):
    """Wrap a mesh object in a named empty at the same origin and return the
    empty.  The engine animates the empty (`name`); the mesh is its child
    `<name>_mesh`.  This keeps pivots intact even if a later optimiser
    (quantisation) rewrites mesh node transforms."""
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = "PLAIN_AXES"
    e.empty_display_size = 0.1
    bpy.context.scene.collection.objects.link(e)
    e.location = mesh_ob.location
    mesh_ob.parent = e
    mesh_ob.location = (0, 0, 0)
    e["pivot"] = True
    if note:
        e["note"] = note
    return e


def make_armature(name, bones, mesh_obs):
    """Rigid-skin mesh objects (vertex groups named like the bones) to a new
    armature object called `name`.

    bones: list of (bone_name, head_position, parent_name_or_None).
    Every bone points straight up with zero roll, so in the exported glTF
    each joint has an identity rest rotation: rotation.y turns, rotation.x
    nods, rotation.z tilts, whatever the bone.
    """
    if not isinstance(mesh_obs, (list, tuple)):
        mesh_obs = [mesh_obs]
    arm = bpy.data.armatures.new(name)
    ob = bpy.data.objects.new(name, arm)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    for bn, head, parent in bones:
        eb = arm.edit_bones.new(bn)
        eb.head = Vector(head)
        eb.tail = Vector(head) + Vector((0, 0, 0.08))
        eb.roll = 0.0
        eb.use_connect = False
        if parent:
            eb.parent = arm.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    for m in mesh_obs:
        m.parent = ob
        mod = m.modifiers.new("armature", "ARMATURE")
        mod.object = ob
    return ob


def apply_pose(arm_ob, pose):
    """pose: {bone: {"rot": (x, y, z) degrees about glTF/world-aligned axes
    X (right), Y (up), Z (toward the viewer the person faces),
    "loc": (x, y, z) metres in the same axes}}.  Unlisted bones are reset."""
    import math
    from mathutils import Euler
    for pb in arm_ob.pose.bones:
        d = pose.get(pb.name, {})
        rx, ry, rz = d.get("rot", (0, 0, 0))
        lx, ly, lz = d.get("loc", (0, 0, 0))
        pb.rotation_mode = "QUATERNION"
        # bone-local axes equal glTF axes: X right, Y up, Z = Blender -Y
        pb.rotation_quaternion = Euler((math.radians(rx), math.radians(ry), math.radians(rz)), "XYZ").to_quaternion()
        pb.location = (lx, ly, lz)


def add_pose_clips(arm_ob, clips):
    """One glTF animation per entry of clips ({name: pose}); each is a held
    pose (two identical keys).  Exported as NLA tracks."""
    ad = arm_ob.animation_data_create()
    for name, pose in clips.items():
        act = bpy.data.actions.new(name)
        ad.action = act
        apply_pose(arm_ob, pose)
        for pb in arm_ob.pose.bones:
            for fr in (1, 2):
                pb.keyframe_insert("rotation_quaternion", frame=fr)
                if pb.name == "hips":
                    pb.keyframe_insert("location", frame=fr)
        ad.action = None
        tr = ad.nla_tracks.new()
        tr.name = name
        tr.strips.new(name, 1, act)
    apply_pose(arm_ob, {})


def export_glb(path, compress="draco", animations=False, texcoords=False):
    """Export the whole scene as GLB (+Y up).  Empties export as nodes and
    custom properties go to `extras`."""
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    kw = dict(
        filepath=path,
        export_format="GLB",
        use_selection=False,
        export_yup=True,
        export_apply=True,
        export_extras=True,
        export_cameras=False,
        export_lights=False,
        export_animations=animations,
        export_animation_mode="NLA_TRACKS",
        export_force_sampling=False,
        export_optimize_animation_size=False,
        export_skins=True,
        export_normals=True,
        export_texcoords=texcoords,
        export_tangents=False,
        export_materials="EXPORT",
        export_vertex_color="ACTIVE",
        export_all_vertex_colors=False,
        export_active_vertex_color_when_no_material=True,
        export_draco_mesh_compression_enable=(compress == "draco"),
        export_meshopt_compression_enable=(compress == "meshopt"),
        export_meshopt_extension="EXT_meshopt_compression",
    )
    if compress == "draco":
        kw.update(export_draco_mesh_compression_level=7,
                  export_draco_position_quantization=14,
                  export_draco_normal_quantization=10,
                  export_draco_color_quantization=10)
    props = bpy.ops.export_scene.gltf.get_rna_type().properties.keys()
    kw = {k: v for k, v in kw.items() if k in props}
    bpy.ops.export_scene.gltf(**kw)
    return os.path.getsize(path)


def scene_stats():
    tris = 0
    meshes = 0
    prims = 0
    for ob in bpy.context.scene.objects:
        if ob.type == "MESH":
            meshes += 1
            prims += len(ob.data.materials)
            tris += sum(len(p.vertices) - 2 for p in ob.data.polygons)
    return dict(triangles=tris, meshes=meshes, draw_calls=prims)


def text2d(body, height=0.1, bold=0.0, resolution=2):
    """Tessellate `body` with Blender's built-in font.

    Returns (verts [(u, v)], faces, width): u runs along the text from 0,
    v from the baseline (0) to `height` (cap height).  Use it to paint
    lettering onto any surface by mapping (u, v) yourself.
    """
    cu = bpy.data.curves.new("_txt", "FONT")
    cu.body = body
    cu.size = 1.0
    cu.resolution_u = resolution
    cu.fill_mode = "FRONT"
    cu.offset = bold
    ob = bpy.data.objects.new("_txt", cu)
    bpy.context.scene.collection.objects.link(ob)
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    me = ev.to_mesh()
    vs = [(v.co.x, v.co.y) for v in me.vertices]
    fs = [tuple(p.vertices) for p in me.polygons]
    ev.to_mesh_clear()
    bpy.data.objects.remove(ob)
    bpy.data.curves.remove(cu)
    u0 = min(v[0] for v in vs)
    u1 = max(v[0] for v in vs)
    v0 = 0.0
    v1 = max(v[1] for v in vs)
    k = height / (v1 - v0)
    return [((u - u0) * k, (v - v0) * k) for u, v in vs], fs, (u1 - u0) * k


def parse_args(defaults):
    """argv after `--` (works for both `python script.py` and
    `blender -b -P script.py -- ...`).  defaults: dict of name -> value;
    booleans become flags."""
    import argparse
    import sys
    argv = sys.argv[1:]
    if "--" in sys.argv:
        argv = sys.argv[sys.argv.index("--") + 1:]
    elif any(a.endswith("blender") or a.endswith("Blender") for a in sys.argv[:1]):
        argv = []
    ap = argparse.ArgumentParser()
    for k, v in defaults.items():
        if isinstance(v, bool):
            ap.add_argument("--" + k.replace("_", "-"), action="store_true", default=v)
        else:
            ap.add_argument("--" + k.replace("_", "-"), type=type(v), default=v)
    return ap.parse_args(argv)
