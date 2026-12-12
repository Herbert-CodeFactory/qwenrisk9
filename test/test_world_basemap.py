import json
import os
import pathlib
import subprocess
import sys
import tempfile
import unittest
from pyproj import Transformer
from shapely.geometry import shape
from shapely.ops import transform

ROOT = pathlib.Path(__file__).resolve().parents[1]


class BasemapTests(unittest.TestCase):
    def test_build_retains_all_countries_and_projected_geometry(self):
        source = json.loads((ROOT / 'assets/natural-earth-50m-countries.geojson').read_text())
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as directory:
            output = pathlib.Path(directory) / 'world.json'
            command = [sys.executable, str(ROOT / 'scripts/build-world-basemap.py'), str(output)]
            subprocess.run(command, cwd=ROOT, check=True, capture_output=True, text=True)
            result = json.loads(output.read_text())
            self.assertEqual(result['crs'], 'EPSG:8857')
            self.assertEqual(len(result['features']), len(source['features']))
            actual = {f['code']: f for f in result['features']}
            original = {f['properties']['ADM0_A3']: f for f in source['features']}
            self.assertEqual(set(actual), set(original))
            transformer = Transformer.from_crs('EPSG:4326', 'EPSG:8857', always_xy=True)
            for code in ('USA', 'RUS', 'FRA', 'ATA', 'NZL'):
                expected = transform(transformer.transform, shape(original[code]['geometry']))
                observed = shape(actual[code]['geometry'])
                self.assertEqual(observed.geom_type, expected.geom_type)
                self.assertLess(expected.symmetric_difference(observed).area, max(1.0, expected.area * 1e-10))
            before = output.read_bytes()
            self.assertNotEqual(subprocess.run(command, cwd=ROOT, capture_output=True).returncode, 0)
            self.assertEqual(output.read_bytes(), before)


if __name__ == '__main__':
    unittest.main()
