"""Build city districts in the existing Equal Earth coordinate space. See assets/GEOGRAPHY.md."""
import json, sys, subprocess, hashlib
from collections import defaultdict
from pathlib import Path
import geonamescache
from pyproj import Transformer
from shapely import Point, MultiPoint, voronoi_polygons, union_all, make_valid, get_parts
from shapely.geometry import shape, mapping
from shapely.ops import nearest_points

assets = Path('assets')
load = lambda file: json.loads((assets / file).read_text())
world = load('world-basemap-8857.json')
land = load('country-neighbors.json')['neighbors']
source = load('natural-earth-50m-countries.geojson')['features']
iso = {f['properties']['ADM0_A3']: f['properties']['ISO_A2'] for f in source}
iso.update(NOR='NO', FRA='FR', SOL='SO')
catalog = json.loads(subprocess.check_output(['node', '-p', "JSON.stringify(require('./src/map/country-world').getCountryCatalog())"]))
playable = {c['code'] for c in catalog if c['playable']}
project = Transformer.from_crs(4326, 8857, always_xy=True)
inverse = Transformer.from_crs(8857, 4326, always_xy=True)
places = defaultdict(list)
raw = Path(sys.argv[1]).read_bytes()
assert hashlib.sha256(raw).hexdigest() == 'fd3fa867a320cbd5c5b6bb5bc550afeec2939fb2cef688e508007282a55ac42f'
for feature in json.loads(raw)['features']:
    p = feature['properties']
    places[p['adm0_a3']].append((p['name'], p['pop_max'], Point(project.transform(*feature['geometry']['coordinates'])), p['adm0cap']))
extra = defaultdict(list)
for p in geonamescache.GeonamesCache(min_city_population=1000).get_cities().values():
    extra[p['countrycode']].append((p['name'], p['population'], Point(project.transform(p['longitude'], p['latitude'])), False))
# One gameplay seat even where a nation has several seats of government.
seats = {'ZAF':'Pretoria','BOL':'Sucre','CIV':'Yamoussoukro','BEN':'Porto-Novo','TZA':'Dodoma','BDI':'Gitega','SDS':'Juba', 'LKA':'Sri Jayawardenepura Kotte', 'GNQ':'Ciudad de la Paz'}
rename = {'Nur-Sultan':'Astana','København':'Copenhagen','Washington,  D.C.':'Washington, D.C.', 'Bogota':'Bogotá'}
fixed = {'LKA':(79.9,6.894), 'GNQ':(10.85,1.59)}

def centers(code, geom):
    primary = places[code]
    candidates = primary + extra[iso[code]]
    if code in fixed:
        candidates.insert(0, (seats[code], 0, Point(project.transform(*fixed[code])), True))
    cap = next((p for p in candidates if (p[0] == seats[code] if code in seats else p[3])), None)
    if not cap:
        raise ValueError(code)
    chosen = [cap]
    if code == 'SWE':
        chosen.append(next(p for p in candidates if p[0] == 'Malmö'))
    # Keep the original seven seats and append two more (7 × 1.25 rounded).
    for pool in (primary, candidates):
        available = [p for p in sorted(pool, key=lambda x: -x[1]) if geom.contains(p[2])][:50]
        while len(chosen) < 7:
            valid = [p for p in available if all(p[0].casefold() != q[0].casefold() and p[2].distance(q[2]) > 2000 for q in chosen)]
            if not valid:
                break
            chosen.append(max(valid, key=lambda p: max(1,p[1])**0.6 * min(p[2].distance(q[2]) for q in chosen)))
        if len(chosen) == 7:
            break
    assert len(chosen) == 7, code
    if code == 'ITA':
        chosen.extend(next(p for p in primary if p[0] == name) for name in ('Palermo','Reggio di Calabria'))
    else:
        available = [p for p in sorted(candidates, key=lambda x: -x[1]) if geom.contains(p[2])][:100]
        while len(chosen) < 9:
            valid = [p for p in available if all(p[0].casefold() != q[0].casefold() and p[2].distance(q[2]) > 2000 for q in chosen)]
            assert valid, code
            chosen.append(max(valid, key=lambda p: max(1,p[1])**0.6 * min(p[2].distance(q[2]) for q in chosen)))
    for name, _, point, _ in chosen:
        if not geom.contains(point):
            # Snap coastal seats just inland of the generalized shoreline.
            assert point.distance(geom) < 30000, (code, name, point.distance(geom))
            point = nearest_points(geom.buffer(-100), point)[0]
        yield rename.get(name, name), point

features, records, groups, shapes = [], {}, defaultdict(list), {}
for item in world['features']:
    code = item['code']
    geom = make_valid(shape(item['geometry']))
    if geom.geom_type == 'GeometryCollection':
        geom = union_all([g for g in geom.geoms if 'Polygon' in g.geom_type])
    cities = list(centers(code, geom)) if code in playable else [(None, geom.representative_point())]
    cells = list(voronoi_polygons(MultiPoint([point for _, point in cities]), extend_to=geom, ordered=True).geoms) if len(cities)>1 else [geom]
    if code == 'ITA':
        # Partition Sicily independently so no mainland fragment belongs to an island seat.
        island = next(g for g in get_parts(geom) if g.contains(cities[2][1]))
        for ids, area in [([2,7],island), ([0,1,3,4,5,6,8],geom.difference(island))]:
            local = voronoi_polygons(MultiPoint([cities[i][1] for i in ids]), extend_to=area, ordered=True)
            for i,cell in zip(ids,local.geoms,strict=True):
                cells[i] = cell.intersection(area)
    for i, ((city, pt), cell) in enumerate(zip(cities, cells, strict=True)):
        key = f'{code}_{i}' if i else code
        region = cell if code == 'ITA' else geom.intersection(cell) if city else geom
        assert region.is_valid and region.contains(pt) and region.geom_type in ('Polygon','MultiPolygon'), key
        shapes[key] = region
        groups[code].append(key)
        records[key] = dict(countryId=code, city=city, neighbors=[], anchor=inverse.transform(pt.x, pt.y))
        features.append(dict(code=key, geometry=mapping(region), center=[pt.x, pt.y]))
    parts = [shapes[k] for k in groups[code]]
    assert abs(sum(g.area for g in parts)-geom.area) < 1 and geom.symmetric_difference(union_all(parts)).area < 1, code

# Clip operations can differ by ulps along shared edges; tolerate one centimetre.
for code, ids in groups.items():
    for a in ids:
        for neighbor in [code, *land[code]]:
            for b in groups[neighbor]:
                if a >= b or shapes[a].distance(shapes[b]) > .01:
                    continue
                if shapes[a].boundary.intersection(shapes[b].boundary.buffer(.01)).length > 1:
                    records[a]['neighbors'].append(b)
                    records[b]['neighbors'].append(a)
missing = [(c,n) for c in land for n in land[c] if not any(records[k]['countryId']==n for a in groups[c] for k in records[a]['neighbors'])]
assert not missing, missing
for file, data in [('provinces-8857.json',dict(crs='EPSG:8857',features=features)), ('city-districts.json',records)]:
    with (Path(sys.argv[2])/file).open('x') as out:
        json.dump(data, out, ensure_ascii=False, separators=(',',':'))
print(len(groups), 'countries;', len(playable), 'human;', len(records), 'districts;', sum(bool(p['city']) for p in records.values()), 'cities')
