'use strict';

const world = require('../src/world-operations');
const UnitCapabilities = require('../public/js/unit-capabilities');
const Economy = require('../src/city-economy');

const COST = { cash: 500, components: 100, supplies: 150, manpower: 100 };
const STOCKPILE = { manpower: 500, supplies: 400, components: 300, fuel: 0, research: 0, electronics: 0 };

function fixture({ cash = 1200, stockpile = STOCKPILE } = {}) {
  const player = { ownerId: 'owner', country: 'SWE', cash, stockpile: { ...stockpile } };
  const state = { players: [player], provinces: { SWE: { ownerId: 'owner', neighbors: [] } } };
  world.initializeWorld(state, 1000);
  state.economy.dayLengthMs = 1000;
  return { state, player };
}

test('Motorized Infantry recruitment costs live in the authoritative unit definition', () => {
  expect(UnitCapabilities.getUnitSpec('infantry').recruitmentCost).toEqual(COST);
});

test('the server deducts the full authoritative recruitment cost atomically', () => {
  const { state, player } = fixture();
  const result = world.recruitInfantry(state, player.ownerId, 'SWE', 1000);

  expect(result.unit).toMatchObject({ typeId: 'infantry', status: 'queued', startedAt: 1000, readyAt: 2000 });
  expect(player.cash).toBe(700);
  expect(player.stockpile).toMatchObject({ components: 200, supplies: 250, manpower: 400 });
});

test.each([
  ['Money', 499, STOCKPILE, 'Insufficient funds'],
  ['Components', 500, { ...STOCKPILE, components: 99 }, 'Insufficient components'],
  ['Supplies', 500, { ...STOCKPILE, supplies: 149 }, 'Insufficient supplies'],
  ['Manpower', 500, { ...STOCKPILE, manpower: 99 }, 'Insufficient manpower']
])('the server rejects insufficient %s without partially charging', (_resource, cash, stockpile, error) => {
  const { state, player } = fixture({ cash, stockpile });
  const before = structuredClone(state);

  expect(world.recruitInfantry(state, player.ownerId, 'SWE', 1000)).toEqual({ error });
  expect(state).toEqual(before);
});

test('city production sustains recruitment after the initial Supplies stock is depleted', () => {
  const player = {
    ownerId: 'owner', country: 'SWE', cash: 2500,
    stockpile: { manpower: 500, supplies: 750, components: 700, fuel: 0, research: 0, electronics: 0 }
  };
  const state = { players: [player], provinces: {
    SWE: { countryId: 'SWE', ownerId: 'owner', city: 'Stockholm', capital: true, population: 32, neighbors: [] }
  } };
  world.initializeWorld(state, 1000);
  state.economy.dayLengthMs = 1000;
  require('../src/buildings').seed(state, state.cities['city:SWE']);

  for (let i = 0; i < 5; i += 1) expect(world.recruitInfantry(state, player.ownerId, 'SWE', 1000).unit).toBeDefined();
  expect(player.stockpile).toMatchObject({ manpower: 0, supplies: 0, components: 200 });

  world.advanceWorld(state, 5000, 1000);
  expect(player.stockpile).toMatchObject({ manpower: 128, supplies: 256, components: 328 });
  expect(world.recruitInfantry(state, player.ownerId, 'SWE', 5000).unit).toBeDefined();
  expect(player.stockpile).toMatchObject({ manpower: 28, supplies: 106, components: 228 });

  world.advanceWorld(state, 8000, 1000);
  expect(player.stockpile).toMatchObject({ manpower: 124, supplies: 298, components: 324 });
  expect(world.recruitInfantry(state, player.ownerId, 'SWE', 8000).unit).toBeDefined();
  expect(player.stockpile).toMatchObject({ manpower: 24, supplies: 148, components: 224 });
});

test('new players receive the configured Component and Supplies starting balances', () => {
  expect(Economy.createStartingStockpile()).toEqual({
    manpower: 0, supplies: 750, components: 700, fuel: 0, research: 0, electronics: 0
  });
});

test('initialization places one free infantry in each controlled city exactly once', () => {
  const stockpile = Economy.createStartingStockpile();
  const player = { ownerId: 'owner', country: 'SWE', stockpile };
  const state = { players: [player], provinces: {
    SWE: { countryId: 'SWE', ownerId: 'owner', city: 'Stockholm', capital: true, population: 5, neighbors: [] },
    SWE_2: { countryId: 'SWE', ownerId: 'owner', city: 'Gothenburg', population: 4, neighbors: [] },
    FIN: { countryId: 'FIN', ownerId: 'other', city: 'Helsinki', population: 4, neighbors: [] }
  } };

  world.initializeWorld(state, 1000);
  world.initializeWorld(state, 1000);

  expect(state.units.filter(unit => unit.ownerId === player.ownerId).map(unit => unit.provinceId).sort()).toEqual(['SWE', 'SWE_2']);
  expect(player.stockpile).toEqual(stockpile);
});

test('city forecasts and daily settlement produce Components and Supplies by population', () => {
  const player = {
    ownerId: 'owner', country: 'SWE', cash: 0,
    stockpile: { manpower: 0, supplies: 0, components: 0, fuel: 0, research: 0, electronics: 0 }
  };
  const state = {
    players: [player],
    provinces: { SWE: { countryId: 'SWE', ownerId: 'owner', city: 'Stockholm', capital: true, population: 5, neighbors: [] } },
    economy: { lastDayAt: 1000, day: 0, dayLengthMs: 1000 }
  };
  world.initializeWorld(state, 1000);

  expect(Economy.forecast(state, require('../src/cities').ownerOf).get('owner')).toMatchObject({
    cash: 52.5, manpower: 5, components: 5, supplies: 10
  });
  world.advanceWorld(state, 2000, 1000);

  expect(player.stockpile).toMatchObject({ manpower: 5, components: 5, supplies: 10 });
  expect(player.cash).toBe(52.5);
});
