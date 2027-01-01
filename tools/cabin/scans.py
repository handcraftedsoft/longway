"""Cut non-repeating Targa panels from measured CC0 swatches on pinned UV0.

Run in the same work directory as lightmap.py and transfer.py. All cutting,
levelling and wear are offline. No image projection in the renderer.
"""

from functools import lru_cache

import cv2
import numpy as np
from charts import read
from layout import PAD, Chart, S, layout, unfold
from layout import swatch as pigment
from lightmap import importance
from scipy.ndimage import distance_transform_edt
from verify import unpack

cv2.setNumThreads(2)
# Stock, dyed mean (sRGB), luminance variation, median roughness, relief.
# The thread, pelt and woven screen come from separate photographs.
book = {
    "saddle": ("fabric_leather_02", (134, 69, 34), 5.6, 0.508, 1.07),
    "rib": ("fabric_leather_02", (144, 77, 42), 7.8, 0.51, 1.08),
    "welt": ("brown_leather", (81, 34, 13), 6, 0.56, 1),
    "card": ("brown_leather", (143, 72, 31), 8, 0.57, 1),
    "pocket": ("fabric_leather_02", (143, 72, 33), 8, 0.51, 1),
    "pebble": ("leather_white", (26, 24, 22), 4.8, 0.62, 1.65),
    "ink": ("leather_white", (21, 20, 19), 3.1, 0.66, 1.2),
    "blackroll": ("leather_white", (26, 23, 21), 3.9, 0.62, 1.2),
    "rubber": ("leather_white", (46, 36, 28), 3.5, 0.79, 0.55),
    "resin": ("leather_white", (21, 18, 15), 2, 0.365, 0.62),
    "timber": ("black_walnut_veneer_02", (122, 57, 22), 18, 0.285, 0.61),
    "alloy": ("blue_metal_plate", (199, 194, 183), 6, 0.32, 0.53),
    "darkpile": ("dirty_carpet", (35, 32, 30), 7, 0.93, 1.27),
    "coir": ("coir", (136, 89, 46), 28, 0.885, 1.36),
    "linen": ("poly_wool_herringbone", (189, 170, 135), 9, 0.87, 0.92),
}


def resize(a, w, h):
    mode = cv2.INTER_AREA if w <= a.shape[1] and h <= a.shape[0] else cv2.INTER_CUBIC
    return cv2.resize(a, (w, h), interpolation=mode)


def blur(a, s):
    return cv2.GaussianBlur(a, (0, 0), s)


@lru_cache(maxsize=12)
def scan(name):
    def load(slot, colour=False):
        path = f"scans/{name}-{slot}.jpg"
        if name == "coir":
            alias = {"Diffuse": "Color", "nor_gl": "NormalGL", "Rough": "Roughness"}
            path = f"scans/coir/Carpet015_2K-JPG_{alias[slot]}.jpg"
        a = cv2.imread(path, int(colour))
        if a is None:
            raise FileNotFoundError(path)
        return a

    y = load("Diffuse")
    n = load("nor_gl", True)
    return np.dstack((y, n[:, :, 2], n[:, :, 1], load("Rough")))


def swatch(name, j, w, h, width, height):
    # Dimensions in metres. Take a contiguous crop of the hide, avoiding
    # the centre seam, or the unjoined strip of the salvaged metal plate.
    stock = scan(name)
    if name == "fabric_leather_02":
        stock = stock[:, 847:]
    if name == "blue_metal_plate":
        stock = stock[124:1930, 693:1494]
    ppm = {
        "fabric_leather_02": 3990,
        "leather_white": 4450,
        "brown_leather": 4780,
        "black_walnut_veneer_02": 1850,
        "blue_metal_plate": 2880,
        "coir": 3140,
    }.get(name, 3072)
    oh, ow = stock.shape[:2]
    cw, ch = min(ow, max(86, round(width * ppm))), min(oh, max(90, round(height * ppm)))
    x, y = 191 * (j + 2) % (ow - cw + 1), 113 * (j + 3) % (oh - ch + 1)
    raw = stock[y : y + ch, x : x + cw]
    crop = resize(raw, w, h).astype("f")
    # +V points down the image for these KTX2 atlases, unlike a GL normal.
    crop[:, :, 1] = (crop[:, :, 1] - 127.5) / 127.5
    crop[:, :, 2] = (127.5 - crop[:, :, 2]) / 127.5
    return crop


def variation(v, minimum=1.0):
    return np.clip((v - v.mean()) / max(minimum, v.std()), -3.6, 3.6)


def perforations(c, w, h):
    # Use the gaps between actual jute warp and weft as the punch template.
    # Cutting a different strip per flute preserves the irregular edges.
    raw = scan("hessian_230")[:, :, 0].astype("f")
    pitch = 20 if c.key == "insert" else 17
    ww, hh = min(2048, w * 5), min(2048, h * 5)
    x, y = (c.j * pitch) % (2049 - ww), (c.j * 107) % (2049 - hh)
    v = resize(raw[y : y + hh, x : x + ww], w, h)
    return np.clip((-variation(v - blur(v, 2)) - 0.86) * 0.85, 0, 1)


def binding(j, h, w):
    # The full twin-needle run from the second leather scan, with the
    # adjacent folded channel. Use real punctures, never a dotted line.
    panel = scan("fabric_leather_01")[:, 420:480, 0]
    n = min(2048, h * 6)
    start = (j * 127) % (2049 - n)
    seam = resize(panel[start : start + n], w, h).astype("f")
    return np.clip((seam - np.median(seam)) * 0.019, -1, 1)


def herringbone(c, a):
    # Cut the photographed sisal at opposing inclinations. The tapered
    # binder at the outside goes under the existing piping on the mat.
    h, w = a.shape[:2]
    y, x = np.mgrid[:h, :w].astype("f")
    pitch = max(6.0, w / 13.5)
    fold = abs(x / pitch % 2 - 1)
    rise = y + (fold - 0.5) * pitch * 0.82
    yarn = cv2.remap(a, x, rise, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)
    thread = scan("poly_wool_herringbone")[:1300, 73:924, 0]
    fibres = variation(resize(thread, w, h).astype("f"))
    selvedge = (
        np.minimum.reduce((x, w - 1 - x, y, h - 1 - y)) / max(1, 0.018 * w)
    ).clip(0, 1)
    # Lay the brightest photographed cords along the chevrons.
    lift = cv2.GaussianBlur(yarn[:, :, 0], (1, 7), 1.35)
    rows = cv2.GaussianBlur(a[:, :, 0], (15, 1), 3.0)
    pile = cv2.remap(rows, x, rise, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)
    relief = 0.48 * variation(lift) + 0.66 * variation(pile) + 0.24 * fibres
    return relief * selvedge - 1.75 * (1 - selvedge)


def cut(c, w, h):
    tag = c.material
    for family in ("rib", "card", "pocket"):
        if tag.startswith(family):
            tag = family
    name, tone, contrast, roughness, strength = book[tag]
    a = swatch(name, c.j, w, h, *c.wh)
    grey, nx, ny, gloss = np.moveaxis(a, -1, 0)
    # Level diffuse residuals. No simulated lamps, specular or sky in dye.
    fine = variation(grey - blur(grey, 1.15), 1.65)
    grain = 0.56 * variation(grey, 1.2) + 0.44 * fine
    dye = grain * contrast
    height = fine * 0.053
    r = roughness + variation(gloss, 4) * 0.046
    base = np.array(tone, dtype="f")
    if c.key == "shell_hide" and c.j in (0, 1):
        base *= 0.58
        r += 0.12
    if tag in ("saddle", "rib", "pocket", "card"):
        # Compression and wear are part-local. The dye wears lighter on
        # the crown, darker at the welt, with a less rough contact strip.
        u = np.linspace(-1, 1, w, dtype="f")[None, :]
        v = np.linspace(-1, 1, h, dtype="f")[:, None]
        wear = (1 - u * u) * (1 - v * v) * np.clip(0.76 + grain * 0.22, 0, 1)
        r -= wear * (0.038 if tag == "rib" else 0.063)
        dye += wear * 7.2
        if tag in ("rib", "card"):
            holes = perforations(c, w, h)
            dye -= holes * (76 if tag == "rib" else 49)
            height -= holes * 0.46
            r += holes * 0.17
        if tag == "rib":
            # Dark leather that folds under each pressed edge.
            edge = np.abs(u) ** 6
            dye -= edge * (24 if c.j % 68 <= 10 else 25)
            r += 0.088 * edge
        local = (c.j - 27) % 38
        if (
            c.key == "shell_leather"
            and 27 <= c.j < 103
            and local in (6, 7, 18, 24, 30, 31)
        ):
            width = max(3, min(12, round(w * 0.011 / c.wh[0])))
            line = binding(c.j, h, width)
            edge = 1 if local in (6, 7, 18) else w - width - 1
            dye[:, edge : edge + width] += line * 14
            height[:, edge : edge + width] += line * 0.31
            r[:, edge : edge + width] += abs(line) * 0.13
            stress = (np.abs(u) ** 3 + np.abs(v) ** 4) * 0.5
            crease = variation(blur(grey, 0.78) - blur(grey, 4.7))
            dye += stress * crease * 6
            height += stress * crease * 0.21
        if c.key == "shell_leather" and 27 <= c.j < 103 and local >= 32:
            base *= 0.57
    elif tag == "alloy":
        brush = cv2.GaussianBlur(grey, (min(33, w // 2 * 2 + 1), 1), 6.3)
        tool = variation(brush - blur(brush, 2), 0.27)
        dye += 6.6 * tool
        height = tool * 0.044 + fine * 0.017
        r += tool * 0.041 - (0.033 if c.key == "spokes" else 0)
    elif tag == "timber":
        grain = variation(grey - blur(grey, 3.6))
        dye += grain * 10
        scratch = swatch("blue_metal_plate", c.j + 8, w, h, 0.41, 0.057)[:, :, 0]
        scuff = np.maximum(0, variation(scratch - blur(scratch, 0.9)) - 1.5)
        u = np.linspace(0, 1, w, dtype="f")[None, :]
        grip = np.maximum(
            np.exp(-(((u - 0.063) / 0.072) ** 2)), np.exp(-(((u - 0.448) / 0.063) ** 2))
        )
        dye += 12 * grip + scuff * 6
        r += grip * (scuff * 0.082 - 0.064)
        height = grain * 0.031 - scuff * 0.041
    elif tag == "coir" and c.j % 6 == 2:
        fibre = herringbone(c, a)
        dye = fibre * 36 + fine * 12
        height = fibre * 0.39
    elif c.key == "horn":
        r += 0.148
        height = fine * 0.041
    elif c.key == "gaiter":
        r += 0.237
    elif c.key == "knob":
        r -= 0.107
    # Albedo, tangent-plane gradients and roughness share the very same cut.
    colour = base + dye[:, :, None] * np.array([1, 0.84, 0.67], np.float32)
    dy, dx = np.gradient(blur(height, 0.43))
    x, y = nx * strength - dx, ny * strength - dy
    xyz = np.dstack([x, y, np.ones_like(x)])
    normal = xyz[:, :, :2] / np.linalg.norm(xyz, axis=2, keepdims=True)
    panel = np.dstack([colour, normal, np.clip(r, 0.146, 0.974)])
    if tag in ("timber", "resin") and w > 8:
        # Keep the torus and revolved fittings continuous at the seam.
        for j in range(min(9, w // 4)):
            delta = (panel[:, j] - panel[:, -1 - j]) * (0.5 - j / min(18, w // 2))
            panel[:, j] -= delta
            panel[:, -1 - j] += delta
    if c.rotate:
        panel = np.rot90(panel, 3).copy()
        panel[:, :, 3:5] = np.stack([-panel[:, :, 4], panel[:, :, 3]], axis=-1)
    return panel


def visibility(c, lit, transfer):
    # Compact and WebGL use a conservative one-channel reduction on UV0.
    # Both packers see the same normalized local island coordinates.
    a = transfer[lit.y : lit.y + lit.h, lit.x : lit.x + lit.w]
    if lit.rotate != c.rotate:
        a = np.rot90(a, 3 if c.rotate else 1)
    ao = a[:, :, 0] * 0.42 + a[:, :, 1] * 0.48 + 0.1 + a[:, :, 2] ** 2
    return resize(ao, c.w, c.h).clip(0.23, 1)


def save(slot, array, small=True):
    for suffix, pixels in (
        [("", array), ("-small", resize(array, 512, 512))] if small else [("", array)]
    ):
        order = [2, 1, 0, 3] if pixels.shape[2] == 4 else [2, 1, 0]
        assert cv2.imwrite("build/targa-" + slot + suffix + ".png", pixels[:, :, order])


def pinned(source):
    # Seat and armrest clearances can change without moving a single
    # UV0 texel. Recover the exact packed rectangles from the shipped
    # stream, using corner correspondences to detect rotated cuts.
    maps = unpack("targa-trim")
    for key, mesh in source.items():
        for j, (idx, st, wh) in enumerate(unfold(key, *mesh)):
            xy = maps[key][idx] * (S / 65535)
            corner = np.rint(xy.min(0) - 0.5).astype(int)
            size = np.rint(np.ptp(xy, 0) + 1).astype(int)
            uv = (xy - corner - 0.5) / (size - 1)
            rot = np.mean((uv[:, 0] - st[:, 1]) ** 2) < np.mean(
                (uv[:, 0] - st[:, 0]) ** 2
            )
            pattern = st[:, ::-1] if rot else st * [1, -1] + [0, 1]
            error = np.abs((pattern - uv) * (size - 1)).max()
            if error > max(0.8, size.max() * 0.12):
                raise ValueError((key, j, "lost original UV0 chart", error))
            yield Chart(
                key, j, idx, st, wh, *pigment(False, key, j), *corner, *size, rot
            )


def build():
    source = read("targa")
    charts = list(pinned(source))
    lighting, cuts = layout(source, False, palette=importance, padding=10)
    light = unpack("targa-light")
    for key, xy in cuts.items():
        assert np.array_equal(light[key], np.rint(65535 * xy)), key
    transfer = np.load("transfer.npy")
    assert transfer.shape[:2] == (S, S)
    plates = np.zeros((S, S, 7), np.uint8)
    for c, lit in zip(charts, lighting, strict=True):
        assert (c.key, c.j) == (lit.key, lit.j)
        x, y, w, h = c.x, c.y, c.w, c.h
        panel = cut(c, h, w) if c.rotate else cut(c, w, h)
        panel[:, :, 3:5] = panel[:, :, 3:5] * 0.5 + 0.5
        panel[:, :, 3:] *= 255
        layer = np.dstack([panel, visibility(c, lit, transfer) * 255])
        plates[y - PAD : y + h + PAD, x - PAD : x + w + PAD] = np.pad(
            np.rint(layer.clip(0, 255)).astype("u1"),
            [(PAD, PAD), (PAD, PAD), (0, 0)],
            mode="edge",
        )
    missing = plates[:, :, 6] == 0
    edge = distance_transform_edt(missing, return_indices=True, return_distances=False)
    plates[missing] = plates[edge[0][missing], edge[1][missing]]
    save("dye", plates[:, :, :3])
    save("nap", plates[:, :, 3:])


if __name__ == "__main__":
    build()
