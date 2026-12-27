"""Build city districts in the existing Equal Earth coordinate space. See assets/GEOGRAPHY.md."""
import json, sys, subprocess, hashlib
from collections import defaultdict
from pathlib import Path
import geonamescache
import shapely
from pyproj import Transformer
from shapely import Point, MultiPoint, voronoi_polygons, union_all, make_valid, get_parts, LineString, Polygon, STRtree
from shapely.geometry import shape, mapping
from shapely.geometry.base import BaseGeometry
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

features, records, groups, shapes, points = [], {}, defaultdict(list), {}, {}
water = load('terrain/waterways.json')
lakes = STRtree([make_valid(Polygon(list(zip(line[::2],line[1::2])))) for _,rank,lines in water if rank == -1 for line in lines if len(line)>=6])
rivers = STRtree([LineString(list(zip(line[::2],line[1::2]))) for _,rank,lines in water if 0 <= rank <= 4 for line in lines if len(line)>=4])
countries = {f['code']:make_valid(shape(f['geometry'])) for f in world['features']}


def partition(area, ids, seats):
    """Clip independently on each landmass, keeping offcuts with a land neighbor."""
    if len(ids) == 1:
        return {ids[0]: area}
    seeds = MultiPoint([seats[i][1] for i in ids])
    cells = voronoi_polygons(seeds, extend_to=area, ordered=True)
    regions, fragments = {}, []
    for i, cell in zip(ids, cells.geoms, strict=True):
        for part in get_parts(area.intersection(cell)):
            if not part.area:
                continue
            if part.contains(seats[i][1]):
                regions[i] = part
            else:
                fragments.append(part)
    while fragments:
        # A concave coastline can cut a cell in two. Never give both pieces
        # to one node when a local district shares the detached piece's edge.
        edges = [(part.boundary.intersection(poly.boundary).length, j, i)
                 for j, part in enumerate(fragments) for i, poly in regions.items() if part.intersects(poly)]
        length, j, i = max(edges)
        assert length > 0
        regions[i] = regions[i].union(fragments.pop(j))
    return regions


def expand(code, geom, seats, keys, target):
    # Allocate new sites by actual clipped land area, not population density.
    parts = sorted(get_parts(geom), key=lambda p: -p.area)
    owners = defaultdict(list)
    pool = sorted(places[code] + extra[iso[code]], key=lambda p: -p[1])
    if code == 'RUS':
        seats.append(next((name, pt) for name, _, pt, _ in pool if name == 'Kaliningrad'))
        keys.append('RUS_kaliningrad')
    for i, (_, pt) in enumerate(seats):
        owners[next(j for j, part in enumerate(parts) if part.contains(pt))].append(i)
    regions = {j: partition(parts[j], ids, seats) for j, ids in owners.items()}
    tree = STRtree([p[2] for p in pool])
    while len(seats) < target:
        # Unrepresented islands compete as whole regions. A dry interior
        # sample also works in sparsely populated deserts and the far north.
        _, j, area = max(((area.area, j, area) for j, part in enumerate(parts)
                          for area in (regions[j].values() if j in regions else [part])), key=lambda x:x[0])
        x,y,u,v = area.bounds
        grid = shapely.points([(x+(u-x)*a/20, y+(v-y)*b/20) for a in range(1,20) for b in range(1,20)])
        grid = grid[shapely.contains(area,grid)]
        wet = lakes.query(grid, predicate='intersects')[0]
        dry = [p for k,p in enumerate(grid) if k not in wet]
        if not dry:
            dry = [area.representative_point()]
        anchors = MultiPoint([seats[i][1] for i in owners[j]])
        clearance = shapely.distance(dry, area.boundary)
        scores = clearance + shapely.distance(dry, anchors) if owners[j] else clearance
        point = dry[scores.argmax()]
        radius = area.area**0.5 * .25
        names = {name for name, _ in seats}
        nearby = sorted(tree.query(point,predicate='dwithin',distance=radius))
        name, point = next(((pool[k][0],pool[k][2]) for k in nearby if pool[k][0] not in names
                            and area.contains(pool[k][2]) and not len(lakes.query(pool[k][2],predicate='intersects'))
                            and (not owners[j] or anchors.distance(pool[k][2]) > radius)),
                           (f'{code} sector {len(seats)+1}',point))
        owners[j].append(len(seats))
        keys.append(f'{code}_r{len(seats)}')
        seats.append((name,point))
        regions[j] = partition(parts[j],owners[j],seats)
    # Minor unseeded offshore islands stay whole; don't split them across
    # mainland districts or introduce an edge to another unconnected island.
    cells = {i:[area] for group in regions.values() for i,area in group.items()}
    nearest = STRtree([pt for _,pt in seats])
    for j, part in enumerate(parts):
        if j not in regions:
            cells[nearest.nearest(part)].append(part)
    return [union_all(cells[i]) for i in range(len(seats))]


for item in world['features']:
    code = item['code']
    geom = make_valid(shape(item['geometry']))
    if geom.geom_type == 'GeometryCollection':
        geom = union_all([g for g in geom.geoms if 'Polygon' in g.geom_type])
    cities: list[tuple[str | None, Point]] = list(centers(code, geom)) if code in playable else [(None, geom.representative_point())]
    keys = [f'{code}_{i}' if i else code for i in range(len(cities))]
    islands = {}
    if code == 'SWE':
        mainland, gotland, oland, faro = sorted(get_parts(geom),key=lambda p:-p.area)[:4]
        islands['oland'] = oland
        islands['gotland'] = union_all([gotland,faro])
        cities.append(('Kalmar',nearest_points(mainland.buffer(-500),Point(project.transform(16.34,56.67)))[0]))
        keys.append('SWE_kalmar')
    large = code in playable and geom.area >= 320000e6
    cells: list[BaseGeometry]
    if large:
        target = 29 if geom.area >= 1000000e6 else 19
        main = max(get_parts(geom),key=lambda p:p.area)
        candidates = sorted(places[code]+extra[iso[code]],key=lambda p:-p[1])[:450]
        pool = [(name,pt) for name,_,pt,_ in candidates if main.contains(pt) and not len(lakes.query(pt,predicate='intersects'))]
        while len(cities)<target and main.area > geom.area * .65:
            valid = [(name,p) for name,p in pool if all(name!=n and p.distance(q)>2000 for n,q in cities)]
            if not valid: break
            seat = max(valid,key=lambda item:min(item[1].distance(q) for _,q in cities))
            keys.append(f'{code}_r{len(cities)}')
            cities.append(seat)
        budget = {'SWE':32-5, 'IDN':38}.get(code,round(target*1.35))
        cells = expand(code,geom.difference(union_all(list(islands.values()))) if islands else geom,cities,keys,budget)
    else:
        cells = list(voronoi_polygons(MultiPoint([point for _, point in cities]), extend_to=geom, ordered=True).geoms) if len(cities)>1 else [geom]
    if code == 'ITA':
        # Partition Sicily independently so no mainland fragment belongs to an island seat.
        island = next(g for g in get_parts(geom) if g.contains(cities[2][1]))
        for ids, area in [([2,7],island), ([0,1,3,4,5,6,8],geom.difference(island))]:
            local = voronoi_polygons(MultiPoint([cities[i][1] for i in ids]), extend_to=area, ordered=True)
            for i,cell in zip(ids,local.geoms,strict=True):
                cells[i] = cell.intersection(area)
    if islands:
        oland = islands['oland']
        keys.append('SWE_oland'); cities.append(('Öland',oland.representative_point())); cells.append(oland)
        seats_g = [('Visby',18.34,57.63),('Slite',18.78,57.70),('Klintehamn',18.23,57.38),('Hemse',18.38,57.24)]
        seeds = [(name,nearest_points(islands['gotland'].buffer(-500),Point(project.transform(x,y)))[0]) for name,x,y in seats_g]
        cells.extend([cell.intersection(islands['gotland']) for cell in voronoi_polygons(MultiPoint([p for _,p in seeds]),extend_to=islands['gotland'],ordered=True).geoms])
        cities.extend(seeds); keys.extend(f'SWE_gotland{i}' for i in range(4))
    coast = geom.boundary
    for other in land[code]:
        coast = coast.difference(countries[other].boundary.buffer(25))
    for i, ((name, pt), cell,key) in enumerate(zip(cities, cells,keys, strict=True)):
        city = name if i<9 else None
        region = cell if large or code == 'ITA' else geom.intersection(cell) if code in playable else geom
        assert region.is_valid and region.contains(pt) and region.geom_type in ('Polygon','MultiPolygon'), key
        shapes[key] = region
        points[key] = pt
        groups[code].append(key)
        records[key] = dict(countryId=code, city=city, neighbors=[], anchor=inverse.transform(pt.x, pt.y))
        if not city and name: records[key]['name'] = name
        if city: records[key]['coastal'] = bool(pt.distance(coast)<22000 and region.distance(coast)<1)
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
def alternate(a,b):
    seen={a}; queue=[a]
    for node in queue:
        for n in records[node]['neighbors']:
            if n in seen or (node==a and n==b) or records[n]['countryId']!=records[a]['countryId']: continue
            if n==b: return True
            seen.add(n); queue.append(n)
    return False
blocked=slow=0
for a,row in records.items():
    for b in list(row['neighbors']):
        if a>=b: continue
        leg=LineString([points[a],points[b]])
        wet=sum(lakes.geometries[j].intersection(leg).length for j in lakes.query(leg,predicate='intersects'))
        if wet>12000 and row['countryId']==records[b]['countryId'] and alternate(a,b):
            row['neighbors'].remove(b); records[b]['neighbors'].remove(a); blocked+=1
        elif wet>2000 or len(rivers.query(leg,predicate='crosses')):
            row.setdefault('crossings',[]).append(b); records[b].setdefault('crossings',[]).append(a); slow+=1
print('Lake exclusions',blocked,'slow crossings',slow)
for file, data in [('provinces-8857.json',dict(crs='EPSG:8857',features=features)), ('city-districts.json',records)]:
    with (Path(sys.argv[2])/file).open('x') as out:
        json.dump(data, out, ensure_ascii=False, separators=(',',':'))
print(len(groups), 'countries;', len(playable), 'human;', len(records), 'districts;', sum(bool(p['city']) for p in records.values()), 'cities')
