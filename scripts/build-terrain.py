#!/usr/bin/env python3
"""Build projected visual relief from a local ETOPO GeoTIFF; never downloads data."""
import argparse
import hashlib
import json
import math
from pathlib import Path

import numpy as np
import rasterio
from PIL import Image
from rasterio.enums import Resampling
from rasterio.transform import from_bounds
from rasterio.warp import reproject


def projected_bounds(features):
    bounds = [math.inf, math.inf, -math.inf, -math.inf]

    def visit(value):
        if len(value) >= 2 and isinstance(value[0], (int, float)) and isinstance(value[1], (int, float)):
            x, y = value[:2]
            bounds[0] = min(bounds[0], x)
            bounds[1] = min(bounds[1], y)
            bounds[2] = max(bounds[2], x)
            bounds[3] = max(bounds[3], y)
        else:
            for item in value:
                visit(item)

    for feature in features:
        visit(feature['geometry']['coordinates'])
    if not all(math.isfinite(value) for value in bounds) or bounds[2] <= bounds[0] or bounds[3] <= bounds[1]:
        raise ValueError('Invalid projected map bounds')
    return tuple(bounds)


def hillshade(elevation, pixel_width, pixel_height):
    valid = np.isfinite(elevation)
    values = np.where(valid, elevation, 0).astype('float32')
    dy, dx = np.gradient(values, pixel_height, pixel_width)
    # Directional illumination is decorative; it is not the gameplay slope model.
    dx *= 8
    dy *= 8
    sun = np.array([-0.5, -0.5, math.sqrt(0.5)], dtype='float32')
    illumination = (-dx * sun[0] - dy * sun[1] + sun[2]) / np.sqrt(dx * dx + dy * dy + 1)
    light = np.clip(128 + (illumination - sun[2]) * 300, 30, 240).astype('uint8')
    rgba = np.empty((*values.shape, 4), dtype='uint8')
    rgba[:, :, :3] = light[:, :, None]
    rgba[:, :, 3] = np.where(valid, 255, 0).astype('uint8')
    return rgba


def sha256(path):
    digest = hashlib.sha256()
    with open(path, 'rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def build(source, basemap, output_dir, width):
    if output_dir.exists():
        raise FileExistsError(f'Output directory already exists: {output_dir}')
    data = json.loads(basemap.read_text())
    if data.get('crs') != 'EPSG:8857':
        raise ValueError('Expected existing EPSG:8857 basemap')
    bounds = projected_bounds(data['features'])
    height = round(width * (bounds[3] - bounds[1]) / (bounds[2] - bounds[0]))
    if width < 4 or height < 4:
        raise ValueError('Relief output is too small')
    dst = np.full((height, width), np.nan, dtype='float32')
    with rasterio.open(source) as src:
        if src.crs is None or src.count != 1:
            raise ValueError('Expected a georeferenced single-band elevation raster')
        reproject(source=rasterio.band(src, 1), destination=dst, src_transform=src.transform,
                  src_crs=src.crs, src_nodata=src.nodata, dst_transform=from_bounds(*bounds, width, height),
                  dst_crs='EPSG:8857', dst_nodata=np.nan, resampling=Resampling.bilinear, num_threads=2)
    if not np.isfinite(dst).any():
        raise ValueError('Elevation raster does not overlap the map')
    rgba = hillshade(dst, (bounds[2] - bounds[0]) / width, (bounds[3] - bounds[1]) / height)
    output_dir.mkdir(parents=True)
    Image.fromarray(rgba).save(output_dir / f'relief-{width}.png', optimize=True)
    Image.fromarray(rgba).resize((width // 2, height // 2), Image.Resampling.LANCZOS).save(output_dir / f'relief-{width // 2}.png', optimize=True)
    metadata = {'source': source.name, 'sourceSha256': sha256(source), 'basemapSha256': sha256(basemap),
                'crs': 'EPSG:8857', 'bounds': bounds, 'width': width, 'height': height,
                'note': 'Decorative projected hillshade, not elevation data for gameplay.'}
    (output_dir / 'metadata.json').write_text(json.dumps(metadata, indent=2) + '\n')
    print(json.dumps(metadata))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('output_dir', type=Path)
    parser.add_argument('--basemap', type=Path, default=Path('assets/world-basemap-8857.json'))
    parser.add_argument('--width', type=int, default=2048, choices=[2048])
    args = parser.parse_args()
    build(args.source, args.basemap, args.output_dir, args.width)


if __name__ == '__main__':
    main()
