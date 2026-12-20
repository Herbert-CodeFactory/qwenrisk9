"""Bake the close view and a compact settlement slope mask from 30s ETOPO."""
import hashlib
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import subprocess
import sys

import numpy as np
from PIL import Image, ImageFilter
from pyproj import Transformer
import rasterio

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / 'assets/terrain'
SOURCE = '8630abc401cc6bdd30b507a68d3eb9eda5b65f5636f7199e4b1eefd476b5a9e2'
SIZE = 1280
PAD = 16


def shade(z, base):
    # Broad faces read at regional scale. A finer NW light and a narrow crest
    # highlight reveal the folds without turning every slope black or white.
    dy, dx = np.gradient(z)
    slope = np.hypot(dx, dy)
    broad = sum(np.roll(z, s, axis) for axis in (0, 1) for s in (-3, 3)) * .25
    by, bx = np.gradient((z + broad)*.5)
    light = .64*np.tanh((dx + .72*dy)/125) + .36*np.tanh((bx + .72*by)/175)
    crest = np.tanh((z-broad)/145)
    rugged = np.clip((slope+np.abs(z-broad)-25)/165, 0, 1)
    stone = np.clip((z-550)/1800, 0, 1) * (.44 + .45*rugged)
    snow = np.clip((z-2400)/1800, 0, 1) * np.clip((base[..., 1]-68)/60, 0, 1)
    rock = np.array([92, 92, 86], dtype='float32') + 72*snow[..., None]
    local = base + (rock-base)*stone[..., None]
    foothills = (1-rugged)*np.tanh((dx+.72*dy)/24)
    ink = 39*light + 14*foothills + 19*crest + 22*np.maximum(crest, 0)**3
    rgb = local + ink[..., None]*np.array([1.06, 1, .84], dtype='float32')
    return rgb.clip(12, 233).astype('uint8'), slope.clip(0, 255).astype('uint8')


def colours():
    # Use the same colour grading as the regional renderer, then remove its
    # baked hard shadows before relighting. Filter across tile boundaries.
    atlas = Image.new('RGB', (20480, 10240))
    for row in range(16):
        strip = Image.new('RGBA', (20480, 640))
        for col in range(32):
            strip.paste(Image.open(ASSETS / f'atlas/{col}-{row}.webp'), (640*col, 0))
        code = "const b=require('fs').readFileSync(0);require('./public/js/night-atlas').grade(new Uint8ClampedArray(b.buffer,b.byteOffset,b.length));process.stdout.write(b)"
        raw = subprocess.check_output(['node', '-e', code], cwd=ROOT, input=strip.tobytes())
        atlas.paste(Image.frombytes('RGBA', strip.size, raw), (0, 640*row))
    return atlas.filter(ImageFilter.GaussianBlur(1.7))


def build(source, target):
    with open(source, 'rb') as f:
        if hashlib.file_digest(f, 'sha256').hexdigest() != SOURCE:
            raise ValueError('Expected ETOPO 2022 global 30 arc-second surface')
    target = Path(target)
    target.mkdir()
    atlas = colours()
    with rasterio.open(source) as src:
        heights = src.read(1)
    west, south, east, north = json.loads((ASSETS / 'metadata.json').read_text())['bounds']
    transform = Transformer.from_crs(8857, 4326, always_xy=True)

    def tile(key):
        col, row = key
        x, y = col*SIZE, row*SIZE
        pad = np.arange(-PAD, SIZE+PAD)+.5
        ys = north - (y+pad)*(north-south)/(16*SIZE)
        xs = west + (x+pad)*(east-west)/(32*SIZE)
        lon, lat = transform.transform(np.full_like(ys, 100000.), ys.clip(south, north))
        u = np.clip((180+np.outer(lon, xs/100000))*120-.5, 0, 43198.999)
        v = np.clip((90-lat[:, None])*120-.5, 0, 21598.999)
        i, j = u.astype('int32'), v.astype('int32')
        a, b = (u-i).astype('float32'), (v-j).astype('float32')
        z = ((1-a)*heights[j,i]+a*heights[j,i+1])*(1-b) + ((1-a)*heights[j+1,i]+a*heights[j+1,i+1])*b
        z = np.maximum(0, z)
        crop = atlas.crop(((x-PAD)//2, (y-PAD)//2, (x+SIZE+PAD)//2, (y+SIZE+PAD)//2))
        rgb, slope = shade(z, np.asarray(crop.resize(z.shape, Image.Resampling.BICUBIC), dtype='float32'))
        # Pack four 320x320 slope quadrants side by side below the visible image.
        # Leave a full WebP block of bleed so sampling the bottom row at
        # fractional zoom cannot introduce a line of slope-mask pixels.
        image = Image.new('RGB', (SIZE, SIZE+PAD+320))
        image.paste(Image.fromarray(rgb[PAD:,PAD:-PAD]))
        mask = Image.fromarray(slope[PAD:-PAD,PAD:-PAD]).resize((640,640), Image.Resampling.BOX)
        for k in range(4):
            l, t = k%2*320, k//2*320
            image.paste(mask.crop((l,t,l+320,t+320)), (k*320,SIZE+PAD))
        image.save(target / f'{col}-{row}.webp', quality=89, method=3)

    with ThreadPoolExecutor(max_workers=6) as pool:
        for n, _ in enumerate(pool.map(tile, ((x,y) for y in range(16) for x in range(32))), 1):
            if n%32 == 0:
                print(n, flush=True)


if __name__ == '__main__':
    build(*sys.argv[1:])
