/**
 * QwenRisk9 AI Controller - Manages AI opponent behavior
 */

// Import resource generation module for resource-aware AI decisions
const ResourceSystem = require('../resource-generation.js');

/**
 * Get strategic province value based on resources and terrain
 */
function calculateProvinceStrategicValue(province) {
  if (!province) return 0;
  
  let baseValue = 1.0;
  
  // Resource bonuses
  const resourceBonuses = {
    'MINERALS': 1.5,
    'FUEL': 1.3,
    'RARE_METALS': 2.0,
    'TECH': 1.1
  };
  
  for (const [type, value] of Object.entries(resourceBonuses)) {
    if (province.resources && province.resources[type]) {
      baseValue *= value ** province.resources[type];
    }
  }
  
  // Terrain bonuses/penalties
  const terrainPenalties = {
    'mountain': 0.9,   // Good for defense
    'jungle': 0.8,     // Hard to traverse
    'desert': 1.0      // Neutral
  };
  
  if (province.terrain && terrainPenalties[province.terrain]) {
    baseValue *= terrainPenalties[province.terrain];
  }
  
  return baseValue;
}

/**
 * Get best resource type for current AI strategy
 */
function getBestResourceForStrategy(currentStrategy) {
  const resourcePriorities = {
    economy: ['MINERALS', 'FUEL'],
    offense: ['RARE_METALS'],
    balanced: ['MINERALS', 'FUEL', 'RARE_METALS']
  };
  
  const priorities = resourcePriorities[currentStrategy] || resourcePriorities.balanced;
  return priorities[Math.floor(Math.random() * priorities.length)];
}

/**
 * QwenRisk9 AI Controller - Manages AI opponent behavior with resource awareness
 */

const gameEngine = require('../src/game-engine.js');

/**
 * Initialize AI opponents at game start - resource-aware home territory selection
 */
function initializeAI() {
  if (!gameState.provinces) return [];
  
  const aiCount = Math.min(3, Math.floor(gameState.provinces.length / 40));
  const aiOpponents = [];
  
  // Collect provinces with resources for better home territory selection
  const resourceProvinces = Object.values(gameState.provinces).filter(
    p => p.resources && Object.keys(p.resources).length > 0
  );
  
  for (let i = 0; i < aiCount; i++) {
    // Give each AI a home territory prioritizing resource-rich provinces
    let homeProvinceId = null;
    
    if (resourceProvinces.length > 0) {
      // Pick from top 30% of strategic value provinces
      const sortedProvinces = resourceProvinces.sort(
        (a, b) => calculateProvinceStrategicValue(b) - calculateProvinceStrategicValue(a)
      ).slice(0, Math.floor(resourceProvinces.length * 0.3));
      
      // Distribute AIs across different regions
      const sortedByGeo = sortedProvinces.sort((a, b) => {
        return (a.x - b.x) + (a.y - b.y);
      });
      
      if (sortedByGeo.length > 0 && !homeProvinceId) {
        // Pick a geographically diverse province for this AI
        const avgX = sortedByGeo.reduce((sum, p) => sum + p.x, 0) / sortedByGeo.length;
        const avgY = sortedByGeo.reduce((sum, p) => sum + p.y, 0) / sortedByGeo.length;
        
        homeProvinceId = sortedByGeo.find(p => {
          return Math.abs(p.x - avgX) > 30 || Math.abs(p.y - avgY) > 30;
        })?.provinceId || sortedByGeo[0].provinceId;
      } else if (sortedByGeo.length > 0 && !homeProvinceId) {
        homeProvinceId = sortedByGeo[0].provinceId;
      }
    }
    
    // Fallback: pick first available province
    if (!homeProvinceId && gameState.provinces) {
      const firstAvailableProvince = Object.values(gameState.provinces).find(
        p => !p.ownerId || p.ownerId?.startsWith('ai_')
      );
      homeProvinceId = firstAvailableProvince?.provinceId;
    }
    aiOpponents.push({
      id: `ai_${i}`,
      name: `${['Alpha', 'Beta', 'Gamma'][i % 3]} AI`,
      homeProvince: homeProvinceId || null,
      difficulty: i === 0 ? 'medium' : 'easy',
      territories: []
    });
  }
  
  return aiOpponents;
}

/**
 * Get research level for an AI opponent based on their territory resources
 */
function calculateMyResearchLevel(aiId) {
  const myTerritories = Object.values(gameState.provinces).filter(
    p => p.ownerId === aiId
  );
  
  if (!myTerritories.length) return 1;
  
  // Average research level from owned provinces
  let totalResources = 0;
  let resourceCount = 0;
  
  for (const prov of myTerritories) {
    if (prov.resources) {
      const techPoints = 
        (prov.resources.minerals || 0) * 0.5 +
        (prov.resources.fuel || 0) * 0.3 +
        (prov.resources.rare_metals || 0) * 0.7 +
        (prov.resources.tech || 0);
      
      totalResources += techPoints;
      resourceCount++;
    }
  }
  
  return Math.max(1, Math.floor(totalResources / resourceCount));
}

/**
 * AI decision making for each turn
 */
function aiDecision(ai, gameContext) {
  const provList = Object.values(gameState.provinces);
  const myTerritories = provList.filter(p => p.ownerId === ai.id);
  
  if (!ai.homeProvince || !gameContext || !myTerritories.length) return null;
  
  // AI actions prioritized:
  // 1. Recruit if not at limit
  // 2. Attack weakest neighbor
  // 3. Defend home territory
  
  const myProv = provList.find(p => p.provinceId === ai.homeProvince);
  if (myProv && !myProv.neighbors) return null;
  
  // Check recruitment first
  const maxTroops = gameContext.settings.maxTroopsPerDay || 5;
  if (myProv.troops < maxTroops && gameContext.gameState === 'idle') {
    // Check if we have access to resource-rich provinces
    const hasResourceAccess = myTerritories.some(
      prov => prov.resources && Object.keys(prov.resources).length > 0
    );
    
    return { 
      action: 'recruit', 
      provinceId: hasResourceAccess ? ai.homeProvince : ai.homeProvince,
      useResources: hasResourceAccess 
    };
  }
  
  // AI resource management - scavenge if needed before attacking
  const myResourceProvinces = myTerritories.filter(
    prov => prov.resources && Object.keys(prov.resources).length > 0
  );
  
  if (myResourceProvinces.length > 0 && gameContext.gameState === 'idle') {
    // Scavenge for better resources before expanding
    const neededResource = getBestResourceForStrategy('balanced');
    const lackingResources = myProv.resources && !myProv.resources[neededResource];
    
    if (lackingResources) {
      return { action: 'scavenge', provinceId: ai.homeProvince };
    }
  }
  
  // If combat phase, attack weakest neighbor (resource-adjacent first)
  if (gameContext.gameState === 'combat' && myProv.neighbors) {
    let bestTarget = null;
    let weakestStrength = Infinity;
    
    for (const neighborId of myProv.neighbors) {
      const neighbor = gameState.provinces[neighborId];
      if (!neighbor || neighbor.ownerId?.startsWith('ai_')) continue;
      
      // Calculate neighbor strength including potential defense bonus
      const neighborStrength = (neighbor.troops || 0) + 
        (neighbor.countryId === neighbor.ownerId ? 2 : 0);
      
      // Check if we have troops to spare for attack
      const availableTroops = myProv.troops - 1; // Keep at least 1 as defense
      if (availableTroops <= 0) continue;
      
      // Prefer attacking provinces that are resource-poor (expand territory)
      let targetPriority = 1.0;
      if (neighbor.resources && Object.keys(neighbor.resources).length === 0) {
        targetPriority *= 0.7; // Expand to get resources
      } else if (targetPriority > 0.8) {
        // Check tech availability for better units
        const myTechLevel = calculateMyResearchLevel(ai.id);
        const unitAvail = UnitsModule.RESEARCH.getAvailableUpgrades(myTechLevel);
        
        // Don't attack if we can't afford the next unit tier we need
        const nextUnitCost = UnitsModule.RESEARCH.getCost(
          Math.max(0, unitAvail.findIndex(u => u === 'tank') + 1) || 3,
          UnitsModule.BALANCE.researchCosts.tank
        );
        
        // Attack only if we have resources for tech progression
        if (myProv.resources && myProv.resources.minerals > 20) {
          targetPriority *= 1.2; // Good to attack with mineral surplus
        } else if (myProv.resources && myProv.resources.fuel > 15) {
          targetPriority *= 1.1;
        }
      }
      
      if (neighborStrength < weakestStrength) {
        weakestStrength = neighborStrength;
        bestTarget = neighborId;
      }
    }
    
    if (bestTarget && myProv.troops > 1) { // Need at least 2 troops to attack
      return { 
        action: 'attack', 
        attackerProvinceId: ai.homeProvince,
        defenderProvinceId: bestTarget
      };
    }
  }
  
  return null;
}

/**
 * Execute AI decisions from all controlled provinces
 */
function processAITurn(aiOpponents) {
  if (!gameState.provinces || gameState.turn === 0 && !aiOpponents.length) {
    aiOpponents = initializeAI();
  }
  
  const results = [];
  
  for (const ai of aiOpponents) {
    // Find AI-controlled provinces
    const myTerritories = Object.values(gameState.provinces).filter(
      p => p.ownerId === ai.id
    );
    
    for (const prov of myTerritories) {
      if (!prov || !prov.neighbors || prov.troops === 0) continue;
      
      const decision = aiDecision(ai, {
        gameState: gameState.gameState,
        settings: gameState.settings
      });
      
      if (decision) {
        results.push(decision);
      }
    }
  }
  
  // Execute any pending actions
  return results;
}

/**
 * AI opponent class
 */
class AIOpponent {
  constructor(config) {
    this.id = config.id || `ai_${Math.random().toString(36).substr(2, 4)}`;
    this.name = config.name || 'Unknown AI';
    this.homeProvince = config.homeProvinceId || null;
    this.difficulty = config.difficulty || 'easy';
    this.territories = [];
  }
  
  getHomeProvince() {
    return gameState.provinces[this.homeProvince];
  }
  
  canAttack() {
    const homeProv = this.getHomeProvince();
    return homeProv && homeProv.neighbors && homeProv.troops > 0;
  }
  
  shouldRecruit() {
    const homeProv = this.getHomeProvince();
    if (!homeProv) return false;
    
    const maxTroops = gameState.settings.maxTroopsPerDay || 5;
    return homeProv.troops < maxTroops && gameState.gameState === 'idle';
  }
}

module.exports = {
  initializeAI,
  processAITurn,
  AIOpponent
};
