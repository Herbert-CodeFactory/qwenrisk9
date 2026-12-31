"""Build the Refined LC100 pyramid into a fresh directory, never the active map."""
import argparse
import hashlib
import json
from multiprocessing import get_context
from pathlib import Path
import runpy
import tempfile

import numpy as np
from PIL import Image
import rasterio
from rasterio.features import rasterize
from rasterio.transform import from_bounds
from rasterio.windows import Window

study = runpy.run_path(str(Path(__file__).with_name('build-biome-study.py')))
ROOT, BOUNDS, INV, noise = (study[k] for k in ('ROOT', 'BOUNDS', 'INV', 'noise'))
SIZE, PAD = 640, 8
COVER = 'b2203d6dd8b6918e27cd1413e7dfec4a9e4ce03dbf50f209d7f04c550c23cf53'
# Sum sixteen RGB samples without carry between 16-bit lanes.
TABLE = np.zeros(256, 'uint64')
for code, (r, g, b) in study['COLORS'].items():
    TABLE[code] = r + (g << 16) + (b << 32)


def bilinear(grid, lon, lat):
    rows, cols = grid.shape
    x = (lon+180)*(cols/360)-.5
    y = np.clip((90-lat)*(rows/180)-.5, 0, rows-1)
    i, j = np.floor(x).astype('int32'), np.floor(y).astype('int32')
    a, b = (x-i).astype('float32'), (y-j).astype('float32')
    i, k, l = i % cols, (i+1) % cols, np.minimum(j+1, rows-1)
    return ((1-a)*grid[j, i]+a*grid[j, k])*(1-b) + ((1-a)*grid[l, i]+a*grid[l, k])*b


def digest(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def mosaic(folder, path):
    grid = np.memmap(path, mode='w+', shape=(43200, 86400), dtype='int16')
    hashes = {}
    for lat in range(90, -90, -15):
        for lon in range(-180, 180, 15):
            name = ('N' if lat >= 0 else 'S') + f'{abs(lat):02}' + ('E' if lon >= 0 else 'W') + f'{abs(lon):03}.tif'
            source = folder/name
            with rasterio.open(source) as src:
                if src.shape != (3600, 3600) or not np.allclose(src.bounds, [lon,lat-15,lon+15,lat]):
                    raise ValueError(name)
                data = src.read(1)
                if not np.isfinite(data).all() or data.min() < -12000 or data.max() > 9000:
                    raise ValueError(name)
                i, j = (lon+180)*240, (90-lat)*240
                grid[j:j+3600, i:i+3600] = np.rint(data)
            hashes[name] = digest(source)
    grid.flush()
    return hashes


def coverage():
    features = json.loads((ROOT/'assets/provinces-8857.json').read_text())['features']
    return rasterize([f['geometry'] for f in features], out_shape=(64,128),
                     transform=from_bounds(*BOUNDS,128,64), all_touched=True, dtype='uint8')


def coords(x, y):
    w,s,e,n = BOUNDS
    yy = n-y*(n-s)/(64*SIZE)
    scale, lat = INV.transform(np.full_like(yy, 100000.), yy)
    return scale*((w+x*(e-w)/(128*SIZE))/100000), lat


def classes(src, x, y, z):
    # Four nearest-neighbour taps per axis at exact projected subpixel centres.
    offsets = (np.arange(4)+.5)/4
    lon, lat = coords((x[:,None]+offsets).reshape(-1), (y+offsets).reshape(-1,1))
    cols = np.clip((lon+180)*1008, 0, src.width-1).astype('int32')
    rows = np.clip((80-lat)*1008, 0, src.height-1).astype('int32')
    result = np.empty(cols.shape, 'uint8')
    # Polar rows shear across many source columns. Bound the read working set.
    for start in range(0,len(rows),256):
        block = slice(start,start+256)
        i,j = cols[block],rows[block]
        left,top = int(i.min()),int(j.min())
        data = src.read(1,window=Window(left,top,int(i.max())-left+1,int(j.max())-top+1))
        result[block] = data[j-top,i-left]
    result[result == 255] = 0
    taps = result.reshape(len(y),4,len(x),4).transpose(1,3,0,2).reshape(16,len(y),len(x))
    # Beyond the LC100 survey, use elevation-derived ice/rock, never repeated edge rows.
    polar = (lat[:,0] > 80) | (lat[:,0] < -60)
    if polar.any():
        outside = np.repeat(polar.reshape(-1,4).T,4,axis=0)
        taps = np.where(outside[:,:,None], np.where(z > 140,70,100).astype('uint8'),taps)
    return taps


def colour(taps, z, x, y, lat):
    # Linear parts of study.dense_mix commute with averaging. Clip once after mixing.
    total = np.zeros(z.shape,'uint64')
    counts = np.zeros((7,*z.shape),'uint8')
    for c in taps:
        total += TABLE[c]
        for dst, mask in zip(counts, ((c>=111)&(c<=126), (c==112)|(c==116)|(c==122)|(c==126),
                                     c==40, c==30, c==60, (c==80)|(c==200), c==0)):
            dst += mask
    rgb = np.stack([((total >> shift)&65535).astype('float32')/16 for shift in (0,16,32)],axis=-1)
    tree,tropical,crop,grass,bare,water,unknown = counts.astype('float32')/16
    def tint(amount, delta):
        rgb[:] += amount[...,None]*np.array(delta,'float32')
    tint(tropical*np.clip((25-abs(lat))/6,0,1), [-9,3,5])
    tint(grass*np.clip((abs(lat)-61)/7,0,1), [4,-18,19])
    tint(bare*np.clip((abs(lat)-28)/12+(z-1950)/900,0,1), [-90,-49,2])
    tint(crop*(1-.65*crop), [-54,-10,-9])
    tint(unknown*np.clip((abs(lat)-68)/8,0,1),[80,87,118])
    dy,dx = np.gradient(z)
    broad = sum(np.roll(z,k,axis) for k in (-4,4) for axis in (0,1))*.25
    by,bx = np.gradient(broad)
    relief = 32*np.tanh((dx+.7*dy)/85)+15*np.tanh((bx+.7*by)/80)+15*np.tanh((z-broad)/115)
    grain = noise(x,y)
    texture = 5*grain*(1-water)+tree*(2*grain+5*noise(x//3,y//3))
    texture += crop*(13*noise((x+y//3)//5,(y-x//3)//3)-5*grain)
    texture += bare*(-2*grain+9*np.tanh((dx+.7*dy)/8))
    tint(relief*(1-water)+texture,[1.04,1,.9])
    return rgb.clip(8,240).astype('uint8')


def init(cover, grid, output):
    global src, dem, out
    rasterio.env.set_gdal_config('GDAL_CACHEMAX', 96*1024**2)
    src = rasterio.open(cover)
    dem = np.memmap(grid,mode='r',dtype='int16',shape=(43200,86400))
    out = output


def render(pair):
    i,j = pair
    step = np.arange(-PAD,SIZE+PAD)
    x,y = i*SIZE+step,j*SIZE+step[:,None]
    lon,lat = coords(x+.5,y+.5)
    z = np.maximum(0,bilinear(dem,lon.clip(-180,180),lat))
    taps = classes(src,x,y,z)
    rgb = colour(taps,z,x,y,lat.astype('float32'))
    # Hash common raw strips before encoding to catch seams in either axis.
    edges = []
    for a in (rgb.swapaxes(0,1),rgb):
        for offset in (0,SIZE):
            edges.append(hashlib.sha256(a[offset+6:offset+2*PAD-6,6:-6].tobytes()).digest())
    tile = Image.fromarray(rgb[PAD:-PAD,PAD:-PAD])
    tile.save(out/f'fine/{i}-{j}.webp',quality=82,method=3)
    return pair,edges,tile.resize((160,160), Image.Resampling.BOX).tobytes()


def parent(out,i,j,parts):
    image = Image.new('RGB',(640,640),(11,48,73))
    for (x,y),data in parts.items():
        image.paste(Image.frombytes('RGB',(160,160),data),(x%4*160,y%4*160))
    image.save(out/f'mid/{i}-{j}.webp',quality=86,method=4)
    # Preserve the old water classification and red slope channel for buildings.
    path = ROOT/'assets/terrain'
    r,g,b = np.asarray(Image.open(path/f'atlas/{i}-{j}.webp'),dtype='int16').transpose(2,0,1)
    mask = ((b>g+10)&(b>r+28)).astype('uint8')*255
    strip = np.asarray(Image.open(path/f'close/{i}-{j}.webp'))[1296:1616,:,0]
    slopes = strip.reshape(320,2,640).transpose(1,0,2).reshape(640,640)
    Image.fromarray(np.stack([slopes,slopes,mask],axis=-1)).save(out/f'lots/{i}-{j}.webp',lossless=True,method=2)
    return image.resize((64,64),Image.Resampling.BOX)


def build(cover,folder,output,workers):
    if digest(cover) != COVER:
        raise ValueError('Unexpected LC100')
    mask = coverage()
    jobs = [(i,j) for j in range(64) for i in range(128) if mask[j,i]]
    print(len(jobs),'land tiles',flush=True)
    with tempfile.TemporaryDirectory() as tmp:
        grid = Path(tmp)/'dem'
        hashes = mosaic(folder,grid)
        output.mkdir()
        for name in ('fine','mid','lots'):
            (output/name).mkdir()
        (output/'sources.json').write_text(json.dumps(hashes,indent=2)+'\n')
        overview = Image.new('RGB',(2048,1024),(11,48,73))
        edges,parents = {},{}
        with get_context('spawn').Pool(workers,init,(cover,grid,output)) as pool:
            for k,(pair,edge,data) in enumerate(pool.imap(render,jobs),1):
                i,j = pair
                for other,axis in [((i-1,j),0),((i,j-1),2)]:
                    if other in edges and edges[other][axis+1] != edge[axis]:
                        raise ValueError(f'Seam {pair} {other}')
                edges[pair] = edge
                a,b = i//4,j//4
                parts = parents.setdefault((a,b),{})
                parts[pair] = data
                if len(parts) == mask[b*4:b*4+4,a*4:a*4+4].sum():
                    overview.paste(parent(output,a,b,parts),(a*64,b*64))
                    del parents[a,b]
                if k%100 == 0:
                    print(k,flush=True)
        if parents:
            raise ValueError('Incomplete pyramid')
        overview.save(output/'world.webp',quality=89,method=4)
        (output/'coverage.json').write_text(json.dumps([''.join(map(str,row)) for row in mask],indent=2)+'\n')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('cover','folder','output'):
        parser.add_argument(name,type=Path)
    parser.add_argument('--workers',type=int,default=8)
    build(**vars(parser.parse_args()))
