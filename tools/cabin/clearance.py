"""Inspect both seat wells in a targa-export.mjs work directory (metres)."""

import json
from pathlib import Path

import igl
import numpy as np
from charts import parts, read
from igl.copyleft.cgal import intersect_other


def cushions(data, side):
    # The exported leather also contains the rear shelf, tunnel and seals.
    # Keep whole connected pieces within the front seat envelope so a face
    # that crosses the armrest is never clipped at the door boundary.
    triangles = []
    for key in ("shell_leather", "shell_hide"):
        p, _, _, faces = data[key]
        local = p * [side, 1, 1]
        pieces = [
            v
            for v in parts(p, faces)
            if (local[v].min(0) > [0.064, 0.34, -0.17]).all()
            and (local[v].max(0) < [0.615, 1.17, 0.518]).all()
        ]
        # Fail closed if the upholstery layout changes and needs a new
        # selection, including the fine welt and the separate headrest.
        expected = 32 if key == "shell_leather" else 68
        if len(pieces) != expected:
            raise ValueError(f"Recheck {key} seat selection ({len(pieces)} parts)")
        indices = np.concatenate(pieces)
        triangles.append(p[faces[np.isin(faces[:, 0], indices)]])
    return np.concatenate(triangles)


def beside(data, fittings, side):
    for key in ("cards", "insert", "pockets", "padding"):
        p, _, _, faces = data[key]
        t = p[faces]
        yield key, t[(side * t[:, :, 0] > 0.485).any(1)]

    groups = {"sill": [], "fittings": []}
    for obj in fittings:
        p = np.reshape(obj["P"], (-1, 3))
        t = p[np.reshape(obj["I"], (-1, 3))]
        local = t * [side, 1, 1]
        # Keep every triangle whose bounds touch the outer seat well.
        keep = (local.max(1) > [0.49, 0.32, -0.23]).all(1)
        keep &= (local.min(1) < [0.751, 1.17, 0.585]).all(1)
        groups["sill" if obj["name"] == "shell_ivory" else "fittings"].append(t[keep])
    for key, pieces in groups.items():
        yield key, np.concatenate(pieces)


def indexed(triangles):
    points, ids = np.unique(triangles.reshape(-1, 3), axis=0, return_inverse=True)
    return points, ids.reshape(-1, 3).astype(np.int64)


def inspect(seat, other):
    # Intersection counts use entire triangles. The reported clearance
    # samples vertices against opposite faces in both directions. It is
    # an estimate since the closest pair can also lie on two edges.
    p, i = seat
    q, j = indexed(other)
    if not len(j):
        raise ValueError("Missing door geometry")
    pairs, *_ = intersect_other(p, i, q, j, detect_only=True, cutoff=100000)
    distance = 0
    if not len(pairs):
        a = igl.point_mesh_squared_distance(p, q, j)[0]
        b = igl.point_mesh_squared_distance(q, p, i)[0]
        distance = np.sqrt(min(a.min(), b.min()))
    return {"pairs": len(pairs), "sampled_mm": round(1000 * float(distance), 2)}


def check():
    data = read("targa")
    fittings = json.loads(Path("occluders.json").read_text())
    report = {}
    for side, name in [(-1, "driver"), (1, "passenger")]:
        seat = indexed(cushions(data, side))
        report[name] = {key: inspect(seat, t) for key, t in beside(data, fittings, side)}
    return report


if __name__ == "__main__":
    report = check()
    print(json.dumps(report, indent=2))
    raise SystemExit(int(any(r["pairs"] for s in report.values() for r in s.values())))
