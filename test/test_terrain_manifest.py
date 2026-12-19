import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

from PIL import Image

SPEC = importlib.util.spec_from_file_location('terrain_manifest', Path(__file__).resolve().parents[1] / 'scripts' / 'pack-relief-tiles.py')
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


class TerrainManifestTests(unittest.TestCase):
    def make_tile(self, root, name, col, alpha=255):
        tile = root / name
        tile.mkdir()
        Image.new('RGBA', (256, 256), (80, 80, 80, alpha)).save(tile / 'relief.png')
        (tile / 'metadata.json').write_text(json.dumps({'crs': 'EPSG:8857', 'level': 0, 'col': col, 'row': 0,
            'bounds': [col * 256, 768, (col + 1) * 256, 1024], 'size': 256,
            'basemapSha256': 'a' * 64, 'sources': [{'name': 'source.tif', 'sha256': 'b' * 64}]}))
        return tile

    def test_packs_aligned_tiles_into_client_manifest(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            world = root / 'world.json'
            world.write_text(json.dumps({'crs': 'EPSG:8857', 'bounds': [0, 0, 2048, 1024], 'basemapSha256': 'a' * 64}))
            first = self.make_tile(root, 'first', 0)
            second = self.make_tile(root, 'second', 1)
            output = root / 'pack'
            MODULE.pack(world, [first, second], output)
            manifest = json.loads((output / 'manifest.json').read_text())
            self.assertEqual(manifest['bounds'], [0, 0, 2048, 1024])
            self.assertEqual(manifest['levels'], [0])
            self.assertEqual(manifest['tiles'], {'0/0/0': '/assets/terrain/tiles/0-0-0.png',
                                                 '0/1/0': '/assets/terrain/tiles/0-1-0.png'})
            self.assertEqual((output / '0-0-0.png').read_bytes(), (first / 'relief.png').read_bytes())
            self.assertEqual((output / '0-1-0.png').read_bytes(), (second / 'relief.png').read_bytes())
            with self.assertRaises(FileExistsError):
                MODULE.pack(world, [first], output)

    def test_rejects_misaligned_tiles_before_output(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            world = root / 'world.json'
            world.write_text(json.dumps({'crs': 'EPSG:8857', 'bounds': [0, 0, 2048, 1024], 'basemapSha256': 'a' * 64}))
            first = self.make_tile(root, 'first', 0)
            data = json.loads((first / 'metadata.json').read_text()); data['bounds'][0] = 4
            (first / 'metadata.json').write_text(json.dumps(data))
            with self.assertRaisesRegex(ValueError, 'bounds'):
                MODULE.pack(world, [first], root / 'out')
            self.assertFalse((root / 'out').exists())

    def test_records_incomplete_tiles_instead_of_advertising_them(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            world = root / 'world.json'
            world.write_text(json.dumps({'crs': 'EPSG:8857', 'bounds': [0, 0, 2048, 1024], 'basemapSha256': 'a' * 64}))
            first = self.make_tile(root, 'first', 0)
            partial = self.make_tile(root, 'partial', 1, 0)
            MODULE.pack(world, [first, partial], root / 'out')
            manifest = json.loads((root / 'out' / 'manifest.json').read_text())
            self.assertEqual(list(manifest['tiles']), ['0/0/0'])
            self.assertEqual(manifest['omitted'], [{'key': '0/1/0', 'reason': 'incomplete-alpha'}])
            self.assertFalse((root / 'out' / '0-1-0.png').exists())

    def test_rejects_duplicate_tiles_and_missing_provenance(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            world = root / 'world.json'
            world.write_text(json.dumps({'crs': 'EPSG:8857', 'bounds': [0, 0, 2048, 1024], 'basemapSha256': 'a' * 64}))
            first = self.make_tile(root, 'first', 0)
            with self.assertRaisesRegex(ValueError, 'Duplicate tile'):
                MODULE.pack(world, [first, first], root / 'duplicate')
            self.assertFalse((root / 'duplicate').exists())
            data = json.loads((first / 'metadata.json').read_text()); data['sources'] = []
            (first / 'metadata.json').write_text(json.dumps(data))
            with self.assertRaisesRegex(ValueError, 'provenance'):
                MODULE.pack(world, [first], root / 'missing')
            self.assertFalse((root / 'missing').exists())

    def test_multiple_levels_are_ordered_and_reproducible(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            world = root / 'world.json'
            world.write_text(json.dumps({'crs': 'EPSG:8857', 'bounds': [0, 0, 2048, 1024], 'basemapSha256': 'a' * 64}))
            coarse = self.make_tile(root, 'coarse', 0)
            detail = self.make_tile(root, 'detail', 0)
            data = json.loads((detail / 'metadata.json').read_text())
            data.update({'level': 1, 'bounds': [0, 896, 128, 1024]})
            (detail / 'metadata.json').write_text(json.dumps(data))
            MODULE.pack(world, [detail, coarse], root / 'one')
            MODULE.pack(world, [coarse, detail], root / 'two')
            first = (root / 'one' / 'manifest.json').read_bytes()
            self.assertEqual(first, (root / 'two' / 'manifest.json').read_bytes())
            self.assertEqual(json.loads(first)['levels'], [0, 1])


if __name__ == '__main__':
    unittest.main()
