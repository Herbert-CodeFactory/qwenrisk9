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

  function colorFor(catalog, provinceId, ownerId, owners) {
    const owner = typeof ownerId === 'string' ? ownerId.split('|')[0] : '';
    const aiCountry = owner.startsWith('ai_') ? owner.slice(3) : '';
    const country = owners.get(owner) || (Object.hasOwn(catalog, aiCountry) ? aiCountry : '') || provinceId;
    return catalog[country]?.color || catalog[provinceId]?.color || '#627b72';
  }

  return { flagPath, ownerCountries, colorFor };
});
