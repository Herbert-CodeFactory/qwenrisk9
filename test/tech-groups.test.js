const fs = require('fs');
const path = require('path');
const { getTechGroup, TECH_GROUPS } = require('../public/js/tech-groups');

const source = JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/natural-earth-50m-countries.geojson'), 'utf8'));

test('assigns every country feature to one of the requested provisional tech groups', () => {
  expect(TECH_GROUPS).toEqual(['western', 'asian', 'nordic', 'baltic', 'russian', 'american', 'european']);
  for (const feature of source.features) {
    expect(TECH_GROUPS).toContain(getTechGroup(feature.properties));
  }
});

test('uses explicit regional overrides before broad geography defaults', () => {
  const properties = code => source.features.find(feature => feature.properties.ADM0_A3 === code).properties;
  for (const [code, expected] of [['USA', 'american'], ['CAN', 'western'], ['JPN', 'asian'], ['SWE', 'nordic'], ['EST', 'baltic'], ['RUS', 'russian'], ['DEU', 'european']]) {
    expect(getTechGroup(properties(code))).toBe(expected);
  }
});
