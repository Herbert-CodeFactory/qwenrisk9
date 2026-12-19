"""Bake seamless high-frequency land shading from the same ETOPO as the atlas."""
import hashlib
import json
from pathlib import Path
import sys

import numpy as np
import rasterio
from rasterio.windows import Window
from PIL import Image

SIZE = 1536
ROOT = Path(__file__).resolve().parents[1]


def periodic(source):
    # Crossfade overlapping edges before differentiation to avoid seam shadows.
    for axis in (0, 1):
        data = np.moveaxis(source, axis, 0)
        n = len(data) - SIZE
        weight = np.sin(np.linspace(0, np.pi/2, n))[:, None] ** 2
        data[:n] = weight*data[:n] + (1-weight)*data[SIZE:]
        source = np.moveaxis(data[:SIZE], 0, axis)
    return source


def blur(field, radius):
    for axis in (0, 1):
        field = (np.roll(field, radius, axis) + 2*field + np.roll(field, -radius, axis)) / 4
    return field


def hillshade(z):
    # Normalize local slope so valley detail survives without clipping peaks.
    dx = np.roll(z, -1, 1) - np.roll(z, 1, 1)
    dy = np.roll(z, -1, 0) - np.roll(z, 1, 0)
    slope = (dx + .7*dy) / np.sqrt(120**2 + dx*dx + dy*dy)
    broad = slope
    for r in (1, 2, 4, 8, 16):
        broad = blur(broad, r)
    return slope - broad


def build(dem, output):
    meta = json.loads((ROOT/'assets/terrain/metadata.json').read_text())
    with open(dem, 'rb') as f:
        if hashlib.file_digest(f, 'sha256').hexdigest() != meta['sourceSha256']:
            raise ValueError('Expected the 60 arc-second atlas source')
    with rasterio.open(dem) as src:
        def sample(x, y):
            return periodic(src.read(1, window=Window(x, y, 1792, 1792)).astype('float32'))
        # Blend two differently oriented inland relief samples. Their locations
        # are not reproduced on the map; only fine light/dark variation is reused.
        z = hillshade(sample(14900, 2020)) + .66*hillshade(sample(3390, 1660).T)
    rng = np.random.default_rng(411)
    grain = rng.standard_normal(z.shape, dtype=np.float32)
    shade = 127.5 + 77*np.tanh(z*1.35) + 11*(grain-blur(grain, 1))
    Image.fromarray(shade.round().clip(0, 255).astype('uint8')).save(output, quality=91, method=5)


if __name__ == '__main__':
    build(*sys.argv[1:])
