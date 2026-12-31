"""Offline Manaus A/B. Apply GLAD height to the dense regional study only."""
import hashlib
from pathlib import Path
import runpy
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont
import rasterio
from rasterio.transform import from_bounds
from rasterio.windows import Window
from rasterio.warp import reproject, Resampling

HEIGHT = Window(99000, 60800, 24500, 9200)
HEIGHT_DIGEST = 'faa473719c237a54c9cd2d7a912f619b910b8df4614dbea532a17c9118f882f3'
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


def support(height, cover, shift):
    # Keep exactly the same low-height cells in both displaced controls.
    centre = height[:, shift:-shift]
    low = np.isfinite(centre) & (centre < 20)
    views = (cover[:, shift:-shift], cover[:, :-2*shift], cover[:, 2*shift:])
    for view in views:
        low &= (view >= 0) & (view <= 100)
    return (int(low.sum()), *(int((low & (view < 90)).sum()) for view in views))


def audit(cover, fraction, heights, output):
    # Stay on the GLAD geographic grid; no game projection, lighting or WebP.
    tree = runpy.run_path(str(Path(__file__).with_name('audit-tree-cover.py')))
    raw = tree['read'](fraction, 'cb8ac5ffdd33b6cf3c0797e24a53c05bead7612cc0cca89f12679cb25e11e226')
    with rasterio.open(heights) as src:
        data = src.read(1, window=HEIGHT)
        if hashlib.sha256(data.tobytes()).hexdigest() != HEIGHT_DIGEST:
            raise ValueError('Unexpected GLAD window')
        patch = Window(111122, 61442, 6000, 3000)
        target = from_bounds(*src.window_bounds(patch), 600, 300)
        h = data[642:3642, 12122:18122].reshape(300, 10, 600, 10)
        valid = (h > 0) & (h <= 60)
        count = valid.sum(axis=(1, 3))
        mean = np.divide(np.where(valid, h, 0).sum(axis=(1, 3)), count,
                         out=np.full(count.shape, np.nan), where=count >= 50)
    with rasterio.open(cover) as src:
        pct = np.full(mean.shape, np.nan, dtype='float32')
        reproject(raw, pct, src_transform=src.window_transform(CLASS), src_crs=src.crs,
                  src_nodata=255, dst_transform=target, dst_crs='EPSG:4326', dst_nodata=np.nan,
                  resampling=Resampling.average)
    for shift in (10, 20, 40):
        print('offset, low cells, aligned, west, east:', shift, *support(mean, pct, shift))
    sheet = Image.new('RGB', (1820, 400), '#101d25')
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.truetype('DejaVuSans.ttf', 18)
    agreement = np.where((mean < 20) & (pct < 90), 1, 0)
    agreement[(mean < 20) & (pct >= 90)] = 2
    colors = np.array([[30, 47, 54], [255, 201, 111], [84, 182, 198]], dtype='uint8')
    for i, (title, pixels) in enumerate([
            ('GLAD height · black 10 m to white 30 m', (mean-10)*12.75),
            ('LC100 tree cover · black 0% to white 100%', pct*2.55),
            ('Under 20 m · gold <90% cover, teal ≥90%', colors[agreement])]):
        image = np.asarray(Image.fromarray(np.nan_to_num(pixels).clip(0, 255).astype('uint8')).convert('RGB')).copy()
        image[~np.isfinite(mean) | ~np.isfinite(pct)] = [62, 80, 120]
        sheet.paste(Image.fromarray(image), (610*i, 42))
        draw.text((610*i+8, 8), title, font=font, fill='white')
    draw.text((8, 359), 'Manaus NE  /  2019  /  Blue: insufficient data  /  UMD GLAD (Potapov et al.)  ·  Modified Copernicus LC100 (Buchhorn et al., CC BY 4.0)', font=font, fill='white')
    with open(output, 'xb') as f:
        sheet.save(f, format='PNG')


def build(cover, heights, dense, output):
    atlas = runpy.run_path(str(Path(__file__).with_name('build-biome-study.py')))
    w, s, e, n = atlas['BOUNDS']
    dx, dy = (e-w)/128, (n-s)/64
    # Warp both tiles together, then split to avoid independent boundary samples.
    target = from_bounds(w+41*dx, n-34*dy, w+43*dx, n-33*dy, 1280, 640)
    forest = project(cover, CLASS, '09a7fce10468548a6e4f0c7be3198d81cc18b710393fb60cf26f53fc9fe2b02c', target, True)
    height = project(heights, HEIGHT, HEIGHT_DIGEST, target)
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
    if sys.argv[1:2] == ['--audit']:
        audit(*sys.argv[2:])
    else:
        build(*sys.argv[1:])
