#!/usr/bin/env python3
"""Extract a bounded diagnostic elevation window and geographic land mask."""
import argparse
import hashlib
import json
import math
from pathlib import Path

import numpy as np
import rasterio
from rasterio.features import rasterize
from rasterio.windows import Window, bounds as window_bounds, from_bounds, transform as window_transform


def validate_bounds(bounds, coverage):
    if len(bounds) != 4 or not all(math.isfinite(x) for x in bounds):
        raise ValueError('Invalid bounds')
    west, south, east, north = bounds
    if west >= east or south >= north or west < coverage[0] or south < coverage[1] or east > coverage[2] or north > coverage[3]:
        raise ValueError('Invalid or out-of-coverage bounds')


def digest(path):
    result = hashlib.sha256()
    with open(path, 'rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            result.update(chunk)
    return result.hexdigest()


def extract(source, land, output_dir, bounds):
    if output_dir.exists() or output_dir.is_symlink():
        raise FileExistsError(f'Output directory already exists: {output_dir}')
    features = json.loads(land.read_text())
    if features.get('type') != 'FeatureCollection' or not isinstance(features.get('features'), list):
        raise ValueError('Invalid land feature collection')
    crs = features.get('crs')
    if crs and crs.get('properties', {}).get('name') not in ('urn:ogc:def:crs:OGC:1.3:CRS84', 'EPSG:4326'):
        raise ValueError('Land geometry must use geographic longitude/latitude')
    geometries = [item['geometry'] for item in features['features'] if item.get('geometry')]
    if not geometries:
        raise ValueError('No land geometry')
    with rasterio.open(source) as src:
        if src.crs is None or src.crs.to_epsg() not in (4326, 9518) or src.count != 1 or src.transform.b != 0 or src.transform.d != 0 or src.transform.a <= 0 or src.transform.e >= 0:
            raise ValueError('Expected a north-up WGS84 geographic elevation grid')
        validate_bounds(bounds, src.bounds)
        raw = from_bounds(*bounds, transform=src.transform)
        x0, y0 = math.floor(raw.col_off), math.floor(raw.row_off)
        x1 = math.ceil(raw.col_off + raw.width)
        y1 = math.ceil(raw.row_off + raw.height)
        window = Window(x0, y0, x1 - x0, y1 - y0)
        if window.width * window.height > 5000000:
            raise ValueError('Window exceeds diagnostic size limit')
        values = src.read(1, window=window).astype('<f4')
        transform = window_transform(window, src.transform)
        mask = rasterize(((geometry, 1) for geometry in geometries), out_shape=values.shape,
                         transform=transform, fill=0, dtype='uint8')
        nodata = float(src.nodata) if src.nodata is not None and math.isfinite(src.nodata) else None
        actual = tuple(window_bounds(window, src.transform))
        source_crs = str(src.crs)
    output_dir.mkdir(parents=True)
    values.tofile(output_dir / 'elevation.f32')
    mask.tofile(output_dir / 'land.u8')
    metadata = {'source': source.name, 'sourceSha256': digest(source), 'landSha256': digest(land),
                'crs': source_crs, 'bounds': actual, 'width': values.shape[1], 'height': values.shape[0],
                'elevationEncoding': 'float32-le', 'landEncoding': 'uint8', 'nodata': nodata,
                'note': 'Diagnostic native-resolution window. Rasterized polygons are not a validated navigable route graph.'}
    (output_dir / 'metadata.json').write_text(json.dumps(metadata, indent=2) + '\n')
    print(json.dumps(metadata))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('land', type=Path)
    parser.add_argument('output_dir', type=Path)
    parser.add_argument('--bounds', type=float, nargs=4, required=True, metavar=('WEST', 'SOUTH', 'EAST', 'NORTH'))
    args = parser.parse_args()
    extract(args.source, args.land, args.output_dir, args.bounds)


if __name__ == '__main__':
    main()
