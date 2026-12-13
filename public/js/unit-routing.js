/* Shared country-route and traversal rules for the client and server. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.UnitRouting = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  function canEnter(state, ownerId, destinationId, movingUnitId) {
    if (!Object.prototype.hasOwnProperty.call(state.provinces, destinationId)) return false;
    const target = state.provinces[destinationId];
    if (!target) return false;
    const targetOwner = typeof target.ownerId === 'string' ? target.ownerId.split('|')[0] : null;
    if (targetOwner !== ownerId) {
      const movingUnit = state.units.find(unit => unit.id === movingUnitId);
      if (!movingUnit || movingUnit.typeId !== 'infantry' || movingUnit.hp <= 0) return false;
      if (target.troops > 0) return false;
      const roster = typeof target.ownerId === 'string' ? target.ownerId.split('|').slice(1).join('|') : '';
      for (const entry of roster.split(/[|,]/).filter(Boolean)) {
        const [type, count] = entry.split(':');
        if (type !== 'research' && (!Number.isFinite(Number(count)) || Number(count) > 0)) return false;
      }
    }
    return !state.units.some(unit => unit.id !== movingUnitId && unit.provinceId === destinationId && unit.ownerId !== ownerId && unit.hp > 0);
  }

  function findRoute(state, ownerId, unitId, origin, destination) {
    if (typeof origin !== 'string' || typeof destination !== 'string' || origin === destination || !Object.prototype.hasOwnProperty.call(state.provinces, origin) || !Object.prototype.hasOwnProperty.call(state.provinces, destination)) return null;
    const queue = [origin], previous = new Map([[origin, null]]);
    for (let i = 0; i < queue.length; i++) {
      const neighbors = state.provinces[queue[i]]?.neighbors;
      if (!Array.isArray(neighbors)) continue;
      for (const next of neighbors) {
        if (typeof next !== 'string' || previous.has(next) || !canEnter(state, ownerId, next, unitId)) continue;
        previous.set(next, queue[i]);
        if (next === destination) {
          const route = [];
          for (let id = destination; id !== origin; id = previous.get(id)) route.unshift(id);
          return route;
        }
        queue.push(next);
      }
    }
    return null;
  }
  return { canEnter, findRoute };
});
