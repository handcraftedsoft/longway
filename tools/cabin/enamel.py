import cv2
import numpy as np
from paint import resize, rgb
from PIL import Image

# Resolve flat original dial art and counters on the exact live normalized
# sheets. Counter windows, needles, turn signals and telltales remain live.
for car in ["targa", "gt"]:
    a = np.asarray(Image.open(car + "-print.png").convert("RGB"), np.float32).copy()
    gt = car == "gt"
    blank = rgb("enamel")
    faces = (
        [(j * 512, 0, 512) for j in range(5)]
        if not gt
        else [(0, 0, 640), (640, 0, 640)] + [(j * 210, 640, 210) for j in range(6)]
    )
    for x, y, l in faces:
        ink = a[y : y + l, x : x + l]
        varnish = resize(blank, l, l)
        contrast = np.clip((ink.mean(2) - 43) / 65, 0, 1)[..., None]
        carbon = varnish * np.array([0.77, 0.82, 0.78] if gt else [0.78, 0.79, 0.8])
        carbon += np.clip(ink - 22, -17, 18) * 0.52
        grain = (varnish - cv2.GaussianBlur(varnish, (0, 0), 1.15)) * 0.47
        press = ink * np.array([0.97, 1.12, 0.91] if gt else [1.04, 1.022, 0.974])
        lit = np.clip(ink.max(2) - ink.min(2) - 5, 0, 5)[:, :, None] / 5
        contrast = np.maximum(lit, contrast)
        ink[:] = (carbon + grain) * (1 - contrast) + press * contrast
    # CanvasTexture has a lower-left UV origin. KTX2 is top-first.
    for suffix, w, h in [
        ("", 1024 if gt else 2048, 1024 if gt else 512),
        ("-small", 512, 512 if gt else 128),
    ]:
        image = resize(a[::-1], w, h)
        Image.fromarray(image.clip(0, 255).round().astype(np.uint8)).save(
            "build/" + car + "-dials" + suffix + ".png"
        )
