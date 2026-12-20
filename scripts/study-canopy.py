"""Offline Manaus A/B. Apply GLAD height to the dense regional study only."""
import hashlib
from pathlib import Path
import runpy
import sys

import numpy as np
from PIL import Image
import rasterio
from rasterio.transform import from_bounds
from rasterio.windows import Window
from rasterio.warp import reproject, Resampling

HEIGHT = Window(99000, 60800, 24500, 9200)
CLASS = Window(459*256, 322*256, 26*256, 13*256)


def modulate(rgb, forest, height):
    # A bounded illustration of stand structure; not a new elevation surface.
    weight = forest * np.tanh((25 - np.nan_to_num(height, nan=25))/5)
    return np.rint(rgb + weight[..., None]*[16, 11, -3]).clip(0, 255).astype('uint8')


def project(path, window, digest, target, classes=False):
    with rasterio.open(path) as src:
        data = src.read(1, window=window)
        if src.crs.to_epsg() != 4326 or hashlib.sha256(data.tobytes()).hexdigest() != digest:
            raise ValueError(f'Unexpected source window: {path}')
        if classes:
            data = (data == 112).astype('uint8')
        else:
            # Water, snow, missing, and zero heights must not lower stand means.
            data[(data > 60) | (data == 0)] = 255
        result = np.empty((640, 1280), dtype='float32')
        reproject(data, result, src_transform=src.window_transform(window), src_crs=src.crs,
                  src_nodata=255, dst_transform=target, dst_crs='EPSG:8857', dst_nodata=np.nan,
                  resampling=Resampling.average)
        return result


def build(cover, heights, dense, output):
    atlas = runpy.run_path(str(Path(__file__).with_name('build-biome-study.py')))
    w, s, e, n = atlas['BOUNDS']
    dx, dy = (e-w)/128, (n-s)/64
    # Warp both tiles together, then split to avoid independent boundary samples.
    target = from_bounds(w+41*dx, n-34*dy, w+43*dx, n-33*dy, 1280, 640)
    forest = project(cover, CLASS, '09a7fce10468548a6e4f0c7be3198d81cc18b710393fb60cf26f53fc9fe2b02c', target, True)
    height = project(heights, HEIGHT, 'faa473719c237a54c9cd2d7a912f619b910b8df4614dbea532a17c9118f882f3', target)
    valid = height[(forest >= .95) & np.isfinite(height)]
    if not np.isfinite(forest).all() or not valid.size:
        raise ValueError('Missing Manaus coverage')
    print('>=95% class 112:', valid.size, 'height p10/50/90 (m):', np.percentile(valid, [10, 50, 90]))
    out = Path(output)
    out.mkdir()
    for i, key in enumerate(['41-33.webp', '42-33.webp']):
        with Image.open(Path(dense)/key) as image:
            if image.size != (640, 640) or image.mode != 'RGB':
                raise ValueError(key)
            sl = np.s_[:, 640*i:640*(i+1)]
            adjusted = modulate(np.asarray(image), forest[sl], height[sl])
            # Lossless to isolate this experiment from a second lossy encode.
            Image.fromarray(adjusted).save(out/key, lossless=True, method=4)


if __name__ == '__main__':
    build(*sys.argv[1:])
