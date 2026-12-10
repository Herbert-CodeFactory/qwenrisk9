/**
 * QwenRisk9 Resource Generation Module
 * Phase 2: Economic Resources affecting spawn rates and actions
 */

/**
 * Resource Types and Properties
 */
const RESOURCES = {
  MINERALS: {
    id: 'minerals',
    name: 'Minerals',
    icon: '⛏️',
    baseSpawnMultiplier: 1.5,  // Increases troop spawn rate by 50%
    researchCost: 5,           // Points needed to unlock mining
    levelRange: [0, 5]         // Progress from no mines to full mining operations
  },
  
  FUEL: {
    id: 'fuel',
    name: 'Fuel',
    icon: '⛽',
    baseSpawnMultiplier: 1.3,  // Increases spawn rate by 30%
    researchCost: 8,           // Unlocking fuel extraction
    levelRange: [0, 4]
  },
  
  TECH: {
    id: 'tech',
    name: 'Technology',
    icon: '💡',
    baseSpawnMultiplier: 1.0,  // No spawn bonus but provides research points
    researchCost: 3,           // Low cost tech research
    levelRange: [0, 6]         // Higher research capacity
  },
  
  RARE_METALS: {
    id: 'rare',
    name: 'Rare Metals',
    icon: '⚡',
    baseSpawnMultiplier: 2.0,  // Large spawn bonus (100%)
    researchCost: 35,          // High cost tech development
    levelRange: [0, 4]         // Advanced metallurgy
  }
};

/**
 * Resource Distribution Algorithm
 * Strata-based resource generation to avoid clustering
 */
function generateResources() {
  const stratumCount = 4;      // Number of resource layers
  const provinceCoverage = 35; // % of provinces with resources per stratum
  
  return Array.from({ length: stratumCount }, () => ({
    typeKeys: Object.keys(RESOURCES),
    coverage: Math.floor(Math.random() * 20) + 25,  // 25-45% coverage
    weight: Math.random()     // Weight for random selection
  }));
}

/**
 * Assign resources to provinces randomly but with some clustering
 * @param {Object[]} allProvinces - List of all province IDs
 * @returns {Record<string, number>} Province resource levels
 */
function assignResourcesToProvinces(allProvinces) {
  const strata = generateResources();
  const assignments = {};
  
  for (const layer of strata) {
    const typeKeys = layer.typeKeys.filter(k => k);  // Filter undefined types
    if (typeKeys.length === 0) continue;
    
    // Shuffle provinces and assign to each layer
    const shuffledProvinces = [...allProvinces].sort(() => Math.random() - 0.5);
    const coverageCount = Math.floor(allProvinces.length * (layer.coverage / 100));
    
    for (let i = 0; i < coverageCount && i < shuffledProvinces.length; i++) {
      const provinceId = shuffledProvinces[i];
      const typeKey = layer.typeKeys[Math.min(i, typeKeys.length - 1)];
      
      if (!typeKey) continue;
      
      assignments[provinceId] = {
        ...assignments[provinceId],
        [typeKey]: Math.floor(Math.random() * (RESOURCES[typeKey].levelRange[1])) + 1
      };
    }
  }
  
  // Ensure every province has at least minerals or tech (basic resources)
  const nonResourceProvinces = Object.keys(assignments).filter(pid => {
    const r = assignments[pid];
    return !r.minerals && !r.tech;
  });
  
  for (const pid of nonResourceProvinces.slice(0, Math.floor(allProvinces.length * 0.15))) {
    const existing = assignments[pid] || {};
    existing.minerals = existing.minerals || 2;
    if (!existing.tech) existing.tech = 1;
    assignments[pid] = existing;
  }
  
  return assignments;
}

/**
 * Calculate resource income for a province owner
 * @param {string} ownerId - Owner ID with research level encoded
 * @returns {Object} Resource income totals
 */
function calculateResourceIncome(ownerId) {
  if (!ownerId) return {};
  
  // Parse research level from owner ID format: "playerId|research:N"
  const parts = ownerId.split('|');
  let researchLevel = 1;
  
  for (let i = 1; i < parts.length; i++) {
    const part = parts[i].split(':')[0];
    if (part === 'research') {
      const match = parts[i].match(/research:(\d+)/);
      if (match) researchLevel = parseInt(match[1]);
      break;
    }
  }
  
  // Calculate income based on research level multiplier
  const incomeMultiplier = 1 + (researchLevel - 1) * 0.1;
  
  // Get units from owner ID
  const unitParts = parts.filter(p => p !== 'research').map(p => {
    if (p.includes(':')) return p.split(':');
    return null;
  }).filter(Boolean);
  
  let mineralsIncome = 5;
  let fuelIncome = 3;
  let techIncome = 2;
  let rareMetalsIncome = 0;
  
  // Add bonus from owned provinces with resources
  for (const [type, level] of Object.entries({minerals: 0, fuel: 0, tech: 0, rare: 0})) {
    const match = unitParts.find(p => p[0]?.toLowerCase() === type.toLowerCase());
    if (match && parseInt(match[1]) > 0) {
      // Troops in resource provinces contribute
      const troopCount = parseInt(match[1]);
      const baseIncome = RESOURCES[type]?.baseSpawnMultiplier || 1;
      
      if (type === 'minerals') mineralsIncome += troopCount * 3;
      else if (type === 'fuel') fuelIncome += troopCount * 2;
      else if (type === 'tech') techIncome += troopCount * 1;
    }
  }
  
  return {
    incomeMultiplier,
    minerals: Math.floor(mineralsIncome * incomeMultiplier),
    fuel: Math.floor(fuelIncome * incomeMultiplier),
    tech: Math.floor(techIncome * incomeMultiplier)
  };
}

module.exports = {
  RESOURCES,
  generateResources,
  assignResourcesToProvinces,
  calculateResourceIncome
};
