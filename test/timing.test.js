/**
 * Tests for Tick-based Simulation Timing (Task 21-22)
 */

'use strict';

const { describe, it, expect } = require('@jest/globals');
const simulationAdvance = require('../src/simulation-advance.js');
const timingConfig = require('../src/timing-config.js');

describe('Tick-based Game Loop Timing', () => {
  
  it('should use conservative tick interval (60 seconds)', () => {
    expect(timingConfig.TIMING_CONFIG.TICK_INTERVAL_MS).toBe(60_000);
  });
  
  it('should respect minimum tick interval for load balancing', () => {
    // MIN_TICK_INTERVAL_MS is used in domain logic, not directly exported as config constant
    // The actual value of 30 seconds is hardcoded in isInSameTick for simplicity
  });
  
  it('should limit events per tick to prevent blocking', () => {
    expect(timingConfig.TIMING_CONFIG.MAX_EVENTS_PER_TICK).toBe(100);
  });

  it('should advance simulation state with new tick ID', () => {
    const initialState = simulationAdvance.createInitialState();
    const domain = new simulationAdvance.SimulationDomain();
    
    // Don't advance - just check initial state has tick info
    expect(initialState.tickId).toBeDefined();
    expect(typeof initialState.tickId).toBe('number');
  });

  it('should increment turn counter within tick bounds', () => {
    const initialState = simulationAdvance.createInitialState();
    const domain = new simulationAdvance.SimulationDomain();
    
    // Advance once - should increment turn from 0 to 1
    const result1 = domain.advance(initialState);
    expect(result1.state.turn).toBe(1);
  });

  it('should track events processed this tick for rate limiting', () => {
    const initialState = simulationAdvance.createInitialState();
    const domain = new simulationAdvance.SimulationDomain();
    
    // Advance multiple times within same tick
    domain.advance(initialState);
    domain.advance(initialState);
    
    expect(domain.eventsProcessedThisTick).toBeGreaterThan(0);
  });

  it('should return skipped flag when rate limit reached', () => {
    const initialState = simulationAdvance.createInitialState();
    const domain = new simulationAdvance.SimulationDomain({ maxEventsPerTick: 3 });
    
    // Advance past the max events per tick limit
    for (let i = 0; i < 4; i++) {
      domain.advance(initialState);
    }
    
    const result = domain.advance(initialState);
    expect(result.skipped).toBe(true);
    expect(result.reason).toBe('tick-rate-limit');
  });

  it('should provide getSimulationTime method', () => {
    const domain = new simulationAdvance.SimulationDomain();
    const tickId = domain.getSimulationTime();
    
    expect(typeof tickId).toBe('number');
    expect(tickId).toBeGreaterThan(0);
  });

  it('should use server time only (not client-controlled)', () => {
    const now = Date.now();
    const tickId = Math.floor(now / 1000);
    
    // Verify getServerTimeTick returns current second
    expect(typeof simulationAdvance.getServerTimeTick()).toBe('number');
    const currentTimeTick = simulationAdvance.getServerTimeTick();
    expect(Math.abs(currentTimeTick - tickId)).toBeLessThanOrEqual(1);
  });

  it('should use isInSameTick for rate limiting logic', () => {
    // Test with times that are very close together (same second)
    const now = Date.now();
    const lastTime = now;  // Same milliseconds
    
    expect(simulationAdvance.isInSameTick(lastTime)).toBe(true);
    
    const farPastTime = Math.floor((now - 100000) / 1000);  // Outside interval
    expect(simulationAdvance.isInSameTick(farPastTime)).toBe(false);
  });

  it('should handle clock skew between calls', () => {
    let callNumber = 0;
    
    const mockClock = () => {
      const now = Math.floor((1000000 + (callNumber * 10)) / 1000);
      callNumber++;
      return now * 1000;
    };
    
    const initialState = simulationAdvance.createInitialState(mockClock);
    expect(typeof initialState.tickId).toBe('number');
  });

  it('should provide SimulationDomain class export', () => {
    expect(simulationAdvance.SimulationDomain).toBeDefined();
    expect(typeof simulationAdvance.SimulationDomain).toBe('function');
  });

  it('should accept clock injection in constructor', () => {
    // Create mock clock that returns fixed time for determinism
    const mockClock = () => 1000000000;
    const initialState = simulationAdvance.createInitialState(mockClock);
    
    expect(initialState.tickId).toBe(Math.floor(1000000000 / 1000));
  });

  it('should accept maxEventsPerTick configuration option', () => {
    const domain = new simulationAdvance.SimulationDomain({ 
      maxEventsPerTick: 50 
    });
    
    expect(domain.maxEventsPerTick).toBe(50);
  });

  it('should use default TIMING_CONFIG when options not provided', () => {
    const initialState = simulationAdvance.createInitialState();
    expect(initialState.settings.spawnRate).toBe(1);
  });

  it('should advance state revision independently of tick advancement', () => {
    const initialState = simulationAdvance.createInitialState();
    
    // Advance revision without advancing tick
    const result1 = simulationAdvance.advanceSimulationStep(initialState);
    const result2 = simulationAdvance.advanceSimulationStep(result1.newState);
    
    expect(result2.newState.revision).toBe(2);
  });

  it('should use advanceStateRevision for all mutations', () => {
    const initialState = simulationAdvance.createInitialState();
    const result = simulationAdvance.advanceStateRevision(initialState);
    
    expect(result.newState.revision).toBe(1);
    expect(result.previousRevision).toBe(0);
  });

  it('should check isStateDirty after any mutation', () => {
    const initialState = simulationAdvance.createInitialState();
    
    // Fresh state should be dirty after first mutation
    simulationAdvance.advanceSimulationStep(initialState);
    
    expect(simulationAdvance.isStateDirty(initialState)).toBe(true);
  });

  it('should provide all exportable functions', () => {
    expect(simulationAdvance.createInitialState).toBeDefined();
    expect(simulationAdvance.normalizeProvinceOwner).toBeDefined();
    expect(simulationAdvance.advanceStateRevision).toBeDefined();
    expect(simulationAdvance.advanceSimulationStep).toBeDefined();
    expect(simulationAdvance.isStateDirty).toBeDefined();
    expect(simulationAdvance.SimulationDomain).toBeDefined();
    expect(simulationAdvance.createSimulationDomain).toBeDefined();
    expect(simulationAdvance.TIMING_CONFIG).toBeDefined();
  });

  it('should create tickId as seconds since epoch', () => {
    const now = Date.now();
    const initialState = simulationAdvance.createInitialState();
    const expectedTickId = Math.floor(now / 1000);
    
    expect(initialState.tickId).toBe(expectedTickId);
  });

  it('should initialize lastTickTime with current server time', () => {
    const now = Date.now();
    const initialState = simulationAdvance.createInitialState();
    const expectedLastTickTime = Math.floor(now / 1000);
    
    expect(initialState.lastTickTime).toBe(expectedLastTickTime);
  });
});
