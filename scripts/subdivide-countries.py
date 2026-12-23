#!/usr/bin/env python3
"""Subdivide every playable country's city-district provinces.

Playable countries originally received nine Voronoi city-district provinces
each, so a nation had exactly as many provinces as cities and large
countries were nine enormous cells. This script gives every playable
country more provinces than cities: a target count scaled by area
(about one province per 25,000 km2, clamped to 18..100), allocated
proportionally across the country's existing provinces with at least
two pieces per province where the total allows it (countries already
subdivided into many pieces keep at least one each and only grow).

Split lines follow real-world admin-1 borders (Natural Earth 10m
ne_10m_admin_1_states_provinces) wherever an admin-1 unit actually cuts
a city province. Oversized pieces are split only into directional
quadrants -- north/south by an equal-area latitude cut, then east/west
by an equal-area longitude cut (N/E/W/S), falling back to a single
equal-area cut along the longer axis. No Voronoi or arbitrary bands:
every subdivision is a real region or a compass quadrant of one. The
city piece keeps the original province id, city and anchor; sibling
pieces get letter suffixes (e.g. FRA_1a) and a null city. Country
unions, tilings and external borders are preserved exactly; all
neighbor lists are recomputed from the final geometries with the same
rule as build-city-provinces.py. NPC-only countries (single provinces,
no cities) are passed through unchanged.

Usage: python3 scripts/subdivide-countries.py [assets_dir] [output_dir]
Reads provinces-8857.json, city-districts.json and
ne_10m_admin_1_playable.geojson from assets_dir; writes
provinces-8857.json and city-districts.json into a fresh output_dir.
"""
import json
import sys
from pathlib import Path

from pyproj import Transformer
from shapely.geometry import Point, Polygon, shape
from shapely.ops import unary_union
from shapely.strtree import STRtree

ROOT = Path(__file__).resolve().parents[1]
TARGET_PIECE_KM2 = 25_000.0
MIN_TOTAL = 18          # two pieces per city province, for every nation
MAX_TOTAL = 100         # +91 over the original nine for the largest nations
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


def interior_point(geom):
    """A point safely inside the geometry, nudged off any boundary."""
    part = largest_part(geom)
    pt = part.representative_point()
    if geom.covers(pt) and geom.boundary.distance(pt) > 1e-6:
        return pt
    scale = min(10.0, 0.001 * (part.area ** 0.5))  # metres, shrunk inward
    while scale > 1e-7:
        shrunk = part.buffer(-scale)
        if shrunk.geom_type in ('Polygon', 'MultiPolygon') and not shrunk.is_empty:
            cand = largest_part(shrunk).representative_point()
            if geom.covers(cand):
                return cand
        scale /= 2
    return pt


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


def desired_total(area_km2):
    return max(MIN_TOTAL, min(MAX_TOTAL, round(area_km2 / TARGET_PIECE_KM2)))


def _half_plane(piece, axis, value, keep_below):
    minx, miny, maxx, maxy = piece.bounds
    pad = max(maxx - minx, maxy - miny) * 0.1 + 1.0
    if axis == 'y':
        lo, hi = (miny - pad, value) if keep_below else (value, maxy + pad)
        return Polygon([(minx - pad, lo), (maxx + pad, lo), (maxx + pad, hi), (minx - pad, hi)])
    lo, hi = (minx - pad, value) if keep_below else (value, maxx + pad)
    return Polygon([(lo, miny - pad), (hi, miny - pad), (hi, maxy + pad), (lo, maxy + pad)])


def equal_area_cut(piece, axis, min_area):
    """Split at the equal-area cut along one axis; return (below, above) or None."""
    minx, miny, maxx, maxy = piece.bounds
    lo, hi = (miny, maxy) if axis == 'y' else (minx, maxx)
    mid = (lo + hi) / 2
    for _ in range(48):
        mid = (lo + hi) / 2
        below = clean(piece.intersection(_half_plane(piece, axis, mid, True)))
        if below.is_empty or below.area < min_area:
            lo = mid
        elif below.area > piece.area / 2:
            hi = mid
        else:
            break
    below = clean(piece.intersection(_half_plane(piece, axis, mid, True)))
    above = clean(piece.difference(below))
    if below.is_empty or above.is_empty or below.area < min_area or above.area < min_area:
        return None
    return below, above


def split_two(piece):
    """Equal-area cut along the longer axis (north/south or east/west)."""
    min_area = max(0.05 * piece.area, 1e3)
    minx, miny, maxx, maxy = piece.bounds
    for axis in ('x', 'y') if (maxx - minx) >= (maxy - miny) else ('y', 'x'):
        cut = equal_area_cut(piece, axis, min_area)
        if cut:
            return list(cut)
    return []


def split_quadrant(piece):
    """North/south by latitude, then east/west by longitude: NE, NW, SE, SW.

    Returns 4 pieces, or a 2-way split when a half cannot be halved
    cleanly (the caller only uses the 4-way result for growth by 3).
    """
    min_area = max(0.05 * piece.area, 1e3)
    halves = equal_area_cut(piece, 'y', min_area)
    if not halves:
        return split_two(piece)
    out = []
    for half in halves:
        cut = equal_area_cut(half, 'x', max(0.05 * half.area, 1e3))
        out.extend(cut if cut else [half])
    return out


def grow_pieces(pieces, target):
    """Split the largest pieces (quadrants first) until target is reached."""
    while len(pieces) < target:
        progressed = False
        for piece in sorted(pieces, key=lambda p: -p.area):
            if target - len(pieces) >= 3:
                extra = split_quadrant(piece)
                if len(extra) == 4:
                    pieces.remove(piece)
                    pieces.extend(extra)
                    progressed = True
                    break
            extra = split_two(piece)
            if len(extra) == 2:
                pieces.remove(piece)
                pieces.extend(extra)
                progressed = True
                break
        if not progressed:
            raise ValueError('Cannot subdivide a province piece further')
    return pieces


def initial_candidates(province, admin1_shapes, tree):
    """Admin-1 intersections plus any uncovered remainder."""
    min_piece = max(MIN_PIECE_KM2 * 1e6, MIN_PIECE_FRACTION * province.area)
    pieces = []
    covered = []
    for hit in tree.query(province, predicate='intersects'):
        adm = admin1_shapes[hit]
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


def allocate(total, areas):
    """Proportional per-province counts summing exactly to total.

    Minimum 2 per parent where the total allows it. Countries whose
    input is already subdivided into more than total/2 parents keep at
    least 1 piece each instead, so existing pieces are only grown.
    """
    if len(areas) > total:
        raise ValueError(f'Cannot allocate {total} pieces across {len(areas)} parents')
    total_area = sum(areas)
    floor = 2 if 2 * len(areas) <= total else 1
    ks = [max(floor, round(total * a / total_area)) for a in areas]
    while sum(ks) > total:
        idx = max((i for i in range(len(ks)) if ks[i] > floor),
                  key=lambda i: ks[i] - total * areas[i] / total_area)
        ks[idx] -= 1
    while sum(ks) < total:
        idx = max(range(len(ks)), key=lambda i: total * areas[i] / total_area - ks[i])
        ks[idx] += 1
    return ks


def main():
    assets = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'assets'
    out_dir = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / 'assets'
    out_dir.mkdir(parents=True, exist_ok=True)

    collection = load('provinces-8857.json', assets)
    districts = load('city-districts.json', assets)
    admin1_doc = load('ne_10m_admin_1_playable.geojson', assets)
    admin1_by_code = {}
    for feature in admin1_doc['features']:
        code = feature['properties'].get('adm0_a3')
        if not code:
            continue
        geom = shape(feature['geometry'])
        mapped = list(geom.geoms) if geom.geom_type == 'MultiPolygon' else [geom]
        parts = []
        for part in mapped:
            rings = [[TO_8857.transform(x, y) for x, y in part.exterior.coords]]
            rings.extend([[TO_8857.transform(x, y) for x, y in hole.coords]
                          for hole in part.interiors])
            parts.append(Polygon(rings[0], rings[1:]))
        admin1_by_code.setdefault(code, []).append(clean(unary_union(parts)))
    admin1_trees = {code: STRtree(shapes) for code, shapes in admin1_by_code.items()}

    features = collection['features']
    by_country = {}
    for feature in features:
        by_country.setdefault(districts[feature['code']]['countryId'], []).append(feature)
    # Playable nations are those whose districts carry cities.
    targets = {code: fs for code, fs in by_country.items()
               if any(districts[f['code']].get('city') for f in fs)}
    desired = {}
    for code, fs in targets.items():
        area_km2 = sum(shape(f['geometry']).area for f in fs) / 1e6
        desired[code] = desired_total(area_km2)
    print('Target countries:', len(targets),
          'largest:', {c: desired[c] for c in sorted(desired, key=lambda c: -desired[c])[:12]})

    new_features = []
    new_districts = {}
    used = {f['code'] for f in features}  # input codes plus produced siblings
    for feature in features:
        code = feature['code']
        country = districts[code]['countryId']
        if country not in targets:
            new_features.append(feature)
            new_districts[code] = dict(districts[code])
            continue
        if feature is targets[country][0]:
            ks = allocate(desired[country], [shape(f['geometry']).area for f in targets[country]])
            for parent, k in zip(targets[country], ks):
                subdivide_parent(parent, k, admin1_trees.get(country),
                                 admin1_by_code.get(country, []),
                                 new_features, new_districts, districts, used)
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
        country_shapes = [shapes[c] for c in final_districts
                          if final_districts[c]['countryId'] == code]
        after = unary_union(country_shapes)
        diff = before.symmetric_difference(after).area / 1e6
        assert diff < 1.0, f'{code} union changed by {diff} km2'
        overlap = (sum(g.area for g in country_shapes) - after.area) / 1e6
        assert overlap < 1.0, f'{code} pieces overlap by {overlap} km2'
        count = sum(1 for d in final_districts.values() if d['countryId'] == code)
        assert count == desired[code], f'{code} has {count} provinces, expected {desired[code]}'
    for pid, district in final_districts.items():
        lon, lat = district['anchor']
        assert shapes[pid].covers(Point(*TO_8857.transform(lon, lat))), f'{pid} anchor outside geometry'
    for code in targets:
        cities = [d for d in final_districts.values()
                  if d['countryId'] == code and d['city']]
        assert len(cities) == 9, f'{code} city count changed: {len(cities)}'
    print('Desired totals: min', min(desired.values()), 'max', max(desired.values()))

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


def subdivide_parent(parent, k, tree, admin1_shapes, new_features, new_districts, districts, used):
    base = parent['code']
    province = shape(parent['geometry'])
    center = Point(*parent['center'])
    pieces = initial_candidates(province, admin1_shapes, tree) if tree else [province]
    if len(pieces) > k:
        pieces = merge_smallest(pieces, k)
    else:
        pieces = grow_pieces(pieces, k)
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
            city = districts[base].get('city')
            if city or k == 1:
                # The city keeps its anchor; a lone piece is the parent itself.
                anchor = districts[base]['anchor']
                feature_center = parent['center']
            else:
                rep = interior_point(piece)
                anchor = list(TO_LONLAT.transform(rep.x, rep.y))
                feature_center = [rep.x, rep.y]
        else:
            # Skip codes already taken by input parents (pre-subdivided
            # countries own e.g. USA_6a) or by earlier siblings.
            while True:
                pid = f'{base}{letters(suffix)}'
                suffix += 1
                if pid not in used:
                    break
            used.add(pid)
            city = None
            rep = interior_point(piece)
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
