// Simple AI behavior for territory management
class AIBehavior {
  constructor(gameEngine) {
    this.engine = gameEngine;
    this.decisionCache = new Map(); // Cache AI decisions to avoid recalculating
  }

  /**
   * Decide what an AI should do with a province each turn.
   * Returns one of: 'idle', 'recruit', 'attack'
   */
  decideAction(aiOwner, province) {
    const key = `${aiOwner}-${province.provinceId}`;
    
    // Check cache first
    if (this.decisionCache.has(key)) {
      return this.decisionCache.get(key);
    }

    const aiState = this.engine.state.players.find(p => p.id === aiOwner) || 
                     Object.values(this.engine.state.map).find(p => p.ownerId === aiOwner);
    
    if (!aiState) {
      this.decisionCache.set(key, 'idle');
      return 'idle';
    }

    // Simple AI heuristic:
    // 1. If low troops, recruit at home country
    // 2. If strong, attack weakest neighbor
    // 3. Otherwise idle
    
    if (aiState.troops <= 5) {
      const action = this.findHomeProvince(aiOwner);
      if (action) this.decisionCache.set(key, 'idle');
      return 'idle'; // Let it recruit at home
    }

    // Find weakest neighboring province owned by players
    const weakNeighbors = this.engine.getWeakNeighborTargets(province.provinceId);
    
    if (weakNeighbors.length > 0) {
      // Attack the weakest neighbor
      const target = weakNeighbors[0];
      this.decisionCache.set(key, `attack_${target}`);
      return `attack_${target}`;
    }

    // No good targets, idle
    this.decisionCache.set(key, 'idle');
    return 'idle';
  }

  /**
   * Find AI's home province (most valuable territory to recruit from)
   */
  findHomeProvince(aiOwner) {
    const aiTerritories = Object.values(this.engine.state.map).filter(
      p => p.ownerId === aiOwner
    );
    
    // Prefer provinces with few defenders nearby
    if (aiTerritories.length > 0) {
      return aiTerritories[0]; // Just use first available
    }
    return null;
  }

  /**
   * Get list of weak neighbor targets for attack
   */
  getWeakNeighborTargets(provinceId) {
    const province = this.engine.state.map[provinceId];
    if (!province || !province.neighbors) return [];
    
    const neighbors = province.neighbors;
    const targets = [];
    
    for (const neighborId of neighbors) {
      const target = this.engine.state.map[neighborId];
      if (!target) continue;
      
      // Only consider attacking player territories
      if (!this.engine.isPlayerTerritory(target)) continue;
      
      // Prefer territories with few troops and high defense ratio
      const attackRatio = Math.floor(this.engine.getTroopRatio(target));
      
      targets.push({
        id: neighborId,
        troopCount: this.engine.getEffectiveTroopCount(target),
        attackRatio: attackRatio
      });
    }
    
    // Sort by weakest first (low troops, high defense)
    return targets.sort((a, b) => {
      return (b.troopCount - a.troopCount) + (a.attackRatio - b.attackRatio);
    }).slice(0, 2); // Return top 2 weakest targets
  }

  /**
   * Get troop ratio for attack calculation (defensive advantage)
   */
  getTroopRatio(province) {
    const troopCount = this.engine.getEffectiveTroopCount(province);
    return troopCount > 0 ? Math.sqrt(troopCount) : 1;
  }

  /**
   * Get effective troop count including terrain bonuses
   */
  getEffectiveTroopCount(province) {
    let count = this.engine.getTerritoryOwner(province).troops || 0;
    
    // Terrain modifiers (simplified for now)
    if (province.terrain === 'mountain') count *= 1.3;
    if (province.terrain === 'plains') count *= 1.0;
    if (province.terrain === 'jungle') count *= 0.8;
    
    return count;
  }

  /**
   * Calculate attack probability based on troop ratios
   */
  calculateAttackProbability(attacker, defender) {
    const attackerRatio = Math.floor(this.getTroopRatio(attacker));
    const defenderRatio = Math.floor(this.getTroopRatio(defender));
    
    // Attackers are weaker by design
    return Math.max(0.1, attackerRatio / defenderRatio);
  }

  clearCache() {
    this.decisionCache.clear();
  }
}

module.exports = AIBehavior;
