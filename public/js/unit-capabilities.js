/* Shared unit names, roster availability and territorial capture rules. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.UnitCapabilities = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  const motorizedInfantry = Object.freeze({
    id: 'infantry',
    displayName: 'Motorized Infantry',
    maxHp: 30,
    capturesTerritory: true,
    recruitable: true,
    recruitmentCost: Object.freeze({ cash: 500, components: 100, supplies: 150, manpower: 100 })
  });
  const specs = Object.freeze({
    infantry: motorizedInfantry,
    'motorized-infantry': motorizedInfantry,
    'airmobile-infantry': Object.freeze({
      id: 'airmobile-infantry', displayName: 'Airmobile Infantry', capturesTerritory: true, recruitable: false
    }),
    'national-guard': Object.freeze({
      id: 'national-guard', displayName: 'National Guard', capturesTerritory: true, recruitable: false
    }),
    'special-forces': Object.freeze({
      id: 'special-forces', displayName: 'Special Forces', capturesTerritory: false, recruitable: false
    })
  });

  function typeIdOf(unitOrTypeId) {
    if (typeof unitOrTypeId === 'string') return unitOrTypeId;
    if (!unitOrTypeId || typeof unitOrTypeId !== 'object') return null;
    return typeof unitOrTypeId.typeId === 'string' ? unitOrTypeId.typeId
      : typeof unitOrTypeId.type === 'string' ? unitOrTypeId.type : null;
  }

  function getUnitSpec(unitOrTypeId) {
    const typeId = typeIdOf(unitOrTypeId);
    return typeId ? specs[typeId] || null : null;
  }

  function displayName(unitOrTypeId) {
    const typeId = typeIdOf(unitOrTypeId);
    const spec = getUnitSpec(typeId);
    if (spec) return spec.displayName;
    return typeId ? typeId.split(/[-_\s]+/).filter(Boolean).map(part => part[0].toUpperCase() + part.slice(1)).join(' ') : 'Unit';
  }

  function canCapture(unitOrTypeId) {
    return getUnitSpec(unitOrTypeId)?.capturesTerritory === true;
  }

  function isRecruitable(unitOrTypeId) {
    return getUnitSpec(unitOrTypeId)?.recruitable === true;
  }

  function isMotorizedInfantry(unitOrTypeId) {
    return getUnitSpec(unitOrTypeId)?.id === 'infantry';
  }

  return { getUnitSpec, displayName, canCapture, isRecruitable, isMotorizedInfantry };
});
