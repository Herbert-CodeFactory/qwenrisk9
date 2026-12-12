const { createCountryWorld, getCountryCatalog } = require('../src/map/country-world');

test('creates one territory for each Natural Earth country feature', () => {
  const catalog = getCountryCatalog();
  const provinces = createCountryWorld();
  expect(catalog.length).toBeGreaterThan(200);
  expect(Object.keys(provinces)).toHaveLength(catalog.length);
  for (const country of catalog) {
    expect(provinces[country.code]).toMatchObject({ provinceId: country.code, countryId: country.code, name: country.name });
  }
  expect(provinces.USA.playable).toBe(true);
  expect(provinces.MCO.playable).toBe(false);
  expect(provinces.SGP.playable).toBe(false);
  expect(provinces.MCO.ownerId).toBe('ai_MCO');
});
