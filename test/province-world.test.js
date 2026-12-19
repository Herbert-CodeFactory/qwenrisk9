const { getCountryCatalog, createProvinceWorld } = require('../src/map/country-world');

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

test('every playable country has a capital and six distinct city provinces with reciprocal edges', () => {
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
    expect(group).toHaveLength(7);
    expect(new Set(group.map(p => p.city)).size).toBe(7);
    expect(group.filter(p => p.capital).map(p => p.provinceId)).toEqual([country.code]);
    for (const p of group) {
      expect(p.city).toBeTruthy();
      for (const n of p.neighbors) expect(world[n].neighbors).toContain(p.provinceId);
    }
  }
  expect(world.SWE.city).toBe('Stockholm');
  expect(world.SWE_1.city).toBe('Malmö');
});
