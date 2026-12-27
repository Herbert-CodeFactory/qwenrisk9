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
  const district = provinces.RUS_kaliningrad;
  expect(district).toMatchObject({name:'Kaliningrad', countryId:'RUS', city:null});
  expect([...new Set(district.neighbors.map(id => provinces[id].countryId))].sort()).toEqual(['LTU','POL']);
  for (const p of Object.values(provinces).filter(p => p.countryId === 'RUS' && p !== district)) {
    expect(p.neighbors.some(id => ['LTU','POL'].includes(provinces[id].countryId))).toBe(false);
  }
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
  expect(provinces.ITA_2.neighbors).toEqual(['ITA_7']);
  expect(provinces.ITA_7.neighbors).toEqual(['ITA_2']);
  expect(provinces.ITA_8.neighbors).toContain('ITA_3');
  expect(neighbors({provinces},'ITA_2')).toContain('ITA_8');
  expect(canTraverse({provinces},'player','ITA_8','ITA_2')).toBe(true);
  const units = [{typeId:'destroyer', ownerId:'enemy', hp:10, status:'idle',
    seaZoneId:'sea-15-18', blockadePassageId:'messina'}];
  expect(canTraverse({provinces, units},'player','ITA_2','ITA_8')).toBe(false);
  expect(canTraverse({provinces, units},'player','ITA_8','ITA_2')).toBe(false);
});

test('every playable country has a capital and eight distinct city provinces with reciprocal edges', () => {
  const world = createProvinceWorld();
  const features = require('../assets/provinces-8857.json').features;
  expect(features.map(f => f.code).sort()).toEqual(Object.keys(world).sort());
  for (const country of getCountryCatalog()) {
    const group = Object.values(world).filter(p => p.countryId === country.code);
    expect(group.filter(p => p.playable).map(p => p.provinceId)).toEqual(country.playable ? [country.code] : []);
    if (!country.playable) {
      expect(world[country.code].ownerId).toBe(`ai_${country.code}`);
      continue;
    }
    expect(group.filter(p => p.city)).toHaveLength(9);
    expect(group.find(p => p.capital).population).toBe(5);
    expect(group.filter(p => p.city && !p.capital).map(p => p.population).sort()).toEqual([3,3,3,3,3,4,4,4]);
    expect(new Set(group.filter(p => p.city).map(p => p.city)).size).toBe(9);
    expect(group.filter(p => p.capital).map(p => p.provinceId)).toEqual([country.code]);
    for (const p of group) {
      expect(p.name).toBeTruthy();
      for (const n of p.neighbors) expect(world[n].neighbors).toContain(p.provinceId);
    }
  }
  expect(world.SWE.city).toBe('Stockholm');
  expect(world.SWE_1.city).toBe('Malmö');
  for (const [country,count] of Object.entries({USA:39,RUS:39,DEU:26,SWE:32,IDN:38})) {
    expect(Object.values(world).filter(p => p.countryId === country).length).toBe(count);
  }
  expect(world.SWE.coastal).toBe(true);
  expect(world.AUT.coastal).toBe(false);
  const { neighbors } = require('../public/js/unit-routing');
  expect(neighbors({provinces:world},'ALD')).toEqual(expect.arrayContaining(['SWE','FIN_2']));
  expect(neighbors({provinces:world},'SWE_oland')).toEqual(['SWE_kalmar']);
  const island = Object.keys(world).filter(id => id.startsWith('SWE_gotland'));
  expect(island).toHaveLength(4);
  for (const id of island) {
    const edges = neighbors({provinces:world},id);
    expect(edges.length).toBeGreaterThan(0);
    expect(edges.every(n => island.includes(n))).toBe(true);
  }
});
