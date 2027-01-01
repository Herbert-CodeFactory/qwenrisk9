/**
 * Explicit Unit Instance System (Task 32)
 * 
 * Separates unit identity from owner ID encoding by creating explicit unit objects
 * with proper IDs, HP, formations, locations, and orders.
 */

'use strict';

const UnitCapabilities = require('../public/js/unit-capabilities');

/**
 * Default unit type definitions (fallback when UNIT_TYPES not available)
 */
const DEFAULT_UNITS = {
  infantry: { id: 'infantry', maxHp: UnitCapabilities.getUnitSpec('infantry').maxHp, basePower: 1.0 },
  cavalry: { id: 'cavalry', maxHp: 8, basePower: 1.3 },
  artillery: { id: 'artillery', maxHp: 12, basePower: 1.5 },
  armor: { id: 'armor', maxHp: 6, basePower: 1.8 },
  aircraft: { id: 'aircraft', maxHp: 4, basePower: 2.0 },
  missile: { id: 'missile', maxHp: 3, basePower: 1.9 },
  corvette: { id: 'corvette', maxHp: 5, basePower: 1.2 },
  destroyer: { id: 'destroyer', maxHp: 8, basePower: 1.5 },
  carrier: { id: 'carrier', maxHp: 15, basePower: 2.0 }
};

/**
 * Get unit definition by ID or return infantry as default
 */
function getUnitDefinition(typeId) {
  return DEFAULT_UNITS[typeId] || DEFAULT_UNITS['infantry'];
}

/**
 * Create an explicit unit instance with full properties
 * @param {Object} options - Unit creation options (can be null/undefined)
 * @returns {Object} Fully constructed unit object
 */
function createUnitInstance(options = {}) {
  const unitType = (options.typeId || 'infantry');
  const baseDef = getUnitDefinition(unitType);
  
  // Safely extract optional values with defaults
  const providedHp = options.hp != null ? options.hp : undefined;
  const hp = Math.floor(providedHp ?? baseDef.maxHp);
  const providedAttackValue = options.attackValue != null ? options.attackValue : 1;
  const providedDefenseValue = options.defenseValue != null ? options.defenseValue : 1;
  const providedAbilities = options.abilities || [];
  
  return {
    // Unique unit identifier (not to be confused with owner ID)
    id: `unit_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`,
    
    // Owner reference - separate from unit identity
    ownerId: options.ownerId || null,
    
    // Province location
    provinceId: options.provinceId || null,
    
    // Unit properties
    type: unitType,
    typeId: unitType,
    
    // HP calculation (already computed above)
    hp,
    maxHp: baseDef.maxHp,
    
    // Alive status is derived from the stored hit points.
    isAlive: hp > 0,
    
    // Combat properties (defaults from definition or overrides)
    attackValue: providedAttackValue,
    defenseValue: providedDefenseValue,
    
    // Formation group ID
    formationId: options.formationId || null,
    
    // Orders and status
    orders: [],
    isOrdered: false,
    status: 'idle',
    
    // Terrain bonus tracking
    terrainBonus: 1,
    
    // Movement timing
    arrivedAt: null,
    departTime: options.departTime || null,
    
    // Abilities
    abilities: providedAbilities,
    
    // Location coordinates (for future positioning)
    x: null,
    y: null,
    
    // Metadata
    createdAt: Date.now(),
  };
}

/**
 * Create a formation of units for a province
 */
function createFormation(provinceId, ownerId, unitCounts = {}) {
  const formationId = `formation_${provinceId}_${Date.now()}`;
  const units = [];
  const baseOwner = ownerId || 'neutral';
  
  // Generate units based on counts
  for (const [unitType, count] of Object.entries(unitCounts)) {
    if (count > 0 && typeof count === 'number') {
      for (let i = 0; i < count; i++) {
        const def = getUnitDefinition(unitType);
        units.push(createUnitInstance({
          ownerId: baseOwner,
          provinceId: provinceId,
          typeId: unitType,
          hp: Math.floor(Math.random() * 5) + 1, // Random HP for variety
          formationId: formationId
        }));
      }
    }
  }
  
  return {
    formationId,
    ownerId: baseOwner,
    provinceId,
    units,
    totalHp: units.reduce((sum, u) => sum + u.hp, 0),
    unitCount: units.length
  };
}

/**
 * Get all units for an owner from a list
 */
function getUnitsByOwnerId(unitList, ownerId) {
  return (unitList || []).filter(u => u.ownerId === ownerId);
}

/**
 * Get province's formation from its units
 */
function getProvinceFormation(units) {
  if (!units || units.length === 0) return null;
  
  const provinceUnits = units.filter(u => u.provinceId && u.formationId);
  return {
    provinceId: provinceUnits[0]?.provinceId,
    units: provinceUnits,
    count: provinceUnits.length
  };
}

/**
 * Check if a unit has any orders pending
 */
function hasOrders(unit) {
  return unit && (unit.isOrdered || unit.orders?.length > 0);
}

/**
 * Add order to a unit
 */
function addOrder(unit, order) {
  if (!unit || !unit.orders) return false;
  
  unit.isOrdered = true;
  unit.status = 'busy';
  unit.orders.push({
    id: `order_${Date.now()}_${Math.random().toString(36).substring(2, 4)}`,
    type: order.type || 'unknown',
    target: order.target || null,
    issuedAt: Date.now(),
    completesAt: null,
  });
  
  return true;
}

/**
 * Complete a unit's orders and restore to idle
 */
function completeOrders(unit) {
  if (!unit || !unit.orders) return false;
  
  // Remove completed orders
  const remainingOrders = unit.orders.filter(o => !o.completed);
  
  if (remainingOrders.length !== unit.orders.length) {
    unit.orders = remainingOrders;
    unit.isOrdered = remainingOrders.length > 0;
    unit.status = remainingOrders.length > 0 ? 'busy' : 'idle';
    return true;
  }
  
  return false;
}

module.exports = {
  createUnitInstance,
  createFormation,
  getUnitsByOwnerId,
  getProvinceFormation,
  hasOrders,
  addOrder,
  completeOrders,
  DEFAULT_UNITS
};
