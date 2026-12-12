/**
 * Semi-real-time Game Loop - Tick-based Design (Task 21)
 * 
 * Design Decision: Tick-based simulation with conservative timing
 * 
 * Rationale: Infrastructure will run hundreds of servers with thousands of players.
 * Conservative choice prioritizes stability over aggressive tick speed.
 */

'use strict';

const fs = require('fs');

// ============================================================================
// GAME LOOP TIMING CONFIGURATION (Task 21)
// ============================================================================

/**
 * Timing Configuration for Tick-based Game Loop
 * 
 * All values are conservative for multi-server, high-concurrency deployment.
 */
const TIMING_CONFIG = {
  // Simulation tick interval in milliseconds
  // Conservative: 60 seconds allows server to handle load without racing conditions
  TICK_INTERVAL_MS: 60_000,
  
  // Maximum number of events processed per tick (to prevent single tick from blocking)
  MAX_EVENTS_PER_TICK: 100,
  
  // Tick ID counter - starts at epoch for deterministic ordering
  INITIAL_TICK_ID: Math.floor(Date.now() / 1000),
  
  // Minimum time between consecutive ticks (for load balancing across multiple servers)
  MIN_TICK_INTERVAL_MS: 30_000,
  
  // Number of simulation steps per tick for partial updates
  STEPS_PER_TICK: 60,
  
  // Combat cadence - number of combat resolution intervals within a tick
  COMBAT_INTERVALS_PER_TICK: 10,
};

/**
 * Get current tick ID from authoritative server time
 * Uses system clock only - clients cannot influence tick progression
 */
function getServerTimeTick() {
  return Math.floor(Date.now() / 1000);
}

/**
 * Check if elapsed time justifies next tick
 * Prevents rapid-fire ticks and allows load distribution
 */
function isTickReady(lastTickTime) {
  const now = getServerTimeTick();
  return (now - lastTickTime) >= TIMING_CONFIG.MIN_TICK_INTERVAL_MS;
}

/**
 * Advance simulation to next logical tick time
 * Returns the new current tick ID
 */
function advanceToNextTick(currentTickId) {
  // For testing: can be overridden with injectable clock
  return Math.max(currentTickId + 1, getServerTimeTick());
}

// Export timing configuration for other modules
module.exports = {
  TIMING_CONFIG,
  getServerTimeTick,
  isTickReady,
  advanceToNextTick,
};
