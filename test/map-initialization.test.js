const fs = require('fs');
const vm = require('vm');
const MapViewport = require('../public/js/map-viewport');
const MapGeometry = require('../public/js/map-geometry');
const TechGroups = require('../public/js/tech-groups');
const StateVersion = require('../public/js/state-version');
const CountryIdentity = require('../public/js/country-identity');

async function loadMapPage(terrain = { crs: 'EPSG:8857', bounds: [0, 0, 10, 10] }, manifest = null) {
  const html = fs.readFileSync(require('path').join(__dirname, '../index.html'), 'utf8');
  const script = html.match(/<script>\s*\/\/ Game State and UI Management([\s\S]*?)<\/script>/)[1];
  const elements = {};
  const listeners = {};
  const drawTrace = [];
  const terrainDraw = jest.fn(() => drawTrace.push('relief'));
  const tiles = [{ image: {}, bounds: [0, 0, 5, 5], opaque: true }];
  const tileVisible = jest.fn(() => tiles);
  const createTileLayer = jest.fn(() => ({ visible: tileVisible }));
  const images = [];
  const ctx = new Proxy({ fill: () => drawTrace.push('fill'), stroke: () => drawTrace.push('stroke') },
    { get: (obj, key) => obj[key] || (() => {}), set: (obj, key, value) => (obj[key] = value, true) });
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

    '/assets/world-basemap-8857.json': { crs: 'EPSG:8857', features: [{ code: 'USA', geometry }] },
    '/assets/natural-earth-50m-countries.geojson': { features: [{ properties: { ADM0_A3: 'USA', CONTINENT: 'North America' } }] },
    '/public/data/country-identity.json': { USA: { color: '#123456', flag: 'us' } },
    '/assets/terrain/metadata.json': terrain,
    '/assets/terrain/tiles/manifest.json': manifest
  };
  const fetch = jest.fn(async url => ({ ok: url !== '/assets/terrain/tiles/manifest.json' || manifest !== null, json: async () => responses[url] }));
  const context = {
    document: { getElementById: element, createElement: () => ({}), addEventListener(event, callback) { listeners[`document:${event}`] = callback; } },
    window: { devicePixelRatio: 1, addEventListener() {} },
    localStorage: { getItem() { return null; } },
    MapViewport, MapGeometry, TechGroups, StateVersion, CountryIdentity, TerrainRelief: { draw: terrainDraw },
    TerrainTiles: { create: createTileLayer }, fetch, console, setInterval(callback) { listeners.poll = callback; },
    Path2D: class { moveTo() {} lineTo() {} closePath() {} addPath() {} },
    Image: class { constructor() { images.push(this); } }
  };
  vm.runInNewContext(script, context);
  await new Promise(resolve => setImmediate(resolve));
  return { context, elements, listeners, fetch, images, terrainDraw, drawTrace, tileVisible, createTileLayer, tiles };
}

test('visible detail tiles are used on zoom and switched off with relief', async () => {
  const { context, listeners, images, terrainDraw, tileVisible, createTileLayer, tiles } = await loadMapPage(undefined, { version: 1 });
  expect(createTileLayer).toHaveBeenCalledTimes(1);
  images[1].onload();
  vm.runInNewContext("viewport.scale = 4; selectedProvinceId = 'USA'; drawMap()", context);
  expect(tileVisible).toHaveBeenCalled();
  expect(terrainDraw.mock.calls.at(-1)[6]).toEqual(tiles);
  listeners['terrainToggle:click']();
  expect(terrainDraw.mock.calls.at(-1)[6]).toEqual([]);
  expect(vm.runInNewContext('selectedProvinceId', context)).toBe('USA');
});

test('relief loads from matching map bounds and remains adjustable without changing selection', async () => {
  const { context, listeners, images, terrainDraw, drawTrace } = await loadMapPage();
  expect(images).toHaveLength(2);
  images[1].onload();
  vm.runInNewContext("selectedProvinceId = 'USA'", context);
  listeners['terrainToggle:click']();
  expect(terrainDraw.mock.calls.at(-1)[5]).toBe(0);
  listeners['terrainIntensity:input']({ target: { value: '25' } });
  listeners['terrainToggle:click']();
  expect(terrainDraw.mock.calls.at(-1)[5]).toBe(0.25);
  expect(vm.runInNewContext('selectedProvinceId', context)).toBe('USA');
  drawTrace.length = 0;
  vm.runInNewContext('drawMap()', context);
  expect(drawTrace).toEqual(['fill', 'relief', 'stroke']);
});

test('a mismatched relief asset leaves the existing map available', async () => {
  const { elements, images } = await loadMapPage({ crs: 'EPSG:8857', bounds: [0, 0, 11, 10] });
  expect(images).toHaveLength(0);
  expect(elements.gameContent.style.display).toBe('block');
  expect(elements.countrySelect.options.map(option => option.value)).toContain('USA');
});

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
