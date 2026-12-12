#!/usr/bin/env python3
"""Build land-border adjacency from Natural Earth admin-0 polygons.

Usage: build-country-neighbors.py OUTPUT. Never overwrites an existing file.
Only shared boundary lines count: point contacts and sea crossings do not.
"""
import argparse
import json
from pathlib import Path

from shapely.geometry import LineString, shape
from shapely.ops import unary_union
from shapely.strtree import STRtree

ROOT = Path(__file__).resolve().parents[1]


def build_neighbors(source):
    features = source['features']
    codes = [feature['properties']['ADM0_A3'] for feature in features]
    if len(codes) != len(set(codes)):
        raise ValueError('Country identifiers must be unique')
    boundaries = []
    for feature in features:
        geometry = shape(feature['geometry'])
        if geometry.is_empty or not geometry.is_valid:
            raise ValueError(f"Invalid geometry: {feature['properties']['ADM0_A3']}")
        boundaries.append(geometry.boundary)
    # The ±180° seams are cuts in the source polygons, not land borders.
    seam = unary_union([LineString([(-180, -90), (-180, 90)]),
                        LineString([(180, -90), (180, 90)])])
    index = STRtree(boundaries)
    neighbors = {code: set() for code in codes}
    for i, boundary in enumerate(boundaries):
        for candidate in index.query(boundary):
            j = int(candidate)
            if j <= i:
                continue
            shared = boundary.intersection(boundaries[j]).difference(seam)
            if shared.length > 0:
                neighbors[codes[i]].add(codes[j])
                neighbors[codes[j]].add(codes[i])
    return {code: sorted(adjacent) for code, adjacent in sorted(neighbors.items())}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path, help='new output file; never overwritten')
    args = parser.parse_args()
    source = json.loads((ROOT / 'assets/natural-earth-50m-countries.geojson').read_text())
    neighbors = build_neighbors(source)
    with args.output.open('x', encoding='utf-8') as output:
        json.dump({'source': 'natural-earth-50m-countries.geojson', 'neighbors': neighbors}, output, indent=2)
        output.write('\n')
    print(f'Wrote land borders for {len(neighbors)} features to {args.output}')


if __name__ == '__main__':
    main()
