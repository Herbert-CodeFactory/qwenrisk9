#!/usr/bin/env python3
"""Reproject a local Natural Earth I RGB raster to the existing terrain bounds.

Output is a new JPEG; the builder never overwrites an existing file.
"""
import argparse
import json
from pathlib import Path

import numpy as np
import rasterio
from PIL import Image
from rasterio.enums import Resampling
from rasterio.transform import from_bounds
from rasterio.warp import reproject


def build(source, metadata_file, output, width=4096):
    if output.exists():
        raise FileExistsError(f'Output already exists: {output}')
    metadata = json.loads(metadata_file.read_text())
    bounds = metadata['bounds']
    if metadata.get('crs') != 'EPSG:8857' or len(bounds) != 4 or width < 4:
        raise ValueError('Expected valid EPSG:8857 terrain metadata and width')
    height = round(width * (bounds[3] - bounds[1]) / (bounds[2] - bounds[0]))
    if height < 4:
        raise ValueError('Output height is too small')
    dst = np.zeros((3, height, width), dtype='uint8')
    with rasterio.open(source) as src:
        if src.crs is None or src.count < 3:
            raise ValueError('Expected a georeferenced RGB raster')
        for band in range(3):
            reproject(source=rasterio.band(src, band + 1), destination=dst[band],
                      src_transform=src.transform, src_crs=src.crs,
                      dst_transform=from_bounds(*bounds, width, height), dst_crs='EPSG:8857',
                      resampling=Resampling.bilinear, num_threads=2)
    Image.fromarray(np.moveaxis(dst, 0, -1)).save(output, format='JPEG', quality=90, optimize=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--metadata', type=Path, default=Path('assets/terrain/metadata.json'))
    args = parser.parse_args()
    build(args.source, args.metadata, args.output)


if __name__ == '__main__':
    main()
