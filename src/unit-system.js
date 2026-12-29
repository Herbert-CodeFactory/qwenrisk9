/**
 * FossRisk Unit System Constants - Exported for both browser and Node.js
 * Phase 3: Added naval units (CORVETTE, DESTROYER, CARRIER)
 */

/**
 * Ground/Air Unit Type Definitions
 */
const GROUND_UNITS = {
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
 * Naval Unit Types (Phase 3)
 */
const NAVAL_UNITS = {
  CORVETTE: {
    id: 'corvette',
    name: 'Corvette',
    shortName: 'COR',
    icon: '⛵',
    description: 'Fast light ships for coastal raids, can attack from ocean provinces',
    basePower: 1.2,
    costMultiplier: 1.8,
    researchCost: 15,
    speed: 3,      // Fast naval movement (faster than infantry on land)
    armor: 0.9,    // Light ships
    range: 4,      // Can attack from ocean provinces
    terrainBonus: {
      ocean: 1.2,  // Bonus in ocean terrain (home ports)
      plains: -0.3 // Penalty away from water
    },
    canAttackFromOcean: true
  },
  
  DESTROYER: {
    id: 'destroyer',
    name: 'Destroyer',
    shortName: 'DES',
    icon: '🚢',
    description: 'Heavy warships for coastal defense and bombardment',
    basePower: 2.0,
    costMultiplier: 2.8,
    researchCost: 35,
    speed: 2.5,   // Standard naval speed
    armor: 1.2,   // Moderate protection
    range: 5,     // Naval cannon range
    terrainBonus: {
      ocean: 1.0,
      coastal: 0.8,
      plains: -0.4
    },
    canAttackFromOcean: true
  },
  
  CARRIER: {
    id: 'carrier',
    name: 'Air Carrier',
    shortName: 'CAR',
    icon: '✈️⚓',
    description: 'Seaborne air power, attacks from any ocean province within range',
    basePower: 3.5,
    costMultiplier: 4.0,
    researchCost: 60,
    speed: 3.0,   // Fast carrier group
    armor: 1.0,
    range: 8,      // Carrier strike range
    terrainBonus: {
      ocean: 1.1,
      coastal: 0.7,
      plains: -0.5
    },
    canAttackFromOcean: true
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
  ],
  
  // Phase 3: Naval research tree (will be added to game engine)
  corvette: [
    { level: 1, name: 'Shipyards', cost: 25 },
    { level: 2, name: 'Naval Academy', cost: 45 },
    { level: 3, name: 'Fleet Command', cost: 80 }
  ],
  
  destroyer: [
    { level: 1, name: 'Warships', cost: 40 },
    { level: 2, name: 'Heavy Cruisers', cost: 75 },
    { level: 3, name: 'Battleships', cost: 120 }
  ],
  
  carrier: [
    { level: 1, name: 'Light Carriers', cost: 60 },
    { level: 2, name: 'Carrier Aircraft Groups', cost: 100 },
    { level: 3, name: 'Super Carriers', cost: 160 }
  ]
};

/**
 * Combined unit types for lookup
 */
const UNIT_TYPES = { ...GROUND_UNITS, ...NAVAL_UNITS };

/**
 * Global research level (shared across all provinces)
 */
const GLOBAL_RESEARCH = {
  maxLevel: 15,
  currentLevel: 0,
  researchCostMultiplier: 1.2,
  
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
      // Max level for this unit based on research progress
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
    airborne: 4,     // Fast spawning, elite units
    corvette: 3,     // Naval spawn rates
    destroyer: 2,
    carrier: 2
  },
  
  // Research costs per level of tech tree
  techCosts: {
    infantry: { base: 5, scale: 1.3 },
    cavalry: { base: 8, scale: 1.25 },
    artillery: { base: 15, scale: 1.4 },
    tank: { base: 25, scale: 1.4 },
    airborne: { base: 20, scale: 1.35 },
    corvette: { base: 25, scale: 1.35 },
    destroyer: { base: 40, scale: 1.35 },
    carrier: { base: 60, scale: 1.4 }
  },
  
  // Naval-specific balance modifiers
  navalBalance: {
    oceanBonusMultiplier: 1.2,
    homePortAdvantage: 1.3,
    coastalDefenseBonus: 1.1
  }
};

/**
 * Resource Types and Generation (Phase 2 Integration)
 * From GAME_DESIGN.md: Terrain-based resource generation with MINERALS, FUEL, RARE_METALS, TECH
 */
const RESOURCES = {
  // Resource types available in terrain
  types: {
    MINERALS: 'minerals',       // Industrial resources for production
    FUEL: 'fuel',               // Energy resources for naval/air units
    RARE_METALS: 'rare_metals', // Advanced tech components
    TECH: 'tech'                // Research advancement points
  },
  
  // Terrain resource yields per turn (multiplied by province size)
  terrainYields: {
    mountain:   { minerals: 3, fuel: 2, rare_metals: 2, tech: 1 },
    jungle:     { minerals: 2, fuel: 4, rare_metals: 3, tech: 1 },
    desert:     { minerals: 1, fuel: 5, rare_metals: 1, tech: 0 },
    plains:     { minerals: 4, fuel: 2, rare_metals: 1, tech: 0 },
    ocean:      { minerals: 3, fuel: 6, rare_metals: 2, tech: 1 },
    coast:      { minerals: 5, fuel: 7, rare_metals: 3, tech: 2 }
  },
  
  // Resource research costs (scaled with difficulty)
  researchCosts: {
    mining:   10,   // Unlocks MINERALS resource generation
    oilTech:  25,   // Unlocks FUEL from coastal/ocean provinces
    metallurgy: 50, // Unlocks RARE_METALS extraction
    science: 100    // Unlocks TECH research points
  },
  
  // Research progression unlocks resources progressively
  resourceUnlockOrder: [
    { level: 0, resources: ['minerals'] },       // Start with basic minerals
    { level: 1, resources: ['minerals', 'fuel'] },     // Industrialization era
    { level: 2, resources: ['minerals', 'fuel', 'rare_metals'] },   // Modern era
    { level: 3, resources: ['all'] }              // Future tech unlocked
  ]
};

// Each unit type becomes available at different tech thresholds.
const unitAvailability = {
  infantry:    0,   // Always available
  cavalry:     1,   // Available after tech level 1
  artillery:   2,   // Available after tech level 2
  tank:        4,   // Heavy armor requires tech 4+
  airborne:    6,   // Advanced mobility at tech 6+
  corvette:    3,   // Naval requires tech 3+ (Phase 3)
  destroyer:   5,
  carrier:     8
};

/**
 * Research system with tech points and unlock progression
 */
const RESEARCH = {
  /**
   * Global research state (per province or global)
   */
  maxLevel: 15,
  startingLevel: 0,
  
  /**
   * Calculate tech level cost based on current level (exponential scaling)
   */
  getCost(currentLevel, baseCost = 10) {
    return Math.floor(baseCost * Math.pow(1.35, currentLevel - 1));
  },
  
  /**
   * Get available upgrades based on current research level
   */
  getAvailableUpgrades(currentLevel) {
    return Object.keys(unitAvailability).filter(type => 
      unitAvailability[type] <= currentLevel
    );
  },
  
  /**
   * Get research progression for a specific unit type
   */
  getTechProgression(unitId, currentLevel) {
    const availability = RESEARCH.getAvailableUpgrades(currentLevel);
    const unlockedLevel = Math.min(currentLevel, unitAvailability[unitId] || currentLevel);
    
    return {
      available: availability.includes(unitId),
      currentLevel: unlockedLevel,
      maxLevel: 3,
      nextCost: RESEARCH.getCost(unlockedLevel + 1)
    };
  },
  
  /**
   * Get total research points earned (for tech tree progression)
   */
  calculateTechPoints(level) {
    // Each level gives diminishing returns for research progress
    const basePoints = 50;
    const decayFactor = 1.2;
    return Math.floor(basePoints * decayFactor ** (level - 1));
  },
  
  /**
   * Get tech points value from resources generated in this turn
   */
  calculateResourceToTechConversion(resources) {
    // Conversion rates: how resource generation translates to tech points
    const conversionRates = {
      minerals: 0.5,   // Slow conversion
      fuel: 0.3,
      rare_metals: 0.7,
      tech: 1.0
    };
    
    let totalTechValue = 0;
    for (const [type, amount] of Object.entries(resources)) {
      if (Object.values(RESOURCES.types).includes(type)) {
        const rate = conversionRates[type] || 0.5;
        totalTechValue += amount * rate;
      }
    }
    
    return Math.floor(totalTechValue);
  }
};

exports = {
  UNIT_TYPES,
  GROUND_UNITS,
  NAVAL_UNITS,
  TECH_TREE,
  GLOBAL_RESEARCH,
  BALANCE,
  RESOURCES,
  RESEARCH,
  
  /**
   * Get unit properties for a given province state
   * @param {Object} province - Province object with ownerId containing unit info
   * @returns {Object} Unit configuration for this territory
   */
  getUnitConfig(province) {
    if (!province || !province.ownerId) return null;
    
    // Parse unit types from province owner ID format
    const ownerId = province.ownerId;
    const units = [];
    
    // Extract unit counts from ownerId format: "p_xxx|INF:2,COR:1,CAR:0"
    if (typeof ownerId === 'string') {
      const parts = ownerId.split('|');
      let baseOwner = '';
      let unitData = '';
      
      if (parts.length > 1) {
        baseOwner = parts[0];
        unitData = parts.slice(1).join('|');
      }
      
      // Parse unit data from format: "INF:2,COR:1,ART:1"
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
        totalCombatPower: this.calculateUnitPower(parsedUnits),
        isNaval: baseOwner?.includes('ocean') || false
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
  },
  
  /**
   * Check if a province is suitable for naval units
   */
  isNavalProvince(province) {
    return province.terrain === 'ocean' || province.terrain === 'coastal';
  },
  
  /**
   * Calculate naval combat modifiers based on terrain
   */
  calculateNavalModifiers(province, unitType) {
    const unit = UNIT_TYPES[unitType];
    if (!unit) return {};
    
    // Base ocean bonus from home port
    let modifier = 1.0;
    
    if (province.terrain === 'ocean') {
      modifier *= unit.terrainBonus.ocean || 1.2;
    } else if (province.terrain === 'coastal') {
      modifier *= unit.terrainBonus.coastal || 0.8;
    }
    
    return {
      powerMultiplier: modifier,
      isAtHomePort: province.terrain === 'ocean',
      canAttackLand: unit.canAttackFromOcean || false
    };
  }
};

// Make available globally for browser use
if (typeof window !== 'undefined') {
  const legacyNamespace = window.QwenRisk9 || {};
  const fossNamespace = window.FossRisk || legacyNamespace;
  if (legacyNamespace !== fossNamespace) {
    Object.keys(legacyNamespace).forEach(key => {
      if (!(key in fossNamespace)) fossNamespace[key] = legacyNamespace[key];
    });
  }
  window.FossRisk = fossNamespace;
  // Keep the historical global as an alias until its compatibility window closes.
  window.QwenRisk9 = fossNamespace;
  window.FossRisk.Units = exports;
}

// Module.exports for Node.js require()
module.exports = exports;
