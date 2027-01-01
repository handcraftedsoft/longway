"""Fetch only the CC0 source channels used for the Targa. See LICENSES.md."""

import hashlib
import json
import subprocess
from pathlib import Path
from zipfile import ZipFile

STOCK = Path("scans")
PREFIX = "Carpet015_2K-JPG"
FIBRE_DIGEST = "3bad1c75b4368ae9186707d027117b86d3d9ef2ec9a25ee0cff18953d0f94017"


def fetch(url, dest):
    if dest.is_file():
        return
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".part")
    subprocess.run(
        [
            "curl",
            "-fsSL",
            "--retry",
            "3",
            "--max-time",
            "120",
            "--user-agent",
            "EndlessRoad/1.0 single-asset authoring",
            url,
            "-o",
            str(tmp),
        ],
        check=True,
    )
    tmp.replace(dest)


def get_stock():
    for name in (
        "brown_leather",
        "fabric_leather_01",
        "fabric_leather_02",
        "leather_white",
        "black_walnut_veneer_02",
        "blue_metal_plate",
        "hessian_230",
        "dirty_carpet",
        "poly_wool_herringbone",
    ):
        index = STOCK / (name + ".json")
        fetch("https://api.polyhaven.com/files/" + name, index)
        source = json.loads(index.read_text())
        for channel in ("Diffuse", "nor_gl", "Rough"):
            meta = source[channel]["2k"]["jpg"]
            image = STOCK / f"{name}-{channel}.jpg"
            fetch(meta["url"], image)
            if image.stat().st_size != meta["size"]:
                raise ValueError(f"Unexpected length of {image}")
    archive = STOCK / "coir.zip"
    fetch("https://ambientcg.com/get?file=" + PREFIX + ".zip", archive)
    if hashlib.sha256(archive.read_bytes()).hexdigest() != FIBRE_DIGEST:
        raise ValueError("Check the new carpet scan and licence before using it")
    with ZipFile(archive) as files:
        for channel in ("Color", "NormalGL", "Roughness"):
            files.extract(PREFIX + "_" + channel + ".jpg", STOCK / "coir")


if __name__ == "__main__":
    get_stock()
