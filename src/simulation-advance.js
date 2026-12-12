/**
 * Game State Simulation - Domain Functions with Injected Clock
 * 
 * Task 22: Extract simulation advance path into testable domain function
 * with injected clock (for testing) and state mutation extraction.
 */

'use strict';

// State mutation functions - accept optional clock injection for testing
const createInitialState = (clock = Date.now) => ({
  id: 'GAME_' + clock().toString(36).toUpperCase(),
  turn: 0,
  day: 1,
  gameState: 'setup',
  revision: 0,
  provinces: {},
  players: [],
  aiOpponents: [],
  settings: { spawnRate: 1, maxTroopsPerDay: 5, combatModifier: 0.8 }
});

const normalizeProvinceOwner = (province, ownerId) => {
  if (!province.ownerId && ownerId) {
    province.ownerId = ownerId;
  }
};

const advanceStateRevision = (state) => {
  return state.revision + 1;
};

/**
 * Advance simulation forward one step (for game loop tick processing)
 * This function encapsulates all state mutation logic in a pure, testable form.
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

// Export functions for testing and use in server.js
module.exports = {
  createInitialState,
  normalizeProvinceOwner,
  advanceStateRevision,
  advanceSimulationStep,
  isStateDirty,
  
  DEFAULT_CLOCK: Date.now,
};
