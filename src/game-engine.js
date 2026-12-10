/**
 * QwenRisk9 Game Engine - Core Combat and Turn Logic
 */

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
  if (!gameState.provinces) return;
  
  const aiProvinces = Object.values(gameState.provinces).filter(
    p => p.ownerId && p.ownerId.startsWith('ai_')
  );
  
  // Simple AI: each AI province with troops may attack weakest neighbor or recruit
  for (const prov of aiProvinces) {
    if (!prov || !prov.troops) continue;
    
    // AI decision priority:
    // 1. If has more than maxTroopsPerDay, attack
    // 2. Otherwise recruit
    const hasEnoughTroops = prov.troops > (gameState.settings.maxTroopsPerDay || 5);
    
    if (!hasEnoughTroops && gameState.gameState === 'idle') {
      // Recruit action
      return;
    } else if (hasEnoughTroops) {
      // Find weakest neighboring province to attack
      let bestTarget = null;
      let minNeighborStrength = Infinity;
      
      for (const neighborId of prov.neighbors || []) {
        const neighbor = gameState.provinces[neighborId];
        if (!neighbor || neighbor.ownerId?.startsWith('ai_')) continue; // Skip friendly AI
        
        const neighborOwner = neighbor.ownerId || 'neutral';
        
        // Prefer attacking weaker opponents
        const neighborStrength = neighbor.troops || 0;
        
        if (neighborStrength < minNeighborStrength) {
          minNeighborStrength = neighborStrength;
          bestTarget = neighborId;
        }
      }
      
      if (bestTarget) {
        // AI attacks
        return performAiAttack(prov, bestTarget);
      }
    }
  }
}

function performAiAttack(attackerProvinceId, defenderProvinceId) {
  const result = resolveAttack(attackerProvinceId, defenderProvinceId);
  
  if (result && result.conquered) {
    // AI conquered province - update ownership
    const conqueredProv = gameState.provinces[defenderProvinceId];
    conqueredProv.ownerId = `ai_${Math.random().toString(36).substr(2, 5)}_temp`;
    
    // Move troops to conquered territory (attacker's army moves in)
    conqueredProv.troops = result.casualties;
    attackerProvinceId.troops -= result.casualties;
  }
  
  return result;
}

/**
 * Recruitment phase - spawn new troops for active provinces
 */
function recruitmentPhase() {
  if (!gameState.provinces || gameState.gameState !== 'idle') return;
  
  // Each owned province with a "home country" gets to recruit
  const targetTroopsPerProvince = gameState.settings.spawnRate || 1;
  
  for (const [provinceId, prov] of Object.entries(gameState.provinces)) {
    if (!prov.ownerId) continue;
    
    // Provinces controlled by active players or AI can recruit
    if (!prov.ownerId.startsWith('ai_')) continue; // Only AI recruits in idle state
    
    if (prov.troops < targetTroopsPerProvince) {
      prov.troops++;
    }
  }
  
  return Object.values(gameState.provinces).filter(p => p.ownerId && !p.ownerId.startsWith('ai_')).length;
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
 * Process player attack (HTTP API caller)
 */
function processPlayerAttack(attackerId, defenderId) {
  const result = resolveAttack(attackerId, defenderId);
  
  if (result) {
    // Apply combat results
    if (result.conquered && gameState.provinces[defenderId]) {
      gameState.provinces[defenderId].ownerId = attackerId;
      gameState.provinces[defenderId].troops = result.casualties;
    } else if (result.conquered) {
      // Attacker loses the province
      gameState.provinces[attackerId].ownerId = null;
      gameState.provinces[attackerId].troops -= result.casualties;
    }
  }
  
  return result;
}

/**
 * Process player recruitment (HTTP API caller)
 */
function processPlayerRecruitment(provinceId) {
  const prov = gameState.provinces[provinceId];
  
  if (!prov || prov.ownerId?.startsWith('ai_') || gameState.gameState !== 'idle') {
    return { success: false, message: 'Invalid action' };
  }
  
  const maxTroops = gameState.settings.spawnRate || 1;
  
  if (prov.troops < maxTroops) {
    prov.troops++;
    return { 
      success: true, 
      troops: prov.troops, 
      remaining: maxTroops - prov.troops 
    };
  }
  
  return { 
    success: false, 
    message: 'Daily recruitment limit reached',
    current: prov.troops,
    max: maxTroops
  };
}

/**
 * Process player end-turn action
 */
function processEndTurn() {
  if (gameState.turn === 0) {
    // First turn - just advance
    gameState.gameState = 'combat';
  } else {
    const result = endTurn();
    return result;
  }
  
  return { success: true, newTurn: gameState.turn };
}

/**
 * Expose game functions to API handlers
 */
exports.resolveAttack = resolveAttack;
exports.aiTurn = aiTurn;
exports.recruitmentPhase = recruitmentPhase;
exports.endTurn = endTurn;
exports.processPlayerAttack = processPlayerAttack;
exports.processPlayerRecruitment = processPlayerRecruitment;
exports.processEndTurn = processEndTurn;
