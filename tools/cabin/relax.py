import igl
import numpy as np
from scipy.optimize import minimize


def signed(v, i):
    a, b, c = v[i].transpose(1, 0, 2)
    return (b - a)[:, 0] * (c - a)[:, 1] - (b - a)[:, 1] * (c - a)[:, 0]


def repair(uv, i, key):
    # The phone simplifier skips intermediate rows on the rolled returns.
    # Redistribute only compromised triangles within their existing gutter.
    i, groups = igl.bfs_orient(i.astype(np.int64))
    p = np.rint(uv * 65535)
    # The simplifier can detach a sliver of a rolled return except for
    # a single corner. Keep that sliver outside the straightened edge.
    uses = np.bincount(i.ravel(), minlength=len(p))
    for t in np.nonzero((np.bincount(groups)[groups] == 1) & (signed(p, i) == 0))[0]:
        ids = i[t]
        loose = ids[uses[ids] == 1]
        if len(loose) != 2:
            continue
        axis = np.ptp(p[ids], axis=0).argmin()
        touching = np.any(np.isin(i, ids), axis=1)
        inside = p[i[touching], axis].mean() - p[ids, axis].mean()
        p[loose, axis] -= np.sign(inside) * np.array([9, 18])
    q = groups
    vsgn = np.sign(np.bincount(q, signed(p, i)))[q]
    vsgn[vsgn == 0] = 1
    if np.all(signed(p, i) * vsgn > 0):
        return p / 65535
    for label in np.unique(q[signed(p, i) * vsgn <= 0]):
        mask = q == label
        group, idx = np.unique(i[mask].ravel(), return_inverse=True)
        idx = idx.reshape(-1, 3)
        orig = p[group].copy()
        signs = vsgn[mask]
        low, high = orig.min(0) - 28, orig.max(0) + 28
        coords = orig.copy()
        n = len(group)
        lengths = np.linalg.norm(np.diff(coords[idx[:, [0, 1, 2, 0]]], axis=1), axis=2).max(1)
        size = lengths.clip(15)

        # Squared hinge against flips and sub-quantum triangle altitudes.
        def cost(x):
            pts = x.reshape(-1, 2)
            disp = pts - orig
            area = signed(pts, idx) * signs / size
            bad = np.minimum(0, area - 4.8)
            value = bad @ bad + weight * np.sum(disp * disp)
            grad = weight * disp
            power = (bad * signs / size)[:, None]
            for j in range(3):
                d = (pts[idx[:, (j + 1) % 3]] - pts[idx[:, (j + 2) % 3]]) * power
                grad[:, 0] += np.bincount(idx[:, j], d[:, 1], minlength=n)
                grad[:, 1] -= np.bincount(idx[:, j], d[:, 0], minlength=n)
            return value, 2 * grad.ravel()

        for weight in [0.004, 0.000025, 1e-8]:
            r = minimize(
                cost,
                coords.ravel(),
                jac=True,
                method="L-BFGS-B",
                bounds=list(zip(low, high)) * n,
                options={"maxiter": 230, "ftol": 1.0e-12, "maxcor": 6},
            )
            coords = r.x.reshape(-1, 2)
            flat = signed(coords.round(), idx) * signs <= 0
            if not flat.any():
                break
        if flat.any():
            raise ValueError(f"Folded chart on {key} part {label}")
        p[group] = coords.round()
    return p / 65535
