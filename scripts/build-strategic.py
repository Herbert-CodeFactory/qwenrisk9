"""Derive strategic scales from the installed LC100 mid atlas and original ETOPO tiles."""
import argparse
import json
from pathlib import Path
import runpy
import tempfile

import numpy as np
from PIL import Image

world = runpy.run_path(str(Path(__file__).with_name('build-world-atlas.py')))
BASE = world['ROOT']/'assets/terrain/lc100'


def smooth(a, passes):
    for _ in range(passes):
        for axis in (0,1):
            a = .5*a + .25*(np.roll(a,1,axis)+np.roll(a,-1,axis))
    return a


def paint(rgb, z, size):
    # z is area-filtered at each scale. Use broad slope for mountain mass,
    # restrained directional light for folds, no edge operator on RGB.
    broad = smooth(z, 6)
    dy, dx = np.gradient(z)
    by, bx = np.gradient(broad)
    slope = {64:340, 256:200, 640:140}[size]
    relief = (19*np.tanh((dx+.65*dy)/slope) + 12*np.tanh((bx+.65*by)/slope)
              + 8*np.tanh((z-broad)/slope))
    # The finer LC100 parents already carry fine-scale hill light.
    relief *= {64:.9, 256:.71, 640:.46}[size]
    rgb = rgb.astype('float32')
    r,g,b = rgb.transpose(2,0,1)
    water = np.clip((b-r-12)/14,0,1)*np.clip((b-g-4)/12,0,1)
    lum = .30*r+.59*g+.11*b
    # Bounded regional contrast, with lighter treatment for snow and dark forest.
    local = 7*np.tanh((lum-smooth(lum,7))/30)
    light = (relief+local+5*np.tanh((lum-85)/38))*np.clip((lum-10)/45,.15,1)*np.clip((245-lum)/60,.1,1)
    forest = np.clip((g-r-7)/22,0,1)*np.clip((95-lum)/45,0,1)
    rock = np.clip((z-800)/1800,0,1)*np.clip((185-lum)/60,0,1)
    result = rgb + light[...,None]*np.array([1.04,1,.91],dtype='float32')
    result[...,2] += 9*forest+13*rock
    result[...,0] -= 4*forest+3*rock
    # Give bright arid plateaus headroom without dulling snow or wetland light.
    sand = np.clip((r-b-38)/45,0,1)*np.clip((lum-112)/36,0,1)
    result -= sand[...,None]*np.array([16,19,15],dtype='float32')
    return np.rint(rgb+(result-rgb)*(1-water[...,None])).clip(7,245).astype('uint8')


def build(folder, output):
    output.mkdir()
    for name in ('strategic','regional'):
        (output/name).mkdir()
    overview = Image.new('RGB',(2048,1024),(11,48,73))
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp)/'dem'
        if world['mosaic'](folder,path) != json.loads((BASE/'sources.json').read_text()):
            raise ValueError('ETOPO source mismatch')
        dem = np.memmap(path,mode='r',dtype='int16',shape=(43200,86400))
        rgb = np.empty((10240,20480,3),'uint8')
        rgb[:] = (11,48,73)
        z = np.zeros(rgb.shape[:2],'float32')
        tiles = sorted((BASE/'mid').glob('*.webp'))
        used = set()
        for tile in tiles:
            i,j = map(int,tile.stem.split('-'))
            used.add((i,j))
            y,x = j*640,i*640
            rgb[y:y+640,x:x+640] = Image.open(tile)
            for a in (1,3):
                for b in (1,3):
                    lon,lat = world['coords'](4*(x+np.arange(640))+a,4*(y+np.arange(640)[:,None])+b)
                    z[y:y+640,x:x+640] += .25*np.maximum(0,world['bilinear'](dem,lon.clip(-180,180),lat))
        print(len(used),'source tiles',flush=True)
        for size in (64,256,640):
            shape = (size*32,size*16)
            color = Image.fromarray(rgb).resize(shape,Image.Resampling.BOX)
            height = Image.fromarray(z).resize(shape,Image.Resampling.BOX)
            step = 2 if size==256 else 1
            for i,j in sorted({(x//step,y//step) for x,y in used}):
                n = size*step
                x,y = i*n,j*n
                # Eight-pixel halo exceeds both convolution supports, including gradient.
                box = (x-8,y-8,x+n+8,y+n+8)
                data = paint(np.asarray(color.crop(box)),np.asarray(height.crop(box)),size)
                im = Image.fromarray(data[8:-8,8:-8])
                if size==64:
                    overview.paste(im,(x,y))
                else:
                    layer = 'strategic' if size==256 else 'regional'
                    im.save(output/layer/f'{i}-{j}.webp',quality=90,method=4)
            print('world width',shape[0],flush=True)
    overview.save(output/'overview.webp',quality=91,method=4)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder',type=Path)
    parser.add_argument('output',type=Path)
    build(**vars(parser.parse_args()))
