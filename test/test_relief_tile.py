import importlib.util
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np
import rasterio
from PIL import Image
from rasterio.transform import from_bounds

SPEC = importlib.util.spec_from_file_location('relief_tiles', Path(__file__).resolve().parents[1] / 'scripts' / 'build-relief-tile.py')
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


class ReliefTileTests(unittest.TestCase):
    def test_adjacent_tiles_have_consistent_lighting_and_bounds(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            base = root / 'map.json'
            base.write_text(json.dumps({'crs': 'EPSG:8857', 'features': [{'geometry': {'coordinates': [[[0,0],[4096,0],[4096,2048],[0,2048],[0,0]]]}}]}))
            source = root / 'elev.tif'
            values = np.broadcast_to(np.arange(512, dtype='float32'), (256, 512)).copy()
            with rasterio.open(source, 'w', driver='GTiff', width=512, height=256, count=1, dtype='float32', crs='EPSG:8857', transform=from_bounds(0,0,4096,2048,512,256)) as raster:
                raster.write(values, 1)
            MODULE.build([source], base, root / 'a', 0, 3, 1)
            MODULE.build([source], base, root / 'b', 0, 4, 1)
            left = np.array(Image.open(root / 'a' / 'relief.png'))
            right = np.array(Image.open(root / 'b' / 'relief.png'))
            np.testing.assert_array_equal(left[:, -1], right[:, 0])
            self.assertTrue(np.all(left[:, :, 3] == 255))
            meta = json.loads((root / 'a' / 'metadata.json').read_text())
            self.assertEqual(meta['bounds'], [1536, 1024, 2048, 1536])
            with self.assertRaises(FileExistsError):
                MODULE.build([source], base, root / 'a', 0, 3, 1)

    def test_tile_indices_must_be_inside_pyramid(self):
        with self.assertRaises(ValueError):
            MODULE.tile_bounds((0, 0, 8, 4), 0, 8, 0)
        with self.assertRaises(ValueError):
            MODULE.tile_bounds((0, 0, 8, 4), -1, 0, 0)

    def test_adjacent_sources_match_one_continuous_source(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            base = root / 'map.json'
            base.write_text(json.dumps({'crs': 'EPSG:8857', 'features': [{'geometry': {'coordinates': [[[0,0],[4096,0],[4096,2048],[0,2048],[0,0]]]}}]}))
            x = np.arange(512, dtype='float32')
            values = np.broadcast_to(np.sin(x / 4) * 400 + x, (256, 512)).copy()
            for name, lo, hi in [('whole', 0, 512), ('left', 0, 224), ('right', 224, 512)]:
                with rasterio.open(root / f'{name}.tif', 'w', driver='GTiff', width=hi-lo, height=256,
                                   count=1, dtype='float32', crs='EPSG:8857',
                                   transform=from_bounds(lo*8, 0, hi*8, 2048, hi-lo, 256)) as raster:
                    raster.write(values[:, lo:hi], 1)
            MODULE.build([root / 'whole.tif'], base, root / 'single', 0, 3, 1)
            MODULE.build([root / 'left.tif', root / 'right.tif'], base, root / 'split', 0, 3, 1)
            single = np.array(Image.open(root / 'single' / 'relief.png'))
            split = np.array(Image.open(root / 'split' / 'relief.png'))
            np.testing.assert_array_equal(split, single)

    def test_partial_coverage_is_transparent_not_fake_relief(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            base = root / 'map.json'
            base.write_text(json.dumps({'crs': 'EPSG:8857', 'features': [{'geometry': {'coordinates': [[[0,0],[4096,0],[4096,2048],[0,2048],[0,0]]]}}]}))
            source = root / 'partial.tif'
            with rasterio.open(source, 'w', driver='GTiff', width=256, height=256, count=1, dtype='float32', crs='EPSG:8857', transform=from_bounds(0,0,1792,2048,256,256)) as raster:
                raster.write(np.ones((256,256), dtype='float32'), 1)
            MODULE.build([source], base, root / 'tile', 0, 3, 1)
            pixels = np.array(Image.open(root / 'tile' / 'relief.png'))
            self.assertGreater(np.count_nonzero(pixels[:, :, 3] == 255), 0)
            self.assertGreater(np.count_nonzero(pixels[:, :, 3] == 0), 0)
            with self.assertRaisesRegex(ValueError, 'coverage'):
                MODULE.build([source], base, root / 'empty', 0, 7, 1)
            self.assertFalse((root / 'empty').exists())

    def test_incompatible_source_grids_are_rejected_without_output(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            base = root / 'map.json'
            base.write_text(json.dumps({'crs': 'EPSG:8857', 'features': [{'geometry': {'coordinates': [[[0,0],[4096,0],[4096,2048],[0,2048],[0,0]]]}}]}))
            for name, shift in [('aligned', 0), ('offset', 0.5)]:
                with rasterio.open(root / f'{name}.tif', 'w', driver='GTiff', width=256, height=256,
                                   count=1, dtype='float32', crs='EPSG:8857',
                                   transform=from_bounds(shift, 0, 2048+shift, 2048, 256, 256)) as raster:
                    raster.write(np.ones((256,256), dtype='float32'), 1)
            with self.assertRaisesRegex(ValueError, 'pixel alignment'):
                MODULE.build([root / 'aligned.tif', root / 'offset.tif'], base, root / 'out', 0, 3, 1)
            self.assertFalse((root / 'out').exists())

    def test_dateline_spanning_mosaic_is_rejected_without_output(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            base = root / 'map.json'
            base.write_text(json.dumps({'crs': 'EPSG:8857', 'features': [{'geometry': {'coordinates': [[[0,0],[4096,0],[4096,2048],[0,2048],[0,0]]]}}]}))
            sources = []
            for name, left, right in [('east', 0, 180), ('west', -180, 0)]:
                source = root / f'{name}.tif'
                with rasterio.open(source, 'w', driver='GTiff', width=180, height=90,
                                   count=1, dtype='float32', crs='EPSG:4326',
                                   transform=from_bounds(left, -45, right, 45, 180, 90)) as raster:
                    raster.write(np.ones((90, 180), dtype='float32'), 1)
                sources.append(source)
            with patch.object(MODULE, 'transform_bounds', return_value=(-180, -1, 180, 1)):
                with self.assertRaisesRegex(ValueError, 'projection seam'):
                    MODULE.build(sources, base, root / 'out', 0, 3, 1)
            self.assertFalse((root / 'out').exists())


if __name__ == '__main__':
    unittest.main()
