import runpy
import unittest
from pathlib import Path
import numpy as np


class CloseRelief(unittest.TestCase):
    def test_valley_floor_and_opposing_faces(self):
        shade = runpy.run_path(str(Path(__file__).parents[1] / 'scripts/build-close-relief.py'))['shade']
        z = np.zeros((80, 120), dtype='float32')
        z[:, 20:60] = np.arange(40)*100
        z[:, 60:100] = np.arange(40, 0, -1)*100
        base = np.full((*z.shape, 3), 80, dtype='float32')
        rgb, slope = shade(z, base)
        self.assertGreater(rgb[40, 38].mean(), rgb[40, 82].mean()+25)
        self.assertGreater(slope[40, 38], 90)
        self.assertEqual(slope[40, 8], 0)
        self.assertGreater(rgb.min(), 0)
        self.assertLess(rgb.max(), 245)
