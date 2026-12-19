// Shared with browsers displaying a running pre-population game.
(function (root) {
  'use strict';
  function population(id, province) {
    if (!province.city) return null;
    if (Number.isSafeInteger(province.population) && province.population >= 0) return province.population;
    // The first three regional seats get four, the remaining three get three.
    return province.capital ? 5 : /_[123]$/.test(id) ? 4 : 3;
  }
  if (typeof module !== 'undefined') module.exports = population;
  if (root) root.cityPopulation = population;
})(typeof window !== 'undefined' ? window : null);
