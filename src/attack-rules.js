// Rules here operate on server-owned state, never on a client-supplied target list.
function provinceAt(provinces, id) {
  if (!provinces || typeof id !== 'string' || !id ||
      !Object.prototype.hasOwnProperty.call(provinces, id)) return null;
  return provinces[id] || null;
}

function baseOwner(province) {
  return typeof province.ownerId === 'string' ? province.ownerId.split('|')[0] : null;
}

function validateAttack(provinces, attackerId, defenderId) {
  const attacker = provinceAt(provinces, attackerId);
  const defender = provinceAt(provinces, defenderId);
  if (!attacker || !defender) return { valid: false, error: 'Province not found' };
  const owner = baseOwner(attacker);
  if (!owner) return { valid: false, error: 'Cannot attack from unowned territory' };
  if (attackerId === defenderId || owner === baseOwner(defender)) {
    return { valid: false, error: 'Cannot attack friendly territory' };
  }
  if (!Array.isArray(attacker.neighbors) || !attacker.neighbors.includes(defenderId)) {
    return { valid: false, error: 'Target is not a neighboring territory' };
  }
  return { valid: true };
}

function getAttackTargets(provinces, attackerId) {
  const attacker = provinceAt(provinces, attackerId);
  if (!attacker || !Array.isArray(attacker.neighbors)) return [];
  return attacker.neighbors.filter(defenderId => validateAttack(provinces, attackerId, defenderId).valid);
}

module.exports = { getAttackTargets, validateAttack };
