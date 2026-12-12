const fs = require('fs');
const vm = require('vm');
const MapViewport = require('../public/js/map-viewport');
const MapGeometry = require('../public/js/map-geometry');

async function loadMapPage() {
  const html = fs.readFileSync(require('path').join(__dirname, '../index.html'), 'utf8');
  const script = html.match(/<script>\s*\/\/ Game State and UI Management([\s\S]*?)<\/script>/)[1];
  const elements = {};
  const listeners = {};
  const ctx = new Proxy({}, { get: (obj, key) => obj[key] || (() => {}), set: (obj, key, value) => (obj[key] = value, true) });
  function element(id) {
    const classes = new Set();
    if (!elements[id]) elements[id] = {
      style: {}, classList: { remove(name) { classes.delete(name); }, contains(name) { return classes.has(name); }, toggle(name, force) { const add = force === undefined ? !classes.has(name) : force; if (add) classes.add(name); else classes.delete(name); return add; } }, addEventListener(event, callback) { listeners[`${id}:${event}`] = callback; }, appendChild() {},
      getContext: () => ctx, setAttribute() {}, clientWidth: 800, clientHeight: 700, hidden: true
    };
    return elements[id];
  }
  const geometry = { type: 'Polygon', coordinates: [[[0, 0], [10, 0], [10, 10], [0, 0]]] };
  const responses = {
    '/api/game': { provinces: { USA: { name: 'United States', playable: true } }, players: [] },
    '/assets/world-basemap-8857.json': { crs: 'EPSG:8857', features: [{ code: 'USA', geometry }] }
  };
  const fetch = jest.fn(async url => ({ ok: true, json: async () => responses[url] }));
  const context = {
    document: { getElementById: element, createElement: () => element('created'), addEventListener(event, callback) { listeners[`document:${event}`] = callback; } },
    window: { devicePixelRatio: 1, addEventListener() {} },
    MapViewport, MapGeometry, fetch, console, setInterval() {},
    Path2D: class { moveTo() {} lineTo() {} closePath() {} }
  };
  vm.runInNewContext(script, context);
  await new Promise(resolve => setImmediate(resolve));
  return { context, elements, listeners, fetch };
}

test('loads the one-country-per-territory map at startup', async () => {
  const { context, elements, fetch } = await loadMapPage();
  expect(vm.runInNewContext('MAP_WIDTH / MAP_HEIGHT', context)).toBeCloseTo(16 / 9);
  expect(fetch).toHaveBeenCalledWith('/assets/world-basemap-8857.json');
  expect(fetch).not.toHaveBeenCalledWith('/assets/provisional-provinces.json');
  expect(elements.previewMapBtn).toBeUndefined();
});

test('expanded map keeps game controls available and closes with Escape', async () => {
  const { elements, listeners } = await loadMapPage();
  expect(typeof listeners['expandMapBtn:click']).toBe('function');
  listeners['expandMapBtn:click']();
  expect(elements.gameLayout.classList.contains('expanded-map')).toBe(true);
  expect(elements.expandMapBtn.textContent).toBe('Exit expanded map');
  listeners['document:keydown']({ key: 'Escape' });
  expect(elements.gameLayout.classList.contains('expanded-map')).toBe(false);
  expect(elements.expandMapBtn.textContent).toBe('Expand map');
});
