"""Targa, car-local sky transfer. Run Blender headless after lightmap.py.
blender -b --factory-startup --python-exit-code 1 -P cycles.py -- 2048 128
"""

import sys
import time
from pathlib import Path

import bpy
import numpy as np

args = sys.argv[sys.argv.index("--") + 1 :]
size, samples = map(int, args[:2])
start = time.monotonic()
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
pref = bpy.context.preferences.addons["cycles"].preferences
if "METAL" in {v[0] for v in pref.get_device_types(bpy.context)}:
    pref.compute_device_type = "METAL"
    pref.refresh_devices()
    for device in pref.devices:
        device.use = device.type == "METAL"
    if any(device.use for device in pref.devices):
        scene.cycles.device = "GPU"
print(
    "Cycles device",
    scene.cycles.device,
    [(d.name, d.use) for d in pref.devices],
    flush=True,
)
scene.cycles.use_adaptive_sampling = False
scene.cycles.use_denoising = False  # OIDN after padding, scene-linear
scene.cycles.max_bounces = 5
scene.cycles.diffuse_bounces = 4
scene.cycles.glossy_bounces = 0
scene.cycles.seed = 35
scene.world = bpy.data.worlds.new("Overcast aperture, unit irradiance")
scene.world.use_nodes = True
world = scene.world.node_tree.nodes["Background"]
world.inputs[0].default_value = (1, 1, 1, 1)
world.inputs[1].default_value = 1.0


# No sun, environment image, static specular, camera, driver or luggage.
# An opaque road and the real body block the underside of the cabin.
def geometry(name, p, index):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(p[:, [0, 2, 1]] * [1, -1, 1], [], index)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    return obj


def diffuse(name, color):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    tree = material.node_tree
    tree.nodes.clear()
    bsdf = tree.nodes.new("ShaderNodeBsdfDiffuse")
    bsdf.inputs["Color"].default_value = (*color, 1)
    out = tree.nodes.new("ShaderNodeOutputMaterial")
    tree.links.new(bsdf.outputs[0], out.inputs["Surface"])
    return material


body = np.load("body-scene.npz")
shell = geometry("Original body and fittings", body["position"], body["index"])
shell.data.materials.append(diffuse("Coachwork return", (0.087, 0.076, 0.061)))
bpy.ops.mesh.primitive_plane_add(size=20)
bpy.context.object.data.materials.append(diffuse("Road return", (0.121, 0.112, 0.102)))

# Hemispherical, scene-linear reflectance for secondary diffuse bounces.
# Separate from the detailed UV0 pigment. No shine in the lightmap.
pigments = {
    "saddle": (0.372, 0.103, 0.032),
    "rib": (0.302, 0.089, 0.027),
    "cardL": (0.255, 0.064, 0.020),
    "cardR": (0.255, 0.064, 0.020),
    "timber": (0.192, 0.047, 0.012),
    "welt": (0.171, 0.042, 0.015),
    "coir": (0.185, 0.096, 0.041),
    "darkpile": (0.021, 0.018, 0.015),
    "alloy": (0.114, 0.112, 0.109),
    "linen": (0.457, 0.385, 0.309),
}
target = bpy.data.images.new(
    "UV1", width=size, height=size, alpha=True, float_buffer=True
)
target.colorspace_settings.name = "Non-Color"
target.alpha_mode = "CHANNEL_PACKED"
surfaces = np.load("trim-scene.npz")
objects = []
nodes = {}
for part in surfaces.files:
    if "." in part:
        continue
    data, ix = surfaces[part], surfaces[part + ".faces"]
    o = geometry(part, data[:, :3], ix)
    objects.append(o)
    if part in ("steering_leather", "lining", "panel_leather"):
        # Separate roof and exterior stand-ins receive, never occlude.
        o.visible_shadow = o.visible_diffuse = False
    mesh = o.data
    mesh.polygons.foreach_set("use_smooth", np.ones(len(ix), dtype=bool))
    mesh.normals_split_custom_set_from_vertices(data[:, [3, 5, 4]] * [1, -1, 1])
    for name, offset in [("UV0", 6), ("UVLight", 8)]:
        uv = mesh.uv_layers.new(name=name)
        xy = data[ix.ravel(), offset : offset + 2].copy()
        xy[:, 1] = 1 - xy[:, 1]
        uv.data.foreach_set("uv", xy.ravel())
    mesh.uv_layers.active_index = 1
    mesh.uv_layers[1].active_render = True
    names, m = np.unique(surfaces[part + ".material"], return_inverse=True)
    for mat in names:
        if mat not in nodes:
            pigment = diffuse(str(mat), pigments.get(mat, (0.014, 0.012, 0.011)))
            tree = pigment.node_tree
            texture = tree.nodes.new("ShaderNodeTexImage")
            texture.image = target
            tree.nodes.active = texture
            nodes[mat] = pigment
        mesh.materials.append(nodes[mat])
    mesh.polygons.foreach_set("material_index", m.astype("i"))

bpy.ops.object.select_all(action="DESELECT")
for o in objects:
    o.select_set(True)
bpy.context.view_layer.objects.active = objects[0]
assert not any(o.type == "LIGHT" for o in scene.objects)
folder = Path("scenes")
folder.mkdir(exist_ok=True)
prefix = str(folder / f"sky-{size}-{samples}")


def bake(pass_type, count, **options):
    scene.cycles.samples = count
    print("Starting", pass_type, size, count, flush=True)
    result = bpy.ops.object.bake(
        type=pass_type,
        margin=0,
        use_clear=True,
        use_selected_to_active=False,
        uv_layer="UVLight",
        **options,
    )
    assert "FINISHED" in result
    px = np.empty(size * size * 4, dtype=np.float32)
    target.pixels.foreach_get(px)
    a = px.reshape(size, size, 4)[::-1]
    np.save(prefix + "-" + pass_type + ".npy", a)
    valid = a[:, :, 3] > 0
    print(
        "Result",
        pass_type,
        int(valid.sum()),
        "mean",
        a[valid].mean(0),
        "max",
        a[valid].max(0),
        "elapsed",
        round(time.monotonic() - start, 2),
        flush=True,
    )
    assert np.isfinite(a).all() and a[:, :, 0].max() > 0.001


# Return from at least one diffuse reflection. Exclude direct sky, which
# the renderer supplies live. The receiving surface has no albedo factor.
bake("DIFFUSE", samples, pass_filter={"INDIRECT"})
for material in nodes.values():
    tree = material.node_tree
    pack = tree.nodes.new("ShaderNodeCombineXYZ")
    for n, distance in enumerate((0.47, 0.018)):
        ao = tree.nodes.new("ShaderNodeAmbientOcclusion")
        ao.samples = 8
        ao.inputs["Distance"].default_value = distance
        tree.links.new(ao.outputs["AO"], pack.inputs[n])
    info = tree.nodes.new("ShaderNodeNewGeometry")
    tree.links.new(info.outputs["Pointiness"], pack.inputs[2])
    emit = tree.nodes.new("ShaderNodeEmission")
    tree.links.new(pack.outputs[0], emit.inputs[0])
    out = next(n for n in tree.nodes if n.type == "OUTPUT_MATERIAL")
    tree.links.new(emit.outputs[0], out.inputs["Surface"])
    tree.nodes.active = next(n for n in tree.nodes if n.type == "TEX_IMAGE")
bake("EMIT", max(4, samples // 2))
print("Finished sky transfer", prefix, flush=True)
