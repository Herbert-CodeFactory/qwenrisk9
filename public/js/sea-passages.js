/* Geographic crossings shared by the authoritative server and map client. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.SeaPassages = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  // Øresund fixed link: bridge from Malmö to Peberholm and tunnel toward Copenhagen.
  // The marker is the bridge midpoint, projected from 55°34′14″N 12°50′58″E to EPSG:8857.
  const passages = Object.freeze({
    oresund: Object.freeze({ id: 'oresund', name: 'Øresundsbron', countries: Object.freeze(['DNK', 'SWE']),
      seaZoneId: 'oresund', projected: Object.freeze([968619.3057, 6526750.6924]),
      // Copenhagen and Malmö city centres, projected from WGS84 into EPSG:8857.
      displayEndpoints: Object.freeze([Object.freeze([946507.3369, 6536575.7942]), Object.freeze([979944.8863, 6529958.9508])]),
      displayPlaceNames: Object.freeze(['Copenhagen', 'Malmö']) })
  });
  const navalTypes = new Set(['corvette', 'destroyer', 'carrier']);

  function between(a, b) {
    return Object.values(passages).find(p => p.countries.includes(a) && p.countries.includes(b) && a !== b) || null;
  }
  function exists(state, passage) {
    return !!passage && passage.countries.every(id => state.provinces?.[id]?.countryId === id);
  }
  function activeBlockaders(state, passage) {
    return (state.units || []).filter(unit => unit && navalTypes.has(unit.typeId) &&
      typeof unit.ownerId === 'string' && unit.ownerId && Number.isFinite(unit.hp) && unit.hp > 0 &&
      unit.status === 'idle' && unit.seaZoneId === passage.seaZoneId && unit.blockadePassageId === passage.id);
  }
  function isBlocked(state, passage, ownerId) {
    return activeBlockaders(state, passage).some(unit => unit.ownerId !== ownerId);
  }
  return { passages, navalTypes, between, exists, activeBlockaders, isBlocked };
});
