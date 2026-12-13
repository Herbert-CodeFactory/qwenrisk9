#!/usr/bin/env python3
"""Prepare one halo-padded projected visual-relief tile from elevation rasters."""
import argparse
import importlib.util
import json
import math
from contextlib import ExitStack
from pathlib import Path

import numpy as np
import rasterio
from PIL import Image
from rasterio.enums import Resampling
from rasterio.merge import merge
from rasterio.transform import from_bounds
from rasterio.warp import reproject, transform_bounds

SPEC = importlib.util.spec_from_file_location('terrain_builder', Path(__file__).with_name('build-terrain.py'))
BUILDER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(BUILDER)
TILE_SIZE = 256
MAX_GROUP_PIXELS = 16000000


def tile_bounds(bounds, level, col, row):
    if not isinstance(level, int) or not 0 <= level <= 8:
        raise ValueError('Invalid tile level')
    cols, rows = 8 * (2 ** level), 4 * (2 ** level)
    if not isinstance(col, int) or not isinstance(row, int) or not 0 <= col < cols or not 0 <= row < rows:
        raise ValueError('Invalid tile index')
    west, south, east, north = bounds
    dx, dy = (east - west) / cols, (north - south) / rows
    return (west + col * dx, north - (row + 1) * dy, west + (col + 1) * dx, north - row * dy)


def build(sources, basemap, output_dir, level, col, row, span_cols=1, span_rows=1):
    if output_dir.exists() or output_dir.is_symlink():
        raise FileExistsError(f'Output directory already exists: {output_dir}')
    if not sources:
        raise ValueError('At least one elevation source required')
    if any(isinstance(n, bool) or not isinstance(n, int) or n < 1 for n in (span_cols, span_rows)):
        raise ValueError('Invalid tile group dimensions')
    shape = (span_rows * TILE_SIZE + 2, span_cols * TILE_SIZE + 2)
    if shape[0] * shape[1] > MAX_GROUP_PIXELS:
        raise ValueError('Destination tile group exceeds the size limit')
    data = json.loads(basemap.read_text())
    if data.get('crs') != 'EPSG:8857':
        raise ValueError('Expected existing EPSG:8857 basemap')
    map_bounds = BUILDER.projected_bounds(data['features'])
    first = tile_bounds(map_bounds, level, col, row)
    last = tile_bounds(map_bounds, level, col + span_cols - 1, row + span_rows - 1)
    west, south, east, north = first[0], last[1], last[2], first[3]
    dx, dy = (east - west) / (TILE_SIZE * span_cols), (north - south) / (TILE_SIZE * span_rows)
    padded = (west - dx, south - dy, east + dx, north + dy)
    elevations = np.full(shape, np.nan, dtype='float32')
    with ExitStack() as stack:
        datasets = [stack.enter_context(rasterio.open(source)) for source in sources]
        for src in datasets:
            if src.crs is None or src.count != 1:
                raise ValueError('Expected georeferenced single-band elevation rasters')
        if len(datasets) == 1:
            src = datasets[0]
            source_data, source_transform, nodata = rasterio.band(src, 1), src.transform, src.nodata
        else:
            # Mosaic adjacent samples before bilinear resampling; separately warping
            # each file clamps interpolation at source edges and creates seams.
            src = datasets[0]
            affine = src.transform
            if affine.b != 0 or affine.d != 0 or affine.a <= 0 or affine.e >= 0:
                raise ValueError('Mosaic sources must be north-up aligned grids')
            for other in datasets[1:]:
                t = other.transform
                if (other.crs != src.crs or t.b != 0 or t.d != 0 or
                    not math.isclose(t.a, affine.a, rel_tol=1e-10) or not math.isclose(t.e, affine.e, rel_tol=1e-10) or
                    not math.isclose((t.c - affine.c) / affine.a, round((t.c - affine.c) / affine.a), rel_tol=0, abs_tol=1e-7) or
                    not math.isclose((t.f - affine.f) / affine.e, round((t.f - affine.f) / affine.e), rel_tol=0, abs_tol=1e-7)):
                    raise ValueError('Mosaic sources must share a CRS, resolution and pixel alignment')
            left, bottom, right, top = transform_bounds('EPSG:8857', src.crs, *padded, densify_pts=21)
            if (not all(math.isfinite(v) for v in (left, bottom, right, top)) or right <= left or top <= bottom or
                (src.crs.is_geographic and right - left > 180)):
                raise ValueError('Source window crosses an unsupported projection seam')
            x0 = math.floor((left - affine.c) / affine.a) - 2
            x1 = math.ceil((right - affine.c) / affine.a) + 2
            y0 = math.floor((affine.f - top) / -affine.e) - 2
            y1 = math.ceil((affine.f - bottom) / -affine.e) + 2
            if (x1 - x0) * (y1 - y0) > 20000000:
                raise ValueError('Source mosaic exceeds the diagnostic size limit')
            source_bounds = (affine.c + x0 * affine.a, affine.f + y1 * affine.e,
                             affine.c + x1 * affine.a, affine.f + y0 * affine.e)
            mosaic, source_transform = merge(datasets, bounds=source_bounds, res=(affine.a, -affine.e),
                                             nodata=np.nan, dtype='float32', method='first')
            source_data, nodata = mosaic[0], np.nan
        reproject(source=source_data, destination=elevations, src_transform=source_transform,
                  src_crs=src.crs, src_nodata=nodata, dst_transform=from_bounds(*padded, *shape[::-1]),
                  dst_crs='EPSG:8857', dst_nodata=np.nan, resampling=Resampling.bilinear, num_threads=2)
    valid = np.isfinite(elevations)
    inner = valid[1:-1, 1:-1] & valid[:-2, 1:-1] & valid[2:, 1:-1] & valid[1:-1, :-2] & valid[1:-1, 2:]
    if not inner.any():
        raise ValueError('No valid elevation coverage for tile')
    rgba = BUILDER.hillshade(elevations, dx, dy)[1:-1, 1:-1].copy()
    rgba[:, :, 3] = np.where(inner, 255, 0).astype('uint8')
    output_dir.mkdir(parents=True)
    source_info = [{'name': source.name, 'sha256': BUILDER.sha256(source)} for source in sources]
    basemap_hash = BUILDER.sha256(basemap)
    grouped = span_cols != 1 or span_rows != 1
    for tile_y in range(span_rows):
        for tile_x in range(span_cols):
            tile_col, tile_row = col + tile_x, row + tile_y
            directory = output_dir / f'{level}-{tile_col}-{tile_row}' if grouped else output_dir
            if grouped:
                directory.mkdir()
            pixels = rgba[tile_y*TILE_SIZE:(tile_y+1)*TILE_SIZE, tile_x*TILE_SIZE:(tile_x+1)*TILE_SIZE]
            Image.fromarray(pixels).save(directory / 'relief.png', optimize=True)
            metadata = {'crs': 'EPSG:8857', 'level': level, 'col': tile_col, 'row': tile_row,
                        'bounds': tile_bounds(map_bounds, level, tile_col, tile_row), 'size': TILE_SIZE,
                        'basemapSha256': basemap_hash, 'sources': source_info,
                        'note': 'Decorative relief only; transparent where elevation or gradient neighbours are missing.'}
            if grouped:
                metadata['warpGroup'] = {'level': level, 'col': col, 'row': row, 'cols': span_cols, 'rows': span_rows}
            (directory / 'metadata.json').write_text(json.dumps(metadata, indent=2) + '\n')
            print(json.dumps(metadata))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output_dir', type=Path)
    parser.add_argument('--source', type=Path, action='append', required=True)
    parser.add_argument('--basemap', type=Path, default=Path('assets/world-basemap-8857.json'))
    parser.add_argument('--level', type=int, required=True)
    parser.add_argument('--col', type=int, required=True)
    parser.add_argument('--row', type=int, required=True)
    parser.add_argument('--span-cols', type=int, default=1)
    parser.add_argument('--span-rows', type=int, default=1)
    args = parser.parse_args()
    build(args.source, args.basemap, args.output_dir, args.level, args.col, args.row, args.span_cols, args.span_rows)


if __name__ == '__main__':
    main()
