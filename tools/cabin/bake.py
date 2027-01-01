"""Bake the visibility of each chart in the assembled cabin. Ray samples
share geometry across fittings, excluding roof and exterior stand-ins."""

import sys

import igl
import numpy as np
from charts import read

for car in sys.argv[1:] or ["targa", "gt"]:
    data = read(car)
    archive = {}
    for assembly in [True, False]:
        active = {
            k: v
            for k, v in data.items()
            if (k in ["steering_leather", "panel_leather", "lining"]) != assembly
        }
        if not active:
            continue
        pos = []
        norm = []
        ix = []
        start = 0
        for k, (P, N, U, I) in active.items():
            pos.append(P)
            norm.append(N)
            a, b, c = P[I].transpose(1, 0, 2)
            ix.append(I[np.linalg.norm(np.cross(b - a, c - a), axis=1) > 1.0e-13] + start)
            start += len(P)
        vertices = np.vstack(pos)
        faces = np.vstack(ix).astype(np.int64)
        normals = np.vstack(norm)
        normals /= np.maximum(np.linalg.norm(normals, axis=1)[:, None], 0.000001)
        blockage = igl.ambient_occlusion(vertices, faces, vertices + normals * 0.00058, normals, 64)
        start = 0
        for k, (p, n, u, i) in active.items():
            ao = blockage[start : start + len(p)]
            start += len(p)
            # The GLB already carries directional cavity light. Add only
            # the close-contact part of that signal for the shell.
            scale = 0.29 if k.startswith("shell_") else 0.55
            aperture = 1 - scale * np.clip(np.nan_to_num(ao), 0, 1)
            if k == "gaiter" and car == "gt":
                aperture *= 0.46 + 0.54 * np.clip(u[:, 1], 0, 1)
            archive[k] = aperture
            print(car, k, len(aperture), np.round([aperture.min(), aperture.mean()], 3))
    np.savez(car + "-ao.npz", **archive)
