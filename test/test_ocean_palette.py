import runpy
from pathlib import Path
import unittest
import numpy as np


class ShelfStyle(unittest.TestCase):
    def test_shelf_contrast_and_continental_mask(self):
        palette = runpy.run_path(str(Path(__file__).parents[1]/'scripts/build-ocean.py'))['shelf_palette']
        rgb = palette(np.array([100, 0, -30, -150, -1000, -5000], dtype=float))
        np.testing.assert_array_equal(rgb[0], rgb[1])
        self.assertTrue(np.all(np.diff(rgb[1:, 1].astype(float)) < 0))
        self.assertGreater(rgb[1, 1] - rgb[3, 1], 12)
        self.assertTrue(np.all(rgb[:, 2] > rgb[:, 1]))
