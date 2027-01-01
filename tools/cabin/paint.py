"""Paint the non-overlapping charts using the delit source plates.
No procedural pattern synthesis or post-projection in the game shader.
"""

import functools
import json
import sys

import cv2
import numpy as np
import scipy.spatial
from charts import read
from layout import PAD, S, layout
from PIL import Image
from scipy.interpolate import LinearNDInterpolator
from scipy.ndimage import distance_transform_edt
from scipy.spatial import cKDTree

cv2.setNumThreads(2)


def rgb(name):
    return np.asarray(Image.open("raw/" + name + ".png").convert("RGB"), np.float32)


def plate(a, i):
    x, y = (i % 2) * 512, (i // 2) * 512
    return a[y + 6 : y + 506, x + 6 : x + 506]


def resize(a, w, h):
    return cv2.resize(
        a,
        (w, h),
        interpolation=cv2.INTER_AREA if h <= a.shape[0] and w <= a.shape[1] else cv2.INTER_CUBIC,
    )


def recolor(a, tone, contrast=1):
    a = a.astype(np.float32)
    center = a.mean(axis=(0, 1))
    return np.clip((a - center) * contrast + np.array(tone, np.float32), 0, 255)


def sources(car):
    gt = car == "gt"
    leather = rgb("saddle")
    cream = rgb("vellum")
    fittings = rgb("sundries")
    weave = rgb("loom")
    cloth = rgb("tailoring")
    door = rgb(car + "-cards")
    # Delit palettes, fitted below the windscreen in the same exposure.
    data = {
        "saddle": (plate(cloth, 1), [178, 101, 47], 0.42, 0.51),
        "cream": (plate(cream, 1), [241, 210, 160], 0.51, 0.49),
        "tan": (plate(cream, 1), [222, 174, 116], 0.45, 0.53),
        "welt": (plate(leather, 1), [180, 126, 74] if gt else [124, 67, 34], 0.53, 0.72),
        "ink": (plate(leather, 3), [30, 29, 29], 0.62, 0.5),
        "chocolate": (plate(cream, 3), [78, 47, 33], 0.84, 0.48),
        "flutes": (cream[5:508, 5:507], [223, 175, 116], 0.48, 0.87),
        "wood": (plate(fittings, 0), [133, 64, 28] if gt else [161, 88, 39], 0.215, 0.25),
        "alloy": (plate(cloth, 3), [202, 199, 190], 0.337, 0.29),
        "resin": (plate(fittings, 2), [25, 23, 20], 0.29, 0.16),
        "rubber": (plate(fittings, 3), [52, 44, 38] if gt else [42, 40, 38], 0.74, 1.02),
        "clay": (plate(fittings, 3), [149, 106, 71], 0.77, 1.03),
        "coir": (plate(cloth, 0), [139, 97, 55], 0.88, 0.88),
        "pile": (plate(weave, 1), [200, 161, 114], 0.91, 0.73),
        "linen": (plate(weave, 2), [193, 176, 145], 0.83, 0.96),
        "darkpile": (plate(cloth, 2), [46, 41, 37], 0.91, 0.76),
    }
    for i in range(6):
        data["rib" + str(i)] = (leather[5:507, max(3, i * 85) : 85 * i + 85], [182, 102, 49], 0.45, 0.86)
    for i, side in enumerate("LR"):
        data["card" + side] = (
            door[13 + i * 352 : 348 + i * 352, 12:1011],
            [242, 217, 178] if gt else [176, 99, 50],
            0.54,
            0.94,
        )
        data["pocket" + side] = (
            door[718:1011, 13 + i * 507 : 502 + i * 507],
            [175, 101, 55],
            0.54,
            0.98,
        )
    data["glove"] = (door[718:1011, 13:502], [231, 186, 135], 0.51, 0.91)
    data["pouch"] = (door[718:1011, 521:1009], [215, 165, 109], 0.57, 1.36)
    cuts = rgb("dash-cuts")

    def add(name, top, bottom, tint, rough, bump):
        data[name] = (cuts[top:bottom, 8:1016], tint, rough, bump)

    add(
        "timber",
        107 if gt else 6,
        198 if gt else 98,
        [146, 59, 18] if gt else [148, 71, 27],
        0.197,
        0.19,
    )
    add("pebble", 208, 446, [34, 32, 30], 0.665, 0.60)
    add("nap", 456, 692, [91, 55, 36], 0.85, 0.52)
    add("sill", 702, 854, [240, 201, 151], 0.50, 0.48)
    add("blackroll", 864, 1017, [36, 33, 30], 0.53, 0.86)
    return data


# Access each island once. Pressure/break-up comes from the source
# fibre or pore luminance, not a synthetic noise field.
@functools.lru_cache(maxsize=2)
def grain(key):
    file = json.load(open("source-grain.json"))[key]
    return np.asarray(Image.open(file).convert("RGB"), np.float32)[:, :, 0]


def pigment(c, materials):
    w, h = (c.h, c.w) if c.rotate else (c.w, c.h)
    tag = c.material
    image, hue, roughness, height = materials[tag]
    if tag in [
        "saddle",
        "tan",
        "cream",
        "welt",
        "resin",
        "chocolate",
        "ink",
        "linen",
        "alloy",
        "pile",
        "darkpile",
    ]:
        # Different cuts from the same bolt, without repeated coordinates.
        H, W = image.shape[:2]
        cw, ch = min(max(140, round(w * 1.82)), W), min(max(144, round(h * 1.82)), H)
        u, v = c.j * 73 % (W - cw + 1), c.j * 91 % (H - ch + 1)
        image = image[v : v + ch, u : u + cw]
    if tag == "rubber" and c.key == "heel":
        image = image[:, 40:477]
    # Inset seats and the door skins have their own fixed seam orientation.
    panel = resize(image, w, h)
    if tag == "cardR" or (c.key == "shell_tan" and c.j in [50, 58]):
        panel = panel[:, ::-1]
    if c.key == "shell_tan" and c.j in [7, 50]:
        panel = panel[::-1]
    if c.key == "coir" and c.j > 5:
        panel = panel[::-1, ::-1]
    if tag in ["timber", "wood", "resin"]:
        # Bring the two ends of the wrapped rim or cap to the same hue.
        panel = panel.copy()
        for i in range(max(1, min(w // 6, 10))):
            bias = (1.0 - i / min(w / 6, 10)) * 0.5
            L, R = panel[:, i].copy(), panel[:, -i - 1].copy()
            panel[:, i] = L + bias * (R - L)
            panel[:, -i - 1] = R + bias * (L - R)
    if c.rotate:
        panel = np.rot90(panel, 3)
    # Keep dark grain in the seat channels. Take broad residual illumination
    # out of smooth swatches before remapping them into the cabin palette.
    gray = panel @ np.array([0.265, 0.632, 0.103], np.float32)
    micro = gray - cv2.GaussianBlur(gray, (0, 0), 0.96)
    if tag in ["saddle", "ink", "resin", "cream", "tan", "alloy", "pile", "chocolate", "linen"]:
        panel = panel + micro[:, :, None] * 0.29
    # Fine finishes have very little diffuse contrast in raking sun.
    # The short grain reads through the specular response.
    contrast = {
        "resin": 0.52,
        "wood": 0.74,
        "saddle": 0.74,
        "pile": 0.42,
        "darkpile": 0.47,
        "alloy": 0.43,
        "cream": 0.55,
        "tan": 0.54,
        "ink": 0.47,
        "chocolate": 0.6,
        "linen": 0.83,
        "timber": 0.73,
        "nap": 0.8,
        "blackroll": 0.6,
        "sill": 0.79,
        "coir": 0.68,
    }
    a = recolor(panel, hue, contrast.get(tag, 0.78 if tag.startswith("rib") else 0.94))
    detail = gray - cv2.GaussianBlur(gray, (0, 0), 3.4)
    height *= contrast.get(tag, 1.0) ** 0.5
    bump = (0.59 * micro + 0.41 * detail) * height
    slope = cv2.GaussianBlur(bump, (0, 0), 0.49)
    dy, dx = np.gradient(slope * 0.012)
    r = np.clip(roughness - 0.00167 * detail - 0.00117 * micro, 0.14, 0.981)
    if "grain" in materials and tag in ("timber", "tan", "flutes", "cream", "pouch", "glove", "sill"):
        sample = resize(grain(0 if tag == "timber" else 1), c.w, c.h)
        r += (sample - sample.mean()) * 0.00052
    if c.key == "gaiter" and tag == "resin":
        r += 0.24
    if c.key == "horn":
        r += 0.055
    if c.key == "knob":
        r *= 0.88
    if c.key == "spokes":
        r *= 0.85
    ao = 1 + np.minimum(detail, 0) * 0.0025 * height
    return a, np.stack([-dx, -dy, r, ao], -1)


def irradiance(c, uv, values):
    values = values[c.vertices]
    if values.max() - values.min() < 0.025:
        return np.mean(values)
    coord = np.rint(uv[c.vertices] * 65535).astype(float) / 65535 * S - [c.x + 0.5, c.y + 0.5]
    h, w = c.h, c.w
    # Weld coincident samples on non-indexed bevels and stampings.
    v, idx, inv = np.unique(coord, axis=0, return_index=True, return_inverse=True)
    illum = np.bincount(inv, values) / np.bincount(inv)
    y, x = np.mgrid[:h, :w]
    try:
        f = LinearNDInterpolator(v, illum)
        surface = f(x, y)
        miss = np.isnan(surface)
        if np.any(miss):
            _, nn = cKDTree(v).query(np.c_[x[miss], y[miss]])
            surface[miss] = illum[nn]
        return cv2.GaussianBlur(surface.astype(np.float32), (0, 0), 1.4)
    except scipy.spatial.QhullError:
        return float(np.mean(values))


def paint(car):
    src = read(car)
    charts, cuts = layout(src, car == "gt")
    materials = sources(car)
    if car == "gt":
        materials["grain"] = True
    maps = np.zeros((S, S, 7), np.float32)
    ao = np.load(car + "-ao.npz")
    for c in charts:
        a, s = pigment(c, materials)
        visibility = irradiance(c, cuts[c.key], ao[c.key])
        s[:, :, 3] *= visibility
        xy = s[:, :, :2]
        xy /= np.sqrt(1 + (xy * xy).sum(-1, keepdims=True))
        s[:, :, :2] = 0.5 + 0.5 * xy
        data = np.dstack([a, s * 255])
        x, y, w, h = c.x, c.y, c.w, c.h
        maps[y - PAD : y + h + PAD, x - PAD : x + w + PAD] = np.pad(
            data, [(PAD, PAD), (PAD, PAD), (0, 0)], mode="edge"
        )
    maps = maps.clip(0, 255).round().astype(np.uint8)
    empty = maps[:, :, 6] == 0
    maps[empty, 3:] = [128, 128, 155, 230]
    # Dilate the last edge texel into unused atlas space for the deep mips.
    if empty.any():
        edge = distance_transform_edt(empty, return_indices=True, return_distances=False)
        maps[empty] = maps[edge[0][empty], edge[1][empty]]
    for name, data in [("dye", maps[:, :, :3]), ("nap", maps[:, :, 3:])]:
        Image.fromarray(data).save("build/" + car + "-" + name + ".png")
        Image.fromarray(resize(data, 512, 512)).save("build/" + car + "-" + name + "-small.png")
    return charts, cuts


if __name__ == "__main__":
    for car in sys.argv[1:] or ["targa", "gt"]:
        paint(car)
