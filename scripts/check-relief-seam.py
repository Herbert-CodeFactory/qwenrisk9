#!/usr/bin/env python3
"""Compare neighboring relief tiles with a single continuous reference warp."""
import argparse
import importlib.util
import json
import math
from pathlib import Path

import numpy as np
import rasterio
from PIL import Image
from rasterio.enums import Resampling
from rasterio.transform import from_bounds
from rasterio.warp import reproject

SPEC = importlib.util.spec_from_file_location('relief_tile', Path(__file__).with_name('build-relief-tile.py'))
TILE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(TILE)


def compare(source, basemap, left_dir, right_dir, strip_width=2):
    if not isinstance(strip_width, int) or isinstance(strip_width, bool) or not 1 <= strip_width <= TILE.TILE_SIZE:
        raise ValueError('Invalid seam strip width')
    data = json.loads(basemap.read_text())
    if data.get('crs') != 'EPSG:8857':
        raise ValueError('Expected existing EPSG:8857 basemap')
    map_bounds = TILE.BUILDER.projected_bounds(data['features'])
    basemap_hash = TILE.BUILDER.sha256(basemap)
    source_hash = TILE.BUILDER.sha256(source)
    metadata = [json.loads((directory / 'metadata.json').read_text()) for directory in (left_dir, right_dir)]
    left, right = metadata
    indices = [(item.get('level'), item.get('col'), item.get('row')) for item in metadata]
    if any(any(isinstance(n, bool) or not isinstance(n, int) for n in index) for index in indices):
        raise ValueError('Invalid tile index')
    if indices[0][0] != indices[1][0] or indices[0][2] != indices[1][2] or indices[1][1] != indices[0][1] + 1:
        raise ValueError('Tiles must be horizontally adjacent at the same level')
    for item, (level, col, row) in zip(metadata, indices):
        expected = TILE.tile_bounds(map_bounds, level, col, row)
        bounds = item.get('bounds')
        if (item.get('crs') != 'EPSG:8857' or item.get('size') != TILE.TILE_SIZE or
            item.get('basemapSha256') != basemap_hash or not isinstance(bounds, list) or len(bounds) != 4 or
            not all(isinstance(n, (int, float)) and not isinstance(n, bool) and math.isfinite(n) and
                    math.isclose(n, expected[i], rel_tol=0, abs_tol=0.01) for i, n in enumerate(bounds))):
            raise ValueError('Tile metadata does not match the basemap')
        sources = item.get('sources')
        if not isinstance(sources, list) or len(sources) != 1 or sources[0] != {'name': source.name, 'sha256': source_hash}:
            raise ValueError('This audit requires the same single source for both tiles')
    images = []
    for directory in (left_dir, right_dir):
        with Image.open(directory / 'relief.png') as image:
            if image.format != 'PNG' or image.size != (TILE.TILE_SIZE, TILE.TILE_SIZE):
                raise ValueError('Invalid tile image')
            images.append(np.asarray(image.convert('RGBA')))
    size = TILE.TILE_SIZE
    west, south, _, north = left['bounds']
    east = right['bounds'][2]
    dx, dy = (east - west) / (size * 2), (north - south) / size
    padded = (west - dx, south - dy, east + dx, north + dy)
    elevations = np.full((size + 2, size * 2 + 2), np.nan, dtype='float32')
    with rasterio.open(source) as src:
        if src.crs is None or src.count != 1:
            raise ValueError('Expected a georeferenced single-band elevation raster')
        reproject(source=rasterio.band(src, 1), destination=elevations, src_transform=src.transform,
                  src_crs=src.crs, src_nodata=src.nodata, dst_transform=from_bounds(*padded, size * 2 + 2, size + 2),
                  dst_crs='EPSG:8857', dst_nodata=np.nan, resampling=Resampling.bilinear, num_threads=2)
    valid = np.isfinite(elevations)
    inner = valid[1:-1, 1:-1] & valid[:-2, 1:-1] & valid[2:, 1:-1] & valid[1:-1, :-2] & valid[1:-1, 2:]
    reference = TILE.BUILDER.hillshade(elevations, dx, dy)[1:-1, 1:-1].copy()
    reference[:, :, 3] = np.where(inner, 255, 0).astype('uint8')
    actual = np.concatenate(images, axis=1)
    diff = np.abs(actual.astype('int16') - reference.astype('int16'))

    def metrics(area):
        return {'pixels_different': int(np.count_nonzero(np.any(area != 0, axis=2))),
                'max_component_difference': int(area.max()), 'mean_component_difference': float(area.mean())}

    return {'level': indices[0][0], 'left': list(indices[0]), 'right': list(indices[1]),
            'strip_width_each_side': strip_width, 'strip': metrics(diff[:, size-strip_width:size+strip_width]),
            'whole_pair': metrics(diff), 'source_sha256': source_hash, 'basemap_sha256': basemap_hash}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, required=True)
    parser.add_argument('--basemap', type=Path, default=Path('assets/world-basemap-8857.json'))
    parser.add_argument('--left', type=Path, required=True)
    parser.add_argument('--right', type=Path, required=True)
    parser.add_argument('--strip-width', type=int, default=2)
    parser.add_argument('--max-diff', type=int, default=0)
    args = parser.parse_args()
    if not 0 <= args.max_diff <= 255:
        parser.error('--max-diff must be between 0 and 255')
    result = compare(args.source, args.basemap, args.left, args.right, args.strip_width)
    print(json.dumps(result, sort_keys=True))
    return 0 if result['strip']['max_component_difference'] <= args.max_diff else 1


if __name__ == '__main__':
    raise SystemExit(main())
