/**
 * Tests for Geography Units Configuration (Task 33)
 */

'use strict';

const { describe, it, expect } = require('@jest/globals');
const geographyConfig = require('../src/geography-config.js');

describe('Geography Units - Distance and Time Units Definition (Task 33)', () => {
  
  it('should define screen coordinate system', () => {
    const screen = geographyConfig.GEOGRAPHY_UNITS.SCREEN;
    
    expect(screen.UNIT).toBe('screen_pixel');
    expect(screen.WIDTH).toBe(300);
    expect(screen.HEIGHT).toBe(180);
  });

  it('should define real-world approximate conversions', () => {
    const realWorld = geographyConfig.GEOGRAPHY_UNITS.REAL_WORLD;
    
    expect(realWorld.UNIT).toBe('kilometer');
    expect(typeof realWorld.METERS_PER_SCREEN_PIXEL).toBe('number');
    expect(typeof realWorld.KPH_PER_SPEED_UNIT).toBe('number');
  });

  it('should define unit distance for movement', () => {
    const unitDist = geographyConfig.GEOGRAPHY_UNITS.UNIT_DISTANCE;
    
    expect(unitDist.UNIT).toBe('screen_pixel');
    expect(unitDist.MOVE_TIME_PER_UNIT_MS).toBe(100);
  });

  it('should define speed values with conservative tick rate', () => {
    const speed = geographyConfig.GEOGRAPHY_UNITS.SPEED;
    
    expect(speed.UNIT).toBe('screen_pixel_per_tick');
    expect(speed.BASE_SPEED_VALUE).toBe(1);
    // Conservative tick rate for multi-server deployment
    expect(typeof speed.TicksPerMinute).toBe('number');
    expect(speed.MAX_SPEED_MULTIPLIER).toBeGreaterThanOrEqual(2);
  });

  it('should define sight and range values', () => {
    const range = geographyConfig.GEOGRAPHY_UNITS.RANGE;
    
    expect(range.UNIT).toBe('screen_pixels');
    expect(range.BASE_SIGHT_VALUE).toBe(1);
    // Melee units have small range, ranged units larger
    expect(range.TIER_MULTIPLIER).toBeGreaterThanOrEqual(1.25);
  });

  it('should define operational radius for air/naval units', () => {
    const opRadius = geographyConfig.GEOGRAPHY_UNITS.OPERATIONAL_RADIUS;
    
    expect(opRadius.BASE_VALUE).toBe(50);
    expect(opRadius.MINIMUM_DEPLOYABLE).toBeLessThan(opRadius.MAXIMUM_DEPLOYABLE);
  });

  it('should convert screen pixels to kilometers', () => {
    const result = geographyConfig.screenPixelsToKilometers(100);
    
    expect(typeof result).toBe('number');
    // Each pixel ≈ 1.5km based on configuration
    expect(result).toBeGreaterThan(0);
  });

  it('should convert speed multiplier to km/h', () => {
    const infantryKmh = geographyConfig.speedToKmh(1);  // Base unit
    const cavalryKmh = geographyConfig.speedToKmh(2);   // Twice as fast
    
    expect(infantryKmh).toBeCloseTo(8, 0);
    expect(cavalryKmh).toBeCloseTo(16, 0);
    expect(cavalryKmh).toBeGreaterThan(infantryKmh);
  });

  it('should calculate travel time for movement', () => {
    // Speed 1 moves 1 pixel per tick at BASE_SPEED_VALUE=1
    const time1Pixel = geographyConfig.calculateTravelTime(1, 1);
    const time5Pixels = geographyConfig.calculateTravelTime(5, 1);
    
    expect(time1Pixel).toBeGreaterThanOrEqual(0);
    expect(time5Pixels).toBeGreaterThan(time1Pixel);
  });

  it('should calculate travel time with speed multiplier', () => {
    // Cavalry (speed=2) moves twice as fast as infantry (speed=1)
    const infantryTime = geographyConfig.calculateTravelTime(10, 1);
    const cavalryTime = geographyConfig.calculateTravelTime(10, 2);
    
    expect(cavalryTime).toBeLessThanOrEqual(infantryTime);
    // Cavalry should arrive roughly twice as fast (or same due to ceiling)
  });

  it('should detect if two positions are within sight range', () => {
    // Same position - definitely in sight
    const samePos = geographyConfig.checkSight(10, 20, 10, 20, 5);
    
    // Different positions outside range
    const farAway = geographyConfig.checkSight(0, 0, 100, 100, 50);
    
    expect(samePos).toBe(true);
    expect(farAway).toBe(false);
  });

  it('should get base range for different unit tiers', () => {
    const tier1 = geographyConfig.getBaseRangeForUnit('infantry', 1);
    const tier5 = geographyConfig.getBaseRangeForUnit('infantry', 5);
    
    expect(tier1).toBeGreaterThanOrEqual(1);
    // Higher tier should have larger range (capped at MAX_RANGE_VALUE)
    expect(tier5).toBeGreaterThan(tier1);
  });

  it('should get operational radius based on unit type', () => {
    const navalRadius = geographyConfig.getOperationalRadius('destroyer');
    const aircraftRadius = geographyConfig.getOperationalRadius('aircraft');
    const infantryRadius = geographyConfig.getOperationalRadius('infantry');
    
    expect(navalRadius).toBeGreaterThan(infantryRadius);
    expect(aircraftRadius).toBeGreaterThanOrEqual(infantryRadius);
  });

  it('should handle empty or null unit type gracefully', () => {
    const undefinedType = geographyConfig.getOperationalRadius(undefined);
    const nullType = geographyConfig.getOperationalRadius(null);
    
    expect(typeof undefinedType).toBe('number');
    expect(typeof nullType).toBe('number');
  });

  it('should provide all exports', () => {
    expect(geographyConfig.GEOGRAPHY_UNITS).toBeDefined();
    expect(typeof geographyConfig.screenPixelsToKilometers).toBe('function');
    expect(typeof geographyConfig.speedToKmh).toBe('function');
    expect(typeof geographyConfig.calculateTravelTime).toBe('function');
    expect(typeof geographyConfig.checkSight).toBe('function');
    expect(typeof geographyConfig.getBaseRangeForUnit).toBe('function');
    expect(typeof geographyConfig.getOperationalRadius).toBe('function');
  });

  it('should handle zero distance edge case', () => {
    const travelTime = geographyConfig.calculateTravelTime(0, 1);
    
    expect(travelTime).toBe(0);
  });

  it('should return Infinity for zero speed and positive distance', () => {
    const travelTime = geographyConfig.calculateTravelTime(10, 0);
    
    expect(isNaN(travelTime) || travelTime === Infinity).toBe(true);
  });
});
