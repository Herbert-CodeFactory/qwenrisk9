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

test('Baltic crossings support travel and blocking, while rivers cost time', () => {
  const world = require('../src/world-operations');
  const provinces = createProvinceWorld();
  provinces.SWE.ownerId = 'a';
  const s = {provinces, players:[{country:'SWE',ownerId:'a'}]};
  world.initializeWorld(s,0);
  const unit = s.units[0];
  const move = id => world.orderMovement(s,'a',unit.id,id,0,1000);
  expect(move('FIN_2').unit.movement).toMatchObject({to:'ALD',remaining:['FIN_2']});
  s.units.push({id:'guard',ownerId:'b',hp:5,provinceId:'ALD'});
  world.advanceWorld(s,1000,10000);
  expect(unit.provinceId).toBe('SWE');
  expect(move('SWE_8').unit.movement.durationMs).toBe(1500);
});

test('Kaliningrad is one distinct Russian province with only local land borders', () => {
  const provinces = createProvinceWorld();
  const asset = require('../assets/provinces-8857.json');
  const district = provinces.RUS_kaliningrad;
  expect(district).toMatchObject({name:'Kaliningrad', countryId:'RUS', city:null});
  expect(asset.features.find(feature => feature.code === 'RUS_kaliningrad').geometry.type).toBe('Polygon');
  expect([...new Set(district.neighbors.map(id => provinces[id].countryId))].sort()).toEqual(['LTU','POL']);
  for (const p of Object.values(provinces).filter(p => p.countryId === 'RUS' && p !== district)) {
    expect(p.neighbors.some(id => ['LTU','POL'].includes(provinces[id].countryId))).toBe(false);
  }
});

test('USA_6 lists only province borders longer than one metre and reciprocates them', () => {
  const provinces = createProvinceWorld();
  expect(provinces.USA_6.neighbors).toEqual(['USA_4c', 'USA_6a', 'USA_6d', 'USA_6e', 'USA_6y']);
  for (const id of provinces.USA_6.neighbors) expect(provinces[id].neighbors).toContain('USA_6');
});

test('small states never appear in the human roster', () => {
  const playable = getCountryCatalog().filter(c => c.playable).map(c => c.code);
  for (const id of ['VAT', 'MLT', 'CYP', 'CYN', 'LUX', 'BRN']) expect(playable.includes(id)).toBe(false);
});

test('Vatican is a distinct enclave with direct Italian province borders', () => {
  const provinces = createProvinceWorld();
  const italianBorders = provinces.VAT.neighbors.filter(id => provinces[id].countryId === 'ITA');
  expect(italianBorders.length).toBeGreaterThan(0);
  for (const id of italianBorders) expect(provinces[id].neighbors).toContain('VAT');
});

test('Brunei multipolygon components do not share a vertex', () => {
  const asset = require('../assets/provinces-8857.json');
  const geometry = asset.features.find(feature => feature.code === 'BRN').geometry;
  expect(geometry.type).toBe('MultiPolygon');
  const vertices = geometry.coordinates.map(polygon => new Set(
    polygon.flatMap(ring => ring.slice(0, -1).map(([x, y]) => `${x},${y}`))));
  for (let i = 0; i < vertices.length; i++) {
    for (let j = i + 1; j < vertices.length; j++) {
      expect([...vertices[i]].some(vertex => vertices[j].has(vertex))).toBe(false);
    }
  }
});

test('Sicily is divided and the only mainland access is the Messina crossing', () => {
  const provinces = createProvinceWorld();
  const { neighbors, canTraverse } = require('../public/js/unit-routing');
  expect(provinces.ITA_7.city).toBe('Palermo');
  expect(provinces.ITA_8.city).toMatch(/Reggio/);
  const sicily = ['ITA_2', 'ITA_7'];
  // Land borders stay inside Sicily; mainland access is only the strait.
  for (const id of sicily) {
    expect(provinces[id].neighbors.every(n => sicily.includes(n))).toBe(true);
  }
  expect(provinces.ITA_2.neighbors).toEqual(['ITA_7']);
  expect(provinces.ITA_7.neighbors).toEqual(['ITA_2']);
  expect(provinces.ITA_8.neighbors).toEqual(['ITA_3f']);
  expect(neighbors({provinces},'ITA_2')).toContain('ITA_8');
  expect(canTraverse({provinces},'player','ITA_8','ITA_2')).toBe(true);
  const units = [{typeId:'destroyer', ownerId:'enemy', hp:10, status:'idle',
    seaZoneId:'sea-15-18', blockadePassageId:'messina'}];
  expect(canTraverse({provinces, units},'player','ITA_2','ITA_8')).toBe(false);
  expect(canTraverse({provinces, units},'player','ITA_8','ITA_2')).toBe(false);
});

test('integrated district inventory matches the documented baseline', () => {
  const world = createProvinceWorld();
  const countries = getCountryCatalog();
  const asset = require('../assets/provinces-8857.json');
  const districts = require('../assets/city-districts.json');
  const featureIds = asset.features.map(feature => feature.code).sort();
  const districtCounts = Object.values(world).reduce((counts, province) => {
    counts[province.countryId] = (counts[province.countryId] || 0) + 1;
    return counts;
  }, {});
  const nonPlayable = countries.filter(country => !country.playable);
  const playableCodes = new Set(countries.filter(country => country.playable).map(country => country.code));
  const ruralDistricts = Object.values(world).filter(province => playableCodes.has(province.countryId) && !province.city);
  const nonPlayableDistricts = Object.values(world).filter(province => !playableCodes.has(province.countryId));

  expect(asset.features).toHaveLength(4697);
  expect(Object.keys(world).sort()).toEqual(featureIds);
  expect(Object.keys(districts).sort()).toEqual(featureIds);
  expect(countries).toHaveLength(242);
  expect(countries.filter(country => country.playable)).toHaveLength(157);
  expect(Object.values(world).filter(province => province.city)).toHaveLength(1413);
  expect(Object.values(world).filter(province => !province.city)).toHaveLength(3284);
  expect(ruralDistricts).toHaveLength(3199);
  expect(nonPlayableDistricts).toHaveLength(85);
  expect(nonPlayable).toHaveLength(85);
  expect(nonPlayable.every(country => districtCounts[country.code] === 1)).toBe(true);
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
      expect(p.name).toBeTruthy();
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
  for (const [code, count] of Object.entries({ USA: 100, CAN: 100, CHN: 100, IND: 100, BRA: 100, AUS: 100, ARG: 100, KAZ: 100 })) {
    expect(Object.values(world).filter(p => p.countryId === code)).toHaveLength(count);
  }
  expect(Object.values(world).filter(p => p.countryId === 'RUS')).toHaveLength(101);
  expect(world.SWE.city).toBe('Stockholm');
  expect(world.SWE_1.city).toBe('Malmö');

  expect(world.SWE.coastal).toBe(true);
  expect(world.AUT.coastal).toBe(false);
  const { neighbors } = require('../public/js/unit-routing');
  expect(neighbors({provinces:world},'ALD')).toEqual(expect.arrayContaining(['SWE','FIN_2']));
});
