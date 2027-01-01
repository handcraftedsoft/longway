"""Build the second Targa vertex stream and Cycles scene inputs.
UV0 is pinned to the shipping, quantized atlas. UV1 gets an independent
packing, with enough sampling on the tight channels between flutes.
"""

import json
from pathlib import Path

import numpy as np
from charts import read
from layout import encode, layout, swatch, validate
from verify import check, unpack


def importance(gt, key, j):
    mat, weight = swatch(gt, key, j)
    if key in ("horn", "rim", "spokes", "radio"):
        weight *= 1.24 if key == "spokes" else 0.52
    if key in ("coir", "carpet", "pockets", "cards", "heel"):
        weight *= 1.34
    if key == "shell_leather" and 27 <= j < 103:
        weight *= 1.23
    if key == "shell_hide" and mat.startswith("rib"):
        weight *= 1.14
    return mat, weight


def build():
    source = read("targa")
    charts, cuts = layout(source, False, palette=importance, padding=10)
    validate(source, cuts)
    encode(Path("build/targa-light.bin"), cuts)
    if check("targa", False, "targa-light"):
        raise ValueError("UV1 overlapping faces")
    uv0 = unpack("targa-trim")
    uv1 = unpack("targa-light")
    fields = {}
    for key, (p, n, _, i) in source.items():
        mats = np.full(len(p), "", dtype="<U12")
        for c in charts:
            if c.key == key:
                mats[c.vertices] = "rib" if c.material.startswith("rib") else c.material
        assert not np.any(mats[i] != mats[i[:, :1]])
        fields[key] = np.hstack((p, n, uv0[key] / 65535, uv1[key] / 65535)).astype("f")
        fields[key + ".faces"] = i
        fields[key + ".material"] = mats[i[:, 0]]
    np.savez("trim-scene.npz", **fields)
    # The body, floor and all non-atlased fittings occlude the light.
    pos, ix, offset = [], [], 0
    for batch in json.loads(Path("occluders.json").read_text()):
        v = np.asarray(batch["P"], dtype="f").reshape(-1, 3)
        pos.append(v)
        ix.append(np.asarray(batch["I"], dtype="i").reshape(-1, 3) + offset)
        offset += len(v)
    np.savez("body-scene.npz", position=np.vstack(pos), index=np.vstack(ix))


if __name__ == "__main__":
    build()
