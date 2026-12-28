#!/usr/bin/env python3
"""Reassemble per-country shards from SUBDIVIDE_ONLY runs into final
provinces-8857.json / city-districts.json.

Mirrors main()'s final write in subdivide-countries.py: produced
features replace input features at the position of each country's
first input feature, non-target countries pass through, neighbours
are recomputed from final geometries (boundary intersection > 1 m),
and the same verification asserts run (union preserved, no overlaps,
exact counts, anchors covered, 9 cities/country, valid geometries).

Usage:
    python3 assemble-shards.py <input_dir> <output_dir> <shard_dir>...
where each shard_dir contains shards/<ISO>.json files as written by
subdivide-countries.py. A country may appear in only one shard_dir.
"""
import importlib.util
import json
import sys
from pathlib import Path

from shapely.geometry import Point, shape
from shapely.ops import unary_union
from shapely.strtree import STRtree

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location(
    'subdivide', HERE / 'subdivide-countries.py')
assert spec is not None and spec.loader is not None
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


def union_all(geoms):
    return unary_union(list(geoms)) if len(geoms) > 1 else geoms[0]


def main():
    assets = Path(sys.argv[1])
    out_dir = Path(sys.argv[2])
    shard_dirs = [Path(p) for p in sys.argv[3:]]
    out_dir.mkdir(parents=True, exist_ok=True)
    assert not (out_dir / 'provinces-8857.json').exists(), 'output exists'
    assert not (out_dir / 'city-districts.json').exists(), 'output exists'

    collection = m.load('provinces-8857.json', assets)
    districts = m.load('city-districts.json', assets)
    features = collection['features']

    produced_by_country = {}
    shard_districts = {}
    for shard_dir in shard_dirs:
        for shard_path in sorted((shard_dir / 'shards').glob('*.json')):
            country = shard_path.stem
            assert country not in produced_by_country, \
                f'{country} sharded twice ({shard_dir})'
            shard = json.load(open(shard_path))
            produced_by_country[country] = shard['features']
            shard_districts.update(shard['districts'])
    assert produced_by_country, 'no shards found'

    by_country = {}
    for feature in features:
        by_country.setdefault(districts[feature['code']]['countryId'],
                              []).append(feature)
    desired = {}
    for code, fs in by_country.items():
        if code in produced_by_country:
            desired[code] = m.desired_total(
                sum(shape(f['geometry']).area for f in fs) / 1e6)
    print('Assembling', len(produced_by_country), 'countries')

    final_features = []
    final_districts = {}
    emitted = set()
    for feature in features:
        code = feature['code']
        country = districts[code]['countryId']
        if country not in produced_by_country:
            final_features.append({k: v for k, v in feature.items()
                                   if k != '_parent'})
            final_districts[code] = dict(districts[code])
        elif country not in emitted:
            emitted.add(country)
            for produced in produced_by_country[country]:
                final_features.append({k: v for k, v in produced.items()
                                       if k != '_parent'})
                final_districts[produced['code']] = shard_districts[produced['code']]
    assert emitted == set(produced_by_country), 'shard without input features'

    shapes = {f['code']: shape(f['geometry']) for f in final_features}
    tree = STRtree(list(shapes.values()))
    codes = list(shapes)
    neighbors = {code: [] for code in codes}
    for i, code in enumerate(codes):
        for hit in tree.query(shapes[code].buffer(0.01), predicate='intersects'):
            other = codes[hit]
            if other <= code:
                continue
            if shapes[code].boundary.intersection(shapes[other].boundary).length > 1:
                neighbors[code].append(other)
                neighbors[other].append(code)
    for code, nb in neighbors.items():
        final_districts[code]['neighbors'] = sorted(nb)

    for code, fs in by_country.items():
        if code not in produced_by_country:
            continue
        before = union_all([shape(f['geometry']) for f in fs])
        country_shapes = [shapes[c] for c in final_districts
                          if final_districts[c]['countryId'] == code]
        after = union_all(country_shapes)
        diff = before.symmetric_difference(after).area / 1e6
        assert diff < 1.0, f'{code} union changed by {diff} km2'
        overlap = (sum(g.area for g in country_shapes) - after.area) / 1e6
        assert overlap < 1.0, f'{code} pieces overlap by {overlap} km2'
        count = sum(1 for d in final_districts.values()
                    if d['countryId'] == code)
        assert count == desired[code], \
            f'{code} has {count} provinces, expected {desired[code]}'
    for pid, district in final_districts.items():
        lon, lat = district['anchor']
        assert shapes[pid].covers(Point(*m.TO_8857.transform(lon, lat))), \
            f'{pid} anchor outside geometry'
    for code in produced_by_country:
        cities = [d for d in final_districts.values()
                  if d['countryId'] == code and d['city']]
        assert len(cities) == 9, f'{code} city count changed: {len(cities)}'
    for f in final_features:
        g = shape(f['geometry'])
        assert g.is_valid and g.area > 0, f"{f['code']} invalid after rounding"
    print('Desired totals: min', min(desired.values()),
          'max', max(desired.values()))

    with open(out_dir / 'provinces-8857.json', 'x') as fh:
        json.dump({'crs': 'EPSG:8857', 'type': 'FeatureCollection',
                   'features': final_features}, fh)
    with open(out_dir / 'city-districts.json', 'x') as fh:
        json.dump(final_districts, fh, indent=2)
    print(f'Wrote {len(final_features)} provinces '
          f'({len(final_districts)} districts) to {out_dir}')


if __name__ == '__main__':
    main()
