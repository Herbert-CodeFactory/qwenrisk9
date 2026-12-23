const { getCountryCatalog, createProvinceWorld } = require('../src/map/country-world');

test('population initialization fills missing city counts without resetting advanced cities or NPCs', () => {
  const { initializePopulations } = require('../src/map/country-world');
  const cities = { SWE: { city: 'Stockholm', capital: true }, SWE_1: { city: 'Malmö', population: 6 }, VAT: { city: null } };
  initializePopulations(cities);
  expect(cities.SWE.population).toBe(5);
  expect(cities.SWE_1.population).toBe(6);
  expect(cities.VAT).not.toHaveProperty('population');
});

test('NPC small states reinforce only their own home, up to two troops', () => {
  const { advanceWorld } = require('../src/world-operations');
  const provinces = createProvinceWorld();
  provinces.MLT.ownerId = 'player';
  const state = { provinces, economy: { lastDayAt: 0 }, players: [], units: [], aiOpponents: ['CYP','MLT'].map(homeProvince => ({ homeProvince, id: `ai_${homeProvince}` })) };
  advanceWorld(state, 100, 100);
  expect(provinces.CYP.troops).toBe(1);
  advanceWorld(state, 900, 100);
  expect(provinces.CYP.troops).toBe(2);
  expect(provinces.MLT.troops).toBe(0);
});

test('strait crossings connect local shores rather than distant capitals', () => {
  const { neighbors } = require('../public/js/unit-routing');
  const state = { provinces: createProvinceWorld() };
  expect(neighbors(state, 'SWE_1')).toContain('DNK');
  expect(neighbors(state, 'SWE')).not.toContain('DNK');
  expect(neighbors(state, 'ESP_3')).toContain('MAR_5');
  expect(neighbors(state, 'MAR_5')).toContain('ESP_3');
});

test('small states never appear in the human roster', () => {
  const playable = getCountryCatalog().filter(c => c.playable).map(c => c.code);
  for (const id of ['VAT', 'MLT', 'CYP', 'CYN', 'LUX', 'BRN']) expect(playable.includes(id)).toBe(false);
});

test('Sicily is divided and the only mainland access is the Messina crossing', () => {
  const provinces = createProvinceWorld();
  const { neighbors, canTraverse } = require('../public/js/unit-routing');
  expect(provinces.ITA_7.city).toBe('Palermo');
  expect(provinces.ITA_8.city).toMatch(/Reggio/);
  const sicily = ['ITA_2', 'ITA_2a', 'ITA_7', 'ITA_7a'];
  // Land borders stay inside Sicily; mainland access is only the strait.
  for (const id of sicily) {
    expect(provinces[id].neighbors.every(n => sicily.includes(n))).toBe(true);
  }
  expect(provinces.ITA_8.neighbors).toEqual(['ITA_8a']);
  expect(neighbors({provinces},'ITA_2')).toContain('ITA_8');
  expect(canTraverse({provinces},'player','ITA_8','ITA_2')).toBe(true);
  const units = [{typeId:'destroyer', ownerId:'enemy', hp:10, status:'idle',
    seaZoneId:'sea-15-18', blockadePassageId:'messina'}];
  expect(canTraverse({provinces, units},'player','ITA_2','ITA_8')).toBe(false);
  expect(canTraverse({provinces, units},'player','ITA_8','ITA_2')).toBe(false);
});

test('every playable country has a capital and eight distinct city provinces with reciprocal edges', () => {
  const world = createProvinceWorld();
  const asset = require('../assets/provinces-8857.json');
  expect(asset.crs).toBe('EPSG:8857'); // prepareGeographicPreview rejects the asset without it
  const features = asset.features;
  expect(features.map(f => f.code).sort()).toEqual(Object.keys(world).sort());
  for (const country of getCountryCatalog()) {
    const group = Object.values(world).filter(p => p.countryId === country.code);
    expect(group.filter(p => p.playable).map(p => p.provinceId)).toEqual(country.playable ? [country.code] : []);
    if (!country.playable) {
      expect(world[country.code].ownerId).toBe(`ai_${country.code}`);
      continue;
    }
    const cityProvinces = group.filter(p => p.city);
    expect(cityProvinces).toHaveLength(9);
    expect(cityProvinces.find(p => p.capital).population).toBe(5);
    expect(cityProvinces.filter(p => !p.capital).map(p => p.population).sort()).toEqual([3, 3, 3, 3, 3, 4, 4, 4]);
    expect(new Set(cityProvinces.map(p => p.city)).size).toBe(9);
    expect(group.filter(p => p.capital).map(p => p.provinceId)).toEqual([country.code]);
    for (const p of group) {
      if (p.city) expect(Number.isSafeInteger(p.population) && p.population >= 0).toBe(true);
      else expect(p).not.toHaveProperty('population');
      for (const n of p.neighbors) expect(world[n].neighbors).toContain(p.provinceId);
    }
  }
  // Every playable country is subdivided beyond its nine cities: at
  // least 18 provinces (two per city province), scaled by area up to
  // the 100-province cap for the largest nations.
  for (const country of getCountryCatalog().filter(c => c.playable)) {
    const group = Object.values(world).filter(p => p.countryId === country.code);
    expect(group.length).toBeGreaterThanOrEqual(18);
    expect(group.length).toBeGreaterThan(9);
    expect(group.filter(p => p.city)).toHaveLength(9);
  }
  for (const code of ['RUS', 'USA', 'CAN', 'CHN', 'IND', 'BRA', 'AUS', 'ARG', 'KAZ']) {
    expect(Object.values(world).filter(p => p.countryId === code)).toHaveLength(100);
  }
  expect(world.SWE.city).toBe('Stockholm');
  expect(world.SWE_1.city).toBe('Malmö');
});
