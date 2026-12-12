#!/usr/bin/env python3
"""Project Natural Earth countries as a non-playable world basemap.

Usage: build-world-basemap.py OUTPUT. OUTPUT must not already exist. Coordinates
are EPSG:8857 projected metres, not RFC 7946 longitude/latitude GeoJSON.
"""
import argparse
import json
from pathlib import Path

from pyproj import Transformer
from shapely.geometry import shape, mapping
from shapely.ops import transform

ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path, help='new output file; never overwritten')
    args = parser.parse_args()
    source = json.loads((ROOT / 'assets/natural-earth-50m-countries.geojson').read_text())
    projection = Transformer.from_crs('EPSG:4326', 'EPSG:8857', always_xy=True)
    features = []
    for feature in source['features']:
        geometry = transform(projection.transform, shape(feature['geometry']))
        if geometry.is_empty or geometry.geom_type not in ('Polygon', 'MultiPolygon'):
            raise ValueError(f"Unsupported geography: {feature['properties'].get('ADM0_A3')}")
        features.append({'code': feature['properties']['ADM0_A3'],
                         'name': feature['properties']['ADMIN'],
                         'geometry': mapping(geometry)})
    result = {'version': 1, 'crs': 'EPSG:8857', 'features': features}
    with args.output.open('x', encoding='utf-8') as output:
        json.dump(result, output, separators=(',', ':'), allow_nan=False)
    print(f'Wrote {len(features)} background country features to {args.output}')


if __name__ == '__main__':
    main()
