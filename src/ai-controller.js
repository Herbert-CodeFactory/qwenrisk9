/**
 * QwenRisk9 AI Controller - Manages AI opponent behavior
 */

const gameEngine = require('../src/game-engine.js');

/**
 * Initialize AI opponents at game start
 * Each AI controls 2-4 "super-country" territories
 */
function initializeAI() {
  if (!gameState.provinces) return [];
  
  const aiCount = Math.min(3, Math.floor(gameState.provinces.length / 40)); // ~10% of provinces per AI
  const aiOpponents = [];
  
  for (let i = 0; i < aiCount; i++) {
    // Give each AI a home territory in a strategic region
    let homeProvinceId = null;
    
    // Pick first available province in reasonable geographic distribution
    const provincesByCountry = {};
    for (const [pid, prov] of Object.entries(gameState.provinces)) {
      if (!prov.countryId) continue;
      if (!provincesByCountry[prov.countryId]) {
        provincesByCountry[prov.countryId] = [];
      }
      provincesByCountry[prov.countryId].push({ provinceId: pid, x: prov.x, y: prov.y });
    }
    
    // Select 2-3 country centers per AI
    const aiHomeCountries = Object.keys(provincesByCountry)
      .filter(c => c.length > 1) // Skip single-letter codes like us, uk
      .slice(i * 5, i * 5 + 3);
    
    for (const country of aiHomeCountries) {
      const centerProv = provincesByCountry[country][0];
      if (!homeProvinceId || Math.random() > 0.5 && !gameState.provinces[homeProvinceId]) {
        homeProvinceId = centerProv.provinceId;
        gameState.provinces[homeProvinceId].ownerId = `ai_${i}_temp`;
        gameState.provinces[homeProvinceId].troops = 3; // Start with some troops
      }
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
    return { action: 'recruit', provinceId: ai.homeProvince };
  }
  
  // If combat phase, attack weakest neighbor
  if (gameContext.gameState === 'combat' && myProv.neighbors) {
    let bestTarget = null;
    let weakestStrength = Infinity;
    
    for (const neighborId of myProv.neighbors) {
      const neighbor = gameState.provinces[neighborId];
      if (!neighbor || neighbor.ownerId?.startsWith('ai_')) continue;
      
      // Calculate neighbor strength including potential defense bonus
      const neighborStrength = (neighbor.troops || 0) + 
        (neighbor.countryId === neighbor.ownerId ? 2 : 0);
      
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
