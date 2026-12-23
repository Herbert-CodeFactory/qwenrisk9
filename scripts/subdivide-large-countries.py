#!/usr/bin/env python3
"""Subdivide the giant provinces of large countries into smaller provinces.

Playable countries originally received nine Voronoi city-district provinces
each, so Russia, Canada, the USA, China and India were nine enormous cells.
This surgical script splits each province of every playable country whose
area is at least AREA_THRESHOLD_MKM2 into smaller provinces, aiming for
TARGET_TOTAL provinces per large country (72, i.e. +63 on the original nine).

Split lines follow real-world admin-1 borders (Natural Earth
ne_50m_admin_1_states_provinces) wherever an admin-1 unit actually cuts a
province; remaining oversized pieces are subdivided with an interior-seed
Voronoi, falling back to equal-area vertical bands. The city piece keeps
the original province id, city and anchor; sibling pieces get letter
suffixes (e.g. RUS_1a) and a null city. Country unions, tilings and
external borders are preserved exactly; all neighbor lists are recomputed
from the final geometries with the same rule as build-city-provinces.py.

Usage: python3 scripts/subdivide-large-countries.py [assets_dir] [output_dir]
Reads provinces-8857.json, city-districts.json and
ne_50m_admin_1_states_provinces.geojson from assets_dir; writes
provinces-8857.json and city-districts.json into a fresh output_dir.
"""
import json
import math
import sys
from pathlib import Path

from pyproj import Transformer
from shapely import voronoi_polygons
from shapely.geometry import MultiPoint, Point, Polygon, shape
from shapely.ops import unary_union
from shapely.strtree import STRtree

ROOT = Path(__file__).resolve().parents[1]
AREA_THRESHOLD_MKM2 = 190.0  # playable countries at least this large
TARGET_TOTAL = 72
MIN_PIECE_KM2 = 200.0
MIN_PIECE_FRACTION = 0.005  # of the parent province area
TO_8857 = Transformer.from_crs('EPSG:4326', 'EPSG:8857', always_xy=True)
TO_LONLAT = Transformer.from_crs('EPSG:8857', 'EPSG:4326', always_xy=True)


def load(name, base):
    return json.loads((Path(base) / name).read_text())


def letters(n):
    """0 -> 'a', 25 -> 'z', 26 -> 'aa', ..."""
    out = ''
    n += 1
    while n:
        n, rem = divmod(n - 1, 26)
        out = chr(97 + rem) + out
    return out


def clean(geom):
    if geom.is_empty:
        return geom
    geom = geom.buffer(0)
    if geom.geom_type == 'MultiPolygon':
        parts = [p for p in geom.geoms if not p.is_empty and p.area > 0]
        return unary_union(parts) if len(parts) > 1 else (parts[0] if parts else Polygon())
    return geom if geom.geom_type == 'Polygon' else Polygon()


def largest_part(geom):
    parts = list(geom.geoms) if geom.geom_type == 'MultiPolygon' else [geom]
    return max(parts, key=lambda p: p.area)


def shared_border(a, b):
    return a.boundary.intersection(b.boundary).length


def merge_smallest(pieces, target):
    """Merge smallest pieces into their longest-shared-border sibling."""
    while len(pieces) > target:
        smallest = min(pieces, key=lambda p: p.area)
        others = [p for p in pieces if p is not smallest]
        best = max(others, key=lambda p: shared_border(smallest, p))
        merged = clean(unary_union([smallest, best]))
        pieces.remove(smallest)
        pieces.remove(best)
        pieces.append(merged)
    return pieces


def split_by_bands(piece, count):
    """Equal-area vertical bands (the proven fallback from partition geometry)."""
    minx, miny, maxx, maxy = piece.bounds
    cuts = [minx + (maxx - minx) * i / count for i in range(count + 1)]
    out = []
    for lo, hi in zip(cuts, cuts[1:]):
        band = clean(piece.intersection(Polygon([(lo, miny - 1), (hi, miny - 1),
                                                 (hi, maxy + 1), (lo, maxy + 1)])))
        if not band.is_empty and band.area > 0:
            out.append(band)
    return out


def split_by_voronoi(piece, count):
    """Interior-seed Voronoi subdivision; returns [] when seeds are too sparse."""
    if count < 2:
        return [piece]
    spacing = math.sqrt(piece.area / count) * 1.15
    minx, miny, maxx, maxy = piece.bounds
    seeds = []
    x = minx + spacing / 2
    row = 0
    while x < maxx:
        y = miny + spacing / 2 + (spacing / 2 if row % 2 else 0)
        while y < maxy:
            pt = Point(x, y)
            if piece.covers(pt):
                seeds.append(pt)
            y += spacing
        x += spacing
        row += 1
    if len(seeds) < count:
        return []
    cells = voronoi_polygons(MultiPoint(seeds), extend_to=piece.envelope)
    polygons = [part for part in cells.geoms if part.geom_type == 'Polygon']
    pieces = [clean(piece.intersection(cell)) for cell in polygons]
    pieces = [p for p in pieces if not p.is_empty and p.area > 0]
    if len(pieces) < count:
        return []
    return merge_smallest(pieces, count)


def split_piece(piece, count):
    if count <= 1:
        return [piece]
    pieces = split_by_voronoi(piece, count)
    if not pieces:
        pieces = split_by_bands(piece, count)
    if len(pieces) < count:
        # Bands can collapse on thin shapes; recursively split the largest.
        while len(pieces) < count:
            biggest = max(pieces, key=lambda p: p.area)
            extra = split_by_bands(biggest, 2)
            if len(extra) < 2:
                raise ValueError('Could not subdivide a province piece')
            pieces.remove(biggest)
            pieces.extend(extra)
    return merge_smallest(pieces, count)


def initial_candidates(province, admin1_shapes, center):
    """Admin-1 intersections plus any uncovered remainder."""
    min_piece = max(MIN_PIECE_KM2 * 1e6, MIN_PIECE_FRACTION * province.area)
    pieces = []
    covered = []
    for adm in admin1_shapes:
        inter = clean(province.intersection(adm))
        if inter.is_empty or inter.area <= min_piece:
            continue
        pieces.append(inter)
        covered.append(inter)
    remainder = clean(province.difference(unary_union(covered))) if covered else province
    if not remainder.is_empty and remainder.area > min_piece:
        pieces.append(remainder)
    elif not remainder.is_empty and pieces:
        best = max(pieces, key=lambda p: shared_border(remainder, p))
        pieces[pieces.index(best)] = clean(unary_union([best, remainder]))
    if not pieces:
        pieces = [province]
    return pieces


def allocate(counts_area):
    """Proportional per-province counts summing exactly to TARGET_TOTAL."""
    total = sum(counts_area)
    ks = [max(2, round(TARGET_TOTAL * a / total)) for a in counts_area]
    while sum(ks) > TARGET_TOTAL:
        idx = max((i for i in range(len(ks)) if ks[i] > 2),
                  key=lambda i: ks[i] - TARGET_TOTAL * counts_area[i] / total)
        ks[idx] -= 1
    while sum(ks) < TARGET_TOTAL:
        idx = max(range(len(ks)), key=lambda i: TARGET_TOTAL * counts_area[i] / total - ks[i])
        ks[idx] += 1
    return ks


def main():
    assets = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'assets'
    out_dir = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / 'assets'
    out_dir.mkdir(parents=True, exist_ok=True)

    collection = load('provinces-8857.json', assets)
    districts = load('city-districts.json', assets)
    admin1_doc = load('ne_50m_admin_1_states_provinces.geojson', assets)
    admin1_by_code = {}
    for feature in admin1_doc['features']:
        code = feature['properties'].get('adm0_a3')
        geom = shape(feature['geometry'])
        admin1_by_code.setdefault(code, []).append(geom)
    admin1_projected = {}
    for code, geoms in admin1_by_code.items():
        admin1_projected[code] = []
        for geom in geoms:
            mapped = list(geom.geoms) if geom.geom_type == 'MultiPolygon' else [geom]
            parts = []
            for part in mapped:
                part_rings = [[TO_8857.transform(x, y) for x, y in part.exterior.coords]]
                part_rings.extend([[TO_8857.transform(x, y) for x, y in hole.coords]
                                   for hole in part.interiors])
                parts.append(Polygon(part_rings[0], part_rings[1:]))
            admin1_projected[code].append(clean(unary_union(parts)))

    features = collection['features']
    by_country = {}
    for feature in features:
        by_country.setdefault(districts[feature['code']]['countryId'], []).append(feature)
    playable = {c: fs for c, fs in by_country.items()
                if any(districts[f['code']].get('city') for f in fs)}
    targets = {}
    for code, fs in playable.items():
        area = sum(shape(f['geometry']).area for f in fs) / 1e10
        if area >= AREA_THRESHOLD_MKM2:
            targets[code] = fs
    print('Target countries:', {c: round(sum(shape(f['geometry']).area for f in fs) / 1e10, 2)
                                 for c, fs in targets.items()})

    new_features = []
    new_districts = {}
    for feature in features:
        code = feature['code']
        country = districts[code]['countryId']
        if country not in targets:
            new_features.append(feature)
            new_districts[code] = dict(districts[code])
            continue
        if feature is targets[country][0]:
            ks = allocate([shape(f['geometry']).area for f in targets[country]])
            for parent, k in zip(targets[country], ks):
                subdivide_parent(parent, k, admin1_projected.get(country, []),
                                 new_features, new_districts, districts)
    # Emit produced features grouped by parent order.
    produced_by_parent = {}
    for produced in new_features:
        parent = produced.get('_parent')
        produced_by_parent.setdefault(parent, []).append(produced)
    final_features = []
    final_districts = {}
    for feature in features:
        code = feature['code']
        country = districts[code]['countryId']
        if country not in targets:
            final_features.append({k: v for k, v in feature.items() if k != '_parent'})
            final_districts[code] = new_districts[code]
        else:
            for produced in produced_by_parent[code]:
                final_features.append({k: v for k, v in produced.items() if k != '_parent'})
                final_districts[produced['code']] = new_districts[produced['code']]
    # Recompute neighbors from final geometries (same rule as build-city-provinces).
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
    # Verification: per-country union preserved, tilings exact, anchors inside.
    for code, fs in targets.items():
        before = unary_union([shape(f['geometry']) for f in fs])
        after = unary_union([shapes[c] for c in final_districts
                             if final_districts[c]['countryId'] == code])
        diff = before.symmetric_difference(after).area / 1e6
        assert diff < 1.0, f'{code} union changed by {diff} km2'
        country_shapes = [shapes[c] for c in final_districts
                          if final_districts[c]['countryId'] == code]
        overlap = (sum(g.area for g in country_shapes) - after.area) / 1e6
        assert overlap < 1.0, f'{code} pieces overlap by {overlap} km2'
        count = sum(1 for d in final_districts.values() if d['countryId'] == code)
        assert count == TARGET_TOTAL, f'{code} has {count} provinces, expected {TARGET_TOTAL}'
    for pid, district in final_districts.items():
        lon, lat = district['anchor']
        assert shapes[pid].covers(Point(*TO_8857.transform(lon, lat))), f'{pid} anchor outside geometry'
    for code in targets:
        cities = [d for d in final_districts.values()
                  if d['countryId'] == code and d['city']]
        assert len(cities) == 9, f'{code} city count changed: {len(cities)}'

    with open(out_dir / 'provinces-8857.json', 'x') as fh:
        json.dump({'crs': 'EPSG:8857', 'type': 'FeatureCollection', 'features': final_features}, fh)
    with open(out_dir / 'city-districts.json', 'x') as fh:
        json.dump(final_districts, fh, indent=2)
    print(f'Wrote {len(final_features)} provinces ({len(final_districts)} districts) to {out_dir}')


def geometry_dict(geom):
    def rings(poly):
        return [list(map(list, ring.coords)) for ring in [poly.exterior] + list(poly.interiors)]
    if geom.geom_type == 'Polygon':
        return {'type': 'Polygon', 'coordinates': rings(geom)}
    return {'type': 'MultiPolygon', 'coordinates': [rings(part) for part in geom.geoms]}


def subdivide_parent(parent, k, admin1_shapes, new_features, new_districts, districts):
    base = parent['code']
    province = shape(parent['geometry'])
    center = Point(*parent['center'])
    pieces = initial_candidates(province, admin1_shapes, center)
    if len(pieces) > k:
        pieces = merge_smallest(pieces, k)
    else:
        while len(pieces) < k:
            biggest = max(pieces, key=lambda p: p.area)
            extra = split_piece(biggest, min(k - len(pieces) + 1, 3))
            if len(extra) < 2:
                raise ValueError(f'Cannot split {base} further')
            pieces.remove(biggest)
            pieces.extend(extra)
        pieces = merge_smallest(pieces, k)
    assert len(pieces) == k, f'{base}: {len(pieces)} pieces, expected {k}'
    union = unary_union(pieces)
    assert union.symmetric_difference(province).area < 1e6, f'{base} pieces do not tile parent'
    city_piece = next((p for p in pieces if p.covers(center)), None)
    if city_piece is None:
        city_piece = min(pieces, key=lambda p: p.distance(center))
    suffix = 0
    for piece in pieces:
        is_city = piece is city_piece
        if is_city:
            pid = base
            city = districts[base]['city']
            anchor = districts[base]['anchor']
            feature_center = parent['center']
        else:
            pid = f'{base}{letters(suffix)}'
            suffix += 1
            city = None
            rep = largest_part(piece).representative_point()
            anchor = list(TO_LONLAT.transform(rep.x, rep.y))
            feature_center = [rep.x, rep.y]
        new_features.append({'type': 'Feature', '_parent': base, 'code': pid,
                             'name': city or base, 'country': districts[base]['countryId'],
                             'center': feature_center,
                             'geometry': geometry_dict(piece)})
        new_districts[pid] = {'countryId': districts[base]['countryId'], 'city': city,
                              'anchor': anchor, 'neighbors': []}


if __name__ == '__main__':
    main()
