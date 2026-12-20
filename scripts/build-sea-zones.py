"""Build projected playable-water sectors. Requires shapely >=2.1 / GEOS >=3.12 and pyproj."""
import json
from pathlib import Path
import sys
import shapely as s
from shapely.geometry import shape, mapping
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
with open(sys.argv[1], 'x') as out:
    json.dump(zones, out, separators=(',', ':'), ensure_ascii=False)
print(len(zones), 'zones;', [z['name'] for z in zones if z['region']=='Baltic'])
