'use strict';

// Legacy province IDs encode full country names; their countryId fields use
// ambiguous two-letter prefixes (for example IR for Iran, Iraq and Ireland).
// This table maps identifiers to Natural Earth's stable ADM0_A3 field only;
// it does not assert that a country boundary is a province boundary.
const COUNTRY_CODES = Object.freeze({
  algeria: 'DZA', argentina: 'ARG', australia: 'AUS', bolivia: 'BOL',
  brazil: 'BRA', canada: 'CAN', china: 'CHN', colombia: 'COL', egypt: 'EGY',
  ethiopia: 'ETH', finland: 'FIN', france: 'FRA', germany: 'DEU', ghana: 'GHA',
  india: 'IND', indonesia: 'IDN', iran: 'IRN', iraq: 'IRQ', ireland: 'IRL',
  italy: 'ITA', japan: 'JPN', kazakhstan: 'KAZ', kenya: 'KEN', libya: 'LBY',
  mexico: 'MEX', mongolia: 'MNG', morocco: 'MAR', new_zealand: 'NZL', ng: 'NGA',
  norway: 'NOR', peru: 'PER', philippines: 'PHL', poland: 'POL', russia: 'RUS',
  saudi_arabia: 'SAU', south_korea: 'KOR', spain: 'ESP', sweden: 'SWE',
  thailand: 'THA', tunisia: 'TUN', turkey: 'TUR', uk: 'GBR', usa: 'USA',
  vietnam: 'VNM'
});

function countryCodeForProvince(provinceId) {
  if (typeof provinceId !== 'string') return null;
  const match = /^(.+)_\d+$/.exec(provinceId);
  return match && Object.prototype.hasOwnProperty.call(COUNTRY_CODES, match[1])
    ? COUNTRY_CODES[match[1]] : null;
}

function indexCountries(collection) {
  if (!collection || collection.type !== 'FeatureCollection' || !Array.isArray(collection.features)) {
    throw new TypeError('Expected a GeoJSON FeatureCollection');
  }
  const result = new Map();
  for (const feature of collection.features) {
    const code = feature.properties && feature.properties.ADM0_A3;
    if (!code) continue;
    if (result.has(code)) throw new Error(`Duplicate ADM0_A3: ${code}`);
    result.set(code, feature);
  }
  return result;
}

module.exports = { countryCodeForProvince, indexCountries };
