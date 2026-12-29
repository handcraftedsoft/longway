"""Integrate lost skylight over each walkable surface on the waterfront.

Reads the mesh stream from italian-paving.mjs. Dependencies are numpy,
scipy and embreex, shared with the vehicle visibility bake.
"""
import json
import sys
import numpy as np
from embreex import rtcore_scene
from embreex.mesh_construction import TriangleMesh
from scipy.ndimage import gaussian_filter

src = sys.stdin.buffer
job = json.loads(src.readline())
cols, pad = job['columns'], job['pad']
w, span = job['width'] // cols, job['height'] - 2 * pad
h = cols * span
scene = rtcore_scene.EmbreeScene()
meshes = []
for n, count in job['header']:
    vertices = np.frombuffer(src.read(n*12), '<f4').reshape(-1, 3).copy()
    faces = np.frombuffer(src.read(count*6), '<u2').reshape(-1, 3).astype('i')
    meshes.append(TriangleMesh(scene, vertices, faces))

# Work on a continuous ribbon until the last step. Reproject texel
# centres onto the exact triangles using the three barycentric weights.
origins = np.full((h, w, 3), np.nan, dtype='f')
triangles = np.frombuffer(src.read(), '<f4').reshape(-1, 3, 5)
for a, b, c in triangles:
    lo = np.maximum(0, np.floor(np.minimum(np.minimum(a[:2], b[:2]), c[:2]))).astype(int)
    hi = np.minimum([w, h], np.ceil(np.maximum(np.maximum(a[:2], b[:2]), c[:2]))).astype(int)
    y, x = np.mgrid[lo[1]:hi[1], lo[0]:hi[0]]
    ab, ac = b - a, c - a
    det = ab[0]*ac[1] - ab[1]*ac[0]
    dx, dy = x + .5 - a[0], y + .5 - a[1]
    u = (dx * ac[1] - dy * ac[0]) / det
    v = (dy * ab[0] - dx * ab[1]) / det
    inside = np.minimum(np.minimum(u, v), 1.-u-v) >= -1e-5
    origins[y[inside], x[inside]] = a[2:] + u[inside, None]*ab[2:] + v[inside, None]*ac[2:]

active = np.isfinite(origins[:,:,0])
p = np.ascontiguousarray(origins[active])
p[:,1] += .009
ao = np.zeros(len(p), 'f')
n = 96
for i in range(n):
    # Cosine-weighted Fibonacci hemisphere. Short paths pick up iron
    # feet and planter bases, long paths the underside of the awnings.
    y = np.sqrt((i+.5)/n)
    r, a = np.sqrt(1-y*y), i*2.399963229728653
    direction = np.asarray([[r*np.cos(a), y, r*np.sin(a)]], 'f')
    dist = np.minimum(40., scene.run(p, direction, query='DISTANCE'))
    ao += .55*np.exp(-2.07*dist) + .45*np.exp(-.287*dist)
    if i % 24 == 23:
        print(f'Pavement visibility {i+1}/{n}, {len(p)} points', file=sys.stderr)
light = np.ones(active.shape, 'f')
light[active] = np.clip(1-ao/n, .01, 1)
light = gaussian_filter(light, .59)
pixels = np.uint8(np.round(255 * light))
wide = np.pad(pixels, ((pad, pad), (0, 0)), mode='edge')
output = np.hstack([wide[i*span:(i+1)*span+2*pad] for i in range(cols)])
sys.stdout.buffer.write(output.tobytes())
