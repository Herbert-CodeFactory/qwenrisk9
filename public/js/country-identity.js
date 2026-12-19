// Presentation only: country identities do not affect ownership or game rules.
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.CountryIdentity = api;
})(typeof window !== 'undefined' ? window : null, function () {
  function flagPath(catalog, countryId) {
    const flag = catalog[countryId]?.flag;
    return typeof flag === 'string' && /^[a-z]{2,3}$/.test(flag) ? `/public/flags/${flag}.svg` : '';
  }

  function ownerCountries(players) {
    const countries = new Map();
    for (const player of Array.isArray(players) ? players : []) {
      if (typeof player?.ownerId === 'string' && typeof player.country === 'string') {
        countries.set(player.ownerId.split('|')[0], player.country);
      }
    }
    return countries;
  }

  function countryFor(catalog, provinceId, ownerId, owners) {
    const owner = typeof ownerId === 'string' ? ownerId.split('|')[0] : '';
    const aiCountry = owner.startsWith('ai_') ? owner.slice(3) : '';
    return owners.get(owner) || (Object.hasOwn(catalog, aiCountry) ? aiCountry : '') || provinceId;
  }

  function colorFor(catalog, provinceId, ownerId, owners) {
    const country = countryFor(catalog, provinceId, ownerId, owners);
    return catalog[country]?.color || catalog[provinceId]?.color || '#627b72';
  }

  // Reviewed flag colors for the crossings; other countries retain their existing
  // distinct map color and get a derived, lighter border accent until curated.
  const flagPalettes = {
    SWE: { primary: '#005293', accent: '#fecb00' },
    DNK: { primary: '#c8102e', accent: '#ffffff' },
    ESP: { primary: '#aa151b', accent: '#f1bf00' },
    MAR: { primary: '#c1272d', accent: '#37ad72' }
  };
  function paletteFor(catalog, countryId) {
    if (Object.hasOwn(flagPalettes, countryId)) return { ...flagPalettes[countryId] };
    const value = catalog[countryId]?.color;
    const primary = typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : '#627b72';
    const rgb = [1, 3, 5].map(i => parseInt(primary.slice(i, i + 2), 16));
    const accent = '#' + rgb.map(c => Math.round(c + (255 - c) * 0.65).toString(16).padStart(2, '0')).join('');
    return { primary, accent };
  }

  return { flagPath, ownerCountries, countryFor, paletteFor, colorFor };
});
