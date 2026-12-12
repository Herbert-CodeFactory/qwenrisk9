import importlib.util
import json
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('country_neighbors', ROOT / 'scripts/build-country-neighbors.py')
assert spec is not None and spec.loader is not None
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


def feature(code, ring):
    return {'properties': {'ADM0_A3': code}, 'geometry': {'type': 'Polygon', 'coordinates': [ring]}}


class CountryNeighborTests(unittest.TestCase):
    def test_shared_edges_but_not_points_or_antimeridian_seams(self):
        data = {'features': [
            feature('A', [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]),
            feature('B', [[1, 0], [2, 0], [2, 1], [1, 1], [1, 0]]),
            feature('C', [[2, 1], [3, 1], [3, 2], [2, 2], [2, 1]]),
            feature('D', [[179, 0], [180, 0], [180, 1], [179, 1], [179, 0]]),
            feature('E', [[180, 0], [181, 0], [181, 1], [180, 1], [180, 0]])
        ]}
        result = module.build_neighbors(data)
        self.assertEqual(result, {'A': ['B'], 'B': ['A'], 'C': [], 'D': [], 'E': []})

    def test_checked_in_graph_is_reproducible(self):
        source = json.loads((ROOT / 'assets/natural-earth-50m-countries.geojson').read_text())
        generated = module.build_neighbors(source)
        saved = json.loads((ROOT / 'assets/country-neighbors.json').read_text())
        self.assertEqual(saved['neighbors'], generated)


if __name__ == '__main__':
    unittest.main()
