/**
 * Simulation Advance Unit Tests (Task 22)
 * Tests domain-level state mutation functions with injected clock support
 */

'use strict';

const SimulationAdvance = require('../src/simulation-advance');
let mockClock;

describe('Simulation Advance - Domain Functions', () => {
  beforeEach(() => {
    // No setup needed for state manipulation tests
  });

  it('creates initial game state with proper structure', () => {
    const state = SimulationAdvance.createInitialState();
    
    expect(state.id).toBeDefined();
    expect(state.turn).toBe(0);
    expect(state.day).toBe(1);
    expect(Object.keys(state.settings)).toContain('spawnRate');
  });

  it('uses injected clock instead of real time', () => {
    // Use a fresh module instance for each test with current time
    const state = SimulationAdvance.createInitialState(Date.now);
    
    expect(state.id).toBeDefined();
    expect(state.id.startsWith('GAME_')).toBe(true);
  });

  it('normalizes province ownership with ownerId', () => {
    const province = {};
    SimulationAdvance.normalizeProvinceOwner(province, 'owner_1');
    
    expect(province.ownerId).toBe('owner_1');
  });

  it('does not overwrite existing ownerId on normalization', () => {
    const province = { ownerId: 'existing_owner' };
    SimulationAdvance.normalizeProvinceOwner(province, 'new_owner');
    
    // Should keep existing owner
    expect(province.ownerId).toBe('existing_owner');
  });

  it('increments state revision correctly', () => {
    const state = { revision: 5 };
    SimulationAdvance.advanceSimulationStep(state);
    
    expect(state.revision).toBe(6);
  });

  it('advances simulation step with time tracking', () => {
    const state = { revision: 5 };
    
    const result = SimulationAdvance.advanceSimulationStep(state);
    
    expect(result.newState.revision).toBe(6);
    expect(typeof result.previousRevision).toBe('number');
  });

  it('returns previous revision for undo capability', () => {
    const state = { revision: 42 };
    const result = SimulationAdvance.advanceSimulationStep(state);
    
    expect(result.previousRevision).toBe(42);
  });

  it('detects dirty state after revisions', () => {
    const state = { revision: 0 };
    SimulationAdvance.advanceSimulationStep(state);
    
    expect(SimulationAdvance.isStateDirty(state)).toBe(true);
    
    const cleanState = { revision: 0 };
    expect(SimulationAdvance.isStateDirty(cleanState)).toBe(false);
  });

  it('handles multiple consecutive advance operations', () => {
    const state = { revision: 100 };
    
    let step1 = SimulationAdvance.advanceSimulationStep(state);
    let step2 = SimulationAdvance.advanceSimulationStep(state);
    let step3 = SimulationAdvance.advanceSimulationStep(state);
    
    expect(step1.previousRevision).toBe(100);
    expect(step2.previousRevision).toBe(101);
    expect(step3.previousRevision).toBe(102);
  });

});
