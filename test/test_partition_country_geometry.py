import importlib.util
import pathlib
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pyproj import Transformer
from shapely.geometry import Polygon, MultiPolygon, box, shape
from shapely.ops import unary_union, transform

SCRIPT = pathlib.Path(__file__).resolve().parents[1] / 'scripts' / 'partition-country-geometry.py'
spec = importlib.util.spec_from_file_location('partition_country_geometry', SCRIPT)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class CountryPartitionTests(unittest.TestCase):
    def test_partitions_cover_country_once_including_islands_and_holes(self):
        mainland = Polygon([(0, 0), (12, 0), (12, 9), (0, 9)],
                           holes=[[(2, 2), (3, 2), (3, 3), (2, 3)]])
        island = box(14, 1, 16, 3)
        country = MultiPolygon([mainland, island])
        parts = module.partition_equal_area(country, 3)
        self.assertEqual(len(parts), 3)
        self.assertTrue(all(not p.is_empty and p.is_valid for p in parts))
        self.assertLess(country.symmetric_difference(unary_union(parts)).area, 1e-7)
        for i, a in enumerate(parts):
            self.assertAlmostEqual(a.area, country.area / 3, places=5)
            for b in parts[i + 1:]:
                self.assertLess(a.intersection(b).area, 1e-7)

    def test_real_countries_preserve_coverage_and_nonoverlapping_area(self):
        root = SCRIPT.parent.parent
        world = json.loads((root / 'assets/natural-earth-50m-countries.geojson').read_text())
        codes = json.loads(subprocess.check_output([
            'node', '-e',
            "const {countryCodeForProvince}=require('./src/map/country-lookup');"
            "const m=JSON.parse(require('fs').readFileSync('./assets/game-map.geojson','utf8'));"
            "console.log(JSON.stringify([...new Set(Object.keys(m.provinces).map(countryCodeForProvince))]));"
        ], cwd=root, text=True))
        projection = Transformer.from_crs('EPSG:4326', 'EPSG:8857', always_xy=True)
        features = {f['properties']['ADM0_A3']: f for f in world['features']}
        self.assertEqual(len(codes), 44)
        for code in codes:
            with self.subTest(country=code):
                country = transform(projection.transform, shape(features[code]['geometry']))
                self.assertTrue(country.is_valid)
                parts = module.partition_equal_area(country, 3)
                self.assertTrue(all(not p.is_empty and p.is_valid for p in parts))
                self.assertLess(country.symmetric_difference(unary_union(parts)).area / country.area, 1e-8)
                for i, a in enumerate(parts):
                    self.assertLess(abs(a.area / country.area - 1 / 3), 1e-7)
                    for b in parts[i + 1:]:
                        self.assertLess(a.intersection(b).area / country.area, 1e-8)

    def test_build_asset_preserves_all_legacy_ids_without_overwriting(self):
        root = SCRIPT.parent.parent
        source = json.loads((root / 'assets/game-map.geojson').read_text())
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as directory:
            output = pathlib.Path(directory) / 'provinces.json'
            command = [sys.executable, str(root / 'scripts/build-provisional-map.py'), str(output)]
            subprocess.run(command, cwd=root, check=True, capture_output=True, text=True)
            result = json.loads(output.read_text())
            self.assertEqual(result['crs'], 'EPSG:8857')
            self.assertTrue(result['provisional'])
            provinces = result['provinces']
            self.assertEqual(set(provinces), set(source['provinces']))
            self.assertEqual(len(provinces), 132)
            self.assertEqual(len(set(p['countryCode'] for p in provinces.values())), 44)
            for province in provinces.values():
                geometry = shape(province['geometry'])
                self.assertIn(geometry.geom_type, ('Polygon', 'MultiPolygon'))
                self.assertTrue(geometry.is_valid and not geometry.is_empty)
            before = output.read_bytes()
            retry = subprocess.run(command, cwd=root, capture_output=True, text=True)
            self.assertNotEqual(retry.returncode, 0)
            self.assertEqual(output.read_bytes(), before)

    def test_rejects_empty_or_invalid_input(self):
        with self.assertRaises(ValueError):
            module.partition_equal_area(Polygon(), 3)
        with self.assertRaises(ValueError):
            module.partition_equal_area(box(0, 0, 1, 1), 0)


if __name__ == '__main__':
    unittest.main()
