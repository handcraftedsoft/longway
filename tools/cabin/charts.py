import json

import numpy as np
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components


def parts(P, I):
    a, b = I.ravel(), I[:, [1, 2, 0]].ravel()
    n, ids = connected_components(
        csr_matrix((np.ones(len(a)), (a, b)), shape=(len(P),) * 2), directed=False
    )
    rank = np.argsort(ids, kind="stable")
    blocks = np.split(rank, np.cumsum(np.bincount(ids))[:-1])
    return [idx for idx in blocks if len(idx) >= 3]


def read(car):
    obj = json.load(open(car + ".json"))
    return {
        k: tuple(
            np.array(d[a], np.int32 if a == "I" else float).reshape((-1, 2 if a == "U" else 3))
            for a in ("P", "N", "U", "I")
        )
        for k, d in obj.items()
    }
