"""Integrate lost skylight over the painted houses and the two promenades on the waterfront.

Reads the mesh stream from italian-light.mjs. Dependencies are numpy,
scipy and embreex, shared with the vehicle visibility bake.
"""
import json
import sys
import numpy as np
from embreex import rtcore_scene
from embreex.mesh_construction import TriangleMesh
from scipy.ndimage import gaussian_filter, distance_transform_edt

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
walls = job['walls']
if walls:
    facing = np.zeros_like(origins)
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
    if walls:
        normal = np.cross(ab[2:], ac[2:])
        facing[y[inside], x[inside]] = normal / np.linalg.norm(normal)
    origins[y[inside], x[inside]] = a[2:] + u[inside, None]*ab[2:] + v[inside, None]*ac[2:]

active = np.isfinite(origins[:,:,0])
p = np.ascontiguousarray(origins[active])
if walls:
    normals = facing[active]
    p += normals * .006
    shade = np.zeros(len(p), 'f')
    count = 128
    for i in range(count):
        # World-space horizon. Reflected light from the lake, stone and
        # road arrives from below as well as skylight from above.
        y = (i+.5)*2/count - 1
        r, a = np.sqrt(1-y*y), i*2.399963229728653
        d = np.asarray([[r*np.cos(a), y, r*np.sin(a)]], 'f')
        cosine = normals[:,0]*d[0,0] + normals[:,2]*d[0,2]
        hit = cosine > .001
        dist = np.minimum(40, scene.run(p[hit], d, query='DISTANCE'))
        lost = .51*np.exp(-1.13*dist) + .49*np.exp(-.201*dist)
        shade[hit] += (1+.29*y)*cosine[hit]*lost
        if i % 32 == 31:
            print(f'Wall visibility {i+1}/{count}, {len(p)} points', file=sys.stderr)

    # Extend the edge into the gutters before mip filtering. The soft
    # vertical trail below a cornice records runoff from its exposed lip.
    occ = np.zeros_like(active, dtype='f')
    occ[active] = shade * 4/count
    nearest = distance_transform_edt(~active, return_distances=False, return_indices=True)
    occ = gaussian_filter(occ[tuple(nearest)], .684)
    drip = np.zeros_like(occ)
    for i in range(1, 26):
        drip[:-i] += np.maximum(0, occ[i:]-.21)*np.exp(-i*.133)
    light = 1 - occ - .0136*drip
    pixels = np.uint8(np.rint(255*np.clip(light, .082, 1)))
    sys.stdout.buffer.write(pixels.tobytes())
    sys.exit()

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
