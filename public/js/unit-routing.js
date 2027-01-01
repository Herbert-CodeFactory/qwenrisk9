/* Shared country-route and traversal rules for the client and server. */
(function (root, factory) {
  const passages = typeof module !== 'undefined' && module.exports ? require('./sea-passages') : root.SeaPassages;
  const capabilities = typeof module !== 'undefined' && module.exports ? require('./unit-capabilities') : root.UnitCapabilities;
  const api = factory(passages, capabilities);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.UnitRouting = api;
})(typeof window !== 'undefined' ? window : null, function (SeaPassages, UnitCapabilities) {
  'use strict';

  function canEnter(state, ownerId, destinationId, movingUnitId) {
    if (!Object.prototype.hasOwnProperty.call(state.provinces, destinationId)) return false;
    const target = state.provinces[destinationId];
    if (!target) return false;
    const targetOwner = typeof target.ownerId === 'string' ? target.ownerId.split('|')[0] : null;
    if (targetOwner !== ownerId) {
      const movingUnit = state.units.find(unit => unit.id === movingUnitId);
      if (!movingUnit || !UnitCapabilities.canCapture(movingUnit) || movingUnit.hp <= 0) return false;
      if (target.troops > 0) return false;
      const roster = typeof target.ownerId === 'string' ? target.ownerId.split('|').slice(1).join('|') : '';
      for (const entry of roster.split(/[|,]/).filter(Boolean)) {
        const [type, count] = entry.split(':');
        if (type !== 'research' && (!Number.isFinite(Number(count)) || Number(count) > 0)) return false;
      }
    }
    return !state.units.some(unit => unit.id !== movingUnitId && unit.provinceId === destinationId && unit.ownerId !== ownerId && unit.hp > 0);
  }

  function neighbors(state, from) {
    const result = Array.isArray(state.provinces[from]?.neighbors) ? [...state.provinces[from].neighbors] : [];
    for (const passage of Object.values(SeaPassages.passages)) {
      if (!SeaPassages.exists(state, passage)) continue;
      const shores = SeaPassages.endpoints(state, passage);
      if (!shores.includes(from)) continue;
      const other = shores.find(id => id !== from);
      if (!result.includes(other)) result.push(other);
    }
    return result;
  }

  function canTraverse(state, ownerId, from, to) {
    if (!neighbors(state, from).includes(to)) return false;
    const passage = SeaPassages.between(from, to);
    return !passage || !SeaPassages.exists(state, passage) || !SeaPassages.isBlocked(state, passage, ownerId);
  }

  function findRoute(state, ownerId, unitId, origin, destination) {
    if (typeof origin !== 'string' || typeof destination !== 'string' || origin === destination || !Object.prototype.hasOwnProperty.call(state.provinces, origin) || !Object.prototype.hasOwnProperty.call(state.provinces, destination)) return null;
    const queue = [origin], previous = new Map([[origin, null]]);
    for (let i = 0; i < queue.length; i++) {
      for (const next of neighbors(state, queue[i])) {
        if (typeof next !== 'string' || previous.has(next) || !canTraverse(state, ownerId, queue[i], next) || !canEnter(state, ownerId, next, unitId)) continue;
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
  return { canEnter, canTraverse, findRoute, neighbors };
});
