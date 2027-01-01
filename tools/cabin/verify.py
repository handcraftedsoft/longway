"""Check packed integer triangles, including non-indexed bevels and holes."""

import gzip
import json
import sys
from pathlib import Path

import numpy as np
import shapely
from charts import read


def unpack(name):
    b = gzip.decompress(Path("build/" + name + ".bin").read_bytes())
    start = 4 + int.from_bytes(b[:4], "little")
    counts = json.loads(b[4:start])
    v = np.frombuffer(b, dtype="<u2", offset=start).reshape(-1, 2).astype(np.int64)
    assert len(v) == sum(counts.values())
    return dict(zip(counts, np.split(v, np.cumsum(list(counts.values()))[:-1])))


def check(car, lite, name=None):
    name = name or car + "-trim" + ("-gl" if lite else "")
    cuts = unpack(name)
    data = read(car + ("-lite" if lite else ""))
    if lite:
        data.update(read(car + "-phone"))
    relief = cuts.pop("seat_grain", None) if name == "targa-light" else None
    bad = check_triangles(name, data, cuts)
    if relief is not None:
        key = "shell_leather"
        bad += check_triangles("seat_grain", {key: data[key]}, {key: relief})
    return bad


def check_triangles(name, data, cuts):
    assert cuts.keys() == data.keys()
    count = bad = 0
    tris = []
    parts = []
    for k, (_, _, _, index) in data.items():
        v = cuts[k]
        assert len(v) == len(data[k][0]), (name, k, "vertex count")
        assert v.min() > 0 and v.max() < 65535
        xy = v[index]
        a, b, c = xy.transpose(1, 0, 2)
        d = (b - a)[:, 0] * (c - a)[:, 1] - (c - a)[:, 0] * (b - a)[:, 1]
        assert not (d == 0).any(), (name, k, "flat", len(d[d == 0]))
        tris.append(xy)
        parts.extend([k] * len(index))
        count += len(index)
    # Two convex triangles have positive intersection area iff neither
    # has an edge separating them. Test with exact int64 dot products.
    t = np.vstack(tris)
    poly = shapely.polygons(t)
    a, b = shapely.STRtree(poly).query(poly)
    a, b = a[a < b], b[a < b]
    for i in range(0, len(a), 120000):
        ids = slice(i, i + 120000)
        u, v = t[a[ids]], t[b[ids]]

        def separates(p, q):
            e = np.roll(p, -1, axis=1) - p
            f = np.roll(p, 1, axis=1) - p
            sign = np.sign(e[:, :, 0] * f[:, :, 1] - e[:, :, 1] * f[:, :, 0])
            x = q[:, None, :, :] - p[:, :, None, :]
            z = (e[:, :, None, 0] * x[:, :, :, 1] - e[:, :, None, 1] * x[:, :, :, 0]) * sign[:, :, None]
            return (z <= 0).all(axis=2).any(axis=1)

        overlaps = ~(separates(u, v) | separates(v, u))
        if overlaps.any():
            for x, y in zip(a[ids][overlaps][:4], b[ids][overlaps][:4]):
                print(name, parts[x], parts[y], x, y)
            bad += overlaps.sum()
    print(name, count, "faces,", bad, "overlap pairs", flush=True)
    return bad


if __name__ == "__main__":
    sys.exit(int(sum(check(car, lite) for car in ["targa", "gt"] for lite in [False, True]) > 0))
