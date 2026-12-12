/**
 * Geography Units Configuration (Task 33)
 * 
 * Defines distance and time units for speed, sight, range calculations.
 * Coordinates are screen pixels; converts to approximate geographic distances.
 */

'use strict';

/**
 * Screen coordinate system
 * The map uses canvas pixels where:
 * - WORLD_WIDTH = 300 (canvas width in logical coordinates)
 * - WORLD_HEIGHT = 180 (canvas height in logical coordinates)
 * 
 * These are NOT screen pixels but scaled coordinates for consistent calculations.
 */

/**
 * Geographic unit definitions
 */
const GEOGRAPHY_UNITS = {
  // Screen coordinate system used by the game
  SCREEN: {
    UNIT: 'screen_pixel',
    WIDTH: 300,   // Canvas width in screen pixels
    HEIGHT: 180,  // Canvas height in screen pixels
    DESCRIPTION: 'Game canvas pixel coordinates'
  },
  
  // Real-world approximate distance (for context)
  REAL_WORLD: {
    UNIT: 'kilometer',
    METERS_PER_SCREEN_PIXEL: 1.5,  // Approximate scaling factor
    MILES_PER_SCREEN_PIXEL: 0.932,
    KPH_PER_SPEED_UNIT: 8,   // Speed 1 ≈ 8 km/h on screen
    MILES_PER_DEGREE_LATITUDE: 69,
    MILES_PER_DEGREE_LONGITUDE: 54.6,  // At mid-latitude (≈30°N)
    DESCRIPTION: 'Approximate real-world equivalent'
  },
  
  // Unit distance for movement calculations
  UNIT_DISTANCE: {
    UNIT: 'screen_pixel',
    VALUE_PER_UNIT: 1,
    MOVE_TIME_PER_UNIT_MS: 100,  // 100ms to move 1 screen pixel at speed=1
    DESCRIPTION: 'Base unit for movement and range calculations'
  },
  
  // Speed values (tick-based)
  SPEED: {
    UNIT: 'screen_pixel_per_tick',
    BASE_SPEED_VALUE: 1,   // Infants base speed in pixels per tick
    TicksPerMinute: 0.6,   // Conservative tick rate for multi-server deployment
    MAX_SPEED_MULTIPLIER: 4,  // Maximum speed bonus (e.g., aircraft)
    MIN_SPEED_MULTIPLIER: 0.5,  // Slowest units
    KPH_PER_SPEED_UNIT: 8,    // Each speed unit ≈ 8 km/h
    DESCRIPTION: 'Units per screen pixel per game tick'
  },
  
  // Sight and Range values
  RANGE: {
    UNIT: 'screen_pixels',
    BASE_SIGHT_VALUE: 1,   // Infants base sight (melee only)
    TIER_MULTIPLIER: 1.5,  // Each tier increases range by 50%
    MAX_RANGE_VALUE: 60,   // Maximum reasonable range in screen pixels
    DESCRIPTION: 'Screen pixels visible/range for combat'
  },
  
  // Operational radius (for air/naval units)
  OPERATIONAL_RADIUS: {
    UNIT: 'screen_pixels',
    BASE_VALUE: 50,        // Aircraft/naval base patrol radius
    MINIMUM_DEPLOYABLE: 30,
    MAXIMUM_DEPLOYABLE: 120,
    DESCRIPTION: 'Maximum distance from home port/airfield'
  },
  
  // Distance conversion helpers
  CONVERSIONS: {
    PIXELS_PER_KILOMETER: 0.67,   // Screen pixels ≈ km (approximate)
    KILOMETERS_PER_PIXEL: 1.5,     // Inverse relationship
    PIXELS_PER_DEGREE_LAT: 3.2,    // Screen pixels per degree of latitude
    PIXELS_PER_DEGREE_LON: 2.8,    // At mid-latitude ~30°N
  }
};

/**
 * Calculate real-world distance from screen coordinates
 * @param {number} dx - Delta X in screen pixels
 * @returns {number} Approximate kilometers
 */
function screenPixelsToKilometers(dx) {
  return dx * GEOGRAPHY_UNITS.CONVERSIONS.KILOMETERS_PER_PIXEL;
}

/**
 * Calculate speed in km/h from game speed value
 * @param {number} speed - Unit's speed multiplier (e.g., infantry=1, cavalry=2)
 * @returns {number} Approximate km/h
 */
function speedToKmh(speed) {
  return speed * GEOGRAPHY_UNITS.SPEED.KPH_PER_SPEED_UNIT;
}

/**
 * Calculate time to travel a distance at given speed
 * @param {number} distance - Distance in screen pixels
 * @param {number} speed - Unit speed multiplier
 * @returns {number} Time in game ticks (rounded up)
 */
function calculateTravelTime(distance, speed) {
  const effectiveSpeed = speed * GEOGRAPHY_UNITS.SPEED.BASE_SPEED_VALUE;
  
  // Edge cases: zero distance arrives instantly, zero speed cannot move
  if (distance <= 0) return 0;
  if (effectiveSpeed <= 0) return Infinity;
  
  // Ceiling to ensure unit arrives at discrete tick
  return Math.ceil(distance / effectiveSpeed);
}

/**
 * Check if two positions are within sight range
 * @param {number} x1, y1 - First position
 * @param {number} x2, y2 - Second position  
 * @param {number} targetRange - Required sight value
 * @returns {boolean}
 */
function checkSight(x1, y1, x2, y2, targetRange) {
  const dx = Math.abs(x2 - x1);
  const dy = Math.abs(y2 - y1);
  const distance = Math.sqrt(dx * dx + dy * dy);
  
  return distance <= targetRange;
}

/**
 * Get base range for a unit type (based on tier)
 */
function getBaseRangeForUnit(typeId, tier = 1) {
  const baseValue = GEOGRAPHY_UNITS.RANGE.BASE_SIGHT_VALUE;
  return Math.min(
    Math.floor(baseValue * Math.pow(GEOGRAPHY_UNITS.RANGE.TIER_MULTIPLIER, tier - 1)),
    GEOGRAPHY_UNITS.RANGE.MAX_RANGE_VALUE
  );
}

/**
 * Get base operational radius for a unit type
 */
function getOperationalRadius(typeId = '') {
  const typeIdLower = typeof typeId === 'string' ? typeId.toLowerCase() : '';
  
  // Naval units have larger operational radii than land units
  if (['corvette', 'destroyer', 'carrier'].includes(typeIdLower)) {
    return Math.floor(GEOGRAPHY_UNITS.OPERATIONAL_RADIUS.BASE_VALUE * 1.8);
  }
  
  // Aircraft based on speed (faster = can patrol further)
  if (typeId === 'aircraft') {
    return GEOGRAPHY_UNITS.OPERATIONAL_RADIUS.BASE_VALUE;
  }
  
  // Infantry/ground units - short operational radius
  return GEOGRAPHY_UNITS.OPERATIONAL_RADIUS.MINIMUM_DEPLOYABLE;
}

module.exports = {
  GEOGRAPHY_UNITS,
  screenPixelsToKilometers,
  speedToKmh,
  calculateTravelTime,
  checkSight,
  getBaseRangeForUnit,
  getOperationalRadius
};
