import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

import numpy as np
import rasterio
from PIL import Image
from rasterio.transform import from_bounds

SCRIPT = Path(__file__).resolve().parents[1] / 'scripts' / 'build-natural-earth-underlay.py'
spec = importlib.util.spec_from_file_location('natural_earth_underlay', SCRIPT)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class NaturalEarthUnderlayTest(unittest.TestCase):
    def test_build_reprojects_rgb_and_refuses_overwrite(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source, meta, output = root / 'source.tif', root / 'metadata.json', root / 'result.jpg'
            meta.write_text(json.dumps({'crs': 'EPSG:8857', 'bounds': [-1000000, -1000000, 1000000, 1000000]}))
            with rasterio.open(source, 'w', driver='GTiff', width=40, height=20, count=3,
                               dtype='uint8', crs='EPSG:4326', transform=from_bounds(-180, -90, 180, 90, 40, 20)) as dst:
                for band, value in enumerate((40, 120, 200), 1):
                    dst.write(np.full((20, 40), value, dtype='uint8'), band)
            module.build(source, meta, output, width=64)
            image = Image.open(output)
            self.assertEqual(image.size, (64, 64))
            for actual, expected in zip(image.getpixel((32, 32)), (40, 120, 200)):
                self.assertLessEqual(abs(actual - expected), 3)
            original = output.read_bytes()
            with self.assertRaises(FileExistsError):
                module.build(source, meta, output, width=64)
            self.assertEqual(output.read_bytes(), original)


if __name__ == '__main__':
    unittest.main()
