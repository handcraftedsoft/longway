"""Reproject the southern wall of Tofana di Rozes and Civetta's north-west
face into the relief grid beyond Giau. The regional data uses centres of
5-m posts in RDN2008 / Italy zone (E, N), EPSG:6876. See public/CREDITS.txt.
"""
from pathlib import Path
import numpy as np
from scipy.ndimage import map_coordinates
from veneto import mosaic

ROOT = Path(__file__).resolve().parents[1]


def fade(a, b, t):
    k = np.clip((t-a)/(b-a), 0., 1.)
    return k*k*(3.-2.*k)


def ridge(h, tiles, north, summit, placement, aspect, scale, shelf):
    dem = mosaic(tiles, north, ROOT/'.cache/v3/alps/mosaics')
    sx, ss, sh = placement
    e, n, z = summit
    # Keep an extra margin outside the rectangular crop. Work in double
    # precision to avoid losing the centres of the original survey posts.
    bounds = np.s_[int((ss+5600)/5.2734375):int((ss+10600)/5.2734375),
                   int((sx+8300)/7.03125):int((sx+13300)/7.03125)]
    slab = h[bounds]
    x = (bounds[1].start+np.arange(slab.shape[1]))*7.03125-10800
    s = (bounds[0].start+np.arange(slab.shape[0]))[:, None]*5.2734375-8100
    co, si = np.cos(aspect), np.sin(aspect)
    u = (e-3002002.5 + (co*(x-sx) - si*(s-ss))/scale[0])/5
    v = (north-2.5-n - (si*(x-sx) + co*(s-ss))/scale[0])/5
    heights = map_coordinates(dem, (v, u), order=1, mode='nearest')
    trim = np.minimum(np.minimum(u, dem.shape[1]-1-u), np.minimum(v, dem.shape[0]-1-v))
    blend = fade(0., 89., trim)*fade(20., 380., heights)*shelf(x, s)
    # Mount the cliff on the cirque, with a rounded join into the valley
    # and a continuous tangent where the outer aprons meet older ridges.
    wall = (heights-z)*scale[1]+sh
    bed = .34*slab+18.
    value = np.maximum(wall, bed) + np.maximum(0., 142.-abs(wall-bed))**2/568.
    slab += (value-slab)*blend


def survey(h):
    ridge(h, [[143, 144], [173, 174]], 5158000,
          (3003915, 5155778, 3225), (5220, 15658, 1023), 1.11, (.82, .762),
          lambda x, s: fade(3920, 4510, x)*fade(6870, 6370, x)*
                       fade(13950, 14600, s)*fade(17350, 16800, s))
    ridge(h, [[388, 389], [415, 416], [443, 444]], 5142000,
          (3004087.5, 5138317.5, 3218.6), (2495, 21120, 1240), -2.34, (1., .91),
          lambda x, s: fade(670, 1110, x-3150*fade(23400, 15200, s))*
                       fade(19370, 20150, s)*fade(23300, 22510, s)*fade(4800, 4150, x))
