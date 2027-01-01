"""Repack the coachwork's parametric charts, correcting arc length on returns.
Coordinates are 16-bit, top-left origin for KTX2. All charts own a gutter.
"""

import gzip
import json
import math
import struct
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import rectpack
from charts import parts, read
from relax import repair
from scipy.spatial import cKDTree

S = 2048
PAD = 7


def fit(u):
    return (u - u.min(0)) / np.maximum(1.0e-10, np.ptp(u, axis=0))


def stamped(P, N, U, blades=True):
    # The stamped plates have non-indexed caps and edge quads with
    # seven bevel steps. Split each cap and open the perimeter strips.
    ids = np.arange(len(P)).reshape(3 if blades else 1, -1)
    for side in ids:
        cut = np.where(U[side, 1] > 0.5)[0][0]
        for cap in np.split(side[:cut], 2):
            yield cap, fit(U[cap]), np.ptp(U[cap], axis=0)
        bands = side[cut:].reshape(-1, 7, 6)
        # Distance around all contours including the drilled holes.
        lengths = np.linalg.norm(P[bands[:, 0, 1]] - P[bands[:, 0, 0]], axis=1)
        run = np.cumsum(np.r_[0, lengths.clip(0.00048)])
        u = (np.arange(6) == 1) | (np.arange(6) == 3) | (np.arange(6) == 4)
        v = [0, 0, 1, 0, 1, 1]
        uu = run[np.arange(len(bands))[:, None, None] + u] / run[-1]
        vv = (np.arange(7)[None, :, None] + v) / 7
        yield (
            bands.ravel(),
            np.stack(np.broadcast_arrays(uu, vv), -1).reshape(-1, 2),
            (run[-1], 0.009 if blades else 0.066),
        )


def unfold(key, P, N, U, I):
    if key in ["spokes", "recess"]:
        yield from stamped(P, N, U, key == "spokes")
        return
    for j, ids in enumerate([np.arange(len(P))] if key == "knob" else parts(P, I)):
        p = P[ids]
        u = U[ids].copy()
        if key == "gaiter" and len(ids) == 4559:
            # Old V stores openness inside the folds, not a coordinate.
            u[:, 1] = np.arange(len(ids)) % 47
        if len(ids) == 36 and not key.startswith(("shell_", "panel_", "steering_")):
            # RoundedBox collapses UVs on the narrow faces of the roll.
            u = np.stack([np.tile(np.arange(6), 6), np.repeat(np.arange(5, -1, -1), 6)], 1)
        ux, x = np.unique(u[:, 0], return_inverse=True)
        uy, y = np.unique(u[:, 1], return_inverse=True)
        if len(ux) * len(uy) == len(p) and len(set(zip(x, y))) == len(p):
            grid = p[np.argsort(x + y * len(ux))].reshape(len(uy), len(ux), 3)

            def dist(d, grid=grid):
                r = np.linalg.norm(np.diff(grid, axis=d), axis=2).mean(axis=1 - d)
                return np.r_[0, r.clip(r.sum() * min(0.008, 0.5 / len(r)) + 1e-8).cumsum()]

            X, Y = dist(1), dist(0)
            u = np.c_[X[x], Y[y]]
            if key == "shell_tan" and j in [7, 15, 50, 58, 29, 72]:
                u[:, 0] = x * X[-1] / x.max()
            dim = X[-1], Y[-1]
        else:
            # Planar triangulated trim and punched grille.
            dim = np.ptp(p, axis=0)[[0, 2]]
            if min(dim) < 1e-5:
                raise ValueError((key, j, dim))
        yield ids, fit(u), dim


def swatch(gt, key, j):
    # weights are relative texels per metre. Side returns are real charts.
    if key == "shell_leather":
        if gt:
            return ("chocolate", 0.36) if 38 <= j <= 45 else ("ink", 0.125)
        if 27 <= j <= 102:
            local = (j - 27) % 38
            return "saddle", (0.88 if local in [6, 7, 12, 18, 24, 29, 30, 31] else 0.46)
        if 9 <= j <= 14 or 18 <= j <= 23:
            return "saddle", (0.36 if j in [10, 18] else 0.13)
        return "ink", 0.27 if j >= 103 else 0.145
    if key == "shell_hide":
        if gt:
            return "ink", 0.16
        k = j - 2
        if 0 <= k < 136:
            k %= 68
            if k < 9:
                return "rib" + str(k % 6), 1.48
            if 11 <= k < 65:
                return (
                    ("rib" + str(((k - 11) // 6) % 6), 1.62) if (k - 11) % 6 == 4 else ("saddle", 0.46)
                )
            return "welt", 0.3
        return ("darkpile", 0.78 if j == 141 else 0.38) if j >= 138 else ("ink", 0.23)
    if key == "shell_tan":
        if j >= 86:
            return ("cream", 0.94 if j == 89 else 0.47)
        local = j % 43
        if local in [7, 15]:
            return "flutes", 1.39
        if local in [6, 14]:
            return "tan", 0.72
        if local == 31 or local == 30:
            return "cream", 0.62
        if local == 29:
            return ("cardL" if j < 43 else "cardR"), 1.29
        if local == 28:
            return "cream", 0.58
        if local in [42, 20]:
            return "tan", 0.96
        if local in [8, 9, 10, 11, 12, 13, 16, 17, 18, 19, 21]:
            return "tan", 0.53
        return "cream", (0.28 if local >= 22 else 0.19)
    if key == "shell_welt":
        return "welt", 0.25
    if key == "panel_leather":
        return "linen", 0.29
    if key == "steering_leather":
        return ("timber", 0.62) if j == 0 else ("resin", 0.33)
    if key == "recess":
        return "ink", 1.15 if j == 1 else 0.21
    if key == "radio":
        return "alloy", 1.21
    if key == "padding":
        return "ink", 0.47
    if key == "rim":
        return "timber", 2.24
    if key == "spokes":
        return "alloy", 2.16 if j % 3 == 1 else 1.05
    if key == "horn":
        return "resin", 2.25
    if key == "knob":
        return "wood" if gt else "resin", 2.19
    if key == "gaiter":
        return "cream" if gt else "resin", 1.52
    if key == "pouch":
        return "pouch", 1.12
    if key == "glovebox":
        return ("glove", 1.43) if j == 10 else ("tan", 0.71)
    if key == "lining":
        return "linen", 0.57
    if key == "binnacle":
        return "blackroll", 1.48
    if key == "cards":
        return "saddle", 0.44 if j % 6 == 4 else 0.16
    if key == "insert":
        return (("cardL" if j == 4 else "cardR"), 1.14) if j % 6 == 4 else ("saddle", 0.2)
    if key == "pockets":
        if j in (22, 28, 53, 59):
            return ("pocketR" if j % 31 == 28 else "pocketL"), 1.07
        return "saddle", 0.54
    if key == "carpet":
        return "pile" if gt else "darkpile", (0.51 if j % 6 in [2, 4] else 0.19)
    if key == "coir":
        return "coir", 0.875 if j % 6 == 2 else 0.23
    if key == "heel":
        return "clay" if gt else "rubber", 0.77 if j % 6 == 2 else 0.16
    if key == "dashboard":
        if gt and j == 2:
            return "nap", 1.36
        if not gt and j in [4, 7]:
            return "pebble", 1.21
        if gt:
            return ("chocolate", 1.36 if j in [2, 4] else 0.61) if j < 8 else ("ink", 0.54)
        return "ink", 1.21 if j in [4, 6, 7] else 0.28
    if key == "alloy":
        return "alloy", 1.0
    if key == "fascia":
        if not gt:
            return "alloy", 1.32 if j % 6 == 4 else 0.24
        if j == 4:
            return "sill", 1.32
        return "cream", (0.66 if j > 30 or j % 6 == 4 else 0.23)
    if key == "roll":
        return "blackroll" if j % 6 == 4 else "ink", 0.79 if j % 6 == 4 else 0.36
    raise ValueError(key)


@dataclass
class Chart:
    key: str
    j: int
    vertices: np.ndarray
    uv: np.ndarray
    wh: tuple
    material: str
    density: float
    x: int = 0
    y: int = 0
    w: int = 0
    h: int = 0
    rotate: bool = False

    def dims(self, scale, padding=PAD):
        return tuple(4 * math.ceil((max(8, x * self.density * scale) + padding * 2) / 4) for x in self.wh)


def layout(src, gt, *, palette=swatch, padding=PAD):
    charts = [
        Chart(key, j, v, st, wh, *palette(gt, key, j))
        for key, data in src.items()
        for j, (v, st, wh) in enumerate(unfold(key, *data))
    ]

    def pack(scale):
        r = rectpack.newPacker(
            pack_algo=rectpack.GuillotineBssfSas, sort_algo=rectpack.SORT_LSIDE, rotation=True
        )
        r.add_bin(S, S)
        for i, c in enumerate(charts):
            r.add_rect(*c.dims(scale, padding), rid=i)
        r.pack()
        return r.rect_list()

    lo, hi = 240, 760
    while hi > lo + 1:
        m = (hi + lo) // 2
        if len(pack(m)) == len(charts):
            lo = m
        else:
            hi = m
    pts = pack(lo)
    assert len(pts) == len(charts), (lo, len(pts), len(charts))
    occupied = np.zeros((S, S), np.uint8)
    cuts = {key: np.zeros_like(U) for key, (_, _, U, _) in src.items()}
    for _, x, y, w, h, i in pts:
        c = charts[i]
        c.x = x + padding
        c.y = y + padding
        c.w = w - 2 * padding
        c.h = h - 2 * padding
        c.rotate = c.dims(lo, padding)[0] != w
        occupied[y : y + h, x : x + w] += 1
        u, v = c.uv.T
        uv = np.c_[v, u] if c.rotate else np.c_[u, 1 - v]
        flat = (uv * [c.w - 1, c.h - 1] + [c.x + 0.5, c.y + 0.5]) / S
        if c.key in ("spokes", "recess") and c.j % 3 != 2:
            # Triangulation of a drilled sheet includes skinny triangles
            # tangent to the holes. Weld before fitting the quantized cap.
            points, remap = np.unique(flat, axis=0, return_inverse=True)
            flat = repair(points, remap.reshape(-1, 3), c.key)[remap]
        cuts[c.key][c.vertices] = flat
    assert occupied.max() == 1
    print(
        "density",
        lo,
        "charts",
        len(charts),
        "utilization",
        round(occupied.mean() * 100, 2),
        "ink",
        round(100 * sum(c.w * c.h for c in charts) / S**2, 1),
    )
    return charts, cuts


def validate(src, cuts):
    # Recheck after quantization, including thin returns.
    count = bad = 0
    for k, v in cuts.items():
        i = src[k][3]
        assert ((v > 0) & (v < 1)).all(), (k, (v == 0).sum())
        a, b, c = np.rint(v * 65535)[i].transpose(1, 0, 2)
        z = np.abs((a - b)[:, 0] * (a - c)[:, 1] - (a - b)[:, 1] * (a - c)[:, 0])
        if (z == 0).any():
            raise ValueError(f"{k} contains collapsed UV triangles")
        count += len(i)
        bad += (z == 0).sum()
    assert not bad
    print(count, "triangles")


def encode(file, cuts):
    header = json.dumps({k: len(v) for k, v in cuts.items()}, separators=(",", ":")).encode()
    header += b" " * (-len(header) % 4)
    blob = struct.pack("<I", len(header)) + header
    for uv in cuts.values():
        blob += np.rint(65535 * uv).astype("<u2").tobytes()
    file.write_bytes(gzip.compress(blob, compresslevel=9, mtime=0))


def reduced(src, lite, cuts):
    # Simplified cars retain a subset of the original (position,UV)
    # pairs. Neither position nor UV alone can disambiguate the seams.
    out = {}
    for k, (p, n, u, i) in lite.items():
        P, N, U, I = src[k]
        tree = cKDTree(np.c_[P, U * 0.4, N * 0.02])
        _, ix = tree.query(np.c_[p, u * 0.4, n * 0.02])
        src_parts = parts(P, I)
        ids = np.zeros(len(P), np.int32)
        for j, vertices in enumerate(src_parts):
            ids[vertices] = j
        # Coincident rounded box corners can even have matching normals.
        # Classify whole connected panels before transferring the cuts.
        for comp in parts(p, i):
            matched = ids[ix[comp]]
            chart = np.bincount(matched).argmax()
            ambiguous = comp[matched != chart]
            if not len(ambiguous):
                continue
            sv = src_parts[chart]
            local = cKDTree(np.c_[P[sv], U[sv] * 0.4, N[sv] * 0.02])
            dist, ix2 = local.query(np.c_[p[ambiguous], u[ambiguous] * 0.4, n[ambiguous] * 0.02])
            assert dist.max() < 0.00001, (k, dist.max())
            ix[ambiguous] = sv[ix2]
        assert not np.any(np.ptp(ids[ix[i]], 1))
        out[k] = repair(cuts[k][ix], i, k)
    return out


if __name__ == "__main__":
    Path("build").mkdir(exist_ok=True)
    for car in ["targa", "gt"]:
        obj = read(car)
        charts, cuts = layout(obj, car == "gt")
        validate(obj, cuts)
        encode(Path("build/" + car + "-trim.bin"), cuts)
        lite = read(car + "-lite")
        small = reduced(obj, lite, cuts)
        validate(lite, small)
        box = cuts["fascia" if car == "gt" else "dashboard"][:216].reshape(6, 36, 2)
        small["front"] = box[:, [0, 5, 30, 35], :].reshape(24, 2)
        small["rim"] = cuts["rim"].reshape(25, 225, 2)[::2, ::4].reshape(-1, 2)
        small["horn"] = cuts["horn"].reshape(73, -1, 2)[::3].reshape(-1, 2)
        detail = read(car + "-phone")
        _, _, plate, indices = detail["blade0"]
        for c in charts:
            if c.key == "spokes" and c.j % 3 == 1:
                uv0 = obj["spokes"][2][c.vertices]
                u, v = np.clip((plate - uv0.min(0)) / np.ptp(uv0, axis=0), 0, 1).T
                st = np.c_[v, u] if c.rotate else np.c_[u, 1 - v]
                uv = (st * [c.w - 1, c.h - 1] + [c.x + 0.5, c.y + 0.5]) / S
                small["blade" + str(c.j // 3)] = repair(uv, indices, "blade")
        if car == "targa":
            small["gaiter"] = cuts["gaiter"]
            small["knob"] = cuts["knob"]
        encode(Path("build/" + car + "-trim-gl.bin"), small)
        for c in charts:
            if c.w * c.h >= 75000 or c.key in ["rim", "horn"]:
                print(f"{c.key:<17} {c.j:2d} {c.material:<10} {c.w:3d} {c.h:3d}")
