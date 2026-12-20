"""Bake four review windows only. No edits to either installed atlas."""
import argparse
import hashlib
import json
from pathlib import Path


import numpy as np
from PIL import Image
from pyproj import Transformer
import rasterio
from rasterio.windows import Window

ROOT = Path(__file__).resolve().parents[1]
BOUNDS = json.loads((ROOT / 'assets/terrain/metadata.json').read_text())['bounds']
REGIONS = {'Scandinavia': (65, 4), 'Alps': (64, 8), 'Sahara': (63, 18), 'Amazon': (39, 31)}
SIZE = 640
PAD = 16
INV = Transformer.from_crs(8857, 4326, always_xy=True)
# Copernicus LC100 discrete codes. Open forest has more visible understory.
COLORS = {0: (92, 93, 73), 20: (126, 111, 70), 30: (121, 127, 72),
          40: (158, 133, 76), 50: (106, 95, 78), 60: (193, 149, 95),
          70: (186, 194, 202), 80: (14, 59, 85), 90: (68, 96, 76),
          100: (123, 108, 91), 200: (11, 48, 73),
          111: (25, 55, 39), 112: (27, 77, 41), 113: (63, 85, 49),
          114: (71, 100, 45), 115: (47, 76, 43), 116: (48, 80, 46),
          121: (65, 85, 56), 122: (67, 103, 53), 123: (85, 98, 57),
          124: (96, 113, 56), 125: (82, 98, 58), 126: (85, 99, 62)}


def noise(x, y):
    # Absolute projected pixel coordinates: no tile seeds or repeated patches.
    a = x.astype('uint32') * 2654435761 + y.astype('uint32') * 2246822519
    a ^= a >> 16
    a *= 2246822519
    return (a >> 16).astype('float32') / 32768 - 1


def paint(cls, z, x, y, lat, crop_fraction=None):
    table = np.zeros((256, 3), 'float32')
    for key, color in COLORS.items():
        table[key] = color
    if not set(np.unique(cls)).issubset(COLORS):
        raise ValueError('Unknown cover code')
    rgb = table[cls]
    tree = (cls >= 111) & (cls <= 126)
    tropical = np.clip((25 - abs(lat))/6, 0, 1) * np.isin(cls, [112, 116, 122, 126])
    rgb += tropical[..., None] * [-9, 3, 5]
    # Tundra is a visual proxy: moss/lichen and high-latitude herbaceous cover.
    tundra = np.clip((abs(lat)-61)/7, 0, 1) * (cls == 30)
    rgb += tundra[..., None] * [4, -18, 19]
    rock = (cls == 60) * np.clip((abs(lat)-28)/12 + (z-1950)/900, 0, 1)
    rgb += rock[..., None] * [-90, -49, 2]
    dy, dx = np.gradient(z)
    broad = sum(np.roll(z, n, axis) for n in (-4, 4) for axis in (0, 1)) * .25
    by, bx = np.gradient(broad)
    facet = np.tanh((dx + .7*dy)/85)
    crest = np.tanh((z-broad)/115)
    ink = 39*facet + 18*np.tanh((bx+.7*by)/80) + 22*crest
    grain = noise(x, y)
    # Small canopy flecks, broader field parcels and subdued sediment grain.
    texture = np.where(tree, 16*grain + 7*noise(x//3, y//3), 5*grain)
    texture = np.where(cls == 40, 13*noise((x+y//3)//5, (y-x//3)//3), texture)
    if crop_fraction is not None:
        # Mixed pixels favour green field margins; contiguous cropland stays warm.
        margin = (cls == 40) * (1 - .65*crop_fraction)
        rgb += margin[..., None] * [-54, -10, -9]
        texture = np.where(tree, 7*grain + 5*noise(x//3, y//3), texture)
    texture = np.where(cls == 60, 3*grain + 11*np.tanh((dx+.7*dy)/8), texture)
    rgb += (ink+texture)[..., None] * [1.04, 1, .9]
    water = (cls == 80) | (cls == 200)
    rgb[water] = table[cls[water]]
    return rgb.clip(8, 240)


def dense_mix(samples, z, x, y, lat):
    fraction = np.mean(samples == 40, axis=0, dtype='float32')
    total = np.zeros((*z.shape, 3), 'float32')
    for cls in samples:
        total += paint(cls, z, x, y, lat, fraction)
    return total / len(samples)


def sample(src, lon, lat, discrete=False):
    t = src.transform
    u, v = (lon-t.c)/t.a, (lat-t.f)/t.e
    if not discrete:
        u, v = u-.5, v-.5
    i, j = np.floor(u).astype('int32'), np.floor(v).astype('int32')
    left, top = int(i.min()), int(j.min())
    a = src.read(1, window=Window(left, top, int(i.max())-left+2, int(j.max())-top+2))
    fx, fy = (u-i).astype('float32'), (v-j).astype('float32')
    i, j = i-left, j-top
    if discrete:
        return a[j, i]
    return ((1-fx)*a[j, i] + fx*a[j, i+1])*(1-fy) + ((1-fx)*a[j+1, i] + fx*a[j+1, i+1])*fy


def render(col, row, cover, dem, fine, dense=False):
    w, s, e, n = BOUNDS
    step = np.arange(-PAD, SIZE+PAD)
    x, y = col*SIZE+step, row*SIZE+step[:, None]
    def coords(dx, dy):
        yy = n-(y+.5+dy)*(n-s)/(64*SIZE)
        xx = w+(x+.5+dx)*(e-w)/(128*SIZE)
        scale, lat = INV.transform(np.full_like(yy, 100000.), yy)
        return scale*(xx/100000), lat
    lon, lat = coords(0, 0)
    z = sample(dem, lon, lat)
    # Feather to 30s within the edge of the available 15s survey tile.
    edge = np.minimum(np.minimum(lon, 15-lon), np.minimum(lat-45, 60-lat))
    if edge.max() > 0:
        fine_z = sample(fine, lon.clip(.01, 14.99), lat.clip(45.01, 59.99))
        z += (fine_z-z)*np.clip(edge/.25, 0, 1)
    z = np.maximum(0, z)
    # Classify first, then average colours, never numeric class IDs.
    if dense:
        offsets = (np.arange(4)+.5)/4 - .5
        samples = np.stack([sample(cover, *coords(dx, dy), discrete=True)
                            for dx in offsets for dy in offsets])
        return dense_mix(samples, z, x, y, lat).astype('uint8'), set(map(int, np.unique(samples)))
    total = np.zeros((*z.shape, 3), 'float32')
    classes = set()
    for dx in (-.25, .25):
        for dy in (-.25, .25):
            c = sample(cover, *coords(dx, dy), discrete=True)
            classes.update(map(int, np.unique(c)))
            total += paint(c, z, x, y, lat)
    return (total*.25).astype('uint8'), classes


def build(cover_path, dem_path, fine_path, output, dense=False):
    for path, algo, expected in [(cover_path, 'md5', '6898fbe3fb46a1110cd65e3a81ed7624'),
                                 (dem_path, 'sha256', '8630abc401cc6bdd30b507a68d3eb9eda5b65f5636f7199e4b1eefd476b5a9e2'),
                                 (fine_path, 'sha256', 'd69dbf93dcf2f11fb008a57223da41092921ea2f81ef6eeb1807d50609586557')]:
        with open(path, 'rb') as f:
            if hashlib.file_digest(f, algo).hexdigest() != expected:
                raise ValueError(f'Unexpected input: {path}')
    out = Path(output)
    out.mkdir()
    with rasterio.open(cover_path) as cover, rasterio.open(dem_path) as dem, rasterio.open(fine_path) as fine:
        for name, (left, top) in REGIONS.items():
            seen, tiles = set(), {}
            for row in range(top, top+4):
                for col in range(left, left+6):
                    rgb, classes = render(col, row, cover, dem, fine, dense)
                    seen.update(classes)
                    for dc, dr in [(1, 0), (0, 1)]:
                        other = tiles.get((col-dc, row-dr))
                        if other is not None:
                            a, b = [v.swapaxes(0, dc) for v in (other, rgb)]
                            if not np.array_equal(a[SIZE+6:SIZE+2*PAD-6, 6:-6], b[6:2*PAD-6, 6:-6]):
                                raise ValueError(f'Inconsistent halo at {col}-{row}')
                    tiles[col, row] = rgb
                    Image.fromarray(rgb[PAD:-PAD, PAD:-PAD]).save(out/f'{col}-{row}.webp', quality=89, method=4)
            print(name, sorted(seen), flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('cover_path', 'dem_path', 'fine_path', 'output'):
        parser.add_argument(name)
    parser.add_argument('--dense', action='store_true', help='4×4 class samples and mixed crop margins')
    build(**vars(parser.parse_args()))
