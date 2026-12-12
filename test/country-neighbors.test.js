const { createCountryWorld, applyCountryNeighbors } = require('../src/map/country-world');

test('country land borders are reciprocal, geographic, and exclude sea crossings', () => {
  const countries = createCountryWorld();
  for (const [a, b] of [['USA', 'CAN'], ['FRA', 'DEU'], ['FRA', 'BRA'], ['GBR', 'IRL'], ['ITA', 'VAT'], ['MCO', 'FRA']]) {
    expect(countries[a].neighbors).toContain(b);
    expect(countries[b].neighbors).toContain(a);
  }
  expect(countries.JPN.neighbors).not.toContain('RUS');
  for (const [id, country] of Object.entries(countries)) {
    expect(new Set(country.neighbors).size).toBe(country.neighbors.length);
    expect(country.neighbors).not.toContain(id);
    for (const neighbor of country.neighbors) expect(countries[neighbor].neighbors).toContain(id);
  }
});

test('refreshes borders for an existing country save without changing ownership or troops', () => {
  const countries = createCountryWorld();
  countries.USA.neighbors = [];
  countries.USA.ownerId = 'p_existing';
  countries.USA.troops = 7;
  expect(applyCountryNeighbors(countries)).toBe(true);
  expect(countries.USA.neighbors).toContain('CAN');
  expect(countries.USA).toMatchObject({ ownerId: 'p_existing', troops: 7 });
  const legacy = { old_id: { neighbors: ['other'], troops: 3 } };
  expect(applyCountryNeighbors(legacy)).toBe(false);
  expect(legacy.old_id).toEqual({ neighbors: ['other'], troops: 3 });
});
