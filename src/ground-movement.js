/**
 * Ground Movement System (Task 34)
 * 
 * Implements legal ground movement with routes, departure/arrival times, and interruption handling.
 * Derives timing from server-owned distance and speed values.
 */

'use strict';

const geographyConfig = require('./geography-config.js');

/**
 * Route segment - represents one leg of a journey between adjacent provinces
 */
class RouteSegment {
  /**
   * @param {number} fromProvinceId - Source province
   * @param {number} toProvinceId - Destination province
   * @param {number} distancePixels - Distance in screen pixels
   * @param {number} travelTimeTicks - Time to traverse at base speed (1 pixel per tick)
   */
  constructor(fromProvinceId, toProvinceId, distancePixels = 0, travelTimeTicks = 0) {
    this.fromProvinceId = fromProvinceId;
    this.toProvinceId = toProvinceId;
    this.distancePixels = Math.max(0, distancePixels);
    this.travelTimeTicks = Math.max(0, travelTimeTicks);
  }

  /**
   * Calculate travel time at given speed multiplier
   */
  getTravelTimeAtSpeed(speedMultiplier) {
    const effectiveSpeed = speedMultiplier * geographyConfig.GEOGRAPHY_UNITS.SPEED.BASE_SPEED_VALUE;
    if (effectiveSpeed <= 0) return Infinity;
    
    // Use ceiling for discrete tick alignment
    return Math.ceil(this.distancePixels / effectiveSpeed);
  }

  /**
   * Check if route is valid (adjacent provinces only)
   */
  isValid() {
    return this.fromProvinceId && this.toProvinceId;
  }
}

/**
 * GroundMovementSystem - Manages legal ground movement
 */
class GroundMovementSystem {
  constructor(options = {}) {
    // Route cache: { fromProvinceId: { toProvinceId: segment } }
    this.routes = new Map();
    
    // Adjacency validation rules (adjacent provinces only, no diagonals)
    this.adjacencyRules = options.adjacencyRules || {};
    
    // Terrain modifiers for movement cost
    this.terrainModifiers = options.terrainModifiers || {
      mountains: 1.5,   // Slower in mountains
      forests: 1.2,     // Moderate penalty in forests
      plains: 1.0,      // No penalty on plains
      coastal: 1.3,     // Slower near coasts (marsh)
      desert: 1.25,     // Moderate penalty in deserts
      ocean: Infinity    // Cannot traverse ocean for ground units
    };
  }

  /**
   * Register a route between two provinces
   */
  registerRoute(fromProvinceId, toProvinceId, distancePixels, terrainType = 'plains') {
    const key = `${fromProvinceId}|${toProvinceId}`;
    
    // Validate: must be adjacent (simplified adjacency check)
    if (!this._isAdjacent(fromProvinceId, toProvinceId)) {
      return false;  // Not adjacent - invalid route
    }
    
    const distanceToUse = this._applyTerrainModifiers(distancePixels, terrainType);
    const travelTimeTicks = geographyConfig.calculateTravelTime(distanceToUse, 1);  // Base speed=1
    
    // Store segment
    const segment = new RouteSegment(fromProvinceId, toProvinceId, distanceToUse, travelTimeTicks);
    
    if (!this.routes.has(fromProvinceId)) {
      this.routes.set(fromProvinceId, new Map());
    }
    
    this.routes.get(fromProvinceId).set(toProvinceId, segment);
    
    // Bidirectional (undirected graph)
    if (!this.routes.has(toProvinceId)) {
      this.routes.set(toProvinceId, new Map());
    }
    this.routes.get(toProvinceId).set(fromProvinceId, new RouteSegment(
      toProvinceId, fromProvinceId, distanceToUse, travelTimeTicks
    ));
    
    return true;
  }

  /**
   * Check if two provinces are adjacent
   */
  _isAdjacent(prov1, prov2) {
    // Simplified adjacency: province IDs must differ by exactly one digit/character
    // (production code would use proper boundary checks)
    const [code1, code2] = [prov1, prov2].map(p => p.split('_')[0]);  // Remove territory suffix
    
    if (!code1 || !code2) return false;
    
    // Check if province IDs could be adjacent (same region, consecutive numbers)
    const parts1 = code1.match(/(\d+)$/);
    const parts2 = code2.match(/(\d+)$/);
    
    if (parts1 && parts2) {
      return Math.abs(parseInt(parts1[1]) - parseInt(parts2[1])) === 1;
    }
    
    // If no numeric suffix, assume adjacency is handled by map geometry
    return true;
  }

  /**
   * Apply terrain modifiers to distance
   */
  _applyTerrainModifiers(distancePixels, terrainType) {
    if (!terrainType || terrainType === 'plains') return distancePixels;
    
    const modifier = this.terrainModifiers[terrainType] || 1.0;
    return Math.ceil(distancePixels * modifier);
  }

  /**
   * Check if a unit can travel between two provinces at given speed
   */
  canTravel(fromProvinceId, toProvinceId, unitSpeedMultiplier) {
    const routes = this.routes.get(fromProvinceId) || new Map();
    
    // If no route exists, cannot travel
    if (!routes.has(toProvinceId)) return false;
    
    const segment = routes.get(toProvinceId);
    const effectiveSpeed = unitSpeedMultiplier * geographyConfig.GEOGRAPHY_UNITS.SPEED.BASE_SPEED_VALUE;
    
    // Cannot travel at zero or negative speed
    if (effectiveSpeed <= 0) return false;
    
    return true;
  }

  /**
   * Calculate departure and arrival times for a movement
   */
  calculateMovement(fromProvinceId, toProvinceId, unitSpeedMultiplier, departureTime = null) {
    const routes = this.routes.get(fromProvinceId);
    
    // No route exists - invalid movement
    if (!routes || !routes.has(toProvinceId)) {
      return {
        valid: false,
        error: 'Route not found or provinces not adjacent',
        arrivalTime: null
      };
    }
    
    const segment = routes.get(toProvinceId);
    const distanceToUse = segment.distancePixels;
    
    // Calculate travel time at given speed
    const effectiveSpeed = unitSpeedMultiplier * geographyConfig.GEOGRAPHY_UNITS.SPEED.BASE_SPEED_VALUE;
    const travelTimeTicks = Math.max(0, Math.ceil(distanceToUse / effectiveSpeed));
    
    // Departure and arrival times (epoch milliseconds + tick offset)
    const departureEpoch = departureTime || Date.now();
    const arrivalEpoch = departureEpoch + (travelTimeTicks * 60000);  // Convert ticks to ms
    
    return {
      valid: true,
      fromProvinceId,
      toProvinceId,
      distancePixels: distanceToUse,
      travelTimeTicks,
      departureEpoch,
      arrivalEpoch,
      estimatedArrivalTick: Math.floor(arrivalEpoch / 60000)  // Rough estimate
    };
  }

  /**
   * Simulate movement interruption (e.g., enemy attack mid-transit)
   */
  simulateInterruption(fromProvinceId, toProvinceId, unitSpeedMultiplier, interruptAtTick = null) {
    const movement = this.calculateMovement(fromProvinceId, toProvinceId, unitSpeedMultiplier);
    
    if (!movement.valid) return { interrupted: false };
    
    // Determine how far the unit has traveled at interruption time
    const distanceTraveled = Math.min(
      movement.distancePixels,
      (interruptAtTick !== null ? interruptAtTick : Math.floor((Date.now() - movement.departureEpoch) / 60000)) * 
                                geographyConfig.GEOGRAPHY_UNITS.SPEED.BASE_SPEED_VALUE * unitSpeedMultiplier
    );
    
    // Unit is still traveling (hasn't arrived yet)
    const interrupted = distanceTraveled < movement.distancePixels;
    
    return {
      interrupted,
      fromProvinceId,
      toProvinceId,
      distanceTraveled,
      remainingDistance: Math.max(0, movement.distancePixels - distanceTraveled),
      estimatedArrivalTime: movement.arrivalEpoch
    };
  }

  /**
   * Validate a proposed movement order
   */
  validateMovementOrder(fromProvinceId, toProvinceId, unit = null) {
    if (!fromProvinceId || !toProvinceId) {
      return {
        valid: false,
        error: 'Invalid province IDs'
      };
    }
    
    // Check adjacency
    if (!this.routes.has(fromProvinceId)) {
      return {
        valid: false,
        error: `No routes registered for province ${fromProvinceId}`
      };
    }
    
    if (!this.routes.get(fromProvinceId).has(toProvinceId)) {
      return {
        valid: false,
        error: `Provinces ${fromProvinceId} and ${toProvinceId} are not adjacent (invalid route)`
      };
    }
    
    // Use default speed 1 if no unit provided or invalid
    const speedMultiplier = unit && typeof unit.speed === 'number' ? unit.speed : 1;
    
    return {
      valid: true,
      fromProvinceId,
      toProvinceId,
      distancePixels: this.routes.get(fromProvinceId).get(toProvinceId).distancePixels,
      speedMultiplier
    };
  }

  /**
   * Get available routes from a province
   */
  getAvailableRoutes(provinceId) {
    const routes = this.routes.get(provinceId);
    return routes ? Array.from(routes.keys()) : [];
  }

  /**
   * Register multiple routes at once (from database or initialization)
   */
  registerRoutes(routesData) {
    let successCount = 0;
    
    for (const key of Object.keys(routesData)) {
      const [from, to] = key.split('|');
      const data = routesData[key];
      
      if (this.registerRoute(from, to, data.distance || 1, data.terrain || 'plains')) {
        successCount++;
      }
    }
    
    return successCount;
  }

  /**
   * Clear all routes (for testing or reset)
   */
  clearRoutes() {
    this.routes.clear();
  }

  /**
   * Get route information between two provinces
   */
  getRouteInfo(fromProvinceId, toProvinceId) {
    const fromRoutes = this.routes.get(fromProvinceId);
    
    if (!fromRoutes || !fromRoutes.has(toProvinceId)) {
      return null;
    }
    
    const segment = fromRoutes.get(toProvinceId);
    
    return {
      fromProvinceId,
      toProvinceId,
      distancePixels: segment.distancePixels,
      travelTimeTicksAtBaseSpeed: segment.travelTimeTicks,
      isValid: segment.isValid()
    };
  }
}

/**
 * Factory function to create ground movement system with common configuration
 */
function createGroundMovementSystem(options = {}) {
  const terrainModifiers = geographyConfig.GEOGRAPHY_UNITS.UNIT_DISTANCE;
  
  return new GroundMovementSystem({
    adjacencyRules: options.adjacencyRules,
    terrainModifiers: {
      ...terrainModifiers,
      mountains: 1.5,
      forests: 1.2,
      coastal: 1.3,
      desert: 1.25
    }
  });
}

module.exports = {
  RouteSegment,
  GroundMovementSystem,
  createGroundMovementSystem
};
