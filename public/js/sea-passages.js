/* Land-crossing registry and blockade rules shared by server and client. */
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
      // Approximate city approaches, adjusted inside the coarse country polygons.
      displayEndpoints: Object.freeze([Object.freeze([946087.2611, 6537040.8283]), Object.freeze([979944.8863, 6529958.9508])]) }),
    // Provisional game crossing, not a real-world bridge: Tarifa–Moroccan coast.
    gibraltar: Object.freeze({ id: 'gibraltar', name: 'Strait of Gibraltar crossing', countries: Object.freeze(['ESP', 'MAR']),
      seaZoneId: 'gibraltar', projected: Object.freeze([-485134.0705, 4461951.0580]),
      displayEndpoints: Object.freeze([Object.freeze([-487964.1128, 4471151.6809]), Object.freeze([-481021.4907, 4451594.2690])]) })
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
