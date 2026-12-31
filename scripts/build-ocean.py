"""Bake decorative Equal Earth sea colours from ETOPO or the fallback atlas."""
import hashlib
from pathlib import Path
import sys
import json
import numpy as np
from pyproj import Transformer
from PIL import Image, ImageFilter


def ocean(atlas):
    # Replace land with the shelf colour before downsampling so no terrestrial
    # colours bleed through the more precise vector shore at close zoom.
    result = Image.new('L', (2048, 1024))
    for y in range(16):
        for x in range(32):
            with Image.open(atlas / f'{x}-{y}.webp') as tile:
                r, g, b = np.asarray(tile.convert('RGB'), dtype=np.int16).transpose(2, 0, 1)
            shelf = np.where((b > g + 10) & (b > r + 28), (g-24)*7, 245)
            gray = Image.fromarray(shelf.clip(0, 255).astype('uint8'))
            result.paste(gray.resize((64, 64), Image.Resampling.BOX), (64*x, 64*y))
    # Fade the atlas's replicated edge pixels beyond the antimeridian.
    west, south, east, north = json.loads((atlas.parent / 'metadata.json').read_text())['bounds']
    yy = np.linspace(north, south, result.height)
    lon, _ = Transformer.from_crs(8857, 4326, always_xy=True).transform(np.full_like(yy, 100000), yy)
    longitude = np.outer(lon, np.linspace(west, east, result.width)/100000)
    fade = np.clip((180-np.abs(longitude))/3, 0, 1)
    soft = Image.fromarray((np.asarray(result)*fade).astype('uint8')).filter(ImageFilter.GaussianBlur(1.6))
    return Image.merge('RGB', [soft.point(lambda n: base + span*n/255)
                                for base, span in [(9, 12), (31, 39), (51, 35)]])


def shelf_palette(z):
    # Emphasize the first 150 m instead of mapping the entire Baltic to one shade.
    stops = [0, 30, 150, 1000, 5000]
    colors = [(14, 78, 99), (9, 60, 84), (6, 40, 66), (6, 32, 54), (5, 23, 42)]
    return np.stack([np.interp(-z, stops, c) for c in zip(*colors)], axis=-1).astype('uint8')


def shelves(source, metadata):
    import rasterio
    from rasterio.warp import reproject, Resampling
    with open(source, 'rb') as f:
        if hashlib.file_digest(f, 'sha256').hexdigest() != metadata['sourceSha256']:
            raise ValueError('Expected the same ETOPO grid as the terrain atlas')
    heights = np.empty((2048, 4096), dtype='float32')
    with rasterio.open(source) as src:
        reproject(rasterio.band(src, 1), heights, dst_crs='EPSG:8857', dst_nodata=-5000,
                  dst_transform=rasterio.transform.from_bounds(*metadata['bounds'], 4096, 2048),
                  resampling=Resampling.bilinear)
    return Image.fromarray(shelf_palette(heights)).filter(ImageFilter.GaussianBlur(.7))


if __name__ == '__main__':
    terrain = Path(__file__).resolve().parents[1] / 'assets/terrain'
    result = shelves(sys.argv[2], json.loads((terrain / 'metadata.json').read_text())) if len(sys.argv) == 3 else ocean(terrain / 'atlas')
    with Path(sys.argv[1]).open('xb') as output:
        result.save(output, 'WEBP', quality=91)
