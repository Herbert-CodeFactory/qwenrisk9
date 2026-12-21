import runpy
import unittest
from pathlib import Path
import numpy as np


class StrategicRelief(unittest.TestCase):
    def test_scale_shading(self):
        path = Path(__file__).parents[1]/'scripts/build-strategic.py'
        self.assertTrue(path.exists(), 'Missing derived terrain generator')
        paint = runpy.run_path(str(path))['paint']
        rgb = np.full((64,64,3),95,'uint8')
        z = np.zeros((64,64),'float32')
        self.assertEqual(np.ptp(paint(rgb,z,256),axis=(0,1)).max(),0)
        z[:,20:44] = 1600
        ridge = paint(rgb,z,256)
        self.assertGreater(np.ptp(ridge),25)
        self.assertGreater(ridge.min(),45)
        self.assertLess(ridge.max(),160)
        rgb[:] = [14,59,85]
        np.testing.assert_array_equal(paint(rgb,z,256),rgb)
