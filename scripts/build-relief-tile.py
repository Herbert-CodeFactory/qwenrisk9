#!/usr/bin/env python3
"""Prepare one halo-padded projected visual-relief tile from elevation rasters."""
import argparse
import importlib.util
import json
from pathlib import Path

import numpy as np
import rasterio
from PIL import Image
from rasterio.enums import Resampling
from rasterio.transform import from_bounds
from rasterio.warp import reproject

SPEC = importlib.util.spec_from_file_location('terrain_builder', Path(__file__).with_name('build-terrain.py'))
BUILDER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(BUILDER)
TILE_SIZE = 256


def tile_bounds(bounds, level, col, row):
    if not isinstance(level, int) or not 0 <= level <= 8:
        raise ValueError('Invalid tile level')
    cols, rows = 8 * (2 ** level), 4 * (2 ** level)
    if not isinstance(col, int) or not isinstance(row, int) or not 0 <= col < cols or not 0 <= row < rows:
        raise ValueError('Invalid tile index')
    west, south, east, north = bounds
    dx, dy = (east - west) / cols, (north - south) / rows
    return (west + col * dx, north - (row + 1) * dy, west + (col + 1) * dx, north - row * dy)


def build(sources, basemap, output_dir, level, col, row):
    if output_dir.exists() or output_dir.is_symlink():
        raise FileExistsError(f'Output directory already exists: {output_dir}')
    if not sources:
        raise ValueError('At least one elevation source required')
    data = json.loads(basemap.read_text())
    if data.get('crs') != 'EPSG:8857':
        raise ValueError('Expected existing EPSG:8857 basemap')
    bounds = tile_bounds(BUILDER.projected_bounds(data['features']), level, col, row)
    west, south, east, north = bounds
    dx, dy = (east - west) / TILE_SIZE, (north - south) / TILE_SIZE
    padded = (west - dx, south - dy, east + dx, north + dy)
    shape = (TILE_SIZE + 2, TILE_SIZE + 2)
    elevations = np.full(shape, np.nan, dtype='float32')
    for source in sources:
        with rasterio.open(source) as src:
            if src.crs is None or src.count != 1:
                raise ValueError('Expected georeferenced single-band elevation rasters')
            part = np.full(shape, np.nan, dtype='float32')
            reproject(source=rasterio.band(src, 1), destination=part, src_transform=src.transform,
                      src_crs=src.crs, src_nodata=src.nodata, dst_transform=from_bounds(*padded, *shape[::-1]),
                      dst_crs='EPSG:8857', dst_nodata=np.nan, resampling=Resampling.bilinear, num_threads=2)
            fill = ~np.isfinite(elevations) & np.isfinite(part)
            elevations[fill] = part[fill]
    valid = np.isfinite(elevations)
    inner = valid[1:-1, 1:-1] & valid[:-2, 1:-1] & valid[2:, 1:-1] & valid[1:-1, :-2] & valid[1:-1, 2:]
    if not inner.any():
        raise ValueError('No valid elevation coverage for tile')
    rgba = BUILDER.hillshade(elevations, dx, dy)[1:-1, 1:-1].copy()
    rgba[:, :, 3] = np.where(inner, 255, 0).astype('uint8')
    output_dir.mkdir(parents=True)
    Image.fromarray(rgba).save(output_dir / 'relief.png', optimize=True)
    metadata = {'crs': 'EPSG:8857', 'level': level, 'col': col, 'row': row,
                'bounds': bounds, 'size': TILE_SIZE, 'basemapSha256': BUILDER.sha256(basemap),
                'sources': [{'name': source.name, 'sha256': BUILDER.sha256(source)} for source in sources],
                'note': 'Decorative relief only; transparent where elevation or gradient neighbours are missing.'}
    (output_dir / 'metadata.json').write_text(json.dumps(metadata, indent=2) + '\n')
    print(json.dumps(metadata))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output_dir', type=Path)
    parser.add_argument('--source', type=Path, action='append', required=True)
    parser.add_argument('--basemap', type=Path, default=Path('assets/world-basemap-8857.json'))
    parser.add_argument('--level', type=int, required=True)
    parser.add_argument('--col', type=int, required=True)
    parser.add_argument('--row', type=int, required=True)
    args = parser.parse_args()
    build(args.source, args.basemap, args.output_dir, args.level, args.col, args.row)


if __name__ == '__main__':
    main()
