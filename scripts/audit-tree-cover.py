"""Measure tree fraction saturation on matching native LC100 windows near Manaus."""
import hashlib
from pathlib import Path
import sys

import numpy as np
import rasterio
from rasterio.windows import Window
from PIL import Image, ImageDraw, ImageFont

WINDOW = Window(459*256, 322*256, 26*256, 13*256)


def read(path, expected):
    if Path(path).suffix == '.npy':
        data = np.load(path, allow_pickle=False)
    else:
        with rasterio.open(path) as src:
            data = src.read(1, window=WINDOW)
    if (data.shape != (WINDOW.height, WINDOW.width) or data.dtype != np.uint8
            or hashlib.sha256(data.tobytes()).hexdigest() != expected):
        raise ValueError(f'Unexpected LC100 Manaus window: {path}')
    return data


def summarize(classes, fraction):
    rows = {}
    for code in np.unique(classes):
        values = fraction[(classes == code) & (fraction <= 100)]
        if values.size:
            rows[int(code)] = (values.size, 100*np.mean(values == 100), np.median(values))
    return rows


def audit(discrete, trees, output):
    cls = read(discrete, '09a7fce10468548a6e4f0c7be3198d81cc18b710393fb60cf26f53fc9fe2b02c')
    cover = read(trees, 'cb8ac5ffdd33b6cf3c0797e24a53c05bead7612cc0cca89f12679cb25e11e226')
    print('class,valid_pixels,percent_at_100,median_cover')
    for code, (count, saturated, median) in summarize(cls, cover).items():
        print(f'{code},{count},{saturated:.2f},{median:g}')
    sheet = Image.new('RGB', (1600, 532), '#0e1920')
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.truetype('DejaVuSans.ttf', 20)
    draw.text((16, 10), 'Manaus region    /    Closed evergreen broadleaf forest', font=font, fill='white')
    draw.text((814, 10), 'Tree cover fraction    /    All land-cover classes', font=font, fill='white')
    left = np.where(cls == 112, 1, 0).astype('uint8')
    left[cls == 80] = 2
    palette = np.array([[181, 156, 105], [34, 86, 59], [34, 86, 128]], dtype='uint8')
    ramp = np.linspace([230, 211, 157], [34, 86, 59], 101).astype('uint8')
    right = ramp[cover.clip(0, 100)]
    right[cover > 100] = 0
    right[cls == 80] = palette[2]
    for x, pixels in [(0, palette[left]), (802, right)]:
        sheet.paste(Image.fromarray(pixels).resize((798, 399), Image.Resampling.BOX), (x, 50))
    draw.text((16, 459), 'Green: class 112      Tan: other      Blue: permanent water', font=font, fill='white')
    draw.text((814, 459), '0%', font=font, fill='white')
    sheet.paste(Image.fromarray(ramp[None]).resize((350, 16)), (864, 464))
    draw.text((1226, 459), '100%      Blue: water', font=font, fill='white')
    draw.text((16, 497), 'Modified Copernicus Global Land Service LC100, 2019   /   Buchhorn et al.   /   doi:10.5281/zenodo.3939050   /   CC BY 4.0', font=font, fill='#b9c9d4')
    with open(output, 'xb') as f:
        sheet.save(f, format='PNG')


if __name__ == '__main__':
    audit(*sys.argv[1:])
