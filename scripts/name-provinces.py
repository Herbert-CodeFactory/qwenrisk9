#!/usr/bin/env python3
"""Assign source-backed display names to rural and country-only map provinces."""

import argparse
import hashlib
import json
import math
import re
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

import geonamescache
from pyproj import Transformer
from shapely import STRtree, make_valid, transform as shapely_transform
from shapely.geometry import Point, shape

ROOT = Path(__file__).resolve().parents[1]
EXPECTED_SHA256 = {
    'admin1': '63acb05e0c906369f6d3d9bcbcc50b1f6817365b82b5880a52bf8c0e772a72c3',
    'countries': '3e458fc036ad0a66411f2c1e6cac49c5d7bfb81cb1123bc513b22511a2b7fdeb',
    'places': 'fd3fa867a320cbd5c5b6bb5bc550afeec2939fb2cef688e508007282a55ac42f',
    'physical_polys': 'b7b26e50ea917d3696aec87f932def2bf5f890f5770e441d59c162c6f4c92a77',
    'physical_points': '25821b530966e62756faebf53699f12bf73550f8228aa4bbdf3e4132dd7cf806',
    'elevation_points': 'f98a16867867146ec4146d6d4b18c823eeedb2825947de666116cf9a4e3f43cb',
}
PHYSICAL_PRIORITY = {
    'Island': 8, 'Island group': 7, 'Desert': 6, 'Range/mtn': 6,
    'Plateau': 5, 'Basin': 4, 'Valley': 4, 'Plain': 4, 'Tundra': 3,
    'Peninsula': 3, 'Pen/cape': 2, 'Delta': 2, 'Lowland': 2,
    'Foothills': 2, 'Coast': 1, 'Geoarea': 1,
}
DIRECTIONS_16 = (
    'north', 'north-northeast', 'northeast', 'east-northeast',
    'east', 'east-southeast', 'southeast', 'south-southeast',
    'south', 'south-southwest', 'southwest', 'west-southwest',
    'west', 'west-northwest', 'northwest', 'north-northwest',
)


def sha256(path):
    digest = hashlib.sha256()
    with path.open('rb') as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def load_geojson(path, source_key):
    actual = sha256(path)
    expected = EXPECTED_SHA256[source_key]
    if actual != expected:
        raise ValueError(f'{path} SHA-256 mismatch: expected {expected}, got {actual}')
    return json.loads(path.read_text(encoding='utf-8'))


def clean_name(value):
    if not isinstance(value, str):
        return ''
    value = unicodedata.normalize('NFC', value)
    value = re.sub(r'\s+', ' ', value).strip()
    return re.sub(r"[\s\u2019']+$", '', value)


def proper_geographic_name(value):
    name = clean_name(value)
    if len(name) > 3 and (name.isupper() or name.islower()):
        words = name.title().split()
        minor_words = {'And', 'At', 'By', 'Da', 'De', 'Del', 'For', 'In', 'La', 'Of', 'On', 'The', 'Van'}
        words = [word.lower() if index and word in minor_words else word for index, word in enumerate(words)]
        name = ' '.join(words)
    return name


def display_label(name):
    name = clean_name(name)
    return re.sub(r'\s+District$', '', name, flags=re.IGNORECASE).strip()


def make_source(dataset, reference, match, witness, coverage):
    return {
        'dataset': dataset,
        'reference': str(reference),
        'match': match,
        'witness': [float(witness.x), float(witness.y)],
        'coverage': min(1.0, max(0.0, float(coverage))),
    }


def projected_geometry(feature, project):
    return shapely_transform(
        make_valid(shape(feature['geometry'])), project.transform, interleaved=False,
    )


def build_admin1(features, project):
    grouped = defaultdict(list)
    for feature in features:
        properties = feature['properties']
        country_id = properties.get('adm0_a3')
        name = clean_name(properties.get('name'))
        if country_id and name:
            grouped[country_id].append({
                'name': name,
                'reference': properties.get('iso_3166_2') or f"{country_id}:{name}",
                'geometry': projected_geometry(feature, project),
            })
    return {
        country_id: (entries, STRtree([entry['geometry'] for entry in entries]))
        for country_id, entries in grouped.items()
    }


def find_admin1(country_id, province, anchor, admin1_by_country):
    indexed = admin1_by_country.get(country_id)
    if not indexed:
        return None
    entries, tree = indexed
    overlaps = []
    for index in tree.query(province):
        entry = entries[int(index)]
        intersection = province.intersection(entry['geometry'])
        if intersection.area <= 0:
            continue
        coverage = intersection.area / province.area
        overlaps.append((entry, intersection, coverage, entry['geometry'].covers(anchor)))
    if not overlaps:
        return None
    overlaps.sort(key=lambda item: (
        not item[3], -item[2], item[0]['geometry'].area, item[0]['name'].casefold()
    ))
    entry, intersection, coverage, anchor_inside = overlaps[0]
    return {
        'name': entry['name'],
        'reference': entry['reference'],
        'geometry': entry['geometry'],
        'coverage': coverage,
        'match': 'anchor-in-admin1' if anchor_inside else 'area-overlap',
        'witness': intersection.representative_point(),
    }


def build_place_indexes(place_features, geonames, country_features, project):
    iso_to_a3 = {}
    for feature in country_features:
        properties = feature['properties']
        a3 = properties.get('ADM0_A3')
        iso2 = properties.get('ISO_A2')
        if a3 and iso2 and iso2 != '-99':
            iso_to_a3[iso2] = a3
    iso_to_a3.update({'NO': 'NOR', 'FR': 'FRA', 'SO': 'SOL'})

    records_by_country = defaultdict(list)
    for feature in place_features:
        properties = feature['properties']
        name = clean_name(properties.get('name'))
        country_id = properties.get('adm0_a3')
        if not name or not country_id:
            continue
        point = Point(project.transform(*feature['geometry']['coordinates']))
        records_by_country[country_id].append({
            'name': name,
            'population': int(properties.get('pop_max') or 0),
            'point': point,
            'dataset': 'Natural Earth populated places',
            'reference': f"NE_ID:{properties.get('ne_id')}",
            'priority': 0,
        })

    for city in geonames:
        country_id = iso_to_a3.get(city['countrycode'])
        name = clean_name(city.get('name'))
        if not country_id or not name:
            continue
        point = Point(project.transform(city['longitude'], city['latitude']))
        records_by_country[country_id].append({
            'name': name,
            'population': int(city.get('population') or 0),
            'point': point,
            'dataset': 'GeoNames',
            'reference': f"geonameid:{city['geonameid']}",
            'priority': 1,
        })

    indexes = {}
    for country_id, records in records_by_country.items():
        indexes[country_id] = (records, STRtree([record['point'] for record in records]))
    return indexes


def find_place(country_id, province, anchor, place_indexes):
    indexed = place_indexes.get(country_id)
    if not indexed:
        return None
    records, tree = indexed
    candidates = [records[int(index)] for index in tree.query(province, predicate='contains')]
    if not candidates:
        return None
    candidates.sort(key=lambda record: (
        record['point'].distance(anchor), -record['population'], record['priority'],
        record['name'].casefold(), record['reference'],
    ))
    chosen = candidates[0]
    return {
        'name': display_label(chosen['name']),
        'source': make_source(chosen['dataset'], chosen['reference'], 'point-in-province', chosen['point'], 1.0),
    }


def build_physical_areas(features, project):
    entries = []
    for feature in features:
        properties = feature['properties']
        name = proper_geographic_name(properties.get('NAME_EN') or properties.get('NAME'))
        feature_class = properties.get('FEATURECLA')
        if not name or feature_class == 'Continent' or feature_class not in PHYSICAL_PRIORITY:
            continue
        geometry = projected_geometry(feature, project)
        if geometry.area > 0:
            entries.append({
                'name': name,
                'feature_class': feature_class,
                'reference': f"NE_ID:{properties.get('NE_ID')}",
                'geometry': geometry,
            })
    return entries, STRtree([entry['geometry'] for entry in entries])


def find_physical_area(province, admin1, physical_areas, physical_tree):
    candidates = []
    for index in physical_tree.query(province):
        entry = physical_areas[int(index)]
        intersection = province.intersection(entry['geometry'])
        if intersection.area <= 0:
            continue
        coverage = intersection.area / province.area
        area_ratio = entry['geometry'].area / province.area
        if coverage < 0.5 or area_ratio > 25.0:
            continue
        admin_ratio = admin1['geometry'].area / province.area if admin1 else math.inf
        if admin1 and area_ratio > max(1.5, min(25.0, admin_ratio * 1.25)):
            continue
        score = (0.6 / math.sqrt(area_ratio)) + (0.4 * coverage) + (0.005 * PHYSICAL_PRIORITY[entry['feature_class']])
        candidates.append((score, entry, intersection, coverage))
    if not candidates:
        return None
    score, entry, intersection, coverage = max(
        candidates,
        key=lambda item: (item[0], item[3], item[1]['name'].casefold()),
    )
    return {
        'name': entry['name'],
        'source': make_source(
            'Natural Earth physical geography', entry['reference'], 'area-overlap',
            intersection.representative_point(), coverage,
        ),
        'score': score,
    }


def build_physical_points(regional_features, elevation_features, project):
    records = []
    for features, source_name, priority in (
        (elevation_features, 'Natural Earth elevation points', 0),
        (regional_features, 'Natural Earth physical geography points', 1),
    ):
        for feature in features:
            properties = feature['properties']
            name = proper_geographic_name(properties.get('name_en') or properties.get('name'))
            if not name:
                continue
            point = Point(project.transform(*feature['geometry']['coordinates']))
            records.append({
                'name': name,
                'point': point,
                'dataset': source_name,
                'reference': f"NE_ID:{properties.get('ne_id')}",
                'elevation': int(properties.get('elevation') or 0),
                'priority': priority,
            })
    return records, STRtree([record['point'] for record in records])


def find_physical_point(province, physical_points, point_tree):
    candidates = [physical_points[int(index)] for index in point_tree.query(province, predicate='contains')]
    if not candidates:
        return None
    center = province.representative_point()
    candidates.sort(key=lambda record: (
        -record['elevation'], record['priority'], record['point'].distance(center),
        record['name'].casefold(), record['reference'],
    ))
    chosen = candidates[0]
    return {
        'name': chosen['name'],
        'source': make_source(
            chosen['dataset'], chosen['reference'], 'point-in-province', chosen['point'], 1.0,
        ),
    }


def admin1_candidate(admin1):
    return {
        'name': display_label(admin1['name']),
        'source': make_source(
            'Natural Earth Admin 1', admin1['reference'], admin1['match'],
            admin1['witness'], admin1['coverage'],
        ),
    }


def compass_direction(origin, target):
    dx = target.x - origin.x
    dy = target.y - origin.y
    if math.hypot(dx, dy) < 1:
        return 'central'
    angle = (math.degrees(math.atan2(dx, dy)) + 360) % 360
    index = int((angle + 11.25) // 22.5) % len(DIRECTIONS_16)
    return DIRECTIONS_16[index]


def disambiguated_label(candidate, ordinal=None):
    base = candidate['base_name']
    region = candidate.get('admin1')
    origin = candidate['geographic_center']
    direction = compass_direction(origin, candidate['geometry'].representative_point())
    is_admin_fallback = (
        candidate['source']['dataset'] == 'Natural Earth Admin 1'
        and region
        and base.casefold() == display_label(region['name']).casefold()
    )
    if is_admin_fallback:
        label = f"{direction.title()} {display_label(region['name'])}"
    else:
        parts = []
        if region and region['name'].casefold() not in base.casefold():
            parts.append(region['name'])
        if direction.casefold() not in base.casefold():
            parts.append(direction)
        label = f"{base} — {' '.join(parts or [direction])}"
    if ordinal is not None:
        label += f' (sector {ordinal})'
    return label


def unique_rural_names(candidates, reserved_by_country):
    groups = defaultdict(list)
    for candidate in candidates:
        candidate['base_name'] = candidate['name']
        groups[(candidate['country_id'], candidate['base_name'].casefold())].append(candidate)

    for group in groups.values():
        country_id = group[0]['country_id']
        base = group[0]['base_name']
        if len(group) == 1 and base.casefold() not in reserved_by_country[country_id]:
            continue
        for candidate in group:
            candidate['name'] = disambiguated_label(candidate)

    for _ in range(5):
        names = defaultdict(list)
        for candidate in candidates:
            names[(candidate['country_id'], candidate['name'].casefold())].append(candidate)
        collisions = [group for group in names.values() if len(group) > 1]
        for candidate in candidates:
            if candidate['name'].casefold() in reserved_by_country[candidate['country_id']]:
                collisions.append([candidate])
        if not collisions:
            break
        for group in collisions:
            group.sort(key=lambda candidate: candidate['id'])
            for ordinal, candidate in enumerate(group, start=1):
                candidate['name'] = disambiguated_label(candidate, ordinal)

    used_by_country = defaultdict(set)
    for country_id, names in reserved_by_country.items():
        used_by_country[country_id].update(names)
    for candidate in sorted(candidates, key=lambda item: (item['country_id'], item['name'].casefold(), item['id'])):
        ordinal = 1
        name = candidate['name']
        while name.casefold() in used_by_country[candidate['country_id']]:
            ordinal += 1
            name = disambiguated_label(candidate, ordinal)
        candidate['name'] = name
        used_by_country[candidate['country_id']].add(name.casefold())


def read_args():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--assets-dir', type=Path, default=ROOT / 'assets')
    parser.add_argument('--places', type=Path, required=True, help='Natural Earth populated places GeoJSON')
    parser.add_argument('--physical-polys', type=Path, required=True, help='Natural Earth physical-region polygons')
    parser.add_argument('--physical-points', type=Path, required=True, help='Natural Earth physical-region points')
    parser.add_argument('--elevation-points', type=Path, required=True, help='Natural Earth elevation points')
    parser.add_argument('--output-dir', type=Path, required=True, help='New, empty output directory')
    return parser.parse_args()


def main():
    args = read_args()
    args.output_dir.mkdir(parents=True, exist_ok=False)
    paths = {
        'admin1': args.assets_dir / 'ne_10m_admin_1_playable.geojson',
        'countries': args.assets_dir / 'natural-earth-50m-countries.geojson',
        'places': args.places,
        'physical_polys': args.physical_polys,
        'physical_points': args.physical_points,
        'elevation_points': args.elevation_points,
    }
    for path in paths.values():
        if not path.is_file():
            raise FileNotFoundError(path)

    districts = json.loads((args.assets_dir / 'city-districts.json').read_text(encoding='utf-8'))
    province_data = json.loads((args.assets_dir / 'provinces-8857.json').read_text(encoding='utf-8'))
    province_geometries = {
        feature['code']: shape(feature['geometry']) for feature in province_data['features']
    }
    if set(districts) != set(province_geometries):
        raise ValueError('city-districts and province geometry IDs do not match')

    admin1_data = load_geojson(paths['admin1'], 'admin1')
    country_data = load_geojson(paths['countries'], 'countries')
    places_data = load_geojson(paths['places'], 'places')
    physical_data = load_geojson(paths['physical_polys'], 'physical_polys')
    physical_points_data = load_geojson(paths['physical_points'], 'physical_points')
    elevation_points_data = load_geojson(paths['elevation_points'], 'elevation_points')

    project = Transformer.from_crs(4326, 8857, always_xy=True)
    admin1_by_country = build_admin1(admin1_data['features'], project)
    country_records = {}
    for feature in country_data['features']:
        properties = feature['properties']
        country_id = properties.get('ADM0_A3')
        name = clean_name(properties.get('ADMIN'))
        if country_id and name:
            country_records[country_id] = {
                'name': name,
                'geometry': projected_geometry(feature, project),
            }

    place_indexes = build_place_indexes(
        places_data['features'],
        geonamescache.GeonamesCache(min_city_population=1000).get_cities().values(),
        country_data['features'], project,
    )
    physical_areas, physical_area_tree = build_physical_areas(physical_data['features'], project)
    physical_points, physical_point_tree = build_physical_points(
        physical_points_data['features'], elevation_points_data['features'], project,
    )

    reserved_by_country = defaultdict(set)
    rural_candidates = []
    source_counts = Counter()
    for province_id, district in districts.items():
        country_id = district.get('countryId')
        province = province_geometries[province_id]
        if province.area <= 0:
            raise ValueError(f'{province_id} has non-positive area')

        if province_id == country_id and not district.get('city'):
            country = country_records.get(country_id)
            if not country:
                raise ValueError(f'No Natural Earth country name for {country_id}')
            intersection = province.intersection(country['geometry'])
            witness = intersection.representative_point() if intersection.area > 0 else province.representative_point()
            district['name'] = country['name']
            district['nameSource'] = make_source(
                'Natural Earth Admin 0', f'ADM0_A3:{country_id}', 'country-polygon',
                witness, intersection.area / province.area if intersection.area > 0 else 1.0,
            )
            reserved_by_country[country_id].add(district['name'].casefold())
            source_counts['country-only'] += 1
            continue

        if province_id == country_id or district.get('city'):
            label = clean_name(district.get('name') or district.get('city'))
            if label:
                reserved_by_country[country_id].add(label.casefold())
            continue

        anchor_value = district.get('anchor')
        anchor = Point(project.transform(*anchor_value)) if anchor_value else province.representative_point()
        admin1 = find_admin1(country_id, province, anchor, admin1_by_country)
        existing_name = display_label(district.get('name'))
        if existing_name and existing_name != province_id and not re.fullmatch(r'[A-Z]{3}(?:_[0-9a-z]+|[a-z]+)', existing_name):
            source = district.get('nameSource')
            if source:
                candidate_name = existing_name
            elif admin1:
                source = make_source(
                    'Natural Earth Admin 1', admin1['reference'], admin1['match'],
                    admin1['witness'], admin1['coverage'],
                )
                candidate_name = existing_name
            else:
                source = make_source(
                    'Natural Earth Admin 0', f'ADM0_A3:{country_id}', 'country-overlap',
                    province.representative_point(), 1.0,
                )
                candidate_name = existing_name
        else:
            match = find_place(country_id, province, anchor, place_indexes)
            if match:
                candidate_name, source = match['name'], match['source']
            else:
                physical_area = find_physical_area(
                    province, admin1, physical_areas, physical_area_tree,
                )
                physical_point = find_physical_point(
                    province, physical_points, physical_point_tree,
                )
                if physical_area:
                    candidate_name, source = physical_area['name'], physical_area['source']
                elif physical_point:
                    candidate_name, source = physical_point['name'], physical_point['source']
                elif admin1:
                    match = admin1_candidate(admin1)
                    candidate_name, source = match['name'], match['source']
                else:
                    country = country_records.get(country_id)
                    if not country:
                        raise ValueError(f'No fallback name for {province_id} ({country_id})')
                    candidate_name = display_label(country['name'])
                    source = make_source(
                        'Natural Earth Admin 0', f'ADM0_A3:{country_id}', 'country-overlap',
                        province.representative_point(), 1.0,
                    )

        candidate_name = display_label(candidate_name)
        candidate = {
            'id': province_id,
            'country_id': country_id,
            'name': candidate_name,
            'source': source,
            'geometry': province,
            'admin1': admin1,
            'geographic_center': (
                admin1['geometry'].centroid if admin1
                else country_records.get(country_id, {}).get('geometry', province).centroid
            ),
        }
        rural_candidates.append(candidate)
        source_counts[source['dataset']] += 1

    unique_rural_names(rural_candidates, reserved_by_country)
    for candidate in rural_candidates:
        district = districts[candidate['id']]
        district['name'] = candidate['name']
        district['nameSource'] = candidate['source']

    output = args.output_dir / 'city-districts.json'
    with output.open('x', encoding='utf-8') as destination:
        json.dump(districts, destination, indent=2)
        destination.write('\n')

    print(f'Wrote {output}')
    print(f'Rural provinces named: {len(rural_candidates)}')
    print(f'Country-only names added: {source_counts["country-only"]}')
    print('Rural name sources:')
    for source, count in sorted(source_counts.items()):
        if source != 'country-only':
            print(f'  {source}: {count}')
    print('Representative names:')
    for province_id in ('RUS_4a', 'RUS_kaliningrad', 'AUS_5ff', 'CAN_4fh', 'SWE_3b'):
        district = districts.get(province_id)
        if district:
            print(f'  {province_id}: {district.get("name")} ({district.get("nameSource", {}).get("dataset")})')


if __name__ == '__main__':
    main()
