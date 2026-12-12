// Country identities and boundaries come from the same Natural Earth release.
const fs = require('fs');
const path = require('path');
const source = JSON.parse(fs.readFileSync(path.join(__dirname, '../../assets/natural-earth-50m-countries.geojson'), 'utf8'));
const world = require('../../assets/world-basemap-8857.json');

// Explicit, reviewable first-pass list; no hidden population or area cutoff.
const NPC_ONLY_COUNTRIES = new Set([
  'AND', 'ATG', 'BHR', 'BRB', 'COM', 'DMA', 'FSM', 'GRD', 'KIR', 'KNA',
  'LCA', 'LIE', 'MCO', 'MDV', 'MHL', 'MLT', 'MUS', 'NRU', 'PLW', 'SGP',
  'SMR', 'STP', 'SYC', 'TUV', 'VAT', 'VCT'
]);

function getCountryCatalog() {
  const projectedCodes = new Set(world.features.map(feature => feature.code));
  const seen = new Set();
  return source.features.map(({ properties }) => {
    const code = properties.ADM0_A3;
    if (!code || seen.has(code) || !projectedCodes.has(code)) throw new Error(`Invalid country geometry mapping: ${code}`);
    seen.add(code);
    const sovereign = ['Sovereign country', 'Sovereignty'].includes(properties.TYPE) ||
      (properties.TYPE === 'Country' && properties.ADMIN === properties.SOVEREIGNT);
    return { code, name: properties.ADMIN, playable: sovereign && !NPC_ONLY_COUNTRIES.has(code) };
  });
}

function createCountryWorld() {
  return Object.fromEntries(getCountryCatalog().map(country => [country.code, {
    provinceId: country.code, countryId: country.code, name: country.name,
    playable: country.playable, ownerId: country.playable ? null : `ai_${country.code}`,
    troops: 0, capital: true, terrain: 'plains', neighbors: [], vertices: []
  }]));
}

module.exports = { createCountryWorld, getCountryCatalog };
