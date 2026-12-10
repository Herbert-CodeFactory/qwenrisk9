/**
 * QwenRisk9 Resource System - Handles resource generation and collection
 */

// Define resource types available in game
const RESOURCE_TYPES = {
  MINERALS: 'MINERALS',
  FUEL: 'FUEL',
  RARE_METALS: 'RARE_METALS',
  TECH: 'TECH',
  FOOD: 'FOOD'
};

// Resource generation rates per province type
const GENERATION_RATES = {
  mountain: { MINERALS: 3, FUEL: 1, RARE_METALS: 0.5 },
  desert: { MINERALS: 2, FUEL: 2, TECH: 0.5 },
  jungle: { FOOD: 3, TECH: 0.5, MINERALS: 1 },
  coastal: { MINERALS: 2, FUEL: 2, RARE_METALS: 1 },
  ocean: { FUEL: 1, TECH: 0.3 },
  plains: { FOOD: 2, MINERALS: 1, FUEL: 1 }
};

/**
 * Get resource generation rates for a province's terrain
 */
function getTerrainResourceRates(terrain) {
  return GENERATION_RATES[terrain] || { MINERALS: 1, FUEL: 1, RARE_METALS: 0.5 };
}

/**
 * Add resources to a province based on its terrain and existing resources
 */
function addResourcesToProvince(province) {
  if (!province || !province.terrain) return province;
  
  const rates = getTerrainResourceRates(province.terrain);
  
  // Generate new resources (capped at rate value)
  for (const [type, amount] of Object.entries(rates)) {
    // Only generate up to the rate limit
    if (!province.resources || province.resources[type] < amount) {
      if (!province.resources[type]) province.resources[type] = 0;
      
      // Cap at terrain generation rate
      province.resources[type] = Math.min(
        province.resources[type] + 1, 
        Math.floor(amount)
      );
    }
  }
  
  return province;
}

/**
 * Collect resources from a province
 */
function collectResources(provinceId) {
  const province = gameState.provinces[provinceId];
  
  if (!province || !province.resources) return 0;
  
  let collected = 0;
  
  // Calculate income based on resource values
  for (const [type, amount] of Object.entries(province.resources)) {
    const valueMultiplier = {
      MINERALS: 1.5,
      FUEL: 1.2,
      RARE_METALS: 2.0,
      TECH: 1.8,
      FOOD: 0.5
    }[type] || 1.0;
    
    // Convert resources to income (fractional value)
    collected += amount * valueMultiplier;
  }
  
  // Reset province resources after collection (or keep partial for variety)
  if (gameState.gameState === 'combat') {
    for (const type in province.resources) {
      province.resources[type] = Math.floor(province.resources[type] * 0.5);
    }
  }
  
  return collected;
}

/**
 * Initialize resource generation system
 */
function initializeResourceGeneration() {
  const provinces = gameState.provinces || {};
  
  for (const [provId, province] of Object.entries(provinces)) {
    if (province.ownerId && !province.resources) {
      // Apply terrain-based resources
      addResourcesToProvince(province);
    }
  }
}

/**
 * Update resource generation each turn
 */
function updateResourceGeneration() {
  const provinces = Object.values(gameState.provinces || {});
  
  for (const prov of provinces) {
    if (!prov || !prov.ownerId || !prov.terrain) continue;
    
    // Each province generates resources based on terrain
    const rates = getTerrainResourceRates(prov.terrain);
    
    for (const [type, rate] of Object.entries(rates)) {
      // Allow provinces to have some resource variety
      if (!prov.resources[type] || prov.resources[type] < Math.random() * rate) {
        prov.resources[type] = 1;
      }
    }
  }
  
  return provinces.filter(p => p.resources && Object.keys(p.resources).length > 0).length;
}

module.exports = {
  RESOURCE_TYPES,
  GENERATION_RATES,
  getTerrainResourceRates,
  addResourcesToProvince,
  collectResources,
  initializeResourceGeneration,
  updateResourceGeneration
};
