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

from shapely.geometry import MultiPolygon, Point, mapping, shape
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


def feature_with_geometry(feature, geom):
    result = {k: v for k, v in feature.items() if k != '_parent'}
    result['geometry'] = mapping(geom)
    return result


def has_vertex_touch(geometry):
    parts = list(geometry.geoms) if isinstance(geometry, MultiPolygon) else [geometry]
    return any(
        first.distance(second) <= 1e-9 and first.intersection(second).length == 0.0
        for i, first in enumerate(parts)
        for second in parts[i + 1:])


def repair_known_baseline_vertex_touch(final_features, final_districts,
                                       produced_by_country):
    """Separate BRN's inherited point-touching enclaves by one millimetre."""
    feature_by_code = {feature['code']: feature for feature in final_features}
    code = 'BRN'
    if 'BRN' in produced_by_country or code not in feature_by_code:
        return
    assert final_districts[code]['countryId'] == 'BRN'
    feature = feature_by_code[code]
    geometry = shape(feature['geometry'])
    if not isinstance(geometry, MultiPolygon) or not has_vertex_touch(geometry):
        return
    clearance_m = 0.001
    repaired = geometry.buffer(-clearance_m)
    assert isinstance(repaired, MultiPolygon) and not repaired.is_empty, \
        'BRN de-touch repair changed geometry type or erased the feature'
    assert len(repaired.geoms) == len(geometry.geoms), \
        'BRN de-touch repair changed component count'
    assert repaired.is_valid and not has_vertex_touch(repaired), \
        'BRN de-touch repair did not separate its components'
    assert repaired.difference(geometry).area <= 1e-6, \
        'BRN de-touch repair added land'
    area_loss_km2 = geometry.difference(repaired).area / 1e6
    assert area_loss_km2 < 0.001, \
        f'BRN de-touch repair removed {area_loss_km2} km2'
    feature_by_code[code] = feature_with_geometry(feature, repaired)
    final_features[:] = [feature_by_code[feature['code']] for feature in final_features]
    print(f'BRN de-touch repair: {clearance_m:g} m inward, '
          f'{area_loss_km2:.9f} km2 removed')


def repair_introduced_overlaps(final_features, final_districts,
                               source_features, source_districts,
                               produced_by_country):
    """Remove only overlap area that was not present in the source map."""
    feature_by_code = {feature['code']: feature for feature in final_features}
    codes = list(feature_by_code)
    assert set(codes) == set(source_features), \
        'source and assembled province IDs differ during overlap repair'
    source_shapes = {code: shape(feature['geometry'])
                     for code, feature in source_features.items()}
    shapes = {code: shape(feature['geometry'])
              for code, feature in feature_by_code.items()}
    country_by_code = {code: district['countryId']
                       for code, district in final_districts.items()}
    generated = set(produced_by_country)
    generated_expansion = {}
    for country in generated:
        source_union = union_all([
            source_shapes[code] for code, district in source_districts.items()
            if district['countryId'] == country])
        final_union = union_all([
            shapes[code] for code, district in final_districts.items()
            if district['countryId'] == country])
        generated_expansion[country] = final_union.difference(source_union).area

    tree = STRtree([shapes[code] for code in codes])
    repaired_pairs = 0
    removed_area_km2 = 0.0
    area_epsilon_m2 = 1e-3  # Same threshold as the full-v2 audit's 1e-9 km2.
    clearance_m = 0.0001  # 0.1 mm avoids GEOS residual slivers; below neighbor tolerance.

    for i, code in enumerate(codes):
        for hit in tree.query(shapes[code], predicate='intersects'):
            j = int(hit)
            if j <= i:
                continue
            other = codes[j]
            country_a = country_by_code[code]
            country_b = country_by_code[other]
            if country_a not in generated and country_b not in generated:
                continue
            overlap = shapes[code].intersection(shapes[other])
            if overlap.is_empty or overlap.area <= area_epsilon_m2:
                continue
            source_overlap = source_shapes[code].intersection(source_shapes[other])
            introduced = overlap.difference(source_overlap)
            if introduced.is_empty or introduced.area <= area_epsilon_m2:
                continue

            generated_a = country_a in generated
            generated_b = country_b in generated
            if generated_a != generated_b:
                target = code if generated_a else other
            elif country_a == country_b:
                target = other  # Stable final-feature order breaks internal ties.
            elif (generated_expansion[country_a] >
                  generated_expansion[country_b] + area_epsilon_m2):
                target = code
            elif (generated_expansion[country_b] >
                  generated_expansion[country_a] + area_epsilon_m2):
                target = other
            else:
                target = other if country_b > country_a else code

            before = shapes[target]
            after = before.difference(introduced.buffer(clearance_m))
            assert not after.is_empty and after.area > 0 and after.is_valid, \
                f'{target} invalid after removing introduced overlap with {other if target == code else code}'
            added_area_m2 = after.difference(before).area
            assert added_area_m2 <= area_epsilon_m2, \
                f'overlap repair added {added_area_m2:.12g} m2 to {target}'
            removed_area_km2 += before.difference(after).area / 1e6
            shapes[target] = after
            feature_by_code[target] = feature_with_geometry(
                feature_by_code[target], after)
            repaired_pairs += 1

    remaining = []
    for i, code in enumerate(codes):
        for hit in tree.query(shapes[code], predicate='intersects'):
            j = int(hit)
            if j <= i:
                continue
            other = codes[j]
            if (country_by_code[code] not in generated and
                    country_by_code[other] not in generated):
                continue
            excess = (shapes[code].intersection(shapes[other]).area -
                      source_shapes[code].intersection(
                          source_shapes[other]).area)
            if excess > area_epsilon_m2:
                remaining.append((code, other, excess / 1e6))
    assert not remaining, \
        f'introduced overlap remains after repair: {remaining[:10]}'

    final_features[:] = [feature_by_code[code] for code in codes]
    if repaired_pairs:
        print(f'Removed introduced overlap from {repaired_pairs} province pairs; '
              f'{removed_area_km2:.9f} km2 assigned to the source-side partition')


def restore_known_topology(final_features, final_districts, source_features,
                           source_districts, produced_by_country, source_order):
    """Keep the Vatican enclave and Kaliningrad identity from the source map."""
    feature_by_code = {feature['code']: feature for feature in final_features}
    restored_codes = set()

    if 'ITA' in produced_by_country:
        vat_code = 'VAT'
        assert vat_code in source_features and vat_code in feature_by_code, \
            'Vatican source feature is required to preserve its enclave'
        vat_geometry = shape(source_features[vat_code]['geometry'])
        feature_by_code[vat_code] = {
            k: v for k, v in source_features[vat_code].items() if k != '_parent'
        }
        final_districts[vat_code] = dict(source_districts[vat_code])
        for code, feature in list(feature_by_code.items()):
            if final_districts[code]['countryId'] != 'ITA':
                continue
            geometry = shape(feature['geometry'])
            if geometry.intersects(vat_geometry):
                geometry = geometry.difference(vat_geometry)
                assert not geometry.is_empty and geometry.area > 0, \
                    f'{code} was erased while restoring Vatican enclave'
                assert geometry.intersection(vat_geometry).area <= 1e-6, \
                    f'{code} still overlaps Vatican after enclave restoration'
                feature_by_code[code] = feature_with_geometry(feature, geometry)

    if 'RUS' in produced_by_country:
        kal_code = 'RUS_kaliningrad'
        assert kal_code in source_features and kal_code in source_districts, \
            'Kaliningrad source feature is required to preserve its identity'
        kal_geometry = shape(source_features[kal_code]['geometry'])
        for code, feature in list(feature_by_code.items()):
            if code == kal_code or final_districts[code]['countryId'] != 'RUS':
                continue
            geometry = shape(feature['geometry'])
            if geometry.intersects(kal_geometry):
                geometry = geometry.difference(kal_geometry)
                assert not geometry.is_empty and geometry.area > 0, \
                    f'{code} was erased while separating Kaliningrad'
                feature_by_code[code] = feature_with_geometry(feature, geometry)
        if kal_code not in feature_by_code:
            restored_codes.add(kal_code)
        feature_by_code[kal_code] = {
            k: v for k, v in source_features[kal_code].items() if k != '_parent'
        }
        final_districts[kal_code] = dict(source_districts[kal_code])

    for code, district in final_districts.items():
        source = source_districts.get(code)
        if not source:
            continue
        if 'crossings' in source:
            district['crossings'] = list(source['crossings'])
        if 'coastal' in source:
            district['coastal'] = source['coastal']
        if code == 'RUS_8af' and 'anchor' in source:
            district['anchor'] = source['anchor']

    existing_order = {feature['code']: index
                      for index, feature in enumerate(final_features)}
    final_features[:] = sorted(
        feature_by_code.values(),
        key=lambda feature: (
            source_order.get(feature['code'], len(source_order)),
            existing_order.get(feature['code'], len(existing_order)),
            feature['code']))
    return restored_codes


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

    source_features = {feature['code']: feature for feature in features}
    restored_codes = restore_known_topology(
        final_features, final_districts, source_features, districts,
        produced_by_country,
        {feature['code']: index for index, feature in enumerate(features)})
    repair_known_baseline_vertex_touch(
        final_features, final_districts, produced_by_country)
    repair_introduced_overlaps(
        final_features, final_districts, source_features, districts,
        produced_by_country)

    shapes = {f['code']: shape(f['geometry']) for f in final_features}
    tree = STRtree(list(shapes.values()))
    codes = list(shapes)
    neighbors = {code: [] for code in codes}
    for i, code in enumerate(codes):
        for hit in tree.query(shapes[code].buffer(0.01), predicate='intersects'):
            other = codes[hit]
            if other <= code:
                continue
            if (shapes[code].distance(shapes[other]) <= 0.01 and
                    shapes[code].boundary.intersection(
                        shapes[other].boundary.buffer(0.01)).length > 1):
                neighbors[code].append(other)
                neighbors[other].append(code)
    for code, nb in neighbors.items():
        final_districts[code]['neighbors'] = sorted(nb)

    missing_crossings = [
        (code, target)
        for code, district in final_districts.items()
        for target in district.get('crossings', [])
        if target not in final_districts
    ]
    assert not missing_crossings, \
        f'crossings reference missing provinces: {missing_crossings[:10]}'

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
        expected = desired[code] + sum(
            1 for pid in restored_codes
            if districts[pid]['countryId'] == code)
        assert count == expected, \
            f'{code} has {count} provinces, expected {expected}'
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
    vertex_touches = []
    for feature in final_features:
        code = feature['code']
        geometry = shapes[code]
        if has_vertex_touch(geometry):
            vertex_touches.append(code)
    assert not vertex_touches, \
        f'vertex-touching province features: {sorted(set(vertex_touches))}'
    print(f'Vertex-touch audit: 0 across {len(final_features)} provinces '
          f'({len(produced_by_country)} regenerated countries)')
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
