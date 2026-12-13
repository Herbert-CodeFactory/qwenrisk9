#!/usr/bin/env python3
"""Package prebuilt relief tiles into the optional browser manifest format."""
import argparse
import importlib.util
import json
import math
import re
import shutil
from pathlib import Path

from PIL import Image

SPEC = importlib.util.spec_from_file_location('relief_tile', Path(__file__).with_name('build-relief-tile.py'))
BUILDER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(BUILDER)


def pack(world_path, tile_dirs, output):
    if output.exists() or output.is_symlink():
        raise FileExistsError(f'Output directory already exists: {output}')
    world = json.loads(world_path.read_text())
    bounds = world.get('bounds')
    basemap_hash = world.get('basemapSha256')
    if (world.get('crs') != 'EPSG:8857' or not isinstance(bounds, list) or len(bounds) != 4 or
        not all(isinstance(n, (int, float)) and not isinstance(n, bool) and math.isfinite(n) for n in bounds) or
        bounds[0] >= bounds[2] or bounds[1] >= bounds[3] or not isinstance(basemap_hash, str) or
        not re.fullmatch(r'[0-9a-f]{64}', basemap_hash)):
        raise ValueError('Invalid global relief metadata')
    if not tile_dirs:
        raise ValueError('At least one tile directory is required')
    tiles, omitted, seen = [], [], set()
    for directory in tile_dirs:
        metadata = json.loads((directory / 'metadata.json').read_text())
        level, col, row = metadata.get('level'), metadata.get('col'), metadata.get('row')
        if any(isinstance(n, bool) or not isinstance(n, int) for n in (level, col, row)):
            raise ValueError('Invalid tile index')
        expected = BUILDER.tile_bounds(bounds, level, col, row)
        tile_bounds = metadata.get('bounds')
        if (metadata.get('crs') != 'EPSG:8857' or metadata.get('size') != 256 or
            metadata.get('basemapSha256') != basemap_hash or not isinstance(tile_bounds, list) or len(tile_bounds) != 4 or
            not all(isinstance(n, (int, float)) and not isinstance(n, bool) and math.isfinite(n) and
                    math.isclose(n, expected[i], rel_tol=0, abs_tol=0.01) for i, n in enumerate(tile_bounds))):
            raise ValueError('Tile metadata or bounds do not match the global map')
        key = f'{level}/{col}/{row}'
        if key in seen:
            raise ValueError(f'Duplicate tile: {key}')
        seen.add(key)
        sources = metadata.get('sources')
        if (not isinstance(sources, list) or not sources or
            any(not isinstance(item, dict) or not isinstance(item.get('name'), str) or not item['name'] or
                not isinstance(item.get('sha256'), str) or not re.fullmatch(r'[0-9a-f]{64}', item['sha256']) for item in sources)):
            raise ValueError(f'Invalid source provenance for tile: {key}')
        png = directory / 'relief.png'
        with Image.open(png) as image:
            if image.format != 'PNG' or image.size != (256, 256):
                raise ValueError(f'Invalid tile image: {key}')
            rgba = image.convert('RGBA')
            complete = rgba.getchannel('A').getextrema() == (255, 255)
        if not complete:
            omitted.append({'key': key, 'reason': 'incomplete-alpha'})
            continue
        tiles.append({'key': key, 'level': level, 'col': col, 'row': row, 'path': png,
                      'sha256': BUILDER.BUILDER.sha256(png), 'sources': sources})
    if not tiles:
        raise ValueError('No fully covered tiles to package')
    tiles.sort(key=lambda t: (t['level'], t['row'], t['col']))
    omitted.sort(key=lambda t: tuple(map(int, t['key'].split('/'))))
    output.mkdir()
    for tile in tiles:
        name = f"{tile['level']}-{tile['col']}-{tile['row']}.png"
        dest = output / name
        shutil.copyfile(tile['path'], dest)
        if BUILDER.BUILDER.sha256(dest) != tile['sha256']:
            raise ValueError(f"Tile changed during packaging: {tile['key']}")
    manifest = {'version': 1, 'crs': 'EPSG:8857', 'bounds': bounds, 'basemapSha256': basemap_hash,
                'levels': sorted({tile['level'] for tile in tiles}),
                'tiles': {tile['key']: f"/assets/terrain/tiles/{tile['level']}-{tile['col']}-{tile['row']}.png" for tile in tiles},
                'tileSha256': {tile['key']: tile['sha256'] for tile in tiles},
                'tileSources': {tile['key']: tile['sources'] for tile in tiles}, 'omitted': omitted}
    (output / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n')
    print(json.dumps({'packaged': len(tiles), 'omitted': len(omitted), 'output': str(output)}))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    parser.add_argument('--world-metadata', type=Path, required=True)
    parser.add_argument('--tile', type=Path, action='append', required=True)
    args = parser.parse_args()
    pack(args.world_metadata, args.tile, args.output)


if __name__ == '__main__':
    main()
