"""Read the Veneto 5 m DTM in the published RDN2008 / Italy grid."""
from io import BytesIO
from zipfile import ZipFile
import subprocess

import numpy as np

REGION = ('https://idt2.regione.veneto.it/idt/download/layerDownload/'
          'downloadDtmLidar5?dataDtmLidarId=')


def elevation(index, east, north, cache):
    path = cache/f'{index}.zip'
    if not path.exists():
        tmp = path.with_suffix('.tmp')
        subprocess.run(['curl', '-fsSL', '--retry', '3', REGION+str(index),
                        '-o', str(tmp)], check=True)
        with ZipFile(tmp) as archive:
            if archive.testzip():
                raise ValueError(f'Corrupt survey response for tile {index}')
        tmp.replace(path)
    with ZipFile(path) as z:
        source = BytesIO(z.read(z.namelist()[0]))
        header = dict(source.readline().strip().lower().split() for _ in range(6))
        assert float(header[b'xllcenter']) == east+2.5 and float(header[b'yllcenter']) == north+2.5
        assert float(header[b'cellsize']) == 5
        heights = np.loadtxt(source, dtype='f')
        assert heights.shape == (400, 400)
        return heights


def mosaic(tiles, north, cache):
    """Rows ordered from north to south, western boundary at E 3002000."""
    cache.mkdir(parents=True, exist_ok=True)
    return np.block([[elevation(i, 3002000+2000*c, north-2000*(r+1), cache)
                      for c, i in enumerate(row)] for r, row in enumerate(tiles)])
