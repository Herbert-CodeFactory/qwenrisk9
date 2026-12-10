/**
 * QwenRisk9 Game Engine - Core Combat, Turn Logic, and Player Actions
 */

// Module-level state (set by server when importing)
let gameState;

// Export helper to set gameState from server
const setGameState = function(g) { 
  gameState = g || {};
};

exports.setGameState = setGameState;

// Combat resolution function
function resolveAttack(attackerProvinceId, defenderProvinceId) {
  const attacker = gameState.provinces[attackerProvinceId];
  const defender = gameState.provinces[defenderProvinceId];
  
  if (!attacker || !defender) return null;
  
  // Base attack force from attacker's troops minus casualties from other attacks
  const baseAttackForce = Math.max(0, attacker.troops);
  
  // Defense bonus: defender gets +2 troops per their home country province count
  const defenseBonus = defender.countryId === defender.ownerId ? 
    2 : 0; // Home country provinces get extra defenders
  
  // Terrain modifiers
  let attackTerrain = attacker.terrain;
  let defenseTerrain = defender.terrain;
  
  let attackMod = 1;
  let defenseMod = 1;
  
  if (attackTerrain === 'mountain') attackMod *= 0.8; // Mountains favor defense
  if (defenseTerrain === 'mountain') defenseMod *= 1.2;
  
  if (attackTerrain === 'jungle') defenseMod *= 1.1; // Jungle favors defender
  if (defenderTerrain === 'desert') attackMod *= 0.9; // Desert drains attackers
  
  // Combat formula
  const combatModifier = gameState.settings.combatModifier || 0.8;
  
  // Attack strength vs defense strength
  const attackStrength = baseAttackForce * attackMod;
  const defenseStrength = (defender.troops + defenseBonus) * defenseMod;
  
  // Combat ratio determines outcome
  const combatRatio = attackStrength / defenseStrength;
  
  if (combatRatio >= 2.0) {
    // Attacker wins easily
    return {
      winner: attackerProvinceId,
      casualties: Math.max(1, baseAttackForce * 0.3),
      conquered: true
    };
  } else if (combatRatio <= 0.7) {
    // Defender holds
    return {
      winner: defenderProvinceId,
      casualties: Math.max(0, baseAttackForce * 0.5),
      conquered: false
    };
  } else {
    // Close combat - chance-based
    const randomFactor = Math.random();
    if (randomFactor < 0.4) {
      return {
        winner: attackerProvinceId,
        casualties: Math.floor(baseAttackForce * 0.5),
        conquered: true
      };
    } else {
      return {
        winner: defenderProvinceId,
        casualties: Math.floor(baseAttackForce * 0.4),
        conquered: false
      };
    }
  }
}

/**
 * AI Turn - AI takes actions for their controlled provinces
 */
function aiTurn() {
  if (!gameState.provinces) return [];
  
  const results = [];
  const aiProvinces = Object.values(gameState.provinces).filter(
    p => p.ownerId && p.ownerId.startsWith('ai_')
  );
  
  // AI decision priority for each province:
  // 1. If has more than maxTroopsPerDay, attack weakest neighbor
  // 2. Otherwise recruit
  
  for (const prov of aiProvinces) {
    if (!prov || !prov.troops) continue;
    
    const hasEnoughTroops = prov.troops > (gameState.settings.maxTroopsPerDay || 5);
    
    if (!hasEnoughTroops && gameState.gameState === 'idle') {
      // Recruit action
      const maxTroops = gameState.settings.maxTroopsPerDay || 5;
      if (prov.troops < maxTroops) {
        prov.troops++;
        results.push({
          action: 'recruit',
          provinceId: prov.provinceId,
          newTroopCount: prov.troops
        });
      }
    } else if (hasEnoughTroops) {
      // Find weakest neighboring province to attack
      let bestTarget = null;
      let minNeighborStrength = Infinity;
      
      for (const neighborId of prov.neighbors || []) {
        const neighbor = gameState.provinces[neighborId];
        if (!neighbor || neighbor.ownerId?.startsWith('ai_')) continue; // Skip friendly AI
        
        const neighborOwner = neighbor.ownerId || 'neutral';
        const neighborStrength = neighbor.troops || 0;
        
        if (neighborStrength < minNeighborStrength) {
          minNeighborStrength = neighborStrength;
          bestTarget = neighborId;
        }
      }
      
      if (bestTarget) {
        // AI attacks
        const result = resolveAttack(prov.provinceId, bestTarget);
        
        if (result && result.conquered) {
          // Update ownership
          const conqueredProv = gameState.provinces[bestTarget];
          conqueredProv.ownerId = prov.ownerId;
          
          // Attacker's army moves in
          conqueredProv.troops = Math.max(1, result.casualties);
          prov.troops -= result.casualties;
        } else {
          // Defender held - attacker takes casualties
          prov.troops = Math.max(0, prov.troops - result.casualties);
        }
        
        results.push({
          action: 'attack',
          fromProvince: prov.provinceId,
          toProvince: bestTarget,
          result
        });
      }
    }
  }
  
  return results;
}

/**
 * Recruitment phase - spawn new troops for active provinces
 */
function recruitmentPhase() {
  if (!gameState.provinces || gameState.gameState !== 'idle') {
    return 0; // No recruitment outside idle phase
  }
  
  const targetTroopsPerProvince = gameState.settings.spawnRate || 1;
  let recruitedCount = 0;
  
  for (const [provinceId, prov] of Object.entries(gameState.provinces)) {
    if (!prov.ownerId) continue;
    
    // All owned provinces can recruit during idle phase
    const maxTroops = gameState.settings.maxTroopsPerDay || 5;
    if (prov.troops < targetTroopsPerProvince && prov.troops < maxTroops) {
      prov.troops++;
      recruitedCount++;
    }
  }
  
  return recruitedCount;
}

/**
 * Process player recruitment action
 */
function processPlayerRecruitment(provinceId) {
  if (!gameState.provinces[provinceId]) {
    return { success: false, error: 'Invalid province' };
  }
  
  const prov = gameState.provinces[provinceId];
  
  // Check phase - can recruit during idle phase
  if (gameState.gameState !== 'idle') {
    return { success: false, error: 'Cannot recruit - not idle phase' };
  }
  
  // Check troop limit
  const maxTroops = gameState.settings.maxTroopsPerDay || 5;
  if (prov.troops >= maxTroops) {
    return { success: false, error: `At max troops (${maxTroops})` };
  }
  
  prov.troops++;
  
  return { 
    success: true, 
    provinceId, 
    newTroopCount: prov.troops,
    maxTroopsPerDay: maxTroops
  };
}

/**
 * End Turn - Advance to next turn/day
 */
function endTurn() {
  gameState.turn++;
  gameState.day++;
  gameState.gameState = 'combat'; // Allow combat actions
  
  // Reset recruitment limit tracking
  const activeProvinces = Object.values(gameState.provinces).filter(
    p => !p.ownerId?.startsWith('ai_') && p.troops > 0
  );
  
  return {
    newTurn: gameState.turn,
    newDay: gameState.day,
    activePlayerProvinces: activeProvinces.length
  };
}

/**
 * Process player attack action
 */
function processPlayerAttack(attackerProvinceId, defenderProvinceId) {
  if (!gameState.provinces[attackerProvinceId] || 
      !gameState.provinces[defenderProvinceId]) {
    return { success: false, error: 'Invalid provinces' };
  }
  
  const attacker = gameState.provinces[attackerProvinceId];
  const defender = gameState.provinces[defenderProvinceId];
  
  // Check phase - can attack during combat phase
  if (gameState.gameState !== 'combat') {
    return { success: false, error: 'Cannot attack - not combat phase' };
  }
  
  // Prevent attacking friendly territory
  if (attacker.ownerId === defender.ownerId && attacker.ownerId) {
    return { 
      success: false, 
      error: 'Cannot attack friendly territory',
      attacker: attacker.provinceId,
      defender: defender.provinceId
    };
  }
  
  // Attacker needs at least 1 troop to attack
  if (attacker.troops <= 0) {
    return { success: false, error: 'Attacker has no troops' };
  }
  
  const result = resolveAttack(attackerProvinceId, defenderProvinceId);
  
  if (result && result.conquered) {
    // Attacker conquered province - update ownership
    const conqueredProv = gameState.provinces[defenderProvinceId];
    conqueredProv.ownerId = attacker.ownerId;
    
    // Attacker's army moves to conquered territory with casualties remaining
    conqueredProv.troops = Math.max(1, result.casualties);
    
    // Subtract casualties from attacker (subtract from the attacker province itself)
    if (attackerProvinceId !== defenderProvinceId) {
      const homeProvinceIndex = Object.values(gameState.provinces).findIndex(p => 
        p.ownerId === attacker.ownerId && p.provinceId === attackerProvinceId
      );
      if (homeProvinceIndex >= 0) {
        gameState.provinces[Object.keys(gameState.provinces)[homeProvinceIndex]].troops =
          Math.max(0, gameState.provinces[Object.keys(gameState.provinces)[homeProvinceIndex]].troops - result.casualties);
      }
    }
    
    return result;
  } else {
    // Defender held - attacker takes casualties
    const homeProvinceIndex = Object.values(gameState.provinces).findIndex(p => 
      p.ownerId === attacker.ownerId && p.provinceId === attackerProvinceId
    );
    if (homeProvinceIndex >= 0) {
      const homeProv = gameState.provinces[Object.keys(gameState.provinces)[homeProvinceIndex]];
      homeProv.troops = Math.max(0, homeProv.troops - result.casualties);
    }
    
    return result;
  }
}

/**
 * End Turn - Advance to next turn/day
 */
function endTurn() {
  gameState.turn++;
  gameState.day++;
  gameState.gameState = 'combat'; // Allow combat actions
  
  // Run AI actions before giving control back to players
  const aiActions = aiTurn();
  
  return {
    newTurn: gameState.turn,
    newDay: gameState.day,
    phase: gameState.gameState,
    lastAIActions: aiActions
  };
}

/**
 * Expose game functions to API handlers
 */
module.exports = {
  setGameState,
  resolveAttack,
  aiTurn,
  recruitmentPhase,
  endTurn,
  processPlayerRecruitment,
  processPlayerAttack
};
