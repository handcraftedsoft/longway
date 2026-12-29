"""Build the measured ridgelines of Passo delle Torri.

The heights come from national MASE LiDAR tiles (CC BY 4.0).
Small voids, notably the saddle west of Ra Gusela, are filled from
the overlapping regional survey (IODL 2.0). See public/CREDITS.txt.
Run torri-download.py once before building. Source rasters stay local.
"""
from veneto import mosaic
from pathlib import Path
from zipfile import ZipFile
import math
import struct
import subprocess

import numpy as np
import rasterio
from scipy.ndimage import map_coordinates, distance_transform_edt
from pyproj import Transformer
from pydelatin import Delatin
from embreex import rtcore_scene
from embreex.mesh_construction import TriangleMesh

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / '.cache/v3/alps'
TERRAIN = ROOT / 'public/terrain'
EPSG = Transformer.from_crs(6876, 4326, always_xy=True)
F = np.float32


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0., 1.)
    return t*t*(3.-2.*t)


def unproject(source):
    # Preserve the original pixel centres. Longitude and latitude are
    # sampled at equal angles, NOT equal distances at 46.5 degrees north.
    z = np.full((5000, 3000), -1., 'f')
    for path in sorted(CACHE.glob('*.zip')):
        with ZipFile(path) as bag:
            for n in bag.namelist():
                # The national catalogue represents cells without a
                # contract by zero-length entries. Use the regional
                # elevation sample for those gaps as well.
                if not bag.getinfo(n).file_size or not n.lower().endswith(('.tiff', '.tif')):
                    continue
                with rasterio.MemoryFile(bag.read(n)) as f, f.open() as src:
                    assert src.crs.to_epsg() == 4326 and src.width == src.height == 1000
                    j = round(1e5 * (src.bounds.left-12.03))
                    i = round(1e5 * (46.52-src.bounds.top))
                    z[i:i+1000, j:j+1000] = src.read(1)
    if (z > 1500).sum() < 8000000:
        raise ValueError('Download the complete MASE set with tools/torri-download.py')
    np.save(source, z)
    return z


def regional():
    return mosaic([[205, 206], [238, 239], [272, 273]], 5154000, CACHE)


def landform(name, e, n, x, s, h, theta, left, right, fore, back, pitch=1):
    # Work first in orthometric metres. x is east, station s increases
    # northwards. The game uses -s as its third coordinate.
    source = CACHE/'giau.npy'
    fresh = source.exists() and all(f.stat().st_mtime <= source.stat().st_mtime
                                    for f in CACHE.glob('*.zip'))
    national = np.load(source, mmap_mode='r') if fresh else unproject(source)
    X, S = np.meshgrid(np.arange(left, right + pitch, pitch, dtype='f'),
                       np.arange(fore, back + pitch, pitch, dtype='f'))
    co, si = math.cos(theta), math.sin(theta)
    E = e + (X-x).astype('d')*co - (S-s)*si
    N = n + (X-x).astype('d')*si + (S-s)*co
    lon, lat = EPSG.transform(E, N)
    local = [(46.52-lat)*1e5-.5, (lon-12.03)*1e5-.5]
    coarse = [(5153997.5-N)/5, (E-3002002.5)/5]
    measured = map_coordinates(national, local, order=1, cval=-1)
    base = map_coordinates(regional(), coarse, order=3, mode='nearest')
    valid = (measured > 1600) & (measured < 2900)
    d = distance_transform_edt(valid)
    detail = smooth(1, 21, d)
    z = base + detail*(measured-base)
    # Keep the three main crowns at their measured elevations above a
    # local datum, then grade the periphery into the terrain,
    # never snapping ground posts onto a vertical clipping plane.
    def rough(a, b, c, e):
        return (np.sin(X/a+S/b)+np.sin(S/c-X/e))*.5
    grain = rough(17., 23., 36., 29.) + .47*rough(6., 21., 7., 17.)
    dd = np.minimum
    if name == 'gusela':
        run = dd(X-3194, 4015-X)
        run = dd(run, dd(S-14408, 15446-S))
        run = dd(run, S-14268+.539*(3500-X))
        opening = smooth(14650, 14450, S)
        run = run - 51.*opening + grain * 9. + 2.4*rough(2.1,5.,2.6,7.43)
        cap = 120.+.613*run+.00568*np.maximum(run-15.,0.)**2
    elif name == 'torri':
        run = dd(X-3457, 4057-X)
        run = dd(run, dd(S-14241, 14915-S))
        run = dd(run, S-14307+.269*(X-3719))
        run += grain * 19.
        cap = 142.+.852*run+.0039*np.maximum(run-13.,0.)**2
    else:
        run = dd((3050-X-.124*(S-15617)), X-2415)
        run = dd(run, dd((S-15240)*.51, (16366-S)*.887))
        run += grain * 11. + .8*rough(1.47,3.,2.4,1.92)
        cap = 98.+1.38*run+.0204*np.maximum(run-33.,0.)**2
    # Soft intersection with a sloping scree apron. Cap curvature is
    # independent of absolute height, so a void never cuts a sheer wall.
    h0 = z-h
    width = 42.
    height = dd(h0,cap) - width*.25*np.maximum(0., 1.-np.abs(cap-h0)/width)**2
    apron = smooth(0, 45, dd(dd(X-left,right-X),dd(S-fore,back-S)))
    height = np.maximum(-8., (height+8)*apron-8)
    return height.astype('f')


def rocks():
    return [
        ('gusela', 3003897.5, 5150632.5, 3464, 14853, 1994., .303, 3150, 4060, 14363, 15601),
        ('torri', 3003972.5, 5152652.5, 3743, 14607, 1872., 2.58, 3402, 4124, 14182, 14993),
        ('nuvolau', 3002827.5, 5151727.5, 2839, 15741, 2015., -.356, 2386, 3075, 15240, 16450)
    ]


def survey(spec):
    name, *params = spec
    z = landform(name, *params)
    assert z.max() > 440 and np.isfinite(z).all()
    i, j = np.unravel_index(z.argmax(), z.shape)
    left, right, fore, back = spec[-4:]
    print(name, z.shape, round(z.max(), 2), j+left, i+fore, flush=True)
    return z

def unit(a):
    return a/np.maximum(.00001, np.linalg.norm(a, axis=1, keepdims=True))


def normals(p, tri):
    f = p[tri]
    n = np.zeros_like(p)
    d = np.cross(f[:, 1]-f[:, 0], f[:, 2]-f[:, 0])
    d /= np.maximum(.0001, np.sqrt(np.linalg.norm(d, axis=1, keepdims=True)))
    for i in range(3):
        np.add.at(n, tri[:, i], d)
    return unit(n)


def wall_detail(pos, idx, pitch):
    """Keep the measured ridge, split steep and very tall faces.

    Orthographic LiDAR normally finds just the top and bottom of a
    vertical wall. Connect those returns with a continuous triangulation,
    then break it up in strata along the local normal. Split shared edges
    only once, leaving no seam on the neighbouring triangle.
    """
    for _ in range(5):
        t = pos[idx]
        dy = np.abs(t[:, [1, 2, 0], 1]-t[:, :, 1])
        d = np.sum((t[:, [1, 2, 0]] - t)**2, axis=2)
        h = (t[:, [1, 2, 0], 1]+t[:, :, 1])*.5
        mask = (dy > pitch) & (dy**2 > d*.628) & (h > 304)
        if not mask.any():
            break
        # Mark every edge on both sides, even when only one of the
        # adjacent triangles is in the steep band.
        i, j = np.where(mask)
        ends = np.sort(np.c_[idx[i, j], idx[i, (j+1) % 3]], axis=1)
        edges, ref = np.unique(ends, axis=0, return_inverse=True)
        mid = np.full(idx.shape, -1, dtype='i')
        mid[i, j] = ref.flatten()+len(pos)
        pos = np.vstack([pos, (pos[edges[:, 0]]+pos[edges[:, 1]])*.5])
        bits = mask[:, 0]+2*mask[:, 1]+4*mask[:, 2]
        out = [idx[bits == 0]]
        for j in range(3):
            # M on AB; A,B,C in winding order.
            hit = bits == 1 << j
            a, b, c = np.roll(idx[hit], -j, axis=1).T
            m = mid[hit, j]
            out.extend([np.c_[a, m, c], np.c_[m, b, c]])
            # M on AB and N on BC.
            hit = bits == (1 << j) + (1 << ((j+1) % 3))
            a, b, c = np.roll(idx[hit], -j, axis=1).T
            m, n, _ = np.roll(mid[hit], -j, axis=1).T
            out.extend([np.c_[m, b, n], np.c_[a, m, n], np.c_[a, n, c]])
        a, b, c = idx[bits == 7].T
        m, n, o = mid[bits == 7].T
        out.extend([np.c_[a, m, o], np.c_[b, n, m], np.c_[c, o, n], np.c_[m, n, o]])
        idx = np.vstack(out).astype('i')
    normal = normals(pos, idx)
    x, y, z = pos.T
    dip = y + .137*x - .067*z
    joint = .757*x + .613*z - .094*y
    mask = smooth(.82, .119, normal[:, 1])*smooth(227, 344, y)
    grain = (.228*np.sin(joint*1.31+np.sin(.29*dip)) +
             .317*np.sin(dip*.756+1.678*np.cos(joint*.095)) +
             .166*np.sin(dip*2.413+.91*np.cos(joint*.411)) +
             .143*np.cos(joint*2.96+dip*1.783))
    pos += normal*(mask*grain)[:, None]
    return pos, idx


def tin(height, spec, tolerance, limit):
    left, right, fore, back = spec[-4:]
    d = Delatin(height, max_error=tolerance, max_points=limit)
    v = d.vertices
    idx = d.triangles.astype('i')
    p = np.column_stack([v[:, 0]+left, v[:, 2], v[:, 1]-back]).astype('f')
    # Delatin returns the opposite winding to WebGPU's Y-up world.
    if np.cross(p[idx[0, 1]]-p[idx[0, 0]], p[idx[0, 2]]-p[idx[0, 0]])[1] < 0:
        idx = idx[:, [0, 2, 1]]
    active = np.max(p[idx, 1], axis=1) > 108
    used, ref = np.unique(idx[active], return_inverse=True)
    p, idx = p[used], ref.reshape(-1, 3).astype('i')
    return p, idx


def integrate(p, idx, azimuth, elevation, rays=56):
    # Bake cosine-weighted open sky, narrow-cavity occlusion and a
    # finite sun disc. The same obstruction can darken both ridges.
    n = normals(p, idx)
    scene = rtcore_scene.EmbreeScene()
    handle = TriangleMesh(scene, np.ascontiguousarray(p), np.ascontiguousarray(idx))
    origin = np.ascontiguousarray(p+n*.079, 'f')
    light = np.zeros((len(p), 6), 'f')
    for i in range(rays):
        y = (i+.5)/rays
        t = i*2.3999632
        radius = math.sqrt(1-y*y)
        d = np.array([[math.cos(t)*radius, y, math.sin(t)*radius]], 'f')
        mu = np.maximum(0., np.sum(n*d, axis=1))
        hit = scene.run(origin, d, query='DISTANCE')
        light[:, 0] += mu
        light[:, 1] += mu*np.minimum(1., hit/94.)
        light[:, 2] += mu*np.minimum(1., hit/5.7)
        light[:, 3] += mu*np.maximum(0., d[0, 0])*(hit > 36)
    for j in range(7):
        a = azimuth+.0065*math.cos(j*math.pi/3)
        b = elevation+.0065*math.sin(j*math.pi/3)
        d = np.array([[math.cos(a)*math.cos(b), math.sin(b), math.sin(a)*math.cos(b)]], 'f')
        hit = scene.run(origin, d, query='DISTANCE')
        light[:, 4] += (hit > 983)/7
    ao = light[:, 1]/np.maximum(.00001, light[:, 0])
    cavity = light[:, 2]/np.maximum(.00001, light[:, 0])
    sun = light[:, 4]
    # Snow drifts onto benches and piles up below the lee of a wall.
    # Preserve the slope independent of the mesh normal compression.
    accum = smooth(.203, .862, n[:, 1]-.092*n[:, 0]+.084*n[:, 2]+.26*(1-ao))
    wind = light[:, 3]/np.maximum(.00001, light[:, 0])
    return np.clip(np.column_stack([ao, sun, cavity, accum, wind, n[:, 1]]), 0, 1)


def export(p, tri, appearance, name):
    # Store the origin at a round metre. Sub-4 cm quantization is finer
    # than the supplied survey, even on nearly vertical rock.
    xyz = np.rint((p-[2300, -20, -16490])/[.032,.016,.0375])
    assert xyz.min() >= 0 and xyz.max() <= 65535
    table = np.zeros((len(xyz), 12), np.uint8)
    table[:, :6] = xyz.astype('<u2').view('u1')
    table[:, 6:] = np.rint(255*appearance).astype('u1')
    binary = struct.pack('<II', len(p), tri.size)+table.tobytes()+tri.astype('<u4').tobytes()
    out = TERRAIN/(name+'.bin')
    subprocess.run(['node', str(ROOT/'tools/torri-pack.mjs'), str(out)], input=binary, check=True)
    print(out, len(p), len(tri), out.stat().st_size, flush=True)


def build(surveys, daylight, compact):
    # Preserve narrow towers and the ridge against the sky independently.
    # Allocate the remaining points by geometric error, not a fixed pitch.
    limits = (10000, 3500, 3100) if compact else (131000, 51100, 41700)
    vertices, triangles = [], []
    count = 0
    for (spec, z), limit, tolerance in zip(surveys, limits, (.467, .462, .811)):
        p, idx = tin(z, spec, tolerance, limit)
        if not compact:
            p, idx = wall_detail(p, idx, 5.94 if tolerance < .5 else 9.5)
        print('triangulated', spec[0], len(p), len(idx), flush=True)
        triangles.append(idx+count)
        vertices.append(p)
        count += len(p)
    p, idx = np.vstack(vertices), np.vstack(triangles)
    attributes = integrate(p, idx, daylight['passAzimuth'], daylight['passElevation'])
    print('exposure', np.round(attributes.mean(axis=0), 3), flush=True)
    export(p, idx, attributes, 'gusela-small' if compact else 'gusela')


def main():
    import argparse
    import json
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('--compact-only', action='store_true')
    opts = args.parse_args()
    daylight = json.loads((ROOT/'src/daylight.json').read_text())
    surveys = [(spec, survey(spec)) for spec in rocks()]
    if not opts.compact_only:
        build(surveys, daylight, False)
    build(surveys, daylight, True)


if __name__ == '__main__':
    main()
