"""A close-range cut of the real leather for the bolsters and headrests.
Derive seam positions in metres from the actual seat, including the curved
returns. Store the gradients in the same tangent frame as the UV0 normal.
"""

from pathlib import Path

import cv2
import numpy as np
from charts import read
from layout import S, encode, layout, swatch, validate
from scans import blur, pinned, resize, variation
from scans import swatch as photo
from scipy.ndimage import distance_transform_edt
from verify import check, unpack

KEY = "shell_leather"
PADDING = 10
# Prioritize the sides of the headrests and the outer backrest rolls.
WEIGHT = {
    6: 2.5,
    7: 2.5,
    14: 3.3,
    15: 1.6,
    16: 0.8,
    17: 3.0,
    18: 4.2,
    19: 1.5,
    20: 1.6,
    21: 3.3,
    22: 0.8,
    23: 3.0,
    24: 4.2,
    25: 1.5,
    26: 5.1,
    27: 5.1,
    28: 1.8,
    29: 4.6,
    30: 4.8,
    31: 3.4,
}


def weight(gt, key, j):
    tag, _ = swatch(gt, key, j)
    return tag, WEIGHT.get((j - 27) % 38, 0.12) if 27 <= j < 103 else 0.095


def coordinates(c, points, w, h):
    # Sample the parameter grid before packing, preserving arc length.
    u, x = np.unique(c.uv[:, 0], return_inverse=True)
    v, y = np.unique(c.uv[:, 1], return_inverse=True)
    lattice = points[np.argsort(x + y * len(u))].reshape(len(v), len(u), 3)
    X = np.interp(np.linspace(0, 1, w), u, np.arange(len(u)))
    Y = np.interp(np.linspace(1, 0, h), v, np.arange(len(v)))
    u, v = np.meshgrid(X.astype("f"), Y.astype("f"))
    return np.moveaxis(cv2.remap(lattice.astype("f"), u, v, cv2.INTER_LINEAR), -1, 0)


def creases(d, t, base, side):
    # The tucks radiate from the restrained seam, dying away across
    # the roll. Follow the actual return at the front of the cushion.
    fan = (
        [
            (0.046, 0.19),
            (0.068, 0.29),
            (0.227, -0.57),
            (0.262, -0.36),
            (0.268, -0.19),
            (0.323, -0.61),
            (0.366, -0.44),
        ]
        if base
        else [
            (-0.225, -0.43),
            (-0.208, -0.62),
            (-0.186, -0.23),
            (-0.122, -0.32),
            (0.126, 0.52),
            (0.179, 0.38),
            (0.192, 0.61),
            (0.22, 0.74),
        ]
    )
    relief = np.zeros_like(d)
    for k, (position, angle) in enumerate(fan):
        # Vary the lengths and twist of opposing panels independently.
        tilt = angle + side * (0.05 - 0.027 * k)
        length = 0.021 + 0.009 * ((k + int(base)) % 4)
        run = (t - position - side * 0.006) - d * (tilt + d * (2.1 + k * 0.57))
        radius = 0.001 + 0.00035 * (k % 3)
        gather = np.exp(-(((d + 0.012) / length) ** 2))
        ridge = 0.41 * np.exp(-(((run + 2.4 * radius) / (1.85 * radius)) ** 2))
        relief += (np.exp(-((run / radius) ** 2)) - ridge) * gather
    return relief


def press(c, points, w, h):
    local = (c.j - 27) % 38
    x, y, z = coordinates(c, points, w, h)
    centre = -0.322 if c.j < 65 else 0.322
    x = (x - centre) / 0.919
    body = photo("fabric_leather_02", c.j, w, h, *c.wh)
    fine = photo("brown_leather", c.j, w, h, *c.wh)
    dye = body[:, :, 0]
    curl = variation(dye - blur(dye, 1.5), 3.0)
    hairline = np.maximum(variation(dye - blur(dye, 5.1)) - 0.84, 0)
    # A separate, photographed split hide supplies short, sharp ridges.
    pores = variation(fine[:, :, 0] - blur(fine[:, :, 0], 1.3))
    if local in (6, 7):
        d = np.abs(x) - 0.229 + 0.012 * np.clip((-z - 0.064) / 0.08, 0, 1)
        t = (z + 0.16) + 0.36 * (y - 0.48)
        stress = np.exp(-(((z - 0.202) / 0.119) ** 2))
    else:
        rest = local >= 26
        y -= 1.090 if rest else 0.734
        z -= 0.417 if rest else 0.338
        y, z = 0.972 * y + 0.235 * z, -0.235 * y + 0.972 * z
        if rest:
            d = np.abs(x) - 0.134
            t = np.arctan2(z, y) * (0.0048 * 75 / (2 * np.pi))
            stress = np.clip(np.abs(x) / 0.147, 0, 1) ** 4
        else:
            d = np.abs(x) - 0.242 + np.maximum(abs(y) - 0.20, 0) ** 2 * 3.7
            t = y
            stress = np.clip((np.abs(y) - 0.125) / 0.138, 0, 1)
    # The compressed channel and two rows of saddler's thread share
    # the same path through adjacent faces. Dimensions are in metres.
    tuck = creases(d, t, local in (6, 7), np.sign(x)) if local < 26 else 0
    mm = d * 1000
    fold = np.exp(-((mm / 1.35) ** 2))
    line = np.exp(-(((np.abs(mm) - 3.45) / 0.83) ** 2))
    puncture = (np.cos((2 * np.pi / 0.0048) * t) + 1) * 0.5
    stitch = line * (1 - puncture**2)
    stress = np.minimum(1, stress + np.exp(-((mm / 19) ** 2)) * 0.43)
    contour = (hairline * 0.105 - curl * 0.062) * (1 + 1.7 * stress)
    height = stitch * 0.56 - fold * 1.08 - line * puncture * 0.5 - contour - tuck * 0.56
    dy, dx = np.gradient(blur(height, 0.49))
    xy = body[:, :, 1:3] * 1.17 + fine[:, :, 1:3] * 0.81 - np.dstack([dx, dy])
    tone = 0.48 + 0.022 * pores + 0.032 * curl + 0.048 * hairline * (stress + 0.65)
    tone += stitch * 0.61 - fold * 0.39 - puncture * line * 0.31 - tuck * 0.095
    rough = 0.459 + variation(body[:, :, 3]) * 0.058 - 0.048 * hairline + stress * 0.05
    rough += 0.11 * fold + 0.14 * stitch + tuck * 0.09
    return np.dstack([xy, tone, rough])


def build():
    src = read("targa")
    batch = {KEY: src[KEY]}
    charts, uv2 = layout(batch, False, palette=weight, padding=PADDING)
    validate(batch, uv2)
    base = {c.j: c for c in pinned(src) if c.key == KEY}
    data = np.zeros((S, S, 4), np.float32)
    for c in charts:
        x, y, w, h = c.x, c.y, c.w, c.h
        if c.density < 0.2:
            panel = np.empty((h, w, 4), dtype="f")
            panel[:] = (0, 0, 0.48, 0.51)
        else:
            points = src[KEY][0][c.vertices]
            panel = press(c, points, h, w) if c.rotate else press(c, points, w, h)
            if base[c.j].rotate:
                panel[:, :, :2] = np.stack([-panel[:, :, 1], panel[:, :, 0]], axis=-1)
            if c.rotate:
                panel = np.rot90(panel, 3)
        panel[:, :, :2] = panel[:, :, :2] * 0.5 + 0.5
        p = PADDING
        data[y - p : y + h + p, x - p : x + w + p] = np.pad(
            panel, [(p, p), (p, p), (0, 0)], mode="edge"
        )
    missing = data[:, :, 3] == 0
    edge = distance_transform_edt(missing, return_indices=True, return_distances=False)
    data[missing] = data[edge[0][missing], edge[1][missing]]
    plate = np.rint(resize(data, 1024, 1024).clip(0.015, 0.985) * 255).astype("u1")
    assert cv2.imwrite("build/targa-grain.png", plate[:, :, [2, 1, 0, 3]])
    cuts = {k: v / 65535 for k, v in unpack("targa-light").items()}
    cuts["seat_grain"] = uv2[KEY]
    encode(Path("build/targa-light.bin"), cuts)
    if check("targa", False, "targa-light"):
        raise ValueError("Overlapping light or bolster cuts")


if __name__ == "__main__":
    build()
