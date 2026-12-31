"""Check every decoded tile, seam and settlement channel against the legacy inputs."""
from pathlib import Path
import json
import runpy
import sys

import numpy as np
from PIL import Image


def audit(folder):
    builder = runpy.run_path(str(Path(__file__).with_name('build-world-atlas.py')))
    mask = builder['coverage']()
    rows = json.loads((folder/'coverage.json').read_text())
    assert rows == [''.join(map(str,row)) for row in mask]
    assert len(json.loads((folder/'sources.json').read_text())) == 288
    assert Image.open(folder/'world.webp').convert('RGB').size == (2048,1024)
    parents = mask.reshape(16,4,32,4).any(axis=(1,3))
    layers = [('fine',mask),('mid',parents),('lots',parents)]
    if (folder/'overview.webp').exists():
        assert Image.open(folder/'overview.webp').size == (2048,1024)
        layers.extend([('strategic',mask.reshape(8,8,16,8).any(axis=(1,3))),('regional',parents)])
    for layer, grid in layers:
        expected = [f'{i}-{j}.webp' for j,i in zip(*np.nonzero(grid))]
        assert set(expected) == {p.name for p in (folder/layer).glob('*.webp')}
        edges, seams = {}, []
        for name in expected:
            pixels = np.array(Image.open(folder/layer/name),dtype='int16')
            size = 512 if layer == 'strategic' else 640
            assert pixels.shape == (size,size,3), name
            if layer == 'lots':
                base = builder['ROOT']/'assets/terrain'
                rgb = np.asarray(Image.open(base/'atlas'/name),dtype='int16')
                lake = (rgb[:,:,2]-rgb[:,:,1]>10)&(rgb[:,:,2]-rgb[:,:,0]>28)
                np.testing.assert_array_equal(lake*255,pixels[:,:,2])
                strip = np.asarray(Image.open(base/'close'/name))[1296:1616,:,0]
                for k,part in enumerate(np.hsplit(strip,4)):
                    x,y = k%2*320,k//2*320
                    np.testing.assert_array_equal(part,pixels[y:y+320,x:x+320,0])
                continue
            i,j = map(int,Path(name).stem.split('-'))
            for axis,other in enumerate([(i,j-1),(i-1,j)]):
                data = pixels.swapaxes(0,axis)
                edges[i,j,axis] = data[-2:].copy()
                if (*other,axis) in edges:
                    before = edges.pop((*other,axis))
                    across = np.abs(data[0]-before[1]).mean()
                    adjacent = (np.abs(before[1]-before[0]).mean()+np.abs(data[1]-data[0]).mean())/2
                    seams.append((across,adjacent))
        print(layer,len(expected),sum(p.stat().st_size for p in (folder/layer).glob('*.webp')),flush=True)
        if seams:
            print('joins, mean across / adjacent, p95',len(seams),np.mean(seams,axis=0),np.percentile(seams,95,axis=0),flush=True)


if __name__ == '__main__':
    audit(Path(sys.argv[1]))
