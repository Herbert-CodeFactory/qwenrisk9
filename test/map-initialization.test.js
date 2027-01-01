const fs = require('fs');
const vm = require('vm');
const MapViewport = require('../public/js/map-viewport');
const MapGeometry = require('../public/js/map-geometry');
const MapDepth = require('../public/js/map-depth');
const TerrainRelief = require('../public/js/terrain-relief');
const TerrainTiles = require('../public/js/terrain-tiles');
const TechGroups = require('../public/js/tech-groups');
const InfantryModel = require('../public/js/infantry-model');
const UnitMarkers = require('../public/js/unit-markers');
const UnitRouting = require('../public/js/unit-routing');
const SeaPassages = require('../public/js/sea-passages');
const MapDisplay = require('../public/js/map-display');
const MovementETA = require('../public/js/movement-eta');
const StateVersion = require('../public/js/state-version');
const CountryIdentity = require('../public/js/country-identity');
const SessionRecovery = require('../public/js/session-recovery');
const ResearchUI = require('../public/js/research-ui');
const UnitCapabilities = require('../public/js/unit-capabilities');
const RecruitClient = require('../public/js/recruit-client');

async function loadMapPage() {
  const html = fs.readFileSync(require('path').join(__dirname, '../index.html'), 'utf8');
  const script = html.match(/<script>\s*\/\/ Game State and UI Management([\s\S]*?)<\/script>/)[1];
  const elements = {};
  const listeners = {};
  const ctx = new Proxy({}, { get: (obj, key) => obj[key] || (() => {}), set: (obj, key, value) => (obj[key] = value, true) });
  function element(id) {
    const classes = new Set();
    if (!elements[id]) elements[id] = {
      style: { setProperty(key, value) { this[key] = value; } }, value: '', options: [], replaceChildren() { this.options = []; },
      parentElement: { classList: { toggle() {} } }, removeAttribute() {},
      classList: { add(name) { classes.add(name); }, remove(name) { classes.delete(name); }, contains(name) { return classes.has(name); }, toggle(name, force) { const add = force === undefined ? !classes.has(name) : force; if (add) classes.add(name); else classes.delete(name); return add; } }, addEventListener(event, callback) { listeners[`${id}:${event}`] = callback; }, appendChild(child) { this.options.push(child); },
      getContext: () => ctx, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 450 }), setAttribute() {}, setPointerCapture() {}, clientLeft: 0, clientTop: 0, clientWidth: 800, clientHeight: 450, hidden: true
    };
    return elements[id];
  }
  const geometry = { type: 'Polygon', coordinates: [[[0, 0], [10, 0], [10, 10], [0, 0]]] };
  const responses = {
    '/api/game': { id: 'game-one', provinces: { USA: { countryId: 'USA', name: 'United States', playable: true } }, players: [] },
    '/public/data/country-identity.json': { USA: { color: '#334455', flag: 'us' } },
    '/assets/world-basemap-8857.json': { crs: 'EPSG:8857', features: [{ code: 'USA', geometry }] },
    '/assets/natural-earth-50m-countries.geojson': { features: [{ properties: { ADM0_A3: 'USA', CONTINENT: 'North America' } }] }
  };
  const fetch = jest.fn(async url => ({ ok: true, json: async () => responses[url] }));
  const context = {
    document: { getElementById: element, createElement: () => ({}), addEventListener(event, callback) { listeners[`document:${event}`] = callback; } },
    window: { devicePixelRatio: 1, isSecureContext: true, addEventListener() {}, fetch },
    localStorage: { getItem() { return null; } },
    sessionStorage: { getItem(key) { return key === 'fossrisk.session' ? 'test-session' : null; } },
    MapViewport, MapGeometry, MapDepth, TerrainRelief, TerrainTiles, TechGroups, InfantryModel, UnitMarkers, UnitRouting, UnitCapabilities, RecruitClient, SeaPassages, MapDisplay, MovementETA, StateVersion, CountryIdentity, SessionRecovery, ResearchUI, fetch, console, setInterval(callback) { listeners.poll = callback; }, requestAnimationFrame: jest.fn(),
    Path2D: class { moveTo() {} lineTo() {} closePath() {} addPath() {} }
  };
  vm.runInNewContext(script, context);
  await new Promise(resolve => setImmediate(resolve));
  return { context, elements, listeners, fetch };
}

test('resource bar displays live dollars and game day without inventing future balances', async () => {
  const { context, elements } = await loadMapPage();
  vm.runInNewContext("gameState.players = [{ ownerId: 'player', country: 'USA', cash: 17, stockpile: { components: 700 } }]; gameState.provinces.USA.ownerId = 'player'; gameState.economy = { day: 4 }; setCommandCountry('USA'); updateUI()", context);
  expect(elements.treasury.textContent).toBe('17');
  expect(elements.gameDay.textContent).toBe('Day 4');
  expect(elements.income.textContent).toBe('+1 Money / day');
  expect(elements.manpowerBudget.textContent).toBe('—');
  expect(elements.suppliesBudget.textContent).toBe('—');
  expect(elements.componentsBudget.textContent).toBe('700');
  expect(elements.energyBudget.textContent).toBe('—');
});

test('unit roster and recruitment identify Motorized Infantry and its capture capability', async () => {
  const { context, elements } = await loadMapPage();
  vm.runInNewContext(`
    gameState.players = [{ ownerId: 'player', country: 'USA', cash: 1 }];
    gameState.provinces.USA.ownerId = 'player';
    gameState.units = [{ id: 'unit-1', ownerId: 'player', provinceId: 'USA', typeId: 'infantry', hp: 30, status: 'idle' }];
    setCommandCountry('USA'); selectedProvinceId = 'USA'; selectedUnitId = 'unit-1'; updateUnitControls();
  `, context);
  expect(elements.unitSelect.options[0].textContent).toBe('Motorized Infantry 1 · idle');
  expect(elements.unitSelection.textContent).toContain('Your Motorized Infantry · HP 30');
  expect(elements.recruitBtn.textContent).toBe('Queue Motorized Infantry · 500 Money · 100 Components · 150 Supplies · 100 Manpower · 1 day');
  expect(elements.unitCapabilityNote.textContent).toBe('Motorized Infantry captures unguarded territory after arrival.');
});

test('recruitment stays disabled until every authoritative resource cost is affordable', async () => {
  const { context, elements } = await loadMapPage();
  vm.runInNewContext(`
    gameState.players = [{ ownerId: 'player', country: 'USA', cash: 500,
      stockpile: { components: 100, supplies: 149, manpower: 100 } }];
    gameState.provinces.USA.ownerId = 'player';
    setCommandCountry('USA'); selectedProvinceId = 'USA'; updateUnitControls();
  `, context);
  expect(elements.recruitBtn.disabled).toBe(true);
  vm.runInNewContext("gameState.players[0].stockpile.supplies = 150; updateUnitControls()", context);
  expect(elements.recruitBtn.disabled).toBe(false);
});

test('poll announces a newly captured territory owned by the active player', async () => {
  const { context, elements, listeners, fetch } = await loadMapPage();
  elements.unitMessage = vm.runInNewContext("document.getElementById('unitMessage')", context);
  elements.unitMessage.textContent = '';
  const previous = {
    id: 'game-one', revision: 1,
    economy: { day: 1, lastDayAt: 1000, dayLengthMs: 4320000 },
    players: [{ ownerId: 'player-1', country: 'USA', cash: 1 }],
    provinces: {
      USA: { countryId: 'USA', ownerId: 'player-1', name: 'United States' },
      AUT: { countryId: 'AUT', ownerId: null, name: 'Austria', city: 'Vienna' }
    },
    units: [{ id: 'unit-1', ownerId: 'player-1', provinceId: 'USA', typeId: 'infantry', hp: 30, status: 'moving' }],
    cities: {}, recruitQueue: []
  };
  const next = structuredClone(previous);
  next.revision = 2;
  next.provinces.AUT.ownerId = 'player-1';
  next.units[0].provinceId = 'AUT';
  next.units[0].status = 'idle';
  vm.runInNewContext(`
    gameState = ${JSON.stringify(previous)};
    commandCountryId = 'USA';
    updateUI = () => {};
    drawMap = () => {};
    updateConstruction = () => {};
    updateTraining = () => {};
    recoverPendingJoin = async () => {};
  `, context);
  fetch.mockImplementationOnce(async () => ({
    ok: true, status: 200,
    headers: { get: () => '2000' },
    json: async () => next
  }));

  await listeners.poll();

  expect(elements.unitMessage.textContent).toBe('Captured Vienna.');
});

test('capture completed before the post-order refresh is still announced', async () => {
  const { context, elements, fetch } = await loadMapPage();
  elements.unitMessage = vm.runInNewContext("document.getElementById('unitMessage')", context);
  const previous = {
    id: 'game-one', revision: 1,
    economy: { day: 1, lastDayAt: 1000, dayLengthMs: 4320000 },
    players: [{ ownerId: 'player-1', country: 'USA', cash: 1 }],
    provinces: {
      USA: { countryId: 'USA', ownerId: 'player-1', name: 'United States' },
      AUT: { countryId: 'AUT', ownerId: null, name: 'Austria', city: 'Vienna' }
    },
    units: [{ id: 'unit-1', ownerId: 'player-1', provinceId: 'USA', typeId: 'infantry', hp: 30, status: 'idle' }],
    cities: {}, recruitQueue: []
  };
  const captured = structuredClone(previous);
  captured.revision = 2;
  captured.provinces.AUT.ownerId = 'player-1';
  captured.units[0].provinceId = 'AUT';
  vm.runInNewContext(`
    gameState = ${JSON.stringify(previous)};
    commandCountryId = 'USA';
    selectedUnitId = 'unit-1';
    updateUI = () => {};
    drawMap = () => {};
  `, context);
  fetch.mockImplementation(async route => route === '/api/units/move'
    ? { ok: true, status: 200, json: async () => ({ unit: { id: 'unit-1' } }) }
    : { ok: true, status: 200, json: async () => captured });

  await vm.runInNewContext("sendUnitOrder('/api/units/move', { unitId: 'unit-1', destinationId: 'AUT' })", context);

  expect(elements.unitMessage.textContent).toBe('Captured Vienna.');
});

test('attack feedback reports damage and the target unit health after the order', async () => {
  const { context, elements, fetch } = await loadMapPage();
  elements.unitMessage = vm.runInNewContext("document.getElementById('unitMessage')", context);
  const state = {
    id: 'game-one', revision: 1,
    economy: { day: 1, lastDayAt: 1000, dayLengthMs: 4320000 },
    players: [{ ownerId: 'player-1', country: 'USA', cash: 1 }],
    provinces: { USA: { countryId: 'USA', ownerId: 'player-1', name: 'United States' } },
    units: [], cities: {}, recruitQueue: []
  };
  vm.runInNewContext(`
    gameState = ${JSON.stringify(state)};
    commandCountryId = 'USA';
    updateUI = () => {};
    drawMap = () => {};
  `, context);
  fetch.mockImplementation(async route => route === '/api/units/attack'
    ? { ok: true, status: 200, json: async () => ({ damage: 0.6, target: { hp: 4.4, status: 'idle' } }) }
    : { ok: true, status: 200, json: async () => state });

  await vm.runInNewContext("sendUnitOrder('/api/units/attack', { unitId: 'attacker', targetId: 'defender' })", context);

  expect(elements.unitMessage.textContent).toBe('Attack: 1 accepted · 0.6 HP damage · target 4.4 HP remaining.');
});

test('clock shows server time at development speed without waiting for a revision', async () => {
  const { context, elements } = await loadMapPage();
  vm.runInNewContext('gameState.economy = { day: 8, dayLengthMs: 4320000, lastDayAt: 1000 }; updateGameClock(2161000)', context);
  expect(elements.gameDay.textContent).toBe('Day 8');
  expect(elements.gameClock.textContent).toBe('12:00:00 · 20×');
  vm.runInNewContext('updateGameClock(2162000)', context);
  expect(elements.gameClock.textContent).toBe('12:00:20 · 20×');
  vm.runInNewContext('updateGameClock(4321000)', context);
  expect(elements.gameDay.textContent).toBe('Day 9');
  expect(elements.gameClock.textContent).toBe('00:00:00 · 20×');
});

test('choosing a country focuses the map on that country', async () => {
  const { context } = await loadMapPage();
  vm.runInNewContext("setCommandCountry('USA')", context);
  expect(vm.runInNewContext('viewport.scale', context)).toBe(7.5);
  expect(vm.runInNewContext("viewport.x + unitAnchor('USA').x * viewport.scale", context)).toBeCloseTo(480);
  expect(vm.runInNewContext("viewport.y + unitAnchor('USA').y * viewport.scale", context)).toBeCloseTo(225);
});

test('display controls change color mode independently from names and borders', async () => {
  const { context, elements, listeners } = await loadMapPage();
  expect(vm.runInNewContext('mapDisplay.mode', context)).toBe('diplomatic');
  elements.mapColorMode.value = 'country';
  listeners['mapColorMode:change']();
  elements.mapNames.checked = false;
  listeners['mapNames:change']();
  expect(vm.runInNewContext('mapDisplay.mode', context)).toBe('country');
  expect(vm.runInNewContext('mapDisplay.names', context)).toBe(false);
  expect(vm.runInNewContext('mapDisplay.borders', context)).toBe(true);
  expect(vm.runInNewContext('mapDisplay.routes', context)).toBe(false);
  elements.mapRoutes.checked = true;
  listeners['mapRoutes:change']();
  expect(vm.runInNewContext('mapDisplay.routes', context)).toBe(true);
  elements.mapBorders.checked = false;
  listeners['mapBorders:change']();
  elements.mapColorMode.value = 'diplomatic';
  listeners['mapColorMode:change']();
  expect(vm.runInNewContext('mapDisplay.mode', context)).toBe('diplomatic');
  expect(vm.runInNewContext('mapDisplay.borders', context)).toBe(false);
});

test('closing territory inspection preserves unit selection and stays closed during refresh', async () => {
  const { context, elements, listeners } = await loadMapPage();
  vm.runInNewContext("gameState.provinces.USA.terrain = 'plains'; gameState.units = [{ id: 'u', ownerId: 'player', provinceId: 'USA', typeId: 'infantry', hp: 10, status: 'idle' }]; drawMap()", context);
  const marker = vm.runInNewContext('currentUnitMarkers()[0]', context);
  listeners['gameCanvas:click']({ clientX: marker.x, clientY: marker.y - 5 });
  expect(elements.territoryPanel.hidden).toBe(false);
  expect(elements.territoryTitle.textContent).toBe('United States');
  expect(elements.territoryTerrain.textContent).toBe('plains');
  listeners['closeTerritory:click']();
  expect(elements.territoryPanel.hidden).toBe(true);
  expect(vm.runInNewContext('selectedUnitId', context)).toBe('u');
  vm.runInNewContext('updateUI()', context);
  expect(elements.territoryPanel.hidden).toBe(true);
  listeners['gameCanvas:click']({ clientX: marker.x, clientY: marker.y - 5 });
  expect(elements.territoryPanel.hidden).toBe(false);
});

test('territory inspector presents live facts and hides unavailable optional facts', async () => {
  const { context, elements } = await loadMapPage();
  vm.runInNewContext(`gameState.players = [{ ownerId: 'player', name: 'Commander' }]; Object.assign(gameState.provinces.USA, { ownerId: 'player', terrain: 'plains', troops: 3 }); inspectedProvinceId = 'USA'; updateProvinceInfo()`, context);
  expect(elements.territoryOwner.textContent).toBe('Commander');
  expect(elements.territoryTerrain.textContent).toBe('plains');
  expect(elements.territoryTroops.textContent).toBe('3');
  expect(elements.territoryTroopsRow.hidden).toBe(false);
  vm.runInNewContext(`delete gameState.provinces.USA.troops; gameState.provinces.USA.ownerId = ''; updateProvinceInfo()`, context);
  expect(elements.territoryOwner.textContent).toBe('Unclaimed');
  expect(elements.territoryTroopsRow.hidden).toBe(true);
});

test('country names use the reference-style uppercase map labels', async () => {
  const { context, elements } = await loadMapPage();
  const canvas = elements.gameCanvas.getContext();
  canvas.fillText = jest.fn();
  vm.runInNewContext('drawMap()', context);
  expect(canvas.fillText.mock.calls.some(call => call[0] === 'UNITED STATES')).toBe(true);
});

test('natural terrain is rendered beneath diplomatic color and supports a missing image', async () => {
  const { context } = await loadMapPage();
  const base = jest.spyOn(TerrainRelief, 'drawBase');
  const tint = jest.spyOn(MapDisplay, 'overlayColor');
  vm.runInNewContext(`terrainBaseImage = {}; terrainMetadata = { bounds: [0, 0, 10, 10] }; drawMap()`, context);
  expect(base).toHaveBeenCalled();
  expect(tint).toHaveBeenCalled();
  expect(base.mock.invocationCallOrder[0]).toBeLessThan(tint.mock.invocationCallOrder[0]);
  base.mockRestore(); tint.mockRestore();
  expect(() => vm.runInNewContext('terrainBaseImage = null; drawMap()', context)).not.toThrow();
});

test('restrained relief needs no extra controls and keeps selection', async () => {
  const html = fs.readFileSync(require('path').join(__dirname, '../index.html'), 'utf8');
  expect(html).not.toMatch(/id="terrainToggle"|id="terrainIntensity"/);
  const { context } = await loadMapPage();
  const draw = jest.spyOn(TerrainRelief, 'draw');
  vm.runInNewContext("terrainImage = {}; terrainMetadata = { bounds: [0, 0, 10, 10] }; selectedProvinceId = 'USA'; drawMap()", context);
  expect(draw.mock.calls.at(-1)[5]).toBe(0.32);
  expect(vm.runInNewContext('selectedProvinceId', context)).toBe('USA');
  draw.mockRestore();
});

test('passes visible detail tiles to relief while retaining selection', async () => {
  const { context } = await loadMapPage();
  const draw = jest.spyOn(TerrainRelief, 'draw');
  vm.runInNewContext("terrainImage = {}; terrainMetadata = { bounds: [0, 0, 10, 10] }; selectedProvinceId = 'USA'; viewport.scale = 2; terrainTileLayer = { visible: () => [{ image: {}, bounds: [0, 0, 5, 5], opaque: true }] }; drawMap()", context);
  expect(Array.from(draw.mock.calls.at(-1)[6][0].bounds)).toEqual([0, 0, 5, 5]);
  expect(vm.runInNewContext('selectedProvinceId', context)).toBe('USA');
  draw.mockRestore();
});

test('city clicks, links and inspector switches never select both city and province', async () => {
  const { context, elements, listeners } = await loadMapPage();
  const run = script => vm.runInNewContext(script, context);
  context.window.cityPopulation = require('../public/js/city-population');
  context.window.innerWidth = 800;
  context.document.createElement = tag => tag === 'button' ? { setAttribute() {}, addEventListener(_, fn) { this.click = fn; } } : {};
  run(`Object.assign(document.getElementById('districtLinks'), {dataset:{},children:[]});
    Object.assign(gameState.provinces.USA, {provinceId:'USA',cityId:'city:USA',city:'Port',neighbors:[],terrain:'hills'});
    gameState.cities = {'city:USA':{id:'city:USA',provinceId:'USA',name:'Port',population:4,manpower:4,output:40}};
    gameState.buildings = { b:{cityId:'city:USA',type:'example',level:2} };
    gameState.units = []; viewport.scale = 10; viewport.x = viewport.y = 0;
    unitAnchors.USA = {x:40,y:20}; mapDisplay.names=false;`);
  const selection = () => run('[selectedCityId,selectedProvinceId,inspectedProvinceId]');
  listeners['gameCanvas:click']({clientX:400,clientY:200});
  expect(elements.territoryTitle.textContent).toBe('Port');
  expect(elements.cityYield.textContent).toContain('+40 Money');
  expect(elements.buildMenu.hidden).toBe(true);
  expect(elements.cityBuildings.textContent).toContain('example · Lv. 2');
  expect(elements.constructionOptions.hidden).toBe(true);
  run(`commandCountryId='USA'; gameState.players=[{country:'USA',ownerId:'me',cash:1}];
    gameState.cities['city:USA'].ownerId='me';
    gameState.buildingCatalog={alpha:{name:'Alpha',levels:[{cost:{cash:2},days:1}]}}; updateProvinceInfo()`);
  expect(elements.constructionOptions.hidden).toBe(true);
  listeners['buildMenu:click']();
  expect(elements.constructionOptions.options[0].disabled).toBe(true);
  run('gameState.players[0].cash=2; updateProvinceInfo()');
  expect(elements.constructionOptions.options[0].disabled).toBe(false);
  expect(elements.constructionOptions.options[0].textContent).toContain('Build Alpha');
  expect(elements.territoryTerrainRow.hidden).toBe(true);
  expect(selection()).toEqual(['city:USA',null,null]);
  run('updateUI()');
  expect(run('recruitmentProvinceId()')).toBe('USA');
  listeners['citySwitch:click']();
  expect(selection()).toEqual([null,'USA','USA']);
  expect(elements.cityStats.hidden).toBe(true);
  expect(elements.cityManagement.hidden).toBe(true);
  expect(elements.territoryTerrainRow.hidden).toBe(false);
  listeners['citySwitch:click']();
  expect(selection()).toEqual(['city:USA',null,null]);
  listeners['closeTerritory:click']();
  expect(selection()).toEqual([null,null,null]);
  run("cityLabelBoxes.push({id:'USA',left:50,right:100,top:50,bottom:80})");
  listeners['gameCanvas:click']({clientX:70,clientY:60});
  expect(selection()).toEqual(['city:USA',null,null]);
  elements.districtLinks.options[0].click();
  expect(selection()).toEqual(['city:USA',null,null]);
});

test('a rounded click just offshore still selects a coastal city, but not distant water', async () => {
  const { context } = await loadMapPage();
  const hits = vm.runInNewContext(`
    gameState.provinces.USA.city = 'Test port';
    viewport.scale = 18; viewport.x = viewport.y = 0;
    unitAnchors.USA = { x: 2, y: 2 };
    [territoryAtScreen({x:35,y:35}), territoryAtScreen({x:16,y:16})]
  `, context);
  expect(hits).toEqual(['USA', null]);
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

test('does not claim a country when session storage cannot be written', async () => {
  const { context, elements, listeners, fetch } = await loadMapPage();
  elements.countrySelect.value = 'USA';
  context.document.getElementById('startScreen').hidden = false;
  context.sessionStorage.getItem = jest.fn(() => null);
  context.sessionStorage.setItem = jest.fn(() => { throw new Error('storage blocked'); });
  context.sessionStorage.removeItem = jest.fn();
  fetch.mockClear();
  await listeners['joinBtn:click']();
  expect(fetch).not.toHaveBeenCalled();
  expect(elements.startScreen.hidden).toBe(false);
  expect(elements.joinError.textContent).toMatch(/session storage/i);
});

test('storage preflight preserves existing data and still submits a valid join', async () => {
  const { context, elements, listeners, fetch } = await loadMapPage();
  elements.countrySelect.value = 'USA';
  const values = new Map([['fossrisk.session', 'existing-session'], ['fossrisk.session.probe', 'existing-data']]);
  context.sessionStorage.getItem = jest.fn(key => values.has(key) ? values.get(key) : null);
  context.sessionStorage.setItem = jest.fn((key, value) => values.set(key, value));
  context.sessionStorage.removeItem = jest.fn(key => values.delete(key));
  fetch.mockClear();
  fetch.mockResolvedValueOnce({ ok: false, json: async () => ({ error: 'Country is already taken' }) });
  await listeners['joinBtn:click']();
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0][0]).toBe('/api/join');
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ name: 'Commander', country: 'USA', gameId: 'game-one' });
  expect(Array.from(values.entries())).toEqual([['fossrisk.session', 'existing-session'], ['fossrisk.session.probe', 'existing-data']]);
  expect(elements.joinError.textContent).toBe('Country is already taken');
});

test('a session write failure after joining explains that the session was not retained', async () => {
  const { context, elements, listeners, fetch } = await loadMapPage();
  elements.countrySelect.value = 'USA';
  const values = new Map();
  context.sessionStorage.getItem = jest.fn(key => values.has(key) ? values.get(key) : null);
  context.sessionStorage.setItem = jest.fn((key, value) => {
    if (key === 'fossrisk.pendingJoin') throw new Error('storage became unavailable');
    values.set(key, value);
  });
  context.sessionStorage.removeItem = jest.fn(key => values.delete(key));
  fetch.mockClear();
  fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ gameId: 'game-one', player: { gameId: 'game-one', country: 'USA', ownerId: 'owner' }, sessionId: 'disposable-session' }) });
  await listeners['joinBtn:click']();
  expect(fetch.mock.calls.map(call => call[0])).toEqual(['/api/join']);
  expect(elements.joinError.textContent).toBe('Country may have been claimed, but this session was not retained. Select another available country.');
});

test('a silently discarded session after joining is not presented as recoverable', async () => {
  const { context, elements, listeners, fetch } = await loadMapPage();
  elements.countrySelect.value = 'USA';
  const values = new Map();
  context.sessionStorage.getItem = jest.fn(key => values.has(key) ? values.get(key) : null);
  context.sessionStorage.setItem = jest.fn((key, value) => { if (key !== 'fossrisk.pendingJoin') values.set(key, value); });
  context.sessionStorage.removeItem = jest.fn(key => values.delete(key));
  fetch.mockClear();
  fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ gameId: 'game-one', player: { gameId: 'game-one', country: 'USA', ownerId: 'owner' }, sessionId: 'disposable-session' }) });
  await listeners['joinBtn:click']();
  expect(fetch.mock.calls.map(call => call[0])).toEqual(['/api/join']);
  expect(elements.joinError.textContent).toBe('Country may have been claimed, but this session was not retained. Select another available country.');
});

test('a join bound to a different server game does not replace the current session', async () => {
  const { context, elements, listeners, fetch } = await loadMapPage();
  vm.runInNewContext("gameState.id = 'game-one'", context);
  elements.countrySelect.value = 'USA';
  const values = new Map([['fossrisk.session', 'existing-session']]);
  context.sessionStorage.getItem = jest.fn(key => values.has(key) ? values.get(key) : null);
  context.sessionStorage.setItem = jest.fn((key, value) => values.set(key, value));
  context.sessionStorage.removeItem = jest.fn(key => values.delete(key));
  context.localStorage.setItem = jest.fn();
  fetch.mockClear();
  fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ gameId: 'game-two', sessionId: 'wrong-game-session' }) });
  await listeners['joinBtn:click']();
  expect(JSON.parse(fetch.mock.calls[0][1].body).gameId).toBe('game-one');
  expect(values.get('fossrisk.session')).toBe('existing-session');
  expect(context.localStorage.setItem).not.toHaveBeenCalled();
  expect(fetch.mock.calls.map(call => call[0])).toEqual(['/api/join']);
  expect(elements.joinError.textContent).toBe('Join response did not match this game.');
});

test('a join response from a previous game does not overwrite the current session', async () => {
  const { context, elements, listeners, fetch } = await loadMapPage();
  vm.runInNewContext("gameState.id = 'game-one'", context);
  elements.countrySelect.value = 'USA';
  const values = new Map([['fossrisk.session', 'existing-session']]);
  context.sessionStorage.getItem = jest.fn(key => values.has(key) ? values.get(key) : null);
  context.sessionStorage.setItem = jest.fn((key, value) => values.set(key, value));
  context.sessionStorage.removeItem = jest.fn(key => values.delete(key));
  context.localStorage.setItem = jest.fn();
  let release;
  fetch.mockClear();
  fetch.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
  const pending = listeners['joinBtn:click']();
  expect(typeof release).toBe('function');
  vm.runInNewContext("gameState.id = 'game-two'", context);
  release({ ok: true, json: async () => ({ gameId: 'game-one', player: { gameId: 'game-one', country: 'USA', ownerId: 'new-owner' }, sessionId: 'old-game-session' }) });
  await pending;
  expect(values.get('fossrisk.session')).toBe('existing-session');
  expect(context.localStorage.setItem).not.toHaveBeenCalled();
  expect(fetch.mock.calls.map(call => call[0])).toEqual(['/api/join']);
  expect(SessionRecovery.readPendingJoin(context.sessionStorage).gameId).toBe('game-one');
  expect(elements.joinError.textContent).toMatch(/pending join.*matching game/i);
});

test('a committed join survives failed verification without replacing the active session', async () => {
  const { context, elements, listeners, fetch } = await loadMapPage();
  vm.runInNewContext("gameState.id = 'game-one'", context);
  elements.countrySelect.value = 'USA';
  const values = new Map([['fossrisk.session', 'existing-test-session']]);
  context.sessionStorage.getItem = jest.fn(key => values.has(key) ? values.get(key) : null);
  context.sessionStorage.setItem = jest.fn((key, value) => values.set(key, value));
  context.sessionStorage.removeItem = jest.fn(key => values.delete(key));
  context.localStorage.setItem = jest.fn();
  context.window.isSecureContext = true;
  context.window.fetch = context.fetch;
  fetch.mockClear();
  fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ gameId: 'game-one', player: { gameId: 'game-one', country: 'USA', ownerId: 'new-owner' }, sessionId: 'new-test-session' }) });
  fetch.mockRejectedValueOnce(new Error('offline'));
  await listeners['joinBtn:click']();
  expect(values.get('fossrisk.session')).toBe('existing-test-session');
  expect(SessionRecovery.readPendingJoin(context.sessionStorage)).toEqual({ gameId: 'game-one', country: 'USA', ownerId: 'new-owner', token: 'new-test-session' });
  expect(context.localStorage.setItem).not.toHaveBeenCalled();
  const game = { id: 'game-one', revision: 3, provinces: { USA: { countryId: 'USA', name: 'United States', playable: true } }, players: [{ country: 'USA', ownerId: 'new-owner' }], units: [] };
  fetch.mockResolvedValueOnce({ ok: true, json: async () => game });
  fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ gameId: 'game-one', country: 'USA', ownerId: 'new-owner' }) });
  fetch.mockResolvedValueOnce({ ok: true, json: async () => game });
  await listeners.poll();
  await new Promise(resolve => setImmediate(resolve));
  expect(values.get('fossrisk.session')).toBe('new-test-session');
  expect(SessionRecovery.readPendingJoin(context.sessionStorage)).toBeNull();
  expect(vm.runInNewContext('commandCountryId', context)).toBe('USA');
  expect(elements.startScreen.hidden).toBe(true);
});

test('a game switch while refreshing after join does not enter the wrong game', async () => {
  const { context, elements, listeners, fetch } = await loadMapPage();
  vm.runInNewContext("gameState.id = 'game-one'", context);
  elements.countrySelect.value = 'USA';
  context.document.getElementById('startScreen').hidden = false;
  const values = new Map();
  context.sessionStorage.getItem = jest.fn(key => values.has(key) ? values.get(key) : null);
  context.sessionStorage.setItem = jest.fn((key, value) => values.set(key, value));
  context.sessionStorage.removeItem = jest.fn(key => values.delete(key));
  context.localStorage.setItem = jest.fn();
  let release;
  fetch.mockClear();
  fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ gameId: 'game-one', player: { gameId: 'game-one', country: 'USA', ownerId: 'new-owner' }, sessionId: 'old-game-session' }) });
  fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ gameId: 'game-one', country: 'USA', ownerId: 'new-owner' }) });
  fetch.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
  const pending = listeners['joinBtn:click']();
  await new Promise(resolve => setImmediate(resolve));
  expect(typeof release).toBe('function');
  vm.runInNewContext("gameState.id = 'game-two'", context);
  release({ ok: true, json: async () => ({ id: 'game-one', provinces: {}, players: [] }) });
  await pending;
  expect(elements.startScreen.hidden).toBe(false);
  expect(vm.runInNewContext('commandCountryId', context)).toBeNull();
  expect(SessionRecovery.readPendingJoin(context.sessionStorage).gameId).toBe('game-one');
  expect(elements.joinError.textContent).toMatch(/pending join.*matching game/i);
});

test('recovery remains reachable from the map without changing the current session', async () => {
  const { context, elements, listeners, fetch } = await loadMapPage();
  const start = context.document.getElementById('startScreen');
  start.hidden = true;
  context.sessionStorage.getItem = jest.fn(() => 'existing-session');
  context.sessionStorage.setItem = jest.fn();
  fetch.mockClear();
  expect(typeof listeners['openRecoveryBtn:click']).toBe('function');
  listeners['openRecoveryBtn:click']();
  expect(start.hidden).toBe(false);
  expect(elements.recoveryDetails.open).toBe(true);
  expect(context.sessionStorage.setItem).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

test('recovery control stays open when storage silently discards a verified session', async () => {
  const { context, elements, listeners, fetch } = await loadMapPage();
  const game = { id: 'existing-game', provinces: { USA: { countryId: 'USA', name: 'United States', playable: true } }, players: [{ country: 'USA', ownerId: 'owner' }], units: [] };
  vm.runInNewContext("gameState.id = 'existing-game'", context);
  context.window.isSecureContext = true;
  context.window.fetch = context.fetch;
  context.SessionRecovery = require('../public/js/session-recovery');
  context.sessionStorage.getItem = jest.fn(() => 'previous-session');
  context.sessionStorage.setItem = jest.fn();
  context.localStorage.setItem = jest.fn();
  fetch.mockReset();
  fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ gameId: 'existing-game', country: 'USA', ownerId: 'owner' }) });
  fetch.mockResolvedValueOnce({ ok: true, json: async () => game });
  context.document.getElementById('recoverySession').value = 'disposable-test-token';
  context.document.getElementById('startScreen').hidden = false;
  await listeners['restoreSessionBtn:click']();
  expect(elements.startScreen.hidden).toBe(false);
  expect(elements.restoreSessionMessage.textContent).toMatch(/unable to store recovered session/i);
  expect(context.sessionStorage.getItem('fossrisk.session')).toBe('previous-session');
  expect(context.localStorage.setItem).not.toHaveBeenCalled();
});

test('the recovery control verifies the session before selecting its country', async () => {
  const { context, elements, listeners } = await loadMapPage();
  expect(typeof listeners['restoreSessionBtn:click']).toBe('function');
  const game = { id: 'existing-game', provinces: { USA: { countryId: 'USA', name: 'United States', playable: true } }, players: [{ country: 'USA', ownerId: 'owner' }], units: [] };
  vm.runInNewContext("gameState.id = 'existing-game'", context);
  context.window.isSecureContext = true;
  context.window.fetch = context.fetch;
  context.sessionStorage.setItem = jest.fn();
  context.localStorage.setItem = jest.fn();
  context.SessionRecovery = { restoreSession: jest.fn().mockResolvedValue({ identity: { gameId: 'existing-game', country: 'USA', ownerId: 'owner' }, game }) };
  context.document.getElementById('recoverySession').value = 'disposable-test-token';
  context.document.getElementById('startScreen').hidden = false;
  context.document.getElementById('commandFlag').parentElement = { classList: { toggle() {} } };
  context.document.getElementById('commandFlagImage').removeAttribute = () => {};
  await listeners['restoreSessionBtn:click']();
  expect(context.SessionRecovery.restoreSession).toHaveBeenCalledTimes(1);
  expect(elements.recoverySession.value).toBe('');
  expect(elements.startScreen.hidden).toBe(true);
  expect(elements.restoreSessionMessage.textContent).toBe('');
  expect(vm.runInNewContext('commandCountryId', context)).toBe('USA');
});

test('a rejected session restore clears its input and does not enter the game', async () => {
  const { context, elements, listeners } = await loadMapPage();
  context.window.fetch = context.fetch;
  context.window.isSecureContext = true;
  context.SessionRecovery = { restoreSession: jest.fn().mockRejectedValue(new Error('Unable to restore session')) };
  context.document.getElementById('recoverySession').value = 'invalid-disposable-token';
  context.document.getElementById('startScreen').hidden = false;
  await listeners['restoreSessionBtn:click']();
  expect(elements.recoverySession.value).toBe('');
  expect(elements.restoreSessionMessage.textContent).toBe('Unable to restore session');
  expect(elements.restoreSessionBtn.disabled).toBe(false);
  expect(elements.startScreen.hidden).toBe(false);
});

test('polling discards an old game response arriving after a game switch', async () => {
  const { context, listeners } = await loadMapPage();
  const oldGame = { id: 'A', revision: 10, provinces: {}, players: [], units: [] };
  const newGame = { id: 'B', revision: 1, provinces: {}, players: [], units: [] };
  context.testOldGame = oldGame;
  vm.runInNewContext('gameState = testOldGame', context);
  let release;
  context.fetch = jest.fn()
    .mockImplementationOnce(() => new Promise(resolve => { release = resolve; }))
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
  context.testGame = { id: 'A', revision: 10, provinces: {}, players: [], units: [] };
  vm.runInNewContext('gameState = testGame', context);
  context.fetch = jest.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({ error: 'Temporary failure' }) });
  await listeners.poll();
  expect(vm.runInNewContext('gameState.id', context)).toBe('A');
  expect(vm.runInNewContext('gameState.revision', context)).toBe(10);
});

test('starts in a camera scaled for the larger view and zooms back to full-world scale', async () => {
  const { context, listeners } = await loadMapPage();
  expect(vm.runInNewContext('viewport.scale', context)).toBeCloseTo(2.2);
  expect(vm.runInNewContext('MapViewport.screenToWorld(viewport, 400, 225).x', context)).toBeCloseTo(400);
  expect(vm.runInNewContext('MapViewport.screenToWorld(viewport, 400, 225).y', context)).toBeCloseTo(225);
  listeners['zoomOutBtn:click']();
  expect(vm.runInNewContext('viewport.scale', context)).toBeCloseTo(2.2 / 1.5);
  listeners['zoomOutBtn:click']();
  expect(vm.runInNewContext('viewport.scale', context)).toBe(1);
  listeners['zoomOutBtn:click']();
  expect(vm.runInNewContext('viewport.scale', context)).toBe(1);
  vm.runInNewContext('MapViewport.panBy(viewport, 180, -70)', context);
  listeners['resetMapBtn:click']();
  expect(vm.runInNewContext('viewport.scale', context)).toBeCloseTo(2.2);
  expect(vm.runInNewContext('MapViewport.screenToWorld(viewport, 400, 225).x', context)).toBeCloseTo(400);
  expect(vm.runInNewContext('MapViewport.screenToWorld(viewport, 400, 225).y', context)).toBeCloseTo(225);
});

test('map canvas covers wide and tall viewports with a centered 16:9 crop', () => {
  const css = fs.readFileSync(require('path').join(__dirname, '../public/css/command-ui.css'), 'utf8');
  const rule = css.match(/#gameCanvas\s*\{([^}]+)\}/)?.[1] || '';
  expect(rule).toMatch(/width:\s*max\(100vw,\s*calc\(100dvh\s*\*\s*16\s*\/\s*9\)\)/);
  expect(rule).toMatch(/height:\s*max\(100dvh,\s*calc\(100vw\s*\*\s*9\s*\/\s*16\)\)/);
  expect(rule).toMatch(/transform:\s*translate\(-50%,\s*-50%\)/);
  expect(rule).toMatch(/max-width:\s*none/);
  expect(rule).toMatch(/max-height:\s*none/);
});

test('polygon hit testing tracks the camera and resized canvas', async () => {
  const { context } = await loadMapPage();
  const hits = vm.runInNewContext(`(() => {
    const projected = MapGeometry.projectedToScreen(previewFit, 7, 1);
    const hitProjectedPoint = () => territoryAtScreen({
      x: viewport.x + projected.x * viewport.scale,
      y: viewport.y + projected.y * viewport.scale
    });
    const initial = hitProjectedPoint();
    MapViewport.panBy(viewport, 61, -33);
    const panned = hitProjectedPoint();
    MapViewport.zoomAt(viewport, 400, 225, 1.7);
    const zoomed = hitProjectedPoint();
    return { projected, initial, panned, zoomed };
  })()`, context);
  expect(hits.initial).toBe('USA');
  expect(hits.panned).toBe('USA');
  expect(hits.zoomed).toBe('USA');

  const resizedHit = vm.runInNewContext(`(() => {
    const rect = { left: 18, top: 24, width: 780, height: 438 };
    const screen = {
      x: viewport.x + ${hits.projected.x} * viewport.scale,
      y: viewport.y + ${hits.projected.y} * viewport.scale
    };
    window.innerWidth = rect.width;
    window.innerHeight = rect.height;
    canvas.clientWidth = rect.width;
    canvas.clientHeight = rect.height;
    canvas.getBoundingClientRect = () => rect;
    resizeMapCanvas();
    const client = {
      clientX: rect.left + screen.x * rect.width / MAP_WIDTH,
      clientY: rect.top + screen.y * rect.height / MAP_HEIGHT
    };
    return territoryAtScreen(canvasPoint(client));
  })()`, context);
  expect(resizedHit).toBe('USA');
});

test('the map is the default viewport and no expansion control is offered', async () => {
  const html = fs.readFileSync(require('path').join(__dirname, '../index.html'), 'utf8');
  const css = fs.readFileSync(require('path').join(__dirname, '../public/css/command-ui.css'), 'utf8');
  const { listeners } = await loadMapPage();
  expect(html).not.toContain('id="expandMapBtn"');
  expect(css).toMatch(/\.game-layout\s*\{[^}]*position:\s*fixed[^}]*inset:\s*0/s);
  expect(listeners['expandMapBtn:click']).toBeUndefined();
  expect(typeof listeners['document:keydown']).toBe('function');
});

test('selecting an available country shows its tech group and enables entry', async () => {
  const { elements, listeners } = await loadMapPage();
  elements.countrySelect.value = 'USA';
  listeners['countrySelect:change']();
  expect(elements.countryTechGroup.textContent).toBe('american');
  expect(elements.joinBtn.disabled).toBe(false);
});

test('clicking a unit stack selects and cycles individual units', async () => {
  const { context, elements, listeners } = await loadMapPage();
  vm.runInNewContext(`
    commandCountryId = 'USA';
    gameState.players = [{ country: 'USA', ownerId: 'player', cash: 1 }];
    gameState.units = [
      { id: 'unit-a', ownerId: 'player', provinceId: 'USA', typeId: 'infantry', hp: 10, status: 'idle' },
      { id: 'unit-b', ownerId: 'player', provinceId: 'USA', typeId: 'infantry', hp: 10, status: 'idle' }
    ];
    gameState.provinces.USA.neighbors = [];
    drawMap();
  `, context);
  const marker = vm.runInNewContext('currentUnitMarkers()[0]', context);
  listeners['gameCanvas:click']({ clientX: marker.x, clientY: marker.y - 5 });
  expect(vm.runInNewContext('selectedUnitId', context)).toBe('unit-a');
  expect(elements.unitSelection.textContent).toContain('1/2');
  listeners['gameCanvas:click']({ clientX: marker.x, clientY: marker.y - 5 });
  expect(vm.runInNewContext('selectedUnitId', context)).toBe('unit-b');
  expect(elements.unitSelection.textContent).toContain('2/2');
  const add = { clientX: marker.x, clientY: marker.y - 5, ctrlKey: true };
  listeners['gameCanvas:click'](add);
  expect(vm.runInNewContext('[...selectedUnitIds].sort()', context)).toEqual(['unit-a','unit-b']);
  listeners['gameCanvas:click'](add);
  expect(vm.runInNewContext('selectedUnitIds.size', context)).toBe(1);
});

test('unit selection uses resized canvas coordinates at the default zoom', async () => {
  const { context, elements, listeners } = await loadMapPage();
  elements.gameCanvas.getBoundingClientRect = () => ({ left: 52, top: 0, width: 676, height: 380 });
  elements.gameCanvas.clientWidth = 676;
  elements.gameCanvas.clientHeight = 380;
  vm.runInNewContext(`
    commandCountryId = 'USA';
    gameState.players = [{ country: 'USA', ownerId: 'player', cash: 1 }];
    gameState.units = [{ id: 'unit-a', ownerId: 'player', provinceId: 'USA', typeId: 'infantry', hp: 10, status: 'idle' }];
    resizeMapCanvas();
    drawMap();
  `, context);
  expect(vm.runInNewContext('viewport.scale', context)).toBeCloseTo(2.2);
  const marker = vm.runInNewContext('currentUnitMarkers()[0]', context);
  listeners['gameCanvas:click']({ clientX: 52 + marker.x * 676 / 800, clientY: (marker.y - 5) * 380 / 450 });
  expect(vm.runInNewContext('selectedUnitId', context)).toBe('unit-a');
});

test('right-clicking a neighboring country moves only the selected unit', async () => {
  const { context, listeners, fetch } = await loadMapPage();
  listeners['zoomOutBtn:click']();
  listeners['zoomOutBtn:click']();
  vm.runInNewContext(`
    commandCountryId = 'USA';
    gameState.players = [{ country: 'USA', ownerId: 'player', cash: 1 }];
    gameState.units = [
      { id: 'unit-a', ownerId: 'player', provinceId: 'USA', typeId: 'infantry', hp: 10, status: 'idle' },
      { id: 'unit-b', ownerId: 'player', provinceId: 'USA', typeId: 'infantry', hp: 10, status: 'idle' }
    ];
    gameState.provinces.USA.neighbors = ['CAN'];
    gameState.provinces.CAN = { countryId: 'CAN', name: 'Canada', neighbors: ['USA'], troops: 0 };
    previewGeometry.CAN = { geometry: { type: 'Polygon', coordinates: [[[10, 0], [20, 0], [20, 10], [10, 0]]] } };
    previewPaths.CAN = new Path2D();
    drawMap();
  `, context);
  const source = vm.runInNewContext("currentUnitMarkers().find(m => m.ownerId === 'player')", context);
  listeners['gameCanvas:click']({ clientX: source.x, clientY: source.y - 5 });
  listeners['gameCanvas:click']({ clientX: source.x, clientY: source.y - 5 });
  const target = vm.runInNewContext("routePreviewEndpoint(['CAN'], null)", context);
  listeners['gameCanvas:pointerdown']({ button: 2, pointerId: 1, clientX: target.x, clientY: target.y, preventDefault() {} });
  listeners['gameCanvas:pointerup']({ button: 2, clientX: target.x, clientY: target.y });
  const action = fetch.mock.calls.find(([url]) => url === '/api/units/move');
  expect(JSON.parse(action[1].body)).toEqual({ unitId: 'unit-b', destinationId: 'CAN' });
});

test('right-click release on an enemy marker sends an authenticated attack, not a move', async () => {
  const { context, elements, listeners, fetch } = await loadMapPage();
  vm.runInNewContext(`
    commandCountryId = 'USA';
    gameState.players = [{ country: 'USA', ownerId: 'player', cash: 1 }];
    gameState.units = [
      { id: 'attacker', ownerId: 'player', provinceId: 'USA', typeId: 'infantry', hp: 10, status: 'idle' },
      { id: 'defender', ownerId: 'enemy', provinceId: 'USA', typeId: 'infantry', hp: 10, status: 'idle' }
    ];
    selectedUnitId = 'attacker'; selectedUnitIds = new Set(['attacker']);
    drawMap();
  `, context);
  const enemy = vm.runInNewContext("currentUnitMarkers().find(marker => marker.ownerId === 'enemy')", context);
  listeners['gameCanvas:pointerdown']({ button: 2, pointerId: 1, clientX: enemy.x, clientY: enemy.y, preventDefault() {} });
  listeners['gameCanvas:pointerup']({ button: 2, pointerId: 1, clientX: enemy.x, clientY: enemy.y });
  await new Promise(resolve => setImmediate(resolve));
  const attack = fetch.mock.calls.find(([url]) => url === '/api/units/attack');
  expect(attack).toBeDefined();
  expect(attack[1].headers.Authorization).toBe('Bearer test-session');
  expect(JSON.parse(attack[1].body)).toEqual({ unitId: 'attacker', targetId: 'defender' });
  expect(fetch.mock.calls.some(([url]) => url === '/api/units/move')).toBe(false);
  expect(elements.unitMessage.textContent).toMatch(/^Attack: 1 accepted/);
});

test('Shift-right-click previews and appends from the last stop, not the current leg', async () => {
  const { context, listeners, fetch } = await loadMapPage();
  vm.runInNewContext(`
    commandCountryId = 'USA'; gameState.players = [{ country:'USA', ownerId:'player' }];
    gameState.provinces.CAN = { ownerId:'player', neighbors:['USA'] };
    gameState.provinces.MEX = { ownerId:'player', neighbors:['CAN'] };
    gameState.units = [{ id:'u', ownerId:'player', provinceId:'USA', hp:10, typeId:'infantry', status:'moving',
      movement:{ from:'USA', to:'CAN', remaining:['MEX'], startedAt:Date.now(), arrivesAt:Date.now()+10000 } }];
    selectedUnitIds = new Set(['u']); territoryAtScreen = () => 'CAN';
  `, context);
  const e = { button:2, pointerId:1, clientX:15, clientY:20, shiftKey:true, preventDefault() {} };
  listeners['gameCanvas:pointerdown'](e);
  expect(vm.runInNewContext('previewRouteFor(gameState.units[0], drag.last, drag.append)',context)).toEqual(['CAN','MEX','CAN']);
  listeners['gameCanvas:pointerup'](e);
  const action = fetch.mock.calls.find(([url]) => url === '/api/units/move');
  expect(JSON.parse(action[1].body)).toEqual({ unitId:'u', destinationId:'CAN', append:true });
});

test('right-drag previews without ordering until release', async () => {
  const { context, listeners, fetch } = await loadMapPage();
  listeners['zoomOutBtn:click']();
  listeners['zoomOutBtn:click']();
  vm.runInNewContext(`
    commandCountryId = 'USA';
    gameState.players = [{ country: 'USA', ownerId: 'player', cash: 1 }];
    gameState.units = [{ id: 'unit-a', ownerId: 'player', provinceId: 'USA', typeId: 'infantry', hp: 10, status: 'idle' }];
    gameState.provinces.USA.neighbors = ['CAN'];
    gameState.provinces.CAN = { countryId: 'CAN', name: 'Canada', neighbors: ['USA'], troops: 0 };
    previewGeometry.CAN = { geometry: { type: 'Polygon', coordinates: [[[10, 0], [20, 0], [20, 10], [10, 0]]] } };
    previewPaths.CAN = new Path2D();
  `, context);
  const source = vm.runInNewContext('currentUnitMarkers()[0]', context);
  listeners['gameCanvas:click']({ clientX: source.x, clientY: source.y - 5 });
  const target = vm.runInNewContext("routePreviewEndpoint(['CAN'], null)", context);
  listeners['gameCanvas:pointerdown']({ button: 2, pointerId: 1, clientX: source.x, clientY: source.y, preventDefault() {} });
  listeners['gameCanvas:contextmenu']({ clientX: source.x, clientY: source.y, preventDefault() {} });
  listeners['gameCanvas:pointermove']({ clientX: target.x, clientY: target.y });
  expect(vm.runInNewContext('drag && drag.mode', context)).toBe('order');
  expect(fetch.mock.calls.some(([url]) => url === '/api/units/move')).toBe(false);
  listeners['gameCanvas:pointerup']({ button: 2, clientX: target.x, clientY: target.y });
  const action = fetch.mock.calls.find(([url]) => url === '/api/units/move');
  expect(JSON.parse(action[1].body)).toEqual({ unitId: 'unit-a', destinationId: 'CAN' });
});

test('drag preview computes intermediate territories for a distant destination', async () => {
  const { context } = await loadMapPage();
  const route = vm.runInNewContext(`(() => {
    commandCountryId = 'USA';
    gameState.players = [{ country: 'USA', ownerId: 'player', cash: 1 }];
    gameState.units = [{ id: 'unit-a', ownerId: 'player', provinceId: 'USA', typeId: 'infantry', hp: 10, status: 'idle' }];
    gameState.provinces.USA.neighbors = ['CAN'];
    gameState.provinces.CAN = { name: 'Canada', neighbors: ['USA', 'MEX'], troops: 0 };
    gameState.provinces.MEX = { name: 'Mexico', neighbors: ['CAN'], troops: 0 };
    previewGeometry.CAN = { geometry: { type: 'Polygon', coordinates: [[[10, 0], [20, 0], [20, 10], [10, 0]]] } };
    previewGeometry.MEX = { geometry: { type: 'Polygon', coordinates: [[[30, 0], [40, 0], [40, 10], [30, 0]]] } };
    previewPaths.CAN = new Path2D(); previewPaths.MEX = new Path2D();
    selectedUnitId = 'unit-a'; selectedUnitIds = new Set(['unit-a']);
    return previewRouteFor(gameState.units[0], routePreviewEndpoint(['MEX'], null));
  })()`, context);
  expect(Array.from(route)).toEqual(['CAN', 'MEX']);
});

test('moving-unit preview follows its current leg before the revised route', async () => {
  const { context } = await loadMapPage();
  const route = vm.runInNewContext(`(() => {
    commandCountryId = 'USA';
    gameState.players = [{ country: 'USA', ownerId: 'player', cash: 1 }];
    gameState.units = [{ id: 'moving', ownerId: 'player', provinceId: 'USA', typeId: 'infantry', hp: 10, status: 'moving', movement: { to: 'CAN', startedAt: 0, arrivesAt: Date.now() + 100000 } }];
    gameState.provinces.USA.neighbors = ['CAN'];
    gameState.provinces.CAN = { name: 'Canada', neighbors: ['USA', 'MEX'], troops: 0 };
    gameState.provinces.MEX = { name: 'Mexico', neighbors: ['CAN'], troops: 0 };
    previewGeometry.CAN = { geometry: { type: 'Polygon', coordinates: [[[10, 0], [20, 0], [20, 10], [10, 0]]] } };
    previewGeometry.MEX = { geometry: { type: 'Polygon', coordinates: [[[30, 0], [40, 0], [40, 10], [30, 0]]] } };
    previewPaths.CAN = new Path2D(); previewPaths.MEX = new Path2D();
    return previewRouteFor(gameState.units[0], routePreviewEndpoint(['MEX'], null));
  })()`, context);
  expect(Array.from(route)).toEqual(['CAN', 'MEX']);
});

test('a valid route preview snaps its endpoint to the final territory anchor', async () => {
  const { context } = await loadMapPage();
  const result = vm.runInNewContext(`(() => {
    gameState.provinces.CAN = { name: 'Canada', neighbors: ['USA'], troops: 0 };
    previewGeometry.CAN = { geometry: { type: 'Polygon', coordinates: [[[10, 0], [20, 0], [20, 10], [10, 0]]] } };
    previewPaths.CAN = new Path2D();
    viewport.scale = 2; viewport.x = 40; viewport.y = -10;
    const anchor = unitAnchor('CAN');
    const snapped = routePreviewEndpoint(['CAN'], { x: 3, y: 7 });
    const fallback = routePreviewEndpoint(null, { x: 3, y: 7 });
    return { anchor, snapped, fallback };
  })()`, context);
  expect(result.snapped.x).toBeCloseTo(40 + 2 * result.anchor.x);
  expect(result.snapped.y).toBeCloseTo(-10 + 2 * result.anchor.y);
  expect(result.fallback.x).toBe(3);
  expect(result.fallback.y).toBe(7);
});

test('enemy units can be selected for inspection without issuing an order', async () => {
  const { context, elements, listeners, fetch } = await loadMapPage();
  vm.runInNewContext(`
    commandCountryId = 'USA';
    gameState.players = [{ country: 'USA', ownerId: 'player', cash: 1 }];
    gameState.units = [{ id: 'enemy', ownerId: 'other', provinceId: 'USA', typeId: 'infantry', hp: 7, status: 'idle' }];
    gameState.provinces.USA.neighbors = [];
    drawMap();
  `, context);
  const marker = vm.runInNewContext('currentUnitMarkers()[0]', context);
  listeners['gameCanvas:click']({ clientX: marker.x, clientY: marker.y - 5 });
  expect(vm.runInNewContext('selectedUnitId', context)).toBe('enemy');
  expect(elements.unitSelection.textContent).toContain('Other player’s Motorized Infantry · HP 7');
  expect(fetch.mock.calls.some(([url]) => url === '/api/units/move')).toBe(false);
});

test('selected moving unit displays waypoint and final ETA and clears it when idle', async () => {
  const { context, elements } = await loadMapPage();
  vm.runInNewContext(`
    commandCountryId = 'USA'; gameState.players = [{ country: 'USA', ownerId: 'player', cash: 1 }];
    gameState.provinces.CAN = { name: 'Canada', neighbors: [], troops: 0 };
    gameState.provinces.MEX = { name: 'Mexico', neighbors: [], troops: 0 };
    gameState.units = [{ id: 'moving', ownerId: 'player', provinceId: 'USA', hp: 10, status: 'moving', movement: { to: 'CAN', arrivesAt: Date.now() + 100000, durationMs: 100000, remaining: ['MEX'], remainingDurationsMs: [200000] } }];
    selectedUnitId = 'moving'; selectedProvinceId = 'USA'; updateUnitControls();
  `, context);
  expect(elements.unitEta.textContent).toContain('Next: Canada');
  expect(elements.unitEta.textContent).toContain('Final: Mexico');
  vm.runInNewContext("gameState.units[0].status = 'idle'; updateUnitControls()", context);
  expect(elements.unitEta.textContent).toBe('');
});

test('recruitment reports a discarded retry marker as not sent', async () => {
  const { context, elements, fetch } = await loadMapPage();
  vm.runInNewContext("gameState.id = 'game'; commandCountryId = 'USA'; gameState.players = [{ country: 'USA', ownerId: 'player', cash: 1 }]; gameState.units = []; gameState.provinces.USA.ownerId = 'player'; selectedProvinceId = 'USA'", context);
  const state = vm.runInNewContext('gameState', context);
  context.RecruitClient = require('../public/js/recruit-client');
  context.window.fetch = context.fetch;
  context.crypto = { getRandomValues: value => value };
  context.sessionStorage.getItem = key => key === 'fossrisk.session' ? 'test-token' : null;
  context.sessionStorage.setItem = () => {};
  fetch.mockReset();
  fetch.mockResolvedValue({ ok: true, json: async () => state });
  await vm.runInNewContext("sendUnitOrders('/api/units/recruit', [{ provinceId: 'USA' }])", context);
  expect(fetch.mock.calls.some(([url]) => url === '/api/units/recruit')).toBe(false);
  expect(elements.unitMessage.textContent).toMatch(/1 not sent/i);
  expect(elements.unitMessage.textContent).not.toMatch(/unconfirmed/i);
});

test('a recruitment transport failure remains unconfirmed and retains its retry marker', async () => {
  const { context, elements, fetch } = await loadMapPage();
  vm.runInNewContext("gameState.id = 'game'; commandCountryId = 'USA'; gameState.players = [{ country: 'USA', ownerId: 'player', cash: 1 }]; gameState.units = []; gameState.provinces.USA.ownerId = 'player'; selectedProvinceId = 'USA'", context);
  const state = vm.runInNewContext('gameState', context);
  context.RecruitClient = require('../public/js/recruit-client');
  context.window.fetch = context.fetch;
  context.crypto = { getRandomValues: value => value };
  const values = new Map([['fossrisk.session', 'test-token']]);
  context.sessionStorage.getItem = key => values.has(key) ? values.get(key) : null;
  context.sessionStorage.setItem = (key, value) => values.set(key, value);
  fetch.mockReset();
  fetch.mockImplementation(async url => {
    if (url === '/api/units/recruit') throw new Error('connection lost');
    return { ok: true, json: async () => state };
  });
  await vm.runInNewContext("sendUnitOrders('/api/units/recruit', [{ provinceId: 'USA' }])", context);
  expect(elements.unitMessage.textContent).toMatch(/1 unconfirmed/i);
  expect(elements.unitMessage.textContent).not.toMatch(/not sent/i);
  expect(Array.from(values.keys()).some(key => key.startsWith('fossrisk.pendingRecruit.'))).toBe(true);
});

test('accepted move displays a fading destination ETA; rejected moves do not', async () => {
  const { context, fetch } = await loadMapPage();
  vm.runInNewContext(`
    commandCountryId = 'USA'; gameState.players = [{ country: 'USA', ownerId: 'player', cash: 1 }];
    gameState.provinces.CAN = { name: 'Canada', neighbors: [], troops: 0 };
    gameState.units = [{ id: 'moving', ownerId: 'player', provinceId: 'USA', hp: 10, status: 'moving', movement: { to: 'CAN', arrivesAt: Date.now() + 100000, durationMs: 100000, remaining: [], remainingDurationsMs: [] } }];
    selectedUnitId = 'moving'; selectedProvinceId = 'USA';
  `, context);
  const state = vm.runInNewContext('gameState', context);
  fetch.mockImplementation(async url => url === '/api/game' ? { ok: true, json: async () => state } : { ok: true, json: async () => ({ unit: state.units[0] }) });
  await vm.runInNewContext("sendUnitOrders('/api/units/move', [{ unitId: 'moving', destinationId: 'CAN' }])", context);
  expect(vm.runInNewContext('arrivalNotice.destinationId', context)).toBe('CAN');
  expect(vm.runInNewContext('arrivalNotice.expiresAt > Date.now()', context)).toBe(true);
  vm.runInNewContext('arrivalNotice = null', context);
  fetch.mockImplementation(async url => url === '/api/game' ? { ok: true, json: async () => state } : { ok: false, json: async () => ({ error: 'blocked' }) });
  await vm.runInNewContext("sendUnitOrders('/api/units/move', [{ unitId: 'moving', destinationId: 'CAN' }])", context);
  expect(vm.runInNewContext('arrivalNotice', context)).toBeNull();
});

test('moving friendly units draw their route and schedule animation frames', async () => {
  const { context } = await loadMapPage();
  const path = jest.spyOn(UnitMarkers, 'movementPath');
  const banner = jest.spyOn(UnitMarkers, 'drawBanner');
  try {
    vm.runInNewContext(`
      commandCountryId = 'USA';
      gameState.players = [{ country: 'USA', ownerId: 'player', cash: 1 }];
      gameState.units = [{ id: 'moving', ownerId: 'player', provinceId: 'USA', typeId: 'infantry', hp: 10, status: 'moving', movement: { to: 'USA', startedAt: Date.now(), arrivesAt: Date.now() + 10000, remaining: [] } }];
      drawMap();
    `, context);
    expect(path).toHaveBeenCalled();
    expect(banner).toHaveBeenCalled();
    expect(context.requestAnimationFrame).toHaveBeenCalled();
  } finally { path.mockRestore(); banner.mockRestore(); }
});

test('right-clicking an enemy targets it with the selected friendly unit', async () => {
  const { context, elements, listeners, fetch } = await loadMapPage();
  vm.runInNewContext(`
    commandCountryId = 'USA';
    gameState.players = [{ country: 'USA', ownerId: 'player', cash: 1 }];
    gameState.units = [
      { id: 'friendly', ownerId: 'player', provinceId: 'USA', typeId: 'infantry', hp: 10, status: 'idle' },
      { id: 'enemy', ownerId: 'other', provinceId: 'CAN', typeId: 'infantry', hp: 7, status: 'idle' }
    ];
    gameState.provinces.USA.neighbors = ['CAN'];
    gameState.provinces.CAN = { countryId: 'CAN', name: 'Canada', neighbors: ['USA'], troops: 0 };
    previewGeometry.CAN = { geometry: { type: 'Polygon', coordinates: [[[10, 0], [20, 0], [20, 10], [10, 0]]] } };
    previewPaths.CAN = new Path2D();
    drawMap();
  `, context);
  const source = vm.runInNewContext("currentUnitMarkers().find(m => m.ownerId === 'player')", context);
  const target = vm.runInNewContext("currentUnitMarkers().find(m => m.ownerId === 'other')", context);
  listeners['gameCanvas:click']({ clientX: source.x, clientY: source.y - 5 });
  listeners['gameCanvas:pointerdown']({ button: 2, pointerId: 1, clientX: target.x, clientY: target.y - 5, preventDefault() {} });
  listeners['gameCanvas:pointerup']({ button: 2, clientX: target.x, clientY: target.y - 5 });
  expect(vm.runInNewContext('selectedUnitId', context)).toBe('friendly');
  expect(vm.runInNewContext('targetedUnitId', context)).toBe('enemy');
  const action = fetch.mock.calls.find(([url]) => url === '/api/units/attack');
  expect(JSON.parse(action[1].body)).toEqual({ unitId: 'friendly', targetId: 'enemy' });
});

test('hold then drag pans once per frame without changing selection; early drag stays a box', async () => {
  const { context, listeners } = await loadMapPage();
  const run = code => vm.runInNewContext(code, context);
  const send = (name, x, timeStamp, pointerId = 1) => listeners[`gameCanvas:pointer${name}`]({button:0, pointerId, clientX:x, clientY:100, timeStamp});
  const start = run("selectedProvinceId='USA'; viewport.x");
  context.requestAnimationFrame.mockClear();
  send('down', 100, 0); send('move', 102, 50); send('move', 120, 250); send('move', 150, 260);
  expect(run('drag.mode')).toBe('pan');
  expect(context.requestAnimationFrame).toHaveBeenCalledTimes(1);
  send('up', 155, 280);
  listeners['gameCanvas:click']({clientX:155,clientY:100});
  expect(run('viewport.x')).toBeCloseTo(start + 55);
  expect(run('selectedProvinceId')).toBe('USA');
  send('down', 100, 400); send('move', 120, 430); send('move', 180, 850);
  expect(run('drag.mode')).toBe('select');
  send('cancel', 180, 860);
  expect(run('drag')).toBeNull();
  expect(run('viewport.x')).toBeCloseTo(start + 55);
});

test('camera reuses terrain until a layer, ownership, population or scale changes', async () => {
  const { context, elements } = await loadMapPage();
  context.document.createElement = () => ({ getContext: () => elements.gameCanvas.getContext() });
  const base = jest.spyOn(TerrainRelief, 'drawBase');
  try {
    vm.runInNewContext('viewport.scale=15; drawMap(); viewport.x+=10; drawMap();',context);
    expect(base).toHaveBeenCalledTimes(1);
    vm.runInNewContext(`mapDisplay.borders=false; drawMap(); gameState.provinces.USA.ownerId='abc'; drawMap();
      gameState.provinces.USA.population=4; drawMap(); viewport.scale=20; drawMap()`,context);
    expect(base).toHaveBeenCalledTimes(5);
  } finally { base.mockRestore(); }
});

test('left-drag selects a stack and right-click sends an order for each selected unit', async () => {
  const { context, listeners, fetch } = await loadMapPage();
  listeners['zoomOutBtn:click']();
  listeners['zoomOutBtn:click']();
  vm.runInNewContext(`
    commandCountryId = 'USA';
    gameState.players = [{ country: 'USA', ownerId: 'player', cash: 1 }];
    gameState.units = [
      { id: 'unit-a', ownerId: 'player', provinceId: 'USA', typeId: 'infantry', hp: 10, status: 'idle' },
      { id: 'unit-b', ownerId: 'player', provinceId: 'USA', typeId: 'infantry', hp: 10, status: 'idle' }
    ];
    gameState.provinces.USA.neighbors = ['CAN'];
    gameState.provinces.CAN = { countryId: 'CAN', name: 'Canada', neighbors: ['USA'], troops: 0 };
    previewGeometry.CAN = { geometry: { type: 'Polygon', coordinates: [[[10, 0], [20, 0], [20, 10], [10, 0]]] } };
    previewPaths.CAN = new Path2D();
    drawMap();
  `, context);
  const marker = vm.runInNewContext('currentUnitMarkers()[0]', context);
  const before = vm.runInNewContext('JSON.stringify({x:viewport.x,y:viewport.y})', context);
  listeners['gameCanvas:pointerdown']({ button: 0, pointerId: 1, clientX: marker.x - 20, clientY: marker.y - 25 });
  listeners['gameCanvas:pointermove']({ clientX: marker.x + 20, clientY: marker.y + 10 });
  listeners['gameCanvas:pointerup']({ clientX: marker.x + 20, clientY: marker.y + 10 });
  expect(vm.runInNewContext('Array.from(selectedUnitIds).sort().join(",")', context)).toBe('unit-a,unit-b');
  expect(vm.runInNewContext('JSON.stringify({x:viewport.x,y:viewport.y})', context)).toBe(before);
  const target = vm.runInNewContext("routePreviewEndpoint(['CAN'], null)", context);
  listeners['gameCanvas:pointerdown']({ button: 2, pointerId: 1, clientX: target.x, clientY: target.y, preventDefault() {} });
  listeners['gameCanvas:pointerup']({ button: 2, clientX: target.x, clientY: target.y });
  await new Promise(resolve => setImmediate(resolve));
  const orders = fetch.mock.calls.filter(([url]) => url === '/api/units/move').map(([, options]) => JSON.parse(options.body));
  expect(orders).toEqual([{ unitId: 'unit-a', destinationId: 'CAN' }, { unitId: 'unit-b', destinationId: 'CAN' }]);
});
