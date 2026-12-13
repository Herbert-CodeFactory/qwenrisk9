import importlib.util
import json
import math
import tempfile
import unittest
from pathlib import Path

SPEC = importlib.util.spec_from_file_location('terrain_builder', Path(__file__).resolve().parents[1] / 'scripts' / 'build-terrain.py')
builder = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(builder)


class TerrainBuilderTests(unittest.TestCase):
    def test_bounds_include_all_polygons_and_holes(self):
        features = [
            {'geometry': {'type': 'Polygon', 'coordinates': [[[0, 0], [4, 0], [4, 3], [0, 0]]]}},
            {'geometry': {'type': 'MultiPolygon', 'coordinates': [[[[10, -2], [12, -2], [10, 0], [10, -2]]]]}},
        ]
        self.assertEqual(builder.projected_bounds(features), (0, -2, 12, 3))

    def test_hillshade_is_finite_and_nodata_is_transparent(self):
        import numpy as np
        values = np.array([[0, 10, 20], [0, 10, 20], [0, 10, np.nan]], dtype='float32')
        rgba = builder.hillshade(values, 1000, 1000)
        self.assertEqual(rgba.shape, (3, 3, 4))
        self.assertEqual(rgba[2, 2, 3], 0)
        self.assertEqual(rgba[0, 0, 3], 255)
        self.assertTrue(math.isfinite(int(rgba[0, 0, 0])))

    def test_build_reprojects_and_writes_two_levels_without_overwriting(self):
        import numpy as np
        import rasterio
        from PIL import Image
        from rasterio.transform import from_bounds
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            source = root / 'source.tif'
            with rasterio.open(source, 'w', driver='GTiff', width=8, height=8, count=1,
                               dtype='int16', crs='EPSG:4326', transform=from_bounds(-1, -1, 1, 1, 8, 8)) as raster:
                raster.write(np.arange(64, dtype='int16').reshape(8, 8), 1)
            basemap = root / 'map.json'
            basemap.write_text(json.dumps({'crs': 'EPSG:8857', 'features': [
                {'geometry': {'type': 'Polygon', 'coordinates': [[[-50000, -50000], [50000, -50000],
                                                                 [50000, 50000], [-50000, 50000], [-50000, -50000]]]}}
            ]}))
            out = root / 'output'
            builder.build(source, basemap, out, 16)
            with Image.open(out / 'relief-16.png') as image:
                self.assertEqual(image.size, (16, 16))
            with Image.open(out / 'relief-8.png') as image:
                self.assertEqual(image.size, (8, 8))
            info = json.loads((out / 'metadata.json').read_text())
            self.assertEqual(info['bounds'], [-50000, -50000, 50000, 50000])
            self.assertEqual(info['sourceSha256'], builder.sha256(source))
            with self.assertRaises(FileExistsError):
                builder.build(source, basemap, out, 16)
            nonoverlap = root / 'nonoverlap.tif'
            with rasterio.open(nonoverlap, 'w', driver='GTiff', width=8, height=8, count=1,
                               dtype='int16', crs='EPSG:4326', transform=from_bounds(90, 40, 91, 41, 8, 8)) as raster:
                raster.write(np.ones((8, 8), dtype='int16'), 1)
            with self.assertRaisesRegex(ValueError, 'does not overlap'):
                builder.build(nonoverlap, basemap, root / 'no-output', 16)
            self.assertFalse((root / 'no-output').exists())


if __name__ == '__main__':
    unittest.main()
