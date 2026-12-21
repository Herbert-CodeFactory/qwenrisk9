"""Capture comparable spectator views of the dev2 atlas trials on a disposable port."""
import base64
import io
import json
from pathlib import Path
import sys

from PIL import Image
from pyproj import Transformer

CASES = [('Scandinavia', 15, 58.8, 31), ('Sweden', 15, 57.6, 58),
         ('Alps', 9.4, 46.6, 49), ('Sahara', 8, 23, 34),
         ('Amazon', -60.5, -3, 38), ('Manaus', -60.25, -3.35, 76)]
HEIGHT = {'41-33.webp', '42-33.webp'}


def verify(expected, state, variant, seen, centre=None):
    if expected != state:
        raise ValueError('Different game, camera or display settings')
    if variant == 'original' and seen:
        raise ValueError('Study tiles in baseline')
    if variant == 'height' and not HEIGHT <= seen:
        raise ValueError('Missing canopy tiles')
    if variant != 'original' and not seen:
        raise ValueError('No study tiles loaded')
    if variant != 'original' and centre and centre not in seen:
        raise ValueError(f'Missing centre tile: {centre}')


def capture(port, chrome, dense, height, output):
    from playwright.sync_api import sync_playwright
    if int(port) == 3000:
        raise ValueError('Use a disposable game')
    url = f'http://127.0.0.1:{int(port)}/'
    transform = Transformer.from_crs(4326, 8857, always_xy=True)
    metadata = Path(__file__).resolve().parents[1] / 'assets/terrain/metadata.json'
    west, south, east, north = json.loads(metadata.read_text())['bounds']
    frames, states, errors = {}, {}, []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=chrome)
        for variant in ('original', 'study', 'dense', 'height'):
            page = browser.new_page(viewport={'width': 1440, 'height': 810}, device_scale_factor=1)
            page.add_init_script('''
              window.drawnStudy = new Set();
              const draw = CanvasRenderingContext2D.prototype.drawImage;
              CanvasRenderingContext2D.prototype.drawImage = function(image, ...args) {
                const result = draw.call(this, image, ...args);
                if (image.src?.includes('/assets/terrain/biome-study/')) {
                  window.drawnStudy.add(image.src.split('/').pop());
                }
                return result;
              };
            ''')
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.on('response', lambda r: errors.append(r.url) if r.status >= 400 else None)

            def route(request):
                name = request.request.url.split('/')[-1]

                if variant in ('original', 'study'):
                    request.continue_()
                else:
                    folder = height if variant == 'height' and name in HEIGHT else dense
                    request.fulfill(path=Path(folder)/name, content_type='image/webp')

            page.route('**/assets/terrain/biome-study/*.webp', route)
            page.goto(url + ('?atlas=legacy' if variant == 'original' else '?atlas=study'))
            page.click('#spectateBtn')
            page.evaluate('''() => {
              if (gameState.players.length) throw Error('Expected empty spectator fixture');
              setCommandCountry('SWE'); inspectedProvinceId=selectedProvinceId='SWE';
              mapDisplay.borders=mapDisplay.names=true; drawMap();
            }''')
            for name, lon, lat, zoom in CASES:
                if variant == 'height' and name != 'Manaus':
                    continue
                x, y = transform.transform(lon, lat)
                centre = f'{int(128*(x-west)/(east-west))}-{int(64*(north-y)/(north-south))}.webp'
                page.evaluate('''([coords,zoom])=>{
                  const v=MapGeometry.projectedToScreen(previewFit,...coords);
                  viewport.scale=zoom; viewport.x=480-v.x*zoom; viewport.y=225-v.y*zoom;
                  drawMap();
                }''', [[x, y], zoom])
                page.wait_for_load_state('networkidle', timeout=15000)
                page.wait_for_timeout(450)
                for mode in ('terrain', 'diplomatic'):
                    # Measure this frame's draws, not cached requests from a prior region.
                    page.evaluate('m=>{drawnStudy.clear();terrainCache=null;mapDisplay.mode=m;drawMap()}', mode)
                    page.wait_for_timeout(180)
                    state = page.evaluate('''[gameState.id,gameState.revision,viewport.x,viewport.y,
                      viewport.scale,mapDisplay.mode,mapDisplay.names,mapDisplay.borders,inspectedProvinceId]''')
                    key = (name, mode)
                    seen = set(page.evaluate('[...drawnStudy]'))
                    verify(states.setdefault(key, state), state, variant, seen, centre)
                    shot = page.screenshot(clip={'x':388, 'y':135, 'width':958, 'height':488})
                    buf = io.BytesIO()
                    Image.open(io.BytesIO(shot)).save(buf, 'WEBP', lossless=True, method=3)
                    frames.setdefault(name, {}).setdefault(mode, {})[variant] = base64.b64encode(buf.getvalue()).decode()
                print(variant, name, zoom, len(seen), flush=True)
            page.close()
        browser.close()
    if errors or len({tuple(s[:2]) for s in states.values()}) != 1:
        raise RuntimeError(errors or 'Game changed during review')
    template = Path(__file__).with_name('review-atlas.html').read_text()
    with open(output, 'x') as f:
        f.write(template.replace('/*FRAMES*/', json.dumps(frames)).replace('/*CASES*/', json.dumps(CASES)))


if __name__ == '__main__':
    capture(*sys.argv[1:])
