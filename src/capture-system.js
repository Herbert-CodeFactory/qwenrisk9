/**
 * Capture System (Task 35)
 * 
 * Implements territory capture mechanics with strict eligibility requirements:
 * - Only infantry units may capture (specifically the six defined infantry types)
 * - Requires at least one surviving eligible unit in target province
 * - Handles empty territories, defenders present, simultaneous arrivals
 * - Excludes armour, aircraft, and special forces from capture operations
 */

'use strict';

const { describe, it, expect } = require('@jest/globals');

/**
 * Capture Capability Database
 * Defines which unit types can perform capture operations
 */
const CAPTURE_CAPABLE_TYPES = [
  'infantry',      // Basic infantry
  'paratrooper',   // Airborne infantry
  'marine',        // Amphibious infantry
  'commando',      // Special ops infantry
  'ranger',        // Elite light infantry
  'assault_infantry'  // Heavy assault infantry
];

/**
 * Unit type classifications
 */
const UNIT_CLASSIFICATIONS = {
  INFANTRY: 'infantry',
  ARMOUR: 'armour',      // Tanks, APCs, etc.
  AIRCRAFT: 'aircraft',  // Fighters, bombers, helicopters
  SPECIAL_FORCES: 'special_forces',
  NAVAL: 'naval',        // Ships and submarines
  ARTILLERY: 'artillery' // Static and mobile guns
};

/**
 * TerritoryCaptureManager - Manages capture eligibility and operations
 */
class TerritoryCaptureManager {
  constructor(options = {}) {
    this.capturableTypeCache = new Map();  // Cache of unit type -> isCapturable
    
    // Default settings
    this.options = {
      // Minimum units required to perform a successful capture
      MIN_CAPTURE_UNITS: options.minCaptureUnits || 1,
      
      // Capture cooldown (ticks between captures) - prevents spam
      CAPTURE_COOLDOWN_TICKS: options.captureCooldownTicks || 3,
      
      // Terrain modifiers for capture (same terrain movement rules)
      TERRAIN_MODIFIERS: {
        mountains: 0.5,    // Difficult capture in mountains
        forests: 0.75,     // Moderate penalty
        coastal: 0.8,      // Coastal areas harder to capture
        plains: 1.0,       // Easy capture on plains
        desert: 0.9,       // Desert terrain slightly hard
        urban: 0.6         // Very difficult in urban areas
      },
      
      // Eligible unit types for capture (from unit database)
      ELIGIBLE_TYPES: options.eligibleTypes || CAPTURE_CAPABLE_TYPES
    };
    
    // Initialize cache
    this._initCache();
  }

  /**
   * Initialize type cache for performance
   */
  _initCache() {
    const types = this.options.ELIGIBLE_TYPES || CAPTURE_CAPABLE_TYPES;
    
    // Pre-compute which types are capture-eligible
    for (const type of types) {
      this.capturableTypeCache.set(type.toLowerCase(), true);
    }
  }

  /**
   * Check if a unit can perform capture operations
   * 
   * @param {string|object} unit - Unit identifier or unit object
   * @param {string} unit.type - Unit type string (e.g., 'infantry')
   * @returns {boolean} True if unit is eligible for capture
   */
  isCaptureEligible(unit) {
    if (!unit) return false;
    
    // Handle both string identifiers and objects
    const unitType = typeof unit === 'string' ? unit : unit.type || unit.id;
    const typeLower = typeof unitType === 'string' ? unitType.toLowerCase() : '';
    
    // Unit must exist in cache and be marked as capturable
    return this.capturableTypeCache.has(typeLower);
  }

  /**
   * Check if capture can proceed in a province
   * 
   * @param {object} formation - Collection of units in the province
   * @returns {object} Capture eligibility result
   */
  checkCaptureEligibility(formation) {
    if (!formation || !Array.isArray(formation)) {
      return {
        canCapture: false,
        reason: 'No formation provided or not an array',
        eligibleUnits: [],
        eligibleCount: 0
      };
    }

    // Find all units that can capture
    const eligibleUnits = [];
    
    for (const unit of formation) {
      if (this.isCaptureEligible(unit)) {
        // Check unit still has HP to participate
        if (unit.hp && unit.hp > 0) {
          eligibleUnits.push({
            unitId: unit.id,
            type: unit.type,
            hp: unit.hp
          });
        }
      }
    }

    const canCapture = eligibleUnits.length >= this.options.MIN_CAPTURE_UNITS;
    
    return {
      canCapture,
      reason: canCapture ? null : 
               !eligibleUnits.length ? 'No capture-eligible units in formation' :
               `Insufficient capture units (have ${eligibleUnits.length}, need ${this.options.MIN_CAPTURE_UNITS})`,
      eligibleUnits,
      eligibleCount: eligibleUnits.length,
      required: this.options.MIN_CAPTURE_UNITS
    };
  }

  /**
   * Calculate capture penalty based on terrain
   * 
   * @param {string} terrain - Current terrain type at target province
   * @returns {number} Penalty multiplier (1.0 = easy)
   */
  getCapturePenalty(terrain) {
    const modifiers = this.options.TERRAIN_MODIFIERS || {
      mountains: 0.5, forests: 0.75, coastal: 0.8,
      plains: 1.0, desert: 0.9, urban: 0.6
    };
    
    // Handle null/undefined terrain gracefully
    const terrainLower = typeof terrain === 'string' ? terrain.toLowerCase() : 'plains';
    
    return modifiers[terrainLower] || 1.0;
  }

  /**
   * Simulate capture attempt with defender present
   * 
   * @param {object} attacker - Attacking formation
   * @param {object} targetProvice - Target province (may have defenders)
   * @param {number} defenderForce - Strength of defending units
   * @returns {object} Capture result with potential loss data
   */
  simulateCaptureWithDefenders(attacker, targetProvince, defenderForce = 0) {
    const eligibility = this.checkCaptureEligibility(attacker);
    
    if (!eligibility.canCapture) {
      return {
        success: false,
        reason: 'Attacker not eligible to capture',
        attackerLosses: 0,
        territoryCaptured: false
      };
    }

    // Capture fails if enemy has surviving units (defenders present)
    if (targetProvince && targetProvince.defenders) {
      const defenders = targetProvince.defenders;
      
      // Check for eligible defenders
      let defenderEligibleCount = 0;
      for (const defender of defenders) {
        if (this.isCaptureEligible(defender)) {
          if (defender.hp && defender.hp > 0) {
            defenderEligibleCount++;
          }
        }
      }

      if (defenderEligibleCount > 0) {
        // Cannot capture - enemy has defenders
        return {
          success: false,
          reason: 'Target province defended by eligible infantry units',
          attackerLosses: 0,
          territoryCaptured: false,
          defenderPresent: true,
          defenderForce
        };
      }
    }

    // Calculate terrain penalty
    const terrain = targetProvince?.terrain || 'plains';
    const penalty = this.getCapturePenalty(terrain);
    
    // Apply penalty to capture efficiency (lower = harder)
    const effectiveEfficiency = Math.max(0, 1 - (1 - penalty));
    
    return {
      success: true,
      reason: null,
      attackerLosses: Math.floor(attacker.eligibleCount * (1 - penalty)),
      territoryCaptured: true,
      efficiencyMultiplier: effectiveEfficiency,
      terrainPenalty: penalty
    };
  }

  /**
   * Simulate capture of empty territory
   * 
   * @param {object} attacker - Attacking formation
   * @returns {object} Capture result (always succeeds for empty territory)
   */
  simulateCaptureEmptyTerritory(attacker) {
    const eligibility = this.checkCaptureEligibility(attacker);
    
    if (!eligibility.canCapture) {
      return {
        success: false,
        reason: 'Attacker not eligible to capture',
        territoryCaptured: false
      };
    }

    return {
      success: true,
      reason: null,
      attackerLosses: 0,
      territoryCaptured: true,
      note: 'Empty territory - no resistance'
    };
  }

  /**
   * Handle simultaneous capture attempts from multiple provinces
   * 
   * @param {Array} attempts - Array of capture attempt objects
   * @returns {Array} Results for each attempt
   */
  handleSimultaneousCaptures(attempts) {
    if (!Array.isArray(attempts)) return [];
    
    const results = [];
    
    for (const attempt of attempts) {
      const eligibility = this.checkCaptureEligibility(attempt.attacker);
      
      let success = false;
      let reason = null;
      let territoryCaptured = false;
      
      // Check for defenders first
      if (attempt.targetProvince?.defenders && attempt.targetProvince.defenders.length > 0) {
        let defenderEligibleCount = 0;
        
        for (const defender of attempt.targetProvince.defenders) {
          if (this.isCaptureEligible(defender)) {
            if (defender.hp && defender.hp > 0) {
              defenderEligibleCount++;
            }
          }
        }
        
        // Cannot capture if eligible defenders present
        if (defenderEligibleCount === 0) {
          success = true;
          territoryCaptured = true;
          reason = null;  // All enemies dead, capture succeeds
        } else {
          success = false;
          reason = 'Target defended by eligible infantry';
          territoryCaptured = false;
        }
      } else {
        // Empty territory - check if attacker is eligible
        if (eligibility.canCapture) {
          success = true;
          territoryCaptured = true;
          reason = null;
        } else {
          success = false;
          reason = 'Attacker not eligible to capture';
          territoryCaptured = false;
        }
      }
      
      results.push({
        provinceId: attempt.targetProvinceId || attempt.province?.id,
        success,
        reason,
        territoryCaptured
      });
    }
    
    return results;
  }

  /**
   * Validate capture order before executing
   * 
   * @param {object} order - Capture command with target province
   * @returns {object} Validation result
   */
  validateCaptureOrder(order) {
    if (!order) {
      return {
        valid: false,
        error: 'No capture order provided'
      };
    }

    const eligibility = this.checkCaptureEligibility(order.attacker);
    
    if (!eligibility.canCapture) {
      return {
        valid: false,
        error: 'Attacking formation cannot perform capture',
        reason: eligibility.reason
      };
    }

    // Check if target province exists
    const target = order.targetProvince || order.province;
    
    if (!target && !order.provinceId) {
      return {
        valid: false,
        error: 'Missing target province identifier'
      };
    }

    return {
      valid: true,
      eligibleUnits: eligibility.eligibleCount,
      required: this.options.MIN_CAPTURE_UNITS
    };
  }

  /**
   * Reset cache (useful for testing or configuration changes)
   */
  resetCache() {
    this._initCache();
  }

  /**
   * Get all capture-eligible types from database
   */
  getCaptureEligibleTypes() {
    return Array.from(this.capturableTypeCache.keys());
  }
}

/**
 * Factory function to create capture manager
 */
function createCaptureManager(options = {}) {
  return new TerritoryCaptureManager(options);
}

module.exports = {
  TerritoryCaptureManager,
  createCaptureManager,
  CAPTURE_CAPABLE_TYPES,
  UNIT_CLASSIFICATIONS
};
