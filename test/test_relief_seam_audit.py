import importlib.util
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np
import rasterio
from PIL import Image
from rasterio.transform import from_bounds

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location('seam_audit', ROOT / 'scripts' / 'check-relief-seam.py')
AUDIT = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(AUDIT)


class ReliefSeamAuditTests(unittest.TestCase):
    def test_detects_an_altered_join_against_a_continuous_reference(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            base = root / 'map.json'
            base.write_text(json.dumps({'crs': 'EPSG:8857', 'features': [{'geometry': {'coordinates': [[[0, 0], [4096, 0], [4096, 2048], [0, 2048], [0, 0]]]}}]}))
            source = root / 'elev.tif'
            values = np.broadcast_to(np.arange(512, dtype='float32'), (256, 512)).copy()
            with rasterio.open(source, 'w', driver='GTiff', width=512, height=256, count=1,
                               dtype='float32', crs='EPSG:8857', transform=from_bounds(0, 0, 4096, 2048, 512, 256)) as raster:
                raster.write(values, 1)
            AUDIT.TILE.build([source], base, root / 'left', 0, 3, 1)
            AUDIT.TILE.build([source], base, root / 'right', 0, 4, 1)
            result = AUDIT.compare(source, base, root / 'left', root / 'right')
            self.assertEqual(result['strip']['max_component_difference'], 0)
            command = [sys.executable, str(ROOT / 'scripts' / 'check-relief-seam.py'),
                       '--source', str(source), '--basemap', str(base),
                       '--left', str(root / 'left'), '--right', str(root / 'right')]
            clean_cli = subprocess.run(command, capture_output=True, text=True, check=False)
            self.assertEqual(clean_cli.returncode, 0, clean_cli.stderr)
            self.assertEqual(json.loads(clean_cli.stdout)['strip']['pixels_different'], 0)
            pixels = np.array(Image.open(root / 'right' / 'relief.png'))
            pixels[100, 0, :3] = 0
            Image.fromarray(pixels).save(root / 'right' / 'relief.png')
            altered = AUDIT.compare(source, base, root / 'left', root / 'right')
            self.assertGreater(altered['strip']['max_component_difference'], 0)
            self.assertEqual(altered['strip']['pixels_different'], 1)
            cli = subprocess.run(command, capture_output=True, text=True, check=False)
            self.assertEqual(cli.returncode, 1, cli.stderr)
            self.assertEqual(json.loads(cli.stdout)['strip']['pixels_different'], 1)
            metadata = json.loads((root / 'right' / 'metadata.json').read_text())
            metadata['sources'][0]['sha256'] = '0' * 64
            (root / 'right' / 'metadata.json').write_text(json.dumps(metadata))
            with self.assertRaisesRegex(ValueError, 'same single source'):
                AUDIT.compare(source, base, root / 'left', root / 'right')

    def test_rejects_nonadjacent_or_mismatched_metadata(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            base = root / 'map.json'
            base.write_text(json.dumps({'crs': 'EPSG:8857', 'features': [{'geometry': {'coordinates': [[[0, 0], [4096, 0], [4096, 2048], [0, 2048], [0, 0]]]}}]}))
            source = root / 'elev.tif'
            with rasterio.open(source, 'w', driver='GTiff', width=512, height=256, count=1,
                               dtype='float32', crs='EPSG:8857', transform=from_bounds(0, 0, 4096, 2048, 512, 256)) as raster:
                raster.write(np.ones((256, 512), dtype='float32'), 1)
            AUDIT.TILE.build([source], base, root / 'left', 0, 3, 1)
            AUDIT.TILE.build([source], base, root / 'right', 0, 5, 1)
            with self.assertRaisesRegex(ValueError, 'adjacent'):
                AUDIT.compare(source, base, root / 'left', root / 'right')


if __name__ == '__main__':
    unittest.main()
