/**
 * QwenRisk9 Unit System Constants - Exported for both browser and Node.js
 */

/**
 * Unit Type Definitions
 * Each unit type has specific properties affecting combat and research costs
 */
const UNIT_TYPES = {
  INFANTRY: {
    id: 'infantry',
    name: 'Infantry',
    shortName: 'INF',
    icon: '👟',
    description: 'Basic ground troops with balanced stats',
    basePower: 1.0,
    costMultiplier: 1.0,
    researchCost: 5,
    speed: 1,     // Movement capability
    armor: 1,     // Defensive value
    range: 1,     // Combat range (1 = adjacent only)
    terrainBonus: {
      mountain: -0.2,  // Penalty in mountains
      jungle: -0.3     // Penalty in jungles
    }
  },
  
  CAVALRY: {
    id: 'cavalry',
    name: 'Cavalry',
    shortName: 'CVR',
    icon: '🐎',
    description: 'Fast mobile troops, effective in open terrain',
    basePower: 1.3,
    costMultiplier: 1.4,
    researchCost: 8,
    speed: 2,     // Faster movement
    armor: 0.8,   // Less armored than infantry
    range: 1,
    terrainBonus: {
      mountain: 0,     // Neutral in mountains
      jungle: -0.4     // Poor in jungles (large units)
    }
  },
  
  ARTILLERY: {
    id: 'artillery',
    name: 'Artillery',
    shortName: 'ART',
    icon: '🔫',
    description: 'Heavy weapons with area effect',
    basePower: 1.8,
    costMultiplier: 2.0,
    researchCost: 15,
    speed: 0.7,   // Heavy and slow
    armor: 1.3,   // Well protected
    range: 2,     // Can attack from distance (requires line of sight)
    terrainBonus: {
      mountain: -0.1,  // Small penalty
      jungle: 0        // Neutral in jungles
    }
  },
  
  TANK: {
    id: 'tank',
    name: 'Tank',
    shortName: 'TANK',
    icon: '🚜',
    description: 'Armored vehicles for frontal assaults',
    basePower: 2.2,
    costMultiplier: 3.0,
    researchCost: 25,
    speed: 1.2,
    armor: 2.0,   // High armor
    range: 1,
    terrainBonus: {
      mountain: -0.4,  // Poor in mountains
      jungle: -0.3     // Poor in jungles
    }
  },
  
  AIRBORNE: {
    id: 'airborne',
    name: 'Airborne',
    shortName: 'AIR',
    icon: '✈️',
    description: 'Elite paratroopers, can attack any province with transport',
    basePower: 1.5,
    costMultiplier: 2.5,
    researchCost: 20,
    speed: 3,     // Air mobility (can jump provinces)
    armor: 0.7,   // Light units
    range: 10,    // Global attack via transport
    terrainBonus: {
      mountain: -0.2,
      jungle: -0.2
    }
  }
};

/**
 * Research Tech Tree (simplified hierarchy)
 */
const TECH_TREE = {
  infantry: [
    { level: 1, name: 'Basic Training', cost: 5 },
    { level: 2, name: 'Drill Instructors', cost: 10 },
    { level: 3, name: 'Veteran Units', cost: 20 }
  ],
  
  cavalry: [
    { level: 1, name: 'War Horses', cost: 8 },
    { level: 2, name: 'Cavalry Regiments', cost: 16 },
    { level: 3, name: 'Elite Lancers', cost: 30 }
  ],
  
  artillery: [
    { level: 1, name: 'Field Guns', cost: 15 },
    { level: 2, name: 'Heavy Artillery', cost: 28 },
    { level: 3, name: 'Siege Engines', cost: 45 }
  ],
  
  tank: [
    { level: 1, name: 'Light Tanks', cost: 25 },
    { level: 2, name: 'Medium Tanks', cost: 45 },
    { level: 3, name: 'Heavy Tanks', cost: 70 }
  ],
  
  airborne: [
    { level: 1, name: 'Paratroopers', cost: 20 },
    { level: 2, name: 'Airborne Divisions', cost: 40 },
    { level: 3, name: 'Elite Paratroopers', cost: 65 }
  ]
};

/**
 * Global research level (shared across all provinces)
 */
const GLOBAL_RESEARCH = {
  maxLevel: 10,
  currentLevel: 0,
  researchCostMultiplier: 1.2,  // Each level increases costs
  
  /**
   * Calculate global research cost at current level
   */
  getResearchCost(level) {
    return Math.floor(50 * this.researchCostMultiplier ** (level - 1));
  },
  
  /**
   * Get available unit upgrades based on current research level
   */
  getUpgrades() {
    const unlockedUnits = Object.keys(UNIT_TYPES);
    
    // Higher research unlocks better units and upgrades existing ones
    return unlockedUnits.map(unitId => {
      const unit = UNIT_TYPES[unitId];
      // Max level for this unit = Math.min(10, GLOBAL_RESEARCH.maxLevel - 3)
      const maxUnitLevel = Math.min(3, this.currentLevel);
      
      return {
        ...unit,
        availableLevels: Math.max(0, maxUnitLevel),
        unlocked: true
      };
    });
  }
};

/**
 * Unit balance constants for combat calculations
 */
const BALANCE = {
  // Research costs scale with tech level
  researchBaseCost: 100,
  
  // Unit spawn rates (base troops per turn)
  unitSpawnRates: {
    infantry: 2,   // Spawn rate multiplier vs base troop
    cavalry: 3,
    artillery: 1.5,  // Slower spawning but powerful
    tank: 2.5,
    airborne: 4     // Fast spawning, elite units
  },
  
  // Research costs per level of tech tree
  techCosts: {
    infantry: { base: 5, scale: 1.3 },
    cavalry: { base: 8, scale: 1.25 },
    artillery: { base: 15, scale: 1.4 },
    tank: { base: 25, scale: 1.4 },
    airborne: { base: 20, scale: 1.35 }
  }
};

/**
 * Export module
 */
exports = {
  UNIT_TYPES,
  TECH_TREE,
  GLOBAL_RESEARCH,
  BALANCE,
  
  /**
   * Get unit properties for a given province state
   * @param {Object} province - Province object with ownerId containing unit info
   * @returns {Object} Unit configuration for this territory
   */
  getUnitConfig(province) {
    if (!province || !province.ownerId) return null;
    
    // Parse unit types from province owner state
    const ownerId = province.ownerId;
    const units = {};
    
    // Extract unit counts from ownerId format: "p_xxx|INF:2,CVR:1,ART:1"
    if (typeof ownerId === 'string') {
      // Simple parsing for now - assume base troops + potential unit types
      const parts = ownerId.split('|');
      let baseOwner = '';
      let unitData = '';
      
      if (parts.length > 1) {
        baseOwner = parts[0];
        unitData = parts.slice(1).join('|');
      }
      
      // Parse unit data from format: "INF:2,CVR:1,ART:1"
      const parsedUnits = [];
      if (unitData) {
        for (const pair of unitData.split(',')) {
          const [type, count] = pair.split(':');
          parsedUnits.push({ type, count: parseInt(count) || 0 });
        }
      }
      
      return {
        baseOwnerId: baseOwner,
        units: parsedUnits,
        totalCombatPower: this.calculateUnitPower(parsedUnits)
      };
    }
    
    return { baseOwnerId: ownerId, units: [] };
  },
  
  /**
   * Calculate total combat power from unit roster
   */
  calculateUnitPower(unitsList) {
    if (!unitsList || !Array.isArray(unitsList)) return 1;
    
    let power = 1;
    for (const { type, count } of unitsList) {
      const unit = UNIT_TYPES[type];
      if (unit) {
        power += (count * unit.basePower);
      }
    }
    return power;
  },
  
  /**
   * Get research cost for a specific tech upgrade
   */
  getTechCost(unitId, currentLevel) {
    const techConfig = BALANCE.techCosts[unitId];
    if (!techConfig) return 0;
    
    // Cost scales: base * scale^(level-1)
    return Math.floor(techConfig.base * BALANCE.researchCostMultiplier ** (currentLevel - 1));
  },
  
  /**
   * Check if a tech upgrade is affordable
   */
  canAffordTech(researchLevel, unitId, level) {
    const cost = this.getTechCost(unitId, level);
    return researchLevel >= (level - 1);  // Can afford based on research levels earned
  }
};

// Make available globally for browser use
if (typeof window !== 'undefined') {
  window.QwenRisk9 = window.QwenRisk9 || {};
  window.QwenRisk9.Units = exports;
}

// Module.exports for Node.js require()
module.exports = exports;
