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

    def test_dense_cover_uses_local_class_mix(self):
        y, x = np.mgrid[:12, :12]
        z = np.zeros_like(x, dtype='float32')
        def patch(forest):
            samples = np.full((16, *x.shape), 40, dtype='uint8')
            samples[:forest] = 111
            samples[:, 0] = 80
            return self.study['dense_mix'](samples, z, x, y, y+45)
        field, mosaic, woods = [patch(n) for n in (0, 8, 16)]
        np.testing.assert_array_equal(mosaic[0], field[0])
        self.assertLess(woods[1:, :, 0].mean(), mosaic[1:, :, 0].mean())
        self.assertLess(mosaic[1:, :, 0].mean(), field[1:, :, 0].mean())
        self.assertLess(woods[1:, :, 1].std(), 8)

    def test_cover_audit_excludes_missing_cells_and_separates_classes(self):
        audit = runpy.run_path(str(Path(__file__).parents[1] / 'scripts/audit-tree-cover.py'))
        classes = np.array([112, 112, 112, 122, 80])
        cover = np.array([100, 50, 255, 25, 0])
        rows = audit['summarize'](classes, cover)
        self.assertEqual(rows[112], (2, 50, 75))
        self.assertEqual(rows[122], (1, 0, 25))
        self.assertEqual(rows[80], (1, 0, 0))

    def test_canopy_only_modulates_supported_forest_pixels(self):
        study = runpy.run_path(str(Path(__file__).parents[1] / 'scripts/study-canopy.py'))
        rgb = np.full((1, 6, 3), 70, dtype='uint8')
        forest = np.array([[1, 1, 0, 0, 1, .5]])
        height = np.array([[15, 40, 35, 18, np.nan, 15]])
        result = study['modulate'](rgb, forest, height)
        np.testing.assert_array_equal(result[:, 2:5], rgb[:, 2:5])
        self.assertGreater(result[0, 0, 0], result[0, 5, 0])
        self.assertGreater(result[0, 5, 0], result[0, 1, 0])

    def test_height_comparison_uses_common_support_without_wrapping(self):
        study = runpy.run_path(str(Path(__file__).parents[1] / 'scripts/study-canopy.py'))
        height = np.array([[10, 10, np.nan, 10, 10, 30, 10, 10]])
        cover = np.array([[0, 40, 100, 255, 100, 100, 0, 0]])
        # Both left and right controls must be valid; omit outermost columns.
        self.assertEqual(study['support'](height, cover, 1), (2, 2, 1, 1))

    def test_review_rejects_mismatched_cameras_and_incomplete_canopy(self):
        review = runpy.run_path(str(Path(__file__).parents[1] / 'scripts/review-atlas.py'))
        verify = review['verify']
        verify([1, 76], [1, 76], 'height', {'41-33.webp', '42-33.webp'})
        with self.assertRaisesRegex(ValueError, 'camera'):
            verify([1, 76], [1, 38], 'dense', {'41-33.webp'})
        with self.assertRaisesRegex(ValueError, 'canopy'):
            verify([1, 76], [1, 76], 'height', {'42-33.webp'})
        with self.assertRaisesRegex(ValueError, 'baseline'):
            verify([1, 76], [1, 76], 'original', {'42-33.webp'})
        with self.assertRaisesRegex(ValueError, 'centre'):
            verify([1, 31], [1, 31], 'dense', {'41-33.webp'}, '67-5.webp')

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
