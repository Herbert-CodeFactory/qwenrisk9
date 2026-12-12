/**
 * Game Loop Checkpoint Recovery Tests (Task 27)
 * Tests downtime handling, state checkpointing, and server restart recovery
 */

'use strict';

const GameLoopManager = require('../src/game-loop');

describe('Game Loop - Downtime Handling', () => {
  
  let gameLoop;
  let testCheckpoint = null;
  
  beforeEach(() => {
    // Use shorter intervals for testing
    gameLoop = new GameLoopManager({
      tickRateMs: 100,        // 100ms for faster testing
      resourceCollectionIntervalMs: 500,
      aiDecisionIntervalMs: 500
    });
    
    testCheckpoint = null;
  });
  
  afterEach(() => {
    if (gameLoop) {
      gameLoop.shutdown();
    }
  });

  it('creates checkpoint on shutdown', () => {
    // Simulate some queued events
    global.gameState = { revision: 1 };
    
    const testEvent = {
      type: 'test-action',
      handler: () => ({ success: true }),
      timestamp: gameLoop.getSimulationTime() + 0.5
    };
    
    gameLoop.queueEvent(testEvent);
    gameLoop.currentTickId = 42;
    
    // Shutdown triggers checkpoint
    gameLoop.shutdown();
    
    // Checkpoint was created
    expect(global.gameLoopCheckpoint).toBeTruthy();
    expect(global.gameLoopCheckpoint.simulationTime).toBeDefined();
    expect(global.gameLoopCheckpoint.tickId).toBe(42);
    expect(global.gameLoopCheckpoint.revision).toBe(1);
  });

  it('stores queued events in checkpoint', () => {
    global.gameState = { revision: 5 };
    
    // Queue multiple events
    gameLoop.queueEvent({ type: 'event-a', timestamp: 0.1, priority: 1 });
    gameLoop.queueEvent({ type: 'event-b', timestamp: 0.2, priority: 2 });
    gameLoop.queueEvent({ type: 'event-c', timestamp: 0.3, priority: 3 });
    
    const checkpoint = gameLoop.checkpoint();
    
    expect(checkpoint.queuedEvents).toHaveLength(3);
    expect(checkpoint.queuedEvents[0].type).toBe('event-a');
    expect(checkpoint.queuedEvents[1].type).toBe('event-b');
    expect(checkpoint.queuedEvents[2].type).toBe('event-c');
  });

  it('stores active orders count in checkpoint', () => {
    // Set up some active orders
    const order1 = { type: 'recruit', timestamp: 0, priority: 1 };
    const order2 = { type: 'research', timestamp: 1, priority: 2 };
    
    gameLoop.activeOrders.set('order-1', order1);
    gameLoop.activeOrders.set('order-2', order2);
    
    const checkpoint = gameLoop.checkpoint();
    
    expect(checkpoint.activeOrderCount).toBe(2);
  });

  it('restores from checkpoint correctly', () => {
    global.gameState = { revision: 10 };
    
    // Set up state before checkpoint
    const originalState = {
      simulationTime: 42.5,
      tickId: 100,
      revision: 10,
      queuedEvents: [
        { type: 'e1', timestamp: 0.1, priority: 1 },
        { type: 'e2', timestamp: 0.2, priority: 2 }
      ],
      activeOrderCount: 3
    };
    
    testCheckpoint = originalState;
    global.gameLoopCheckpoint = originalState;
    
    // Restore checkpoint
    const restored = gameLoop.restoreCheckpoint(originalState);
    
    expect(restored.simulationTime).toBe(42.5);
    expect(restored.tickId).toBe(100);
    expect(restored.revision).toBe(10);
    expect(restored.queuedEvents).toHaveLength(2);
  });

  it('returns null for missing checkpoint', () => {
    // Clear any existing global checkpoint first
    delete global.gameLoopCheckpoint;
    
    const checkpoint = gameLoop.getLastCheckpoint();
    
    expect(checkpoint).toBeNull();
  });

  it('checks paused state correctly', () => {
    // Initially not paused
    expect(gameLoop.isPaused()).toBe(false);
    
    // After shutdown (clears intervals), should be paused
    gameLoop.shutdown();
    expect(gameLoop.isPaused()).toBe(true);
  });

  it('preserves checkpoint across calls', () => {
    global.gameState = { revision: 1 };
    
    const cp1 = gameLoop.checkpoint();
    const cp2 = gameLoop.checkpoint();
    
    // Both should reference same global state
    expect(cp1.revision).toBe(cp2.revision);
    expect(global.gameLoopCheckpoint.tickId).toBe(cp2.tickId);
  });

  it('handles checkpoint with empty queues', () => {
    global.gameState = { revision: 0 };
    
    const checkpoint = gameLoop.checkpoint();
    
    expect(checkpoint.queuedEvents).toHaveLength(0);
    expect(checkpoint.activeOrderCount).toBe(0);
    expect(checkpoint.tickId).toBeDefined();
  });

  it('checkpoint includes current simulation time', () => {
    // Force a known time by controlling epoch
    const targetTime = 123.456;
    gameLoop.simulationClockEpoch = Date.now() - (targetTime * 1000);
    
    const checkpoint = gameLoop.checkpoint();
    
    expect(checkpoint.simulationTime).toBeCloseTo(targetTime, 1);
  });

});
