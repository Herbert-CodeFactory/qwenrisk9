import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

import numpy as np
import rasterio
from rasterio.transform import from_bounds

SPEC = importlib.util.spec_from_file_location('terrain_window', Path(__file__).resolve().parents[1] / 'scripts' / 'extract-terrain-window.py')
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


class TerrainWindowTests(unittest.TestCase):
    def test_extract_keeps_elevation_and_distinguishes_land_from_ocean(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            source = root / 'source.tif'
            values = np.array([[10, 20, 30, 40], [50, 60, 70, 80], [90, 100, -9999, 120], [130, 140, 150, 160]], dtype='float32')
            with rasterio.open(source, 'w', driver='GTiff', width=4, height=4, count=1, dtype='float32',
                               crs='EPSG:4326', nodata=-9999, transform=from_bounds(0, 0, 4, 4, 4, 4)) as raster:
                raster.write(values, 1)
            land = root / 'land.json'
            land.write_text(json.dumps({'type': 'FeatureCollection', 'features': [{'type': 'Feature',
                'properties': {}, 'geometry': {'type': 'Polygon', 'coordinates': [[[0,0],[2,0],[2,4],[0,4],[0,0]]]}}]}))
            out = root / 'output'
            MODULE.extract(source, land, out, (0, 0, 4, 4))
            metadata = json.loads((out / 'metadata.json').read_text())
            self.assertEqual((metadata['width'], metadata['height']), (4, 4))
            self.assertEqual(metadata['bounds'], [0, 0, 4, 4])
            elevations = np.fromfile(out / 'elevation.f32', dtype='<f4').reshape(4, 4)
            mask = np.fromfile(out / 'land.u8', dtype='uint8').reshape(4, 4)
            np.testing.assert_array_equal(elevations, values)
            np.testing.assert_array_equal(mask[:, :2], np.ones((4, 2), dtype='uint8'))
            np.testing.assert_array_equal(mask[:, 2:], np.zeros((4, 2), dtype='uint8'))
            east = np.fromfile(out / 'east.u8', dtype='uint8').reshape(4, 4)
            south = np.fromfile(out / 'south.u8', dtype='uint8').reshape(4, 4)
            np.testing.assert_array_equal(east[:, 0], np.ones(4, dtype='uint8'))
            np.testing.assert_array_equal(east[:, 1:], np.zeros((4, 3), dtype='uint8'))
            np.testing.assert_array_equal(south[:3, :2], np.ones((3, 2), dtype='uint8'))
            np.testing.assert_array_equal(south[3, :], np.zeros(4, dtype='uint8'))
            self.assertEqual(metadata['edgeEncoding'], 'uint8-east-south')
            with self.assertRaises(FileExistsError):
                MODULE.extract(source, land, out, (0, 0, 4, 4))

    def test_extract_rejects_a_water_gap_between_two_land_cell_centres(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            source = root / 'source.tif'
            with rasterio.open(source, 'w', driver='GTiff', width=2, height=1, count=1, dtype='float32',
                               crs='EPSG:4326', transform=from_bounds(0, 0, 2, 1, 2, 1)) as raster:
                raster.write(np.array([[100, 100]], dtype='float32'), 1)
            land = root / 'land.json'
            land.write_text(json.dumps({'type': 'FeatureCollection', 'features': [{'type': 'Feature',
                'properties': {}, 'geometry': {'type': 'MultiPolygon', 'coordinates': [
                    [[[0,0],[0.8,0],[0.8,1],[0,1],[0,0]]],
                    [[[1.2,0],[2,0],[2,1],[1.2,1],[1.2,0]]]]}}]}))
            out = root / 'output'
            MODULE.extract(source, land, out, (0, 0, 2, 1))
            np.testing.assert_array_equal(np.fromfile(out / 'land.u8', dtype='uint8'), [1, 1])
            np.testing.assert_array_equal(np.fromfile(out / 'east.u8', dtype='uint8'), [0, 0])

    def test_extract_labels_territories_and_rejects_an_unlabelled_intervening_country(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            source = root / 'source.tif'
            with rasterio.open(source, 'w', driver='GTiff', width=2, height=1, count=1, dtype='float32',
                               crs='EPSG:4326', transform=from_bounds(0, 0, 2, 1, 2, 1)) as raster:
                raster.write(np.array([[100, 100]], dtype='float32'), 1)
            land = root / 'land.json'
            land.write_text(json.dumps({'type': 'FeatureCollection', 'features': [
                {'type': 'Feature', 'properties': {'ADM0_A3': 'AAA'}, 'geometry': {'type': 'MultiPolygon', 'coordinates': [
                    [[[0,0],[0.8,0],[0.8,1],[0,1],[0,0]]],
                    [[[1.2,0],[2,0],[2,1],[1.2,1],[1.2,0]]]]}},
                {'type': 'Feature', 'properties': {'ADM0_A3': 'BBB'}, 'geometry': {'type': 'Polygon',
                    'coordinates': [[[0.8,0],[1.2,0],[1.2,1],[0.8,1],[0.8,0]]]}}
            ]}))
            out = root / 'output'
            MODULE.extract(source, land, out, (0, 0, 2, 1))
            metadata = json.loads((out / 'metadata.json').read_text())
            self.assertEqual(metadata['territories'], ['AAA', 'BBB'])
            np.testing.assert_array_equal(np.fromfile(out / 'territory.u16', dtype='<u2'), [1, 1])
            np.testing.assert_array_equal(np.fromfile(out / 'east.u8', dtype='uint8'), [0, 0])

    def test_extract_allows_a_real_shared_border_between_two_labelled_cells(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            source = root / 'source.tif'
            with rasterio.open(source, 'w', driver='GTiff', width=2, height=1, count=1, dtype='float32',
                               crs='EPSG:4326', transform=from_bounds(0, 0, 2, 1, 2, 1)) as raster:
                raster.write(np.array([[100, 100]], dtype='float32'), 1)
            land = root / 'land.json'
            land.write_text(json.dumps({'type': 'FeatureCollection', 'features': [
                {'type': 'Feature', 'properties': {'ADM0_A3': 'BBB'}, 'geometry': {'type': 'Polygon',
                    'coordinates': [[[1,0],[2,0],[2,1],[1,1],[1,0]]]}},
                {'type': 'Feature', 'properties': {'ADM0_A3': 'AAA'}, 'geometry': {'type': 'Polygon',
                    'coordinates': [[[0,0],[1,0],[1,1],[0,1],[0,0]]]}}
            ]}))
            out = root / 'output'
            MODULE.extract(source, land, out, (0, 0, 2, 1))
            self.assertEqual(json.loads((out / 'metadata.json').read_text())['territories'], ['AAA', 'BBB'])
            np.testing.assert_array_equal(np.fromfile(out / 'territory.u16', dtype='<u2'), [1, 2])
            np.testing.assert_array_equal(np.fromfile(out / 'east.u8', dtype='uint8'), [1, 0])

    def test_build_anchor_connectors_require_a_land_continuous_path_in_the_same_territory(self):
        transform = from_bounds(0, 0, 1, 1, 1, 1)
        labels = np.array([[1]], dtype='uint16')
        rectangle = {'type': 'Polygon', 'coordinates': [[[0,0],[1,0],[1,1],[0,1],[0,0]]]}
        allowed = MODULE.build_anchor_connectors(['AAA'], [rectangle], {'AAA': [0.6, 0.5]}, labels, transform)
        self.assertEqual(allowed['AAA']['index'], 0)
        self.assertEqual(allowed['AAA']['geographic'], [0.6, 0.5])
        self.assertEqual(len(allowed['AAA']['projected']), 2)
        split = {'type': 'MultiPolygon', 'coordinates': [
            [[[0,0],[0.55,0],[0.55,1],[0,1],[0,0]]],
            [[[0.58,0],[1,0],[1,1],[0.58,1],[0.58,0]]]]}
        self.assertEqual(MODULE.build_anchor_connectors(['AAA'], [split], {'AAA': [0.6, 0.5]}, labels, transform), {})
        self.assertEqual(MODULE.build_anchor_connectors(['AAA'], [rectangle], {'AAA': [1.1, 0.5]}, labels, transform), {})

    def test_rejects_reversed_or_outside_bounds(self):
        with self.assertRaisesRegex(ValueError, 'bounds'):
            MODULE.validate_bounds((2, 0, 1, 1), (-180, -90, 180, 90))
        with self.assertRaisesRegex(ValueError, 'bounds'):
            MODULE.validate_bounds((179, 0, 181, 1), (-180, -90, 180, 90))


if __name__ == '__main__':
    unittest.main()
