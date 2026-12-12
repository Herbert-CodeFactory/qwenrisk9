/**
 * Game State Simulation - Domain Functions with Tick-based Timing (Task 22)
 * 
 * Extracts simulation advance path into testable domain function with injected clock.
 * Updated for conservative tick-based timing per Task 21 decision.
 */

'use strict';

const { TIMING_CONFIG } = require('./timing-config.js');

// State mutation functions - accept optional clock injection for testing
const createInitialState = (clock = Date.now) => ({
  id: 'GAME_' + clock().toString(36).toUpperCase(),
  turn: 0,
  day: 1,
  gameState: 'setup',
  revision: 0,
  tickId: Math.floor(clock() / 1000),  // Initialize with current server time tick
  lastTickTime: Math.floor(clock() / 1000),  // Track for tick boundaries
  eventsProcessedThisTick: 0,  // Rate limiting counter
  provinces: {},
  players: [],
  aiOpponents: [],
  settings: { 
    spawnRate: 1, 
    maxTroopsPerDay: 5, 
    combatModifier: 0.8 
  }
});

const normalizeProvinceOwner = (province, ownerId) => {
  if (!province.ownerId && ownerId) {
    province.ownerId = ownerId;
  }
};

/**
 * Advance state revision counter with tick awareness
 */
const advanceStateRevision = (state) => {
  const previousRevision = state.revision;
  
  // Increment revision on every mutation
  state.revision += 1;
  
  return {
    newState: state,
    previousRevision,
  };
};

/**
 * Check if we're within the same tick (rate limiting)
 * Accepts either seconds or milliseconds - converts to seconds for comparison
 */
const isInSameTick = (lastTickTime) => {
  const now = Math.floor(Date.now() / 1000);
  
  // If input is in milliseconds, convert to seconds
  const lastTime = lastTickTime % 1000 === 0 ? lastTickTime : lastTickTime / 1000;
  
  // Compare seconds, not milliseconds - ticks advance every minute
  return (now - lastTime) < 30;  // Same tick if less than 30 seconds apart
};

/**
 * Advance simulation forward one step (for game loop tick processing)
 */
const advanceSimulationStep = (state) => {
  // Get current revision before advancing
  const previousRevision = state.revision;
  
  // Advance revision counter
  state.revision += 1;
  
  return {
    newState: state,
    previousRevision,
  };
};

const isStateDirty = (state) => {
  return state.revision > 0;
};

// Domain class for tick-based simulation advancement
class SimulationDomain {
  constructor(options = {}) {
    this.clock = options.clock || Date.now;
    this.lastTickTime = Math.floor(this.clock() / 1000);
    this.tickId = Math.floor(this.clock() / 1000);
    
    // Rate limiting configuration
    this.eventsProcessedThisTick = 0;
    this.maxEventsPerTick = options.maxEventsPerTick || TIMING_CONFIG.MAX_EVENTS_PER_TICK;
  }

  /**
   * Advance simulation by one logical tick or increment event within current tick
   * @param {Object} state - Current game state
   * @returns {Object} Updated state with tick info
   */
  advance(state) {
    const currentTickTime = Math.floor(this.clock() / 1000);
    
    // Check if we've moved into a new server time tick
    if (currentTickTime >= this.lastTickTime + 30) {
      // Advance to new tick - increment tickId and reset counters
      this.tickId++;
      this.lastTickTime = currentTickTime;
      this.eventsProcessedThisTick = 0;
      
      // Update state with new tick info
      state.tickId = this.tickId;
      state.lastAdvanceTime = this.clock();
    } else {
      // Still within same tick - increment event counter for rate limiting
      this.eventsProcessedThisTick++;
      
      // Stop if we've processed too many events in this tick (load protection)
      if (this.eventsProcessedThisTick >= this.maxEventsPerTick) {
        return { state, skipped: true, reason: 'tick-rate-limit' };
      }
    }
    
    // Increment game time/turn within the tick
    if (state.turn < 30) {  // Max 30 turns per day/tick
      state.turn += 1;
    }
    
    return { state, tickDelta: this.tickId - (state.tickId || this.tickId) };
  }

  /**
   * Get current simulation time (tick ID) from server authority
   */
  getSimulationTime() {
    return this.tickId;
  }
}

// Factory function for creating domain instances
function createSimulationDomain(options = {}) {
  // Use provided clock or default Date.now
  const testClock = options.clock || Date.now;
  
  return new SimulationDomain({
    initialTickId: Math.floor(testClock() / 1000),
    maxEventsPerTick: options.maxEventsPerTick || TIMING_CONFIG.MAX_EVENTS_PER_TICK,
    clock: testClock
  });
}

// Export functions for testing and use in server.js
module.exports = {
  createInitialState,
  normalizeProvinceOwner,
  advanceStateRevision,
  advanceSimulationStep,
  isStateDirty,
  isInSameTick,
  SimulationDomain,
  createSimulationDomain,
  
  TIMING_CONFIG,
};

// Simple function to get current server time tick for testing
function getServerTimeTick() {
  return Math.floor(Date.now() / 1000);
}

module.exports.getServerTimeTick = getServerTimeTick;
