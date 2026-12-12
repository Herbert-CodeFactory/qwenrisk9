/**
 * Resource generation system for semi-real-time simulation
 */

'use strict';

/**
 * Calculate resource production rate for a province
 * @param {Object} province - Province data from game state
 * @returns {number} Troops to add this tick
 */
function calculateResourceProduction(province) {
  const troopsPerMinute = parseInt(process.env.TROOPS_PER_MINUTE, 10) || 1;
  const populationFactor = Math.max(0.5, province.troops / 2); // Diminishing returns
  return troopsPerMinute * populationFactor;
}

/**
 * ResourceCollector handles automatic troop accumulation
 */
class ResourceCollector {
  constructor() {
    this.tickRateMs = parseInt(process.env.RESOURCE_INTERVAL_MS, 10) || 5 * 60 * 1000;
    this.provinceResources = new Map();
  }

  initialize(provinces) {
    for (const [provinceId, province] of Object.entries(provinces || {})) {
      if (!province.ownerId || !province.troops) continue;
      
      this.provinceResources.set(provinceId, {
        provinceId,
        current: province.troops,
        productionRate: 1 // Troops per tick (5 minutes)
      });
    }
  }

  collectResources(gameState) {
    for (const [provinceId, resourceData] of this.provinceResources.entries()) {
      const province = gameState.provinces?.[provinceId];
      
      if (!province || !province.ownerId || !province.troops) continue;
      
      const toAdd = Math.min(province.troops, resourceData.productionRate);
      if (toAdd > 0) {
        province.troops += toAdd;
        resourceData.current = province.troops;
      }
    }
    
    return {};
  }

  shutdown() {
    console.log('[ResourceCollector] Shutting down');
  }
}

module.exports = { ResourceCollector, calculateResourceProduction };
