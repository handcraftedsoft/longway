"""Denoise Cycles' linear EXR-equivalent floats with Blender's OIDN library.
Apply Voronoi extension before filtering and again after so no transparent
pixel, UV island or black edge is averaged into its neighbour's padding.
"""

import ctypes as ct
import os
import sys

import cv2
import numpy as np
from scipy.ndimage import distance_transform_edt


def denoise(rgb):
    lib = ct.CDLL(os.environ.get("OIDN_LIB", "libOpenImageDenoise.dylib"))
    lib.oidnNewDevice.restype = lib.oidnNewFilter.restype = ct.c_void_p
    device = ct.c_void_p(lib.oidnNewDevice(1))  # CPU to leave Metal free
    if not device:
        raise RuntimeError("No OIDN CPU device")
    lib.oidnCommitDevice(device)
    f = ct.c_void_p(lib.oidnNewFilter(device, b"RT"))
    clean = np.empty(rgb.shape, dtype=np.float32)
    pixels = np.ascontiguousarray(rgb, np.float32)
    for tag, arr in [(b"color", pixels), (b"output", clean)]:
        lib.oidnSetSharedFilterImage(
            f,
            tag,
            ct.c_void_p(arr.ctypes.data),
            3,
            ct.c_size_t(arr.shape[1]),
            ct.c_size_t(arr.shape[0]),
            ct.c_size_t(0),
            ct.c_size_t(0),
            ct.c_size_t(0),
        )
    lib.oidnSetFilterBool(f, b"hdr", ct.c_bool(True))
    lib.oidnCommitFilter(f)
    lib.oidnExecuteFilter(f)
    msg = ct.c_char_p()
    err = lib.oidnGetDeviceError(device, ct.byref(msg))
    lib.oidnReleaseFilter(f)
    lib.oidnReleaseDevice(device)
    if err:
        raise RuntimeError(msg.value)
    assert np.isfinite(clean).all()
    return clean


def write16(name, data):
    if data.ndim == 3:
        data = data[:, :, ::-1]
    png = np.rint(data.clip(0, 1) * 65535).astype(np.uint16)
    assert cv2.imwrite("build/" + name + ".png", png)


def process(prefix, output):
    emit = np.load(prefix + "-EMIT.npy")
    sky = np.load(prefix + "-DIFFUSE.npy")
    valid = emit[:, :, 3] > 0
    assert 0.15 < valid.mean() < 0.9, valid.mean()
    nearest = tuple(
        distance_transform_edt(~valid, return_distances=False, return_indices=True)
    )
    clean = denoise(emit[nearest][:, :, :3])[nearest]
    bounced = denoise(sky[nearest][:, :, :3])[nearest].clip(0, 1)
    # Retain the high sample contact profile on features narrower than
    # OIDN's receptive field. Pointiness is deterministic at each hit.
    ao = clean[:, :, 0] * 0.78 + emit[nearest][:, :, 0] * 0.22
    contact = clean[:, :, 1] * 0.38 + emit[nearest][:, :, 1] * 0.62
    point = emit[nearest][:, :, 2]
    valley = np.clip((0.483 - point) * 4.8, 0, 1)
    cavity = contact * (1 - 0.38 * valley)
    # Two independent diffuse coefficients. Store the red and blue
    # endpoints of the warm sky return. Green is reconstructed at runtime.
    packed = np.dstack(
        (ao, cavity, np.sqrt(bounced[:, :, 0]), np.sqrt(bounced[:, :, 2]))
    )
    for name, data in [
        ("ao", ao),
        ("cavity", cavity),
        ("curvature", point),
        ("indirect", bounced),
    ]:
        q = np.percentile(data[valid], [1, 10, 50, 90, 99], axis=0)
        print("OIDN", name, q.round(4).T.tolist())
        write16(name, data)
    write16("coverage", valid.astype(float))
    np.save("transfer.npy", packed)
    shrink = cv2.resize(packed, (output, output), interpolation=cv2.INTER_AREA)
    rgba = np.rint(255 * shrink.clip(0, 1)).astype("uint8")
    assert cv2.imwrite("build/targa-light.png", rgba[:, :, [2, 1, 0, 3]])


if __name__ == "__main__":
    process(sys.argv[1], int(sys.argv[2]))
