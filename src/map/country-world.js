// Country identities and boundaries come from the same Natural Earth release.
const fs = require('fs');
const path = require('path');
const source = JSON.parse(fs.readFileSync(path.join(__dirname, '../../assets/natural-earth-50m-countries.geojson'), 'utf8'));
const world = require('../../assets/world-basemap-8857.json');
const landNeighbors = require('../../assets/country-neighbors.json').neighbors;

// Explicit, reviewable first-pass list; no hidden population or area cutoff.
const NPC_ONLY_COUNTRIES = new Set([
  'AND', 'ATG', 'BHR', 'BRB', 'COM', 'DMA', 'FSM', 'GRD', 'KIR', 'KNA',
  'BHS', 'BRN', 'CPV', 'CYP', 'CYN', 'LUX', 'QAT', 'TON', 'TTO', 'WSM', 'VUT', 'FJI', 'SLB',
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
  const provinces = Object.fromEntries(getCountryCatalog().map(country => [country.code, {
    provinceId: country.code, countryId: country.code, name: country.name,
    playable: country.playable, ownerId: country.playable ? null : `ai_${country.code}`,
    troops: 0, capital: true, terrain: 'plains', neighbors: [], vertices: []
  }]));
  if (!applyCountryNeighbors(provinces)) throw new Error('Country border data does not match the map');
  return provinces;
}

// Refresh derived geography only when the entire save matches this country schema.
function applyCountryNeighbors(provinces) {
  if (!provinces || typeof provinces !== 'object') return false;
  const ids = Object.keys(provinces);
  if (ids.length !== Object.keys(landNeighbors).length ||
      !ids.every(id => Object.prototype.hasOwnProperty.call(landNeighbors, id) &&
        provinces[id] && provinces[id].countryId === id)) return false;
  for (const id of ids) provinces[id].neighbors = [...landNeighbors[id]];
  return true;
}

const cityPopulation = require('../../public/js/city-population');

function initializePopulations(provinces) {
  for (const [id, province] of Object.entries(provinces)) {
    if (!province?.city) continue;
    if (province.population === undefined) province.population = cityPopulation(id, province);
    if (!Number.isSafeInteger(province.population) || province.population < 0) throw new Error(`Invalid city population: ${id}`);
  }
  return provinces;
}

function createProvinceWorld() {
  const countries = createCountryWorld();
  const districts = require('../../assets/city-districts.json');
  const provinces = Object.fromEntries(Object.entries(districts).map(([provinceId, district]) => {
    const { countryId, city, neighbors } = district;
    const country = countries[countryId];
    const capital = provinceId === countryId;
    return [provinceId, {
      ...country, provinceId, capital, city, neighbors: [...neighbors],
      coastal: !!district.coastal, rural: !city, crossings: district.crossings || [],
      name: provinceId === 'ALD' ? 'Åland' : capital ? country.name : city || district.name || provinceId,
      playable: capital && country.playable
    }];
  }));
  return initializePopulations(provinces);
}

module.exports = { createCountryWorld, createProvinceWorld, getCountryCatalog, applyCountryNeighbors, initializePopulations };
