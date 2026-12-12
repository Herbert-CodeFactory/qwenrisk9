const fs = require('fs');
const path = require('path');
const { countryCodeForProvince, indexCountries } = require('../src/map/country-lookup');
const root = path.join(__dirname, '..');

test('all 132 legacy province identifiers map to an existing country feature', () => {
  const map = JSON.parse(fs.readFileSync(path.join(root, 'assets/game-map.geojson'), 'utf8'));
  const world = JSON.parse(fs.readFileSync(path.join(root, 'assets/natural-earth-50m-countries.geojson'), 'utf8'));
  const countries = indexCountries(world);
  const ids = Object.keys(map.provinces);
  expect(ids).toHaveLength(132);
  const missing = ids.filter(id => !countries.has(countryCodeForProvince(id)));
  expect(missing).toEqual([]);
  expect(new Set(ids.map(countryCodeForProvince)).size).toBe(44);
});

test('country matching uses full province prefixes rather than colliding two-letter IDs', () => {
  expect(countryCodeForProvince('india_54')).toBe('IND');
  expect(countryCodeForProvince('indonesia_123')).toBe('IDN');
  expect(countryCodeForProvince('iran_66')).toBe('IRN');
  expect(countryCodeForProvince('iraq_69')).toBe('IRQ');
  expect(countryCodeForProvince('ireland_27')).toBe('IRL');
  expect(countryCodeForProvince('ng_96')).toBe('NGA');
  expect(countryCodeForProvince('usa_0')).toBe('USA');
  expect(countryCodeForProvince('united_states_0')).toBeNull();
  expect(countryCodeForProvince('usa_bad')).toBeNull();
});
