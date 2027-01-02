"""Build projected playable-water sectors. Requires shapely >=2.1 / GEOS >=3.12 and pyproj."""
import json
from pathlib import Path
import sys
import shapely as s
from shapely.geometry import shape, mapping, LineString
from shapely.ops import substring
from pyproj import Transformer

project = Transformer.from_crs(4326, 8857, always_xy=True).transform
features = json.loads(Path('assets/provinces-8857.json').read_text())['features']
land = s.union_all([s.make_valid(shape(f['geometry'])) for f in features], grid_size=1)
edge = [project(-180, i) for i in range(-90, 91)] + [project(180, i) for i in range(90, -91, -1)]
world = s.Polygon(edge)
# Exclude inland holes. The open ocean is the largest connected component.
ocean = max(s.get_parts(world.difference(land)), key=lambda g: g.area)
s.prepare(ocean)
seeds = []

def add(code, name, lon, lat, region='Ocean'):
    pt = s.Point(project(lon, lat))
    if not ocean.contains(pt):
        raise ValueError(name)
    seeds.append((code, name, pt, region))

for i, (name, lon, lat) in enumerate([
        ('Arkona Basin', 13.9, 55),
        ('Gdańsk Basin', 19.3, 54.95), ('Western Gotland', 17.45, 57.65),
        ('Eastern Gotland', 20.25, 57.45), ('Gulf of Riga', 23.5, 57.55),
        ('Gulf of Finland', 26, 59.85), ('Bothnian Sea', 19.4, 61.6),
        ('Bothnian Bay', 22.8, 64.7), ('Åland Sea', 19.25, 59.9)], 1):
    add(f'baltic-{i}', name, lon, lat, 'Baltic')
add('oresund', 'Øresund', 12.75, 55.85)
add('gibraltar', 'Strait of Gibraltar', -5.55, 35.965)
add('kattegat', 'Kattegat', 11.6, 57.15)
add('skagerrak', 'Skagerrak', 9.2, 58)
add('north-sea', 'North Sea', 3, 56)

for row, y in enumerate(range(-8000000, 8400000, 850000)):
    for col, x in enumerate(range(-17000000 + (row % 2)*500000, 17100000, 1000000)):
        pt = s.Point(x, y)
        if ocean.contains(pt) and not any(pt.distance(a[2]) < 520000 for a in seeds):
            seeds.append((f'sea-{row}-{col}', f'Open sea · {chr(65+row)}{col+1}', pt, 'Ocean'))

cells = s.voronoi_polygons(s.MultiPoint([z[2] for z in seeds]), extend_to=world, ordered=True).geoms
zones = []
for (code, name, anchor, region), cell in zip(seeds, cells, strict=True):
    water = s.set_precision(cell.intersection(ocean), 1)
    assert water.contains(anchor) and water.is_valid
    zones.append(dict(id=code, name=name, region=region, anchor=list(anchor.coords[0]),
                      geometry=mapping(water), neighbors=[]))
# Check the shared edge in water, not just touching outlines or adjacent land.
for i, cell in enumerate(cells):
    for j in range(i):
        if cell.intersects(cells[j]) and cell.intersection(cells[j]).intersection(ocean).length > 100:
            zones[i]['neighbors'].append(zones[j]['id'])
            zones[j]['neighbors'].append(zones[i]['id'])
# Split the Bothnian Sea (baltic-7, labelled "Gulf of Bothnia" on the
# atlas) vertically: clip its cell by the north-south line through its
# own anchor (the former single seed at 19.4°E). Adding a second Voronoi
# seed instead would also steal water from neighbouring zones, whose
# cells are not subsets of the original one; clipping keeps the union of
# the two halves exactly the original cell and leaves every other zone
# untouched. Anchors stay at 61.6°N, east and west of the split line.
_orig = next(z for z in zones if z['id'] == 'baltic-7')
_cell = shape(_orig['geometry'])
_split_x = _orig['anchor'][0]
_minx, _miny, _maxx, _maxy = _cell.bounds
_halves = []
for _code, _name, _lon, _box in [
        ('baltic-7', 'Western Bothnian Sea', 18.3, s.box(_minx - 1, _miny - 1, _split_x, _maxy + 1)),
        ('baltic-7-east', 'Eastern Bothnian Sea', 20.5, s.box(_split_x, _miny - 1, _maxx + 1, _maxy + 1))]:
    _half = s.set_precision(_cell.intersection(_box), 1)
    assert _half.is_valid and _half.area > 0, _code
    _anchor = s.Point(project(_lon, 61.6))
    assert _half.contains(_anchor), _code
    _halves.append(dict(id=_code, name=_name, region=_orig['region'],
                        anchor=list(_anchor.coords[0]), geometry=mapping(_half), neighbors=[]))
_union = shape(_halves[0]['geometry']).union(shape(_halves[1]['geometry']))
assert shape(_halves[0]['geometry']).intersection(shape(_halves[1]['geometry'])).area == 0
assert abs(_union.area - _cell.area) < _cell.area * 1e-4  # set_precision rounding only
# The western half still contains a disconnected component west/north of
# Norway (lon 11.3-15.8, lat 65.1-68.7) that leaked around the north cape
# into the Baltic seed's Voronoi cell. Split it off by connected component:
# the component holding the western anchor stays Western Bothnian Sea, the
# rest becomes the Norwegian Sea (region Ocean, like Skagerrak/North Sea).
_west_geom = shape(_halves[0]['geometry'])
_west_parts = list(_west_geom.geoms) if _west_geom.geom_type == 'MultiPolygon' else [_west_geom]
_west_anchor_pt = s.Point(_halves[0]['anchor'])
_kept = [p for p in _west_parts if p.contains(_west_anchor_pt)]
_leaked = [p for p in _west_parts if not p.contains(_west_anchor_pt)]
assert _kept and _leaked, 'expected a leaked component in the western half'
_halves[0]['geometry'] = mapping(s.MultiPolygon(_kept) if len(_kept) > 1 else _kept[0])
_leaked_geom = _leaked[0] if len(_leaked) == 1 else s.union_all(_leaked)
_norwegian_anchor = s.Point(project(13.2, 67.0))
assert _leaked_geom.contains(_norwegian_anchor)
_norwegian = dict(id='norwegian-sea', name='Norwegian Sea', region='Ocean',
                  anchor=list(_norwegian_anchor.coords[0]),
                  geometry=mapping(_leaked_geom), neighbors=[])
zones = [h for z in zones for h in ((_halves[0], _norwegian, _halves[1]) if z['id'] == 'baltic-7' else [z])]
# Split Skagerrak horizontally: clip its cell by the east-west line
# through its own anchor (the former single seed at 58.0°N). Clipping
# keeps the union exactly the original cell; the halves share an
# east-west border along 58°N. Anchors stay at 9.2°E,
# north and south of the split line.
_ska = next(z for z in zones if z['id'] == 'skagerrak')
_ska_cell = shape(_ska['geometry'])
_ska_split_y = _ska['anchor'][1]
_ska_halves = []
for _code, _name, _lat, _box in [
        ('skagerrak', 'Southern Skagerrak', 57.0, s.box(-1e7, -1e7, 1e7, _ska_split_y)),
        ('skagerrak-north', 'Northern Skagerrak', 64.0, s.box(-1e7, _ska_split_y, 1e7, 1e7))]:
    _half = s.set_precision(_ska_cell.intersection(_box), 1)
    assert _half.is_valid and _half.area > 0, _code
    _anchor = s.Point(project(9.2, _lat))
    assert _half.contains(_anchor), _code
    _ska_halves.append(dict(id=_code, name=_name, region=_ska['region'],
                            anchor=list(_anchor.coords[0]), geometry=mapping(_half), neighbors=[]))
assert shape(_ska_halves[0]['geometry']).intersection(shape(_ska_halves[1]['geometry'])).area == 0
assert abs(shape(_ska_halves[0]['geometry']).union(shape(_ska_halves[1]['geometry'])).area - _ska_cell.area) < _ska_cell.area * 1e-4
zones = [h for z in zones for h in (_ska_halves if z['id'] == 'skagerrak' else [z])]
# Split Northern Skagerrak into coastal segments along Norway's west
# coast: clip it by east-west lines at 60/64/66 deg N. The northern
# half otherwise spans from the Skagerrak mouth to Troms as a single
# tile whose straight Voronoi edge cuts across coastal land provinces;
# horizontal cuts keep every segment a coastal strip hugging the water,
# and clipping keeps the union exactly the northern half. (A 62 deg
# cut was tried first but a peninsula interrupts it, leaving the
# 62-64 band a dead end touching only the band north of it.) The
# 64-66 deg band keeps the skagerrak-north id; the others get -1..-3.
_north = next(z for z in zones if z['id'] == 'skagerrak-north')
_north_cell = shape(_north['geometry'])
_north_anchors = [(5.5, 59.0), (7.0, 63.2), (9.2, 64.4), (10.0, 66.2)]
_north_bands = []
_edges = [-1e7] + [project(9.2, lat)[1] for lat in (60.0, 64.0, 66.0)] + [1e7]
_n = 0
for _i, (_lo, _hi) in enumerate(zip(_edges, _edges[1:])):
    _band = s.set_precision(_north_cell.intersection(s.box(-1e7, _lo, 1e7, _hi)), 1)
    assert _band.is_valid and _band.area > 0, f'skagerrak-north band {_i}'
    _anchor = s.Point(project(*_north_anchors[_i]))
    assert _band.contains(_anchor), f'skagerrak-north band {_i} anchor'
    if _i == 2:
        _band_id, _band_name = 'skagerrak-north', 'Northern Skagerrak'
    else:
        _n += 1
        _band_id, _band_name = f'skagerrak-north-{_n}', f'Northern Skagerrak {_n}'
    _north_bands.append(dict(id=_band_id, name=_band_name, region=_north['region'],
                             anchor=list(_anchor.coords[0]), geometry=mapping(_band), neighbors=[]))
assert abs(s.union_all([shape(b['geometry']) for b in _north_bands]).area - _north_cell.area) < _north_cell.area * 1e-4
zones = [b for z in zones for b in (_north_bands if z['id'] == 'skagerrak-north' else [z])]
# The coarse offshore mesh puts both Suez approaches in the same Voronoi
# cell even though Egypt separates the Mediterranean from the Red Sea. Split
# its disconnected northern and southern water components so the canal is the
# sole navigable connection between them; retain the tiny third island fragment
# with the existing Mediterranean zone to avoid unrelated topology changes.
_suez_med = next(z for z in zones if z['id'] == 'sea-14-20')
_suez_parts = list(s.get_parts(shape(_suez_med['geometry'])))
_suez_north = max(_suez_parts, key=lambda part: part.area)
_suez_south = sorted((part for part in _suez_parts if part is not _suez_north),
                     key=lambda part: part.area, reverse=True)[0]
assert _suez_north.bounds[3] > 3_900_000 and _suez_south.bounds[3] < 3_900_000, 'expected disconnected Suez sea approaches'
_suez_med['name'] = 'Mediterranean · Suez approach'
_suez_med['geometry'] = mapping(s.union_all([part for part in _suez_parts if part is not _suez_south]))
_suez_red = dict(id='suez-red-sea', name='Red Sea · Suez approach', region='Ocean',
                 anchor=list(_suez_south.representative_point().coords[0]), geometry=mapping(_suez_south), neighbors=[])
zones.append(_suez_red)

# A 210 m navigable corridor follows Port Said, Ismailia and the Bitter Lakes
# to Suez; the line is divided into six consecutive water tiles.
_suez_lonlat = [(32.30,31.27),(32.31,31.14),(32.32,31.00),(32.31,30.84),
                (32.29,30.68),(32.28,30.59),(32.29,30.43),(32.34,30.26),
                (32.45,30.08),(32.55,29.96),(32.57,29.92)]
_suez_line = LineString([project(lon, lat) for lon, lat in _suez_lonlat])
_suez_corridor = s.set_precision(_suez_line.buffer(105, cap_style='flat', join_style='round'), 1)
# Remove the channel footprint from ocean cells before inserting dedicated
# waterway tiles; the same footprint is painted above country fills in the UI.
for _zone in zones:
    _zone_geom = s.set_precision(shape(_zone['geometry']).difference(_suez_corridor), 1)
    if not _zone_geom.is_empty:
        _zone['geometry'] = mapping(_zone_geom)
for _i in range(6):
    _start, _end = _suez_line.length * _i / 6, _suez_line.length * (_i + 1) / 6
    _segment = substring(_suez_line, _start, _end)
    _tile = s.set_precision(_segment.buffer(105, cap_style='flat', join_style='round'), 1)
    _anchor_point = _suez_line.interpolate((_start + _end) / 2)
    assert _tile.is_valid and _tile.contains(_anchor_point), f'Suez canal tile {_i + 1}'
    zones.append(dict(id=f'suez-canal-{_i + 1}', name=f'Suez Canal · {_i + 1}', region='Canal',
                      navigable=True, anchor=list(_anchor_point.coords[0]),
                      renderCenterline=[list(point) for point in _segment.coords],
                      geometry=mapping(_tile), neighbors=[]))

# Recompute neighbour lists from the final geometries with the same
# shared-water-edge rule as above (unchanged zones keep the same lists).
_geoms = [shape(z['geometry']) for z in zones]
for z in zones:
    z['neighbors'] = []
for i, geom in enumerate(_geoms):
    for j in range(i):
        if geom.intersection(_geoms[j]).length > 100:
            zones[i]['neighbors'].append(zones[j]['id'])
            zones[j]['neighbors'].append(zones[i]['id'])
with open(sys.argv[1], 'x') as out:
    json.dump(zones, out, separators=(',', ':'), ensure_ascii=False)
print(len(zones), 'zones;', [z['name'] for z in zones if z['region']=='Baltic'])
