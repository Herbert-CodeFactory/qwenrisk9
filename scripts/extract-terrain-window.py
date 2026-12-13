#!/usr/bin/env python3
"""Extract a bounded diagnostic elevation window and geographic land mask."""
import argparse
import hashlib
import json
import math
from pathlib import Path

import numpy as np
import rasterio
import shapely
from shapely.geometry import LineString, Point, shape
from pyproj import Transformer
from rasterio.features import rasterize
from rasterio.windows import Window, bounds as window_bounds, from_bounds, transform as window_transform


def validate_bounds(bounds, coverage):
    if len(bounds) != 4 or not all(math.isfinite(x) for x in bounds):
        raise ValueError('Invalid bounds')
    west, south, east, north = bounds
    if west >= east or south >= north or west < coverage[0] or south < coverage[1] or east > coverage[2] or north > coverage[3]:
        raise ValueError('Invalid or out-of-coverage bounds')


def digest(path):
    result = hashlib.sha256()
    with open(path, 'rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            result.update(chunk)
    return result.hexdigest()


def land_edges(mask, transform, geometries, territory_labels=None):
    """Return east/south cell-centre edges covered by the polygon union.

    If labels are supplied, each edge must be covered by the union of its
    endpoint territories. This does not check player access or roads.
    Edge bits at the window boundary stay zero; no dateline wrapping is inferred.
    """
    polygons = [shape(geometry) for geometry in geometries]
    if any(not polygon.is_valid for polygon in polygons):
        raise ValueError('Invalid land geometry')
    land = shapely.union_all(polygons)
    shapely.prepare(land)
    height, width = mask.shape
    edge_unions = {}
    east = np.zeros_like(mask)
    south = np.zeros_like(mask)
    for dx, dy, output in ((1, 0, east), (0, 1, south)):
        candidates = np.zeros_like(mask, dtype=bool)
        candidates[:height-dy, :width-dx] = (mask[:height-dy, :width-dx] == 1) & (mask[dy:, dx:] == 1)
        indices = np.flatnonzero(candidates)
        for start in range(0, len(indices), 100000):
            selected = indices[start:start + 100000]
            rows, cols = np.divmod(selected, width)
            x = transform.c + (cols + 0.5) * transform.a
            y = transform.f + (rows + 0.5) * transform.e
            points = np.stack((np.stack((x, y), axis=1),
                               np.stack((x + dx * transform.a, y + dy * transform.e), axis=1)), axis=1)
            lines = shapely.linestrings(points)
            if territory_labels is None:
                output.flat[selected] = shapely.covers(land, lines).astype('uint8')
            else:
                first = territory_labels[rows, cols].astype('uint32')
                second = territory_labels[rows + dy, cols + dx].astype('uint32')
                pairs = np.minimum(first, second) * 65536 + np.maximum(first, second)
                for pair in np.unique(pairs):
                    left, right = divmod(int(pair), 65536)
                    if not left or not right:
                        continue
                    if pair not in edge_unions:
                        allowed = polygons[left - 1] if left == right else shapely.union_all([polygons[left - 1], polygons[right - 1]])
                        shapely.prepare(allowed)
                        edge_unions[pair] = allowed
                    subset = pairs == pair
                    output.flat[selected[subset]] = shapely.covers(edge_unions[pair], lines[subset]).astype('uint8')
    return east, south


def build_anchor_connectors(identifiers, geometries, anchors, territory_labels, transform):
    """Find anchor-to-cell connectors entirely covered by the same territory."""
    projection = Transformer.from_crs('EPSG:4326', 'EPSG:8857', always_xy=True)
    height, width = territory_labels.shape
    result = {}
    for index, (code, geometry) in enumerate(zip(identifiers, geometries), start=1):
        coordinate = anchors.get(code)
        if (not isinstance(coordinate, list) or len(coordinate) != 2 or
                not all(isinstance(value, (int, float)) and math.isfinite(value) for value in coordinate)):
            continue
        x, y = coordinate
        pixel_x, pixel_y = (~transform) @ (x, y)
        col, row = math.floor(pixel_x), math.floor(pixel_y)
        if row < 0 or row >= height or col < 0 or col >= width or territory_labels[row, col] != index:
            continue
        center = transform @ (col + 0.5, row + 0.5)
        connector = Point(x, y) if center == (x, y) else LineString([(x, y), center])
        if not shape(geometry).covers(connector):
            continue
        px, py = projection.transform(x, y)
        if not all(math.isfinite(value) for value in (px, py)):
            continue
        result[code] = {'index': int(row * width + col), 'geographic': [x, y], 'projected': [px, py]}
    return result


def extract(source, land, output_dir, bounds, anchors_path=None):
    if output_dir.exists() or output_dir.is_symlink():
        raise FileExistsError(f'Output directory already exists: {output_dir}')
    features = json.loads(land.read_text())
    if features.get('type') != 'FeatureCollection' or not isinstance(features.get('features'), list):
        raise ValueError('Invalid land feature collection')
    crs = features.get('crs')
    if crs and crs.get('properties', {}).get('name') not in ('urn:ogc:def:crs:OGC:1.3:CRS84', 'EPSG:4326'):
        raise ValueError('Land geometry must use geographic longitude/latitude')
    land_features = [item for item in features['features'] if item.get('geometry')]
    if not land_features:
        raise ValueError('No land geometry')
    identifiers = [item.get('properties', {}).get('ADM0_A3') for item in land_features]
    if any(identifier is not None for identifier in identifiers):
        if (len(identifiers) > 65535 or any(not isinstance(identifier, str) or not identifier for identifier in identifiers)
                or len(set(identifiers)) != len(identifiers)):
            raise ValueError('Invalid territory identifiers')
        land_features.sort(key=lambda item: item['properties']['ADM0_A3'])
        identifiers = [item['properties']['ADM0_A3'] for item in land_features]
    else:
        identifiers = None
    geometries = [item['geometry'] for item in land_features]
    with rasterio.open(source) as src:
        if src.crs is None or src.crs.to_epsg() not in (4326, 9518) or src.count != 1 or src.transform.b != 0 or src.transform.d != 0 or src.transform.a <= 0 or src.transform.e >= 0:
            raise ValueError('Expected a north-up WGS84 geographic elevation grid')
        validate_bounds(bounds, src.bounds)
        raw = from_bounds(*bounds, transform=src.transform)
        x0, y0 = math.floor(raw.col_off), math.floor(raw.row_off)
        x1 = math.ceil(raw.col_off + raw.width)
        y1 = math.ceil(raw.row_off + raw.height)
        window = Window(x0, y0, x1 - x0, y1 - y0)
        if window.width * window.height > 5000000:
            raise ValueError('Window exceeds diagnostic size limit')
        values = src.read(1, window=window).astype('<f4')
        transform = window_transform(window, src.transform)
        mask = rasterize(((geometry, 1) for geometry in geometries), out_shape=values.shape,
                         transform=transform, fill=0, dtype='uint8')
        territory_labels = None
        if identifiers is not None:
            territory_labels = rasterize(((geometry, index + 1) for index, geometry in enumerate(geometries)),
                                         out_shape=values.shape, transform=transform, fill=0, dtype='uint16').astype('<u2')
        east_edges, south_edges = land_edges(mask, transform, geometries, territory_labels)
        nodata = float(src.nodata) if src.nodata is not None and math.isfinite(src.nodata) else None
        actual = tuple(window_bounds(window, src.transform))
        source_crs = str(src.crs)
    connectors = None
    if anchors_path is not None:
        if identifiers is None:
            raise ValueError('Territory identifiers required for anchor connectors')
        anchor_data = json.loads(anchors_path.read_text())
        if anchor_data.get('crs') != 'EPSG:4326' or not isinstance(anchor_data.get('anchors'), dict):
            raise ValueError('Invalid geographic anchors')
        connectors = build_anchor_connectors(identifiers, geometries, anchor_data['anchors'], territory_labels, transform)
    output_dir.mkdir(parents=True)
    values.tofile(output_dir / 'elevation.f32')
    mask.tofile(output_dir / 'land.u8')
    east_edges.tofile(output_dir / 'east.u8')
    south_edges.tofile(output_dir / 'south.u8')
    if territory_labels is not None:
        territory_labels.tofile(output_dir / 'territory.u16')
    metadata = {'source': source.name, 'sourceSha256': digest(source), 'landSha256': digest(land),
                'crs': source_crs, 'bounds': actual, 'width': values.shape[1], 'height': values.shape[0],
                'elevationEncoding': 'float32-le', 'landEncoding': 'uint8', 'edgeEncoding': 'uint8-east-south', 'nodata': nodata,
                'note': 'Native-resolution window and land-continuity edges. Territory access, roads and dateline crossings are not validated.'}
    if identifiers is not None:
        metadata['territories'] = identifiers
        metadata['territoryEncoding'] = 'uint16-le-one-based'
    if connectors is not None:
        metadata['anchorConnectors'] = connectors
        metadata['anchorSourceSha256'] = digest(anchors_path)
        metadata['anchorProjection'] = 'EPSG:8857'
    (output_dir / 'metadata.json').write_text(json.dumps(metadata, indent=2) + '\n')
    print(json.dumps(metadata))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('land', type=Path)
    parser.add_argument('output_dir', type=Path)
    parser.add_argument('--bounds', type=float, nargs=4, required=True, metavar=('WEST', 'SOUTH', 'EAST', 'NORTH'))
    parser.add_argument('--anchors', type=Path, help='optional geographic map anchors for validated connectors')
    args = parser.parse_args()
    extract(args.source, args.land, args.output_dir, args.bounds, args.anchors)


if __name__ == '__main__':
    main()
