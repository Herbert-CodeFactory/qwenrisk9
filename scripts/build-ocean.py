"""Reduce existing Equal Earth atlas sea colours, not a depth measurement."""
from pathlib import Path
import sys
import json
import numpy as np
from pyproj import Transformer
from PIL import Image, ImageFilter


def ocean(atlas):
    # Replace land with the shelf colour before downsampling so no terrestrial
    # colours bleed through the more precise vector shore at close zoom.
    result = Image.new('L', (2048, 1024))
    for y in range(16):
        for x in range(32):
            with Image.open(atlas / f'{x}-{y}.webp') as tile:
                r, g, b = np.asarray(tile.convert('RGB'), dtype=np.int16).transpose(2, 0, 1)
            shelf = np.where((b > g + 10) & (b > r + 28), (g-24)*7, 245)
            gray = Image.fromarray(shelf.clip(0, 255).astype('uint8'))
            result.paste(gray.resize((64, 64), Image.Resampling.BOX), (64*x, 64*y))
    # Fade the atlas's replicated edge pixels beyond the antimeridian.
    west, south, east, north = json.loads((atlas.parent / 'metadata.json').read_text())['bounds']
    yy = np.linspace(north, south, result.height)
    lon, _ = Transformer.from_crs(8857, 4326, always_xy=True).transform(np.full_like(yy, 100000), yy)
    longitude = np.outer(lon, np.linspace(west, east, result.width)/100000)
    fade = np.clip((180-np.abs(longitude))/3, 0, 1)
    soft = Image.fromarray((np.asarray(result)*fade).astype('uint8')).filter(ImageFilter.GaussianBlur(1.6))
    return Image.merge('RGB', [soft.point(lambda n: base + span*n/255)
                                for base, span in [(9, 12), (31, 39), (51, 35)]])


if __name__ == '__main__':
    with Path(sys.argv[1]).open('xb') as output:
        ocean(Path(__file__).resolve().parents[1] / 'assets/terrain/atlas').save(output, 'WEBP', quality=91)
