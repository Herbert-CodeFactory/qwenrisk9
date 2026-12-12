/**
 * Resource generation system for semi-real-time simulation
 * 
 * Handles automatic troop accumulation in owned provinces,
 * based on province size and current troop count.
 */

'use strict';

/**
 * Calculate resource production rate for a province
 * @param {Object} province - Province data from game state
 * @param {number} tickIntervalMs - Time interval between resource checks
 * @returns {number} Troops to add this tick
 */
function calculateResourceProduction(province, tickIntervalMs = 5 * 60 * 1000) {
  const troopsPerMinute = 1; // Starting rate, can be increased via research
  const productionTime = tickIntervalMs / 60000; // Convert to minutes
  return Math.floor(productionTime * troopsPerMinute);
}

/**
 * ResourceCollector handles automatic troop accumulation
 */
class ResourceCollector {
  constructor() {
    this.tickRateMs = 5 * 60 * 1000; // Default: 5 minute intervals
    this.lastTick = Date.now();
    
    // Track resources by province ID
    this.provinceResources = new Map(); // provinceId -> { current, max, productionRate }
  }

  /**
   * Initialize resource tracking for a set of provinces
   */
  initialize(provinces) {
    for (const [provinceId, province] of Object.entries(provinces || {})) {
      if (!province.ownerId || !province.troops) continue;
      
      // Start with minimal production rate tied to current troops
      this.provinceResources.set(provinceId, {
        provinceId,
        current: province.troops,
        max: null, // Unlimited for now
        productionRate: 1 // Troops per 5-minute interval
      });
    }
  }

  /**
   * Collect resources for all active provinces
   */
  collectResources(gameState, tickIntervalMs = this.tickRateMs) {
    const now = Date.now();
    
    for (const [provinceId, resourceData] of this.provinceResources.entries()) {
      // Check if this province still exists and is owned by a player
      const province = gameState.provinces?.[provinceId];
      
      if (!province || !province.ownerId || 
          typeof province.ownerId !== 'string' || 
          /^p_/.test(province.ownerId) === false) {
        // Province no longer owned by this player (AI or empty)
        continue;
      }
      
      // Calculate resources to collect
      const collectionRate = Math.floor(
        resourceData.productionRate / 5 // Convert from per-5-min to per-tick
      );
      
      let troopsToAdd = 0;
      if (collectionRate > 0) {
        troopsToAdd = province.troops + collectionRate - this.maxTroops[provinceId];
      }
      
      // Actually update the troop count
      const actualTroopsToAdd = Math.min(province.troops, troopsToAdd);
      if (actualTroopsToAdd > 0) {
        province.troops += actualTroopsToAdd;
        this.provinceResources.set(provinceId, {
          ...resourceData,
          current: province.troops
        });
      }
    }
    
    return { tickRateMs, now };
  }

  /**
   * Reset production rates (useful after research changes)
   */
  resetProductionRates() {
    for (const [provinceId, resourceData] of this.provinceResources.entries()) {
      // Re-tie production rate to current state
      resourceData.productionRate = 1;
    }
  }

  /**
   * Get resource status for a specific province
   */
  getProvinceStatus(provinceId) {
    const data = this.provinceResources.get(provinceId);
    if (!data) return null;
    
    return {
      provinceId,
      current: data.current,
      max: data.max,
      productionRate: data.productionRate,
      tickIntervalMs: this.tickRateMs
    };
  }

  /**
   * Pause resource collection for a province
   */
  pauseCollection(provinceId) {
    const data = this.provinceResources.get(provinceId);
    if (data) {
      data.productionRate = 0;
    }
  }

  /**
   * Resume resource collection for a province
   */
  resumeCollection(provinceId) {
    const data = this.provinceResources.get(provinceId);
    if (data) {
      data.productionRate = 1;
    }
  }

  /**
   * Shutdown
   */
  shutdown() {
    console.log('[ResourceCollector] Shutting down');
  }
}

module.exports = {
  ResourceCollector,
  calculateResourceProduction
};
