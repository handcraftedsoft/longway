"""Get 1 m elevation data from MASE's public LiDAR download service."""
from pathlib import Path
from urllib.parse import urlsplit
from zipfile import ZipFile
import json
import time
import subprocess

cache = Path('.cache/v3/alps')
cache.mkdir(parents=True, exist_ok=True)
service = 'https://sim.mase.gov.it/core/api/esri'
endpoint = service + '/api/v1/downloads'
query = ('https://gis.platform.sim.mase.gov.it/portalgis/rest/services/Hosted/'
         'Grigliato_lidar/FeatureServer/2/query?f=json&geometryType=esriGeometryEnvelope'
         '&geometry=12.031,46.479,12.058,46.513&inSR=4326&outSR=4326&outFields='
         'fid,tavola,regione,contratto&returnGeometry=false&spatialRel=esriSpatialRelIntersects')


def request(url, *args):
    return subprocess.check_output(['curl', '-fsSL', '--retry', '3', *args, url])


if __name__ == '__main__':
    metadata = json.loads(request(query))
    tiles = []
    for f in metadata['features']:
        t = f['attributes']
        if (cache / (t['tavola'] + '.zip')).exists() or any(
                t['tavola'] in name for group in cache.glob('group*.zip')
                for name in ZipFile(group).namelist()):
            continue
        tiles.append({**t, 'fid': str(t['fid'])})
    if not tiles:
        raise SystemExit(0)
    body = dict(canale='PST2', prodotto='LIDAR_2014', layer='dtm_1x1',
                tileList=tiles, metadataList=[])
    status = json.loads(request(endpoint, '-H', 'Content-Type: application/json',
                                '--data', json.dumps(body)))
    print('Requesting', len(tiles), 'tiles', flush=True)
    poll = endpoint + '/' + str(status['idSessione'])
    for _ in range(100):
        time.sleep(15)
        state = json.loads(request(poll))
        if state['status'] == 'ready' and state.get('urls'):
            break
        if state['status'] in ['error', 'failed']:
            raise RuntimeError(state)
    else:
        raise TimeoutError('Tiles were not ready after 25 minutes')
    for url in state['urls']:
        p = urlsplit(url)
        tmp = cache / 'download.tmp'
        request(service + p.path + ('?' + p.query if p.query else ''), '-o', str(tmp))
        with ZipFile(tmp) as z:
            if z.testzip():
                raise ValueError('Invalid zip')
            names = [n for n in z.namelist() if n.lower().endswith(('.tif', '.tiff'))]
        print(names, flush=True)
        if len(names) == 1:
            tile = next(t['tavola'] for t in tiles if t['tavola'] in names[0])
            tmp.replace(cache / (tile + '.zip'))
        else:
            tmp.replace(cache / ('group' + str(len(list(cache.glob('*.zip')))) + '.zip'))
