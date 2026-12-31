import runpy
import unittest
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parents[1]


class WorldAtlas(unittest.TestCase):
    def test_date_line_and_polar_limits(self):
        script = ROOT / 'scripts/build-world-atlas.py'
        self.assertTrue(script.exists(), 'Missing global sampler')
        bilinear = runpy.run_path(str(script))['bilinear']
        grid = np.array([[10, 20, 30, 40], [50, 60, 70, 80]], dtype='float32')
        sample = bilinear(grid, np.array([[-180, 180, -135, 135]]), np.array([[90], [-90]]))
        np.testing.assert_allclose(sample, [[25, 25, 10, 40], [65, 65, 50, 80]])

    def test_refined_mix_matches_flat_study_without_interpolating_codes(self):
        build = runpy.run_path(str(ROOT / 'scripts/build-world-atlas.py'))
        x,y = np.arange(16),np.arange(16)[:,None]
        lat = np.ones_like(y,dtype='float32')*22
        z = np.zeros((16,16),'float32')
        classes = list(build['study']['COLORS'])
        taps = np.resize(np.array(classes,'uint8'),(16,16,16))
        expected = build['study']['dense_mix'](taps,z,x,y,lat)
        actual = build['colour'](taps,z,x,y,lat)
        np.testing.assert_allclose(actual,expected,atol=1.01)
