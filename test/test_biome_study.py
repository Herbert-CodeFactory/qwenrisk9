import runpy
import unittest
from pathlib import Path
import numpy as np


class Study(unittest.TestCase):
    def setUp(self):
        self.study = runpy.run_path(str(Path(__file__).parents[1] / 'scripts/build-biome-study.py'))

    def test_classes(self):
        colors = self.study['COLORS']
        codes = [20, 30, 40, 60, 70, 80, 90, 100, 111, 112, 113, 114, 115, 121]
        self.assertEqual(len(set(colors[i] for i in codes)), len(codes))
        self.assertGreater(colors[60][0], colors[60][2])
        self.assertLess(max(colors[70])-min(colors[70]), 20)

    def test_halo(self):
        y, x = np.mgrid[0:80, 0:160]
        z = (x*y % 350).astype('float32')
        cls = np.where(x < 80, 111, 40).astype('uint8')
        def render(left, right):
            s = np.s_[:, left:right]
            return self.study['paint'](cls[s], z[s], x[s], y[s], np.full_like(x[s], 57))
        full = render(0, 160)
        np.testing.assert_array_equal(full[:, 60:100], render(40, 120)[:, 20:60])
        self.assertGreater(full[10:60, :60, 1].std(), 3)
