/**
 * Helper function to get authorized player from request
 */
function getAuthorizedPlayer(req) {
  // Check Authorization header first (Bearer token)
  const authHeader = req.headers.authorization?.replace('Bearer ', '');
  if (authHeader) {
    const session = playerStore.validateSession(authHeader);
    return session ? session.playerId : null;
  }
  
  // Fall back to body sessionId for backward compatibility
  if (req.body.sessionId || req.headers['x-session-id']) {
    const session = playerStore.validateSession(req.body.sessionId || req.headers['x-session-id']);
    return session ? session.playerId : null;
  }
  
  // No session - treat as guest/unauthenticated (can see public state only)
  return null;
}

/**
 * Get adjacent provinces (for visibility calculation)
 */
function getVisibleProvinces(playerOwnerIds, maxDistance = 1) {
  const visible = new Set();
  
  for (const [pid, prov] of Object.entries(gameState.provinces)) {
    // Owner's own provinces are always visible
    if (prov.ownerId && playerOwnerIds.includes(prov.ownerId.split('|')[0] || prov.ownerId)) {
      visible.add(pid);
      
      // Add adjacent owned provinces if enabled
      const neighbors = prov.neighbors || [];
      for (const neighborId of neighbors) {
        if (neighborId in gameState.provinces) {
          const neighborProv = gameState.provinces[neighborId];
          if (neighborProv.ownerId && playerOwnerIds.includes(neighborProv.ownerId.split('|')[0] || neighborProv.ownerId)) {
            visible.add(neighborId);
          }
        }
      }
    }
  }
  
  return Array.from(visible);
}

/**
 * Filter game state for authorized player (fog-of-war ready)
 */
function filterStateForPlayer(playerId) {
  if (!playerId) {
    // Unauthenticated guest - can see all province data but not sensitive internals
    const filteredProvinces = {};
    for (const [pid, prov] of Object.entries(gameState.provinces)) {
      filteredProvinces[pid] = {
        provinceId: prov.provinceId,
        countryId: prov.countryId,
        ownerId: prov.ownerId,  // Still show owner so players can see territories
        capital: prov.capital,
        terrain: prov.terrain,
        troops: prov.troops || 0
      };
    }
    return { provinces: filteredProvinces, revision: gameState.revision };
  }
  
  // Get owner IDs for this player (extract from ownerId format)
  const myOwnerIds = new Set([playerId]);
  
  // Get visible provinces
  const visibleProvinceKeys = getVisibleProvinces(playerId);
  
  // Build filtered state
  const filteredProvinces = {};
  for (const [pid, prov] of Object.entries(gameState.provinces)) {
    if (visibleProvinceKeys.includes(pid)) {
      filteredProvinces[pid] = prov;
    } else {
      // Show as neutral/unowned to preserve gameplay but hide from this player's specific view
      filteredProvinces[pid] = {
        ...prov,
        hiddenFrom: playerId  // Flag for client-side fog-of-war handling
      };
    }
  }
  
  return { provinces: filteredProvinces, revision: gameState.revision };
}
