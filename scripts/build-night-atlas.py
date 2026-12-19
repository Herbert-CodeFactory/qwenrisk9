"""Bake shaded physical tiles in the same Equal Earth bounds as the game polygons."""
import hashlib
import json
from pathlib import Path
import sys

import numpy as np
import rasterio
from PIL import Image, ImageFilter
from pyproj import Transformer

SIZE = 640
META = json.loads((Path(__file__).parent.parent / 'assets/terrain/metadata.json').read_text())
NATURAL = 'b47bdddd1336b07f498c50eba5d70699ec57dd726a7ea0a85d2dca243236c9eb'


def read(path, digest, bands):
    with open(path, 'rb') as source:
        if hashlib.file_digest(source, 'sha256').hexdigest() != digest:
            raise ValueError(f'Unexpected source: {path}')
    with rasterio.open(path) as src:
        if src.shape != (10800, 21600) or not np.allclose(src.bounds, (-180, -90, 180, 90)):
            raise ValueError('Expected global 60 arc-second grid')
        return src.read(bands)


def render(tex, heights, cols, rows):
    # Sample both global rasters on an identical grid with padding for derivatives.
    x, y = cols, rows[:, None]
    i, j = x.astype('int32'), y.astype('int32')
    dx, dy = x-i, y-j

    def sample(band):
        top = band[j, i]*(1-dx) + band[j, i+1]*dx
        bottom = band[j+1, i]*(1-dx) + band[j+1, i+1]*dx
        return (top*(1-dy) + bottom*dy).astype('float32')

    z = sample(heights)
    red, green, blue = [sample(band) for band in tex]
    gy, gx = np.gradient(z)
    light = np.tanh((gx + gy*.64)/105)
    # Graded vegetation, dry ground, exposed highlands and snow.
    dry = np.clip((red-green+18)/45, 0, 1)
    stone = np.clip((blue-164)/68, 0, 1) * np.clip((z-350)/650, 0, 1)
    lum = np.clip((green-120)/110, .1, 1.4)
    land = np.stack([16+dry*86+stone*118, 59+dry*34+stone*78, 40+dry*25+stone*105], axis=2)
    land *= (.52+lum*.65+light*.58)[..., None]
    land += (light*33)[..., None]
    # Natural Earth includes inland water, while ETOPO includes the sea floor.
    water = (blue > red+28) & (blue > green+6)
    sea = np.clip(1+z/5000, .05, 1) + .21*light
    ocean = np.stack([3+sea*4, 23+sea*35, 40+sea*37], axis=2)
    ocean[water & (z > 0)] = [12, 73, 102]
    rgb = np.where(((z < 0) | water)[..., None], ocean, land)
    image = Image.fromarray(rgb.clip(0,255).astype('uint8'))
    return image.filter(ImageFilter.UnsharpMask(radius=2, percent=120, threshold=2))


def build(natural, elevation, output):
    tex = read(natural, NATURAL, [1,2,3])
    heights = read(elevation, META['sourceSha256'], 1)
    output = Path(output)
    output.mkdir()
    west, south, east, north = META['bounds']
    transform = Transformer.from_crs(8857,4326,always_xy=True)
    # Equal Earth latitude depends only on y. Work in strips; transform longitudes
    # separately for each strip to keep the reprojection bounded in memory.
    for row in range(16):
        ys = north - (row*SIZE+np.arange(-6,SIZE+6)+.5)*(north-south)/(16*SIZE)
        ys = ys.clip(south,north)
        lon, lat = transform.transform(np.full_like(ys, 100000.),ys)
        v = np.clip((90-lat)*60-.5, 0, 10798.999)
        for col in range(32):
            xs = west + (col*SIZE+np.arange(-6,SIZE+6)+.5)*(east-west)/(32*SIZE)
            u = np.clip((180+np.outer(lon,xs/100000))*60-.5,0,21598.999)
            image = render(tex, heights, u, v)
            image.crop((6,6,SIZE+6,SIZE+6)).save(output/f'{col}-{row}.webp', quality=84, method=3)
        print('Row', row, flush=True)


if __name__ == '__main__':
    build(*sys.argv[1:])
