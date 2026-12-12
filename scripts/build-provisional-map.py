#!/usr/bin/env python3
"""Build a provisional, separate province geometry asset; never change game state.

Usage: build-provisional-map.py OUTPUT. OUTPUT must not already exist. The
result is projected EPSG:8857 JSON, not longitude/latitude RFC 7946 GeoJSON.
Country subdivisions are generated equal-area bands, not administrative borders.
"""

import argparse
import importlib.util
import json
from pathlib import Path
import subprocess

from pyproj import Transformer
from shapely.geometry import shape, mapping
from shapely.ops import transform

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('partition_country_geometry', ROOT / 'scripts/partition-country-geometry.py')
partition = importlib.util.module_from_spec(spec)
spec.loader.exec_module(partition)


def build_map():
    world = json.loads((ROOT / 'assets/natural-earth-50m-countries.geojson').read_text())
    legacy = json.loads((ROOT / 'assets/game-map.geojson').read_text())
    ids = list(legacy['provinces'])
    js = ("const {countryCodeForProvince}=require('./src/map/country-lookup');"
          "let data='';process.stdin.on('data',x=>data+=x);"
          "process.stdin.on('end',()=>console.log(JSON.stringify(JSON.parse(data).map(countryCodeForProvince))));")
    codes = json.loads(subprocess.run(['node', '-e', js], cwd=ROOT, input=json.dumps(ids),
                                      text=True, capture_output=True, check=True).stdout)
    groups = {}
    for province_id, code in zip(ids, codes):
        if not code:
            raise ValueError(f'No country mapping for {province_id}')
        groups.setdefault(code, []).append(province_id)
    features = {feature['properties']['ADM0_A3']: feature for feature in world['features']}
    projection = Transformer.from_crs('EPSG:4326', 'EPSG:8857', always_xy=True)
    provinces = {}
    for code, province_ids in sorted(groups.items()):
        country = transform(projection.transform, shape(features[code]['geometry']))
        province_ids.sort(key=lambda value: int(value.rsplit('_', 1)[1]))
        for province_id, geometry in zip(province_ids, partition.partition_equal_area(country, len(province_ids))):
            if geometry.is_empty or not geometry.is_valid or geometry.geom_type not in ('Polygon', 'MultiPolygon'):
                raise ValueError(f'Invalid partition for {province_id}')
            point = geometry.representative_point()
            provinces[province_id] = {'countryCode': code, 'geometry': mapping(geometry),
                                      'labelPoint': [point.x, point.y]}
    return {'version': 1, 'crs': 'EPSG:8857', 'provisional': True, 'provinces': provinces}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path, help='new output file; existing files are never overwritten')
    args = parser.parse_args()
    result = build_map()
    with args.output.open('x', encoding='utf-8') as output:
        json.dump(result, output, separators=(',', ':'), allow_nan=False)
    print(f"Wrote {len(result['provinces'])} provisional provinces to {args.output}")


if __name__ == '__main__':
    main()
