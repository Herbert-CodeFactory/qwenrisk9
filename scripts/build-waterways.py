"""Project Natural Earth 1:10m water features into the game's Equal Earth CRS."""
import hashlib
import json
from pathlib import Path
import sys

from pyproj import Transformer
from shapely.geometry import shape
from shapely import transform

SOURCES = {
    'rivers_lake_centerlines': 'bb854a900ecbd3b408df46d5e16e3e0f974ba55993f9d8b5c26e855273c0905a',
    'lakes': '2d036f53dedec578001c5c30c2959ee7d4eebc1306900fa4367c49929ec8f2d9',
}


def build(directory, output):
    project = Transformer.from_crs(4326, 8857, always_xy=True).transform
    features = []
    for name, digest in SOURCES.items():
        data = (Path(directory) / (name + '.geojson')).read_bytes()
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError(f'Unexpected data for {name}')
        for f in json.loads(data)['features']:
            props = f['properties']
            if props['featurecla'] == 'Lake Centerline':
                continue
            geom = transform(shape(f['geometry']), project, interleaved=False).simplify(140)
            for part in getattr(geom, 'geoms', [geom]):
                lake = part.geom_type == 'Polygon'
                rings = [part.exterior, *part.interiors] if lake else [part]
                lines = [[round(n) for xy in ring.coords for n in xy[:2]] for ring in rings]
                features.append([list(map(round, part.bounds)), -1 if lake else int(props['scalerank']), lines])
    print(len(features), 'water geometries')
    Path(output).write_text(json.dumps(features, separators=(',', ':')) + '\n')


if __name__ == '__main__':
    build(*sys.argv[1:])
