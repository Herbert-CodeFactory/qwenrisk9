"""Build the subdivided water-zone asset from its checked-in canonical source.

Requires shapely >=2.1 / GEOS >=3.12 and pyproj. The canonical source is a pre-target-subdivision
snapshot captured from the checked-in asset at 32b153091ea2780158cdbfd19f2e4f6378f19ac3.
It avoids baseline Voronoi drift across supported GEOS/PROJ environments.
"""
import copy
import json
from pathlib import Path
import sys

import shapely as s
from pyproj import Transformer
from shapely.geometry import mapping, shape

SOURCE = Path('assets/sea-zones-canonical.json')
project = Transformer.from_crs(4326, 8857, always_xy=True).transform
zones = json.loads(SOURCE.read_text())
if len({zone['id'] for zone in zones}) != len(zones):
    raise ValueError(f'duplicate ids in {SOURCE}')

# New sectors are clipped only from these four canonical water cells. The
# source geometry is retained exactly as the union of its pieces; non-target
# geometries and unrelated metadata are never regenerated.
def clip_partition(source_id, specs):
    source = next(zone for zone in zones if zone['id'] == source_id)
    source_geometry = shape(source['geometry'])
    pieces = []
    for ident, name, anchor, clip in specs:
        geometry = source_geometry.intersection(clip)
        point = s.Point(anchor)
        if not geometry.is_valid or geometry.area <= 0 or not geometry.contains(point):
            raise ValueError(f'invalid or anchorless partition {ident}')
        piece = copy.deepcopy(source)
        piece.update(id=ident, name=name, anchor=list(point.coords[0]),
                     geometry=mapping(geometry), neighbors=[])
        pieces.append(piece)

    geometries = [shape(piece['geometry']) for piece in pieces]
    for i, geometry in enumerate(geometries):
        for other in geometries[:i]:
            if geometry.intersection(other).area != 0:
                raise ValueError(f'partition overlap in {source_id}')
    union = s.union_all(geometries)
    delta = union.symmetric_difference(source_geometry).area
    if delta > max(1e-6, source_geometry.area * 1e-12):
        raise ValueError(f'partition union changed {source_id}: symmetric difference {delta}')
    return source, pieces

# Åland Sea: west for Stockholm, stable baltic-9 east for Turku.
aland = next(zone for zone in zones if zone['id'] == 'baltic-9')
ax0, ay0, ax1, ay1 = shape(aland['geometry']).bounds
aland_x = project(19.15, 59.9)[0]
aland_parts = [
    ('baltic-9-west', 'Western Åland Sea', (1379619.5, 6905225.5),
     s.box(ax0 - 1, ay0 - 1, aland_x, ay1 + 1)),
    ('baltic-9', 'Eastern Åland Sea', (1522949.0, 6954077.5),
     s.box(aland_x, ay0 - 1, ax1 + 1, ay1 + 1)),
]

# North Sea: seven contiguous approximate latitudinal strips. The original
# id and seed stay in the 55.5–57 degree strip.
north = next(zone for zone in zones if zone['id'] == 'north-sea')
nx0, ny0, nx1, ny1 = shape(north['geometry']).bounds
north_edges = [ny0 - 1] + [project(0, lat)[1] for lat in (51.5, 53, 54.5, 55.5, 57, 58.5)] + [ny1 + 1]
north_anchors = [(-2, 50), (2, 52), (2, 54), (0, 55), None, (0, 58), (4, 60)]
north_names = ['Southern North Sea', 'Southern-Central North Sea', 'South-Central North Sea',
               'Central North Sea South', 'North Sea Central-West', 'North-Central North Sea',
               'Northern North Sea']
north_specs = []
for i, (low, high) in enumerate(zip(north_edges, north_edges[1:])):
    ident = 'north-sea' if i == 4 else f'north-sea-{i + 1 if i < 4 else i}'
    anchor = north['anchor'] if i == 4 else project(*north_anchors[i])
    north_specs.append((ident, north_names[i], anchor, s.box(nx0 - 1, low, nx1 + 1, high)))

# S18: four west/east clips, retaining the original id around its 0E seed.
s18 = next(zone for zone in zones if zone['id'] == 'sea-18-17')
sx0, sy0, sx1, sy1 = shape(s18['geometry']).bounds
s18_edges = [sx0 - 1] + [project(lon, 65)[0] for lon in (-7, -2, 3)] + [sx1 + 1]
s18_anchors = [(-10, 65), (-5, 65), None, (6, 65)]
s18_names = ['Greenland Sea', 'Iceland Sea', 'Norwegian Sea', 'Eastern Norwegian Sea']
s18_specs = []
for i, (low, high) in enumerate(zip(s18_edges, s18_edges[1:])):
    ident = 'sea-18-17' if i == 2 else f'sea-18-17-{i + 1 if i < 2 else i}'
    anchor = s18['anchor'] if i == 2 else project(*s18_anchors[i])
    s18_specs.append((ident, s18_names[i], anchor, s.box(low, sy0 - 1, high, sy1 + 1)))

# P19: central/eastern Mediterranean gameplay sectors. The existing Messina
# waypoint remains inside the stable sea-15-18 (Ionian Sea) partition.
p19 = next(zone for zone in zones if zone['id'] == 'sea-15-18')
px0, py0, px1, py1 = shape(p19['geometry']).bounds
p15 = project(15, 38)[0]
p175 = project(17.5, 42)[0]
p22 = project(22, 38)[0]
p355 = project(0, 35.5)[1]
p415 = project(0, 41.5)[1]
messina_anchor = (1341029.9385, 4718722.2279)
p19_specs = [
    ('sea-15-18-ligurian', 'Ligurian Sea', project(14, 44), s.box(px0 - 1, p415, p175, py1 + 1)),
    ('sea-15-18-tyrrhenian', 'Tyrrhenian Sea', project(14, 40), s.box(px0 - 1, py0 - 1, p15, p415)),
    ('sea-15-18', 'Ionian Sea', messina_anchor, s.box(p15, py0 - 1, p22, p415)),
    ('sea-15-18-adriatic', 'Adriatic Sea', project(18, 42), s.box(p175, p415, p22, py1 + 1)),
    ('sea-15-18-aegean', 'Aegean Sea', project(26, 38), s.box(p22, p355, px1 + 1, py1 + 1)),
    ('sea-15-18-east-basin', 'Mediterranean Sea Eastern Basin', project(24, 34),
     s.box(p22, py0 - 1, px1 + 1, p355)),
]

replacements = {}
for source_id, specs in [('baltic-9', aland_parts), ('north-sea', north_specs),
                         ('sea-18-17', s18_specs), ('sea-15-18', p19_specs)]:
    source, pieces = clip_partition(source_id, specs)
    replacements[source_id] = pieces

# Expand only the original adjacency edges involving a subdivided source.
# For all other zones, original neighbor order and metadata remain intact.
expanded = {zone['id']: [piece['id'] for piece in replacements[zone['id']]]
            if zone['id'] in replacements else [zone['id']] for zone in zones}
geom_by_id = {piece['id']: shape(piece['geometry']) for group in replacements.values() for piece in group}
geom_by_id.update({zone['id']: shape(zone['geometry']) for zone in zones if zone['id'] not in replacements})

final = []
for zone in zones:
    if zone['id'] in replacements:
        final.extend(replacements[zone['id']])
    else:
        final.append(copy.deepcopy(zone))

for zone in final:
    if zone['id'] in geom_by_id and zone['id'] not in {piece['id'] for group in replacements.values() for piece in group}:
        old = next(item for item in zones if item['id'] == zone['id'])
        candidates = [new_id for old_id in old['neighbors'] for new_id in expanded[old_id]]
    else:
        source_id = next(old_id for old_id, pieces in replacements.items()
                         if zone['id'] in {piece['id'] for piece in pieces})
        source = next(item for item in zones if item['id'] == source_id)
        candidates = [new_id for old_id in source['neighbors'] for new_id in expanded[old_id]]
        candidates.extend(piece['id'] for piece in replacements[source_id])
    zone['neighbors'] = []
    for other_id in candidates:
        if other_id != zone['id'] and other_id not in zone['neighbors'] and \
                geom_by_id[zone['id']].intersection(geom_by_id[other_id]).length > 100:
            zone['neighbors'].append(other_id)

by_id = {zone['id']: zone for zone in final}
for zone in final:
    for neighbor in zone['neighbors']:
        if zone['id'] not in by_id[neighbor]['neighbors']:
            raise ValueError(f'non-reciprocal edge {zone["id"]} - {neighbor}')

if len({zone['id'] for zone in final}) != len(final):
    raise ValueError('duplicate ids in output')
with open(sys.argv[1], 'x', encoding='utf-8') as output:
    json.dump(final, output, separators=(',', ':'), ensure_ascii=False)
print(f'{len(final)} zones; canonical={len(zones)}; added={len(final) - len(zones)}')
