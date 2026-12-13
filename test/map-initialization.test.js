const fs = require('fs');
const vm = require('vm');
const MapViewport = require('../public/js/map-viewport');
const MapGeometry = require('../public/js/map-geometry');
const TechGroups = require('../public/js/tech-groups');
const StateVersion = require('../public/js/state-version');
const CountryIdentity = require('../public/js/country-identity');

async function loadMapPage() {
  const html = fs.readFileSync(require('path').join(__dirname, '../index.html'), 'utf8');
  const script = html.match(/<script>\s*\/\/ Game State and UI Management([\s\S]*?)<\/script>/)[1];
  const elements = {};
  const listeners = {};
  const ctx = new Proxy({}, { get: (obj, key) => obj[key] || (() => {}), set: (obj, key, value) => (obj[key] = value, true) });
  function element(id) {
    const classes = new Set();
    if (!elements[id]) elements[id] = {
      style: {}, value: '', options: [], replaceChildren() { this.options = []; },
      classList: { remove(name) { classes.delete(name); }, contains(name) { return classes.has(name); }, toggle(name, force) { const add = force === undefined ? !classes.has(name) : force; if (add) classes.add(name); else classes.delete(name); return add; } }, addEventListener(event, callback) { listeners[`${id}:${event}`] = callback; }, appendChild(child) { this.options.push(child); },
      getContext: () => ctx, setAttribute() {}, clientWidth: 800, clientHeight: 700, hidden: true
    };
    return elements[id];
  }
  const geometry = { type: 'Polygon', coordinates: [[[0, 0], [10, 0], [10, 10], [0, 0]]] };
  const responses = {
    '/api/game': { provinces: { USA: { countryId: 'USA', name: 'United States', playable: true } }, players: [] },
    '/public/data/country-identity.json': { USA: { color: '#334455', flag: 'us' } },
    '/assets/world-basemap-8857.json': { crs: 'EPSG:8857', features: [{ code: 'USA', geometry }] },
    '/assets/natural-earth-50m-countries.geojson': { features: [{ properties: { ADM0_A3: 'USA', CONTINENT: 'North America' } }] }
  };
  const fetch = jest.fn(async url => ({ ok: true, json: async () => responses[url] }));
  const context = {
    document: { getElementById: element, createElement: () => ({}), addEventListener(event, callback) { listeners[`document:${event}`] = callback; } },
    window: { devicePixelRatio: 1, addEventListener() {} },
    localStorage: { getItem() { return null; } },
    MapViewport, MapGeometry, TechGroups, StateVersion, CountryIdentity, fetch, console, setInterval(callback) { listeners.poll = callback; },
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
  expect(elements.gameContent.style.display).toBe('block');
  expect(elements.countrySelect.options.map(option => option.value)).toContain('USA');
});

test('polling discards an old game response arriving after a game switch', async () => {
  const { context, listeners } = await loadMapPage();
  const oldGame = { id: 'A', revision: 10, provinces: {}, players: [] };
  const newGame = { id: 'B', revision: 1, provinces: {}, players: [] };
  context.testOldGame = oldGame;
  vm.runInNewContext('gameState = testOldGame', context);
  let release;
  context.fetch = jest.fn().mockImplementationOnce(() => new Promise(resolve => { release = resolve; }))
    .mockResolvedValueOnce({ ok: true, json: async () => newGame });
  const older = listeners.poll();
  await listeners.poll();
  expect(vm.runInNewContext('gameState.id', context)).toBe('B');
  release({ ok: true, json: async () => oldGame });
  await older;
  expect(vm.runInNewContext('gameState.id', context)).toBe('B');
});

test('polling does not replace game state with an HTTP error', async () => {
  const { context, listeners } = await loadMapPage();
  context.testGame = { id: 'A', revision: 10, provinces: {}, players: [] };
  vm.runInNewContext('gameState = testGame', context);
  context.fetch = jest.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({ error: 'Temporary failure' }) });
  await listeners.poll();
  expect(vm.runInNewContext('gameState.id', context)).toBe('A');
  expect(vm.runInNewContext('gameState.revision', context)).toBe(10);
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

test('selecting an available country shows its tech group and enables entry', async () => {
  const { elements, listeners } = await loadMapPage();
  elements.countrySelect.value = 'USA';
  listeners['countrySelect:change']();
  expect(elements.countryTechGroup.textContent).toBe('american');
  expect(elements.joinBtn.disabled).toBe(false);
});
