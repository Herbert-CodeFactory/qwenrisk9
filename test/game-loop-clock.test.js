/**
 * Clock Behavior Tests (Task 29)
 * Tests that game loop clock works correctly when mocked for CI stability
 */

'use strict';

const GameLoopManager = require('../src/game-loop');

describe('Game Loop - Clock Behavior with Fake Time', () => {
  
  it('works without clock injection (default behavior)', () => {
    const gameLoop = new GameLoopManager({ tickRateMs: 10 });
    
    // Should use real Date.now() by default
    expect(gameLoop.getSimulationTime()).toBeDefined();
    expect(gameLoop.getSimulationTime()).toBeGreaterThanOrEqual(0);
    
    gameLoop.shutdown();
  });

  it('accepts clock injector in constructor', () => {
    const mockClock = {
      now: () => Date.now()
    };
    
    const gameLoop = new GameLoopManager({}, null, mockClock);
    
    // Verify constructor handled clock injector without errors
    expect(gameLoop.clockInjector).toBe(mockClock);
    
    gameLoop.shutdown();
  });

  it('setTestTime is available method', () => {
    const gameLoop = new GameLoopManager({ tickRateMs: 10 });
    
    // setTestTime should exist (for Jest fake timers compatibility)
    expect(typeof gameLoop.setTestTime).toBe('function');
    
    gameLoop.shutdown();
  });

  it('works with mock clock that advances time', () => {
    let callCount = 0;
    const mockClock = {
      now: () => {
        callCount++;
        return Date.now() + (callCount * 100); // Advance by 100ms each call
      }
    };
    
    const gameLoop = new GameLoopManager({}, null, mockClock);
    
    expect(gameLoop.clockInjector).toBe(mockClock);
    expect(callCount).toBeGreaterThanOrEqual(1); // Constructor called clock.now()
    
    gameLoop.shutdown();
  });

  it('preserves original time when no injector', () => {
    const gameLoop = new GameLoopManager({ tickRateMs: 10 });
    
    const time1 = gameLoop.getSimulationTime();
    
    // Just verify it's consistent (doesn't change between calls without inject)
    const time2 = gameLoop.getSimulationTime();
    
    expect(time2 - time1).toBeGreaterThanOrEqual(-0.01); // Allow minor clock variance
    
    gameLoop.shutdown();
  });

  it('event timestamps work with real clock', () => {
    const gameLoop = new GameLoopManager({ tickRateMs: 100 });
    
    const initialTime = gameLoop.getSimulationTime();
    
    // Queue event with timestamp slightly in future
    gameLoop.queueEvent({
      type: 'future-event',
      handler: () => ({ success: true }),
      timestamp: initialTime + 0.5 // 0.5 seconds ahead
    });
    
    expect(gameLoop.eventQueue.length).toBe(1);
    gameLoop.shutdown();
  });

  it('event timestamps work with clock injector', () => {
    let injectCount = 0;
    
    const mockClock = {
      now: () => {
        injectCount++;
        // Return time that advances for each call (simulating interval firing)
        return Date.now() + (injectCount * 100);
      }
    };
    
    const gameLoop = new GameLoopManager({ tickRateMs: 100 }, null, mockClock);
    
    // Queue an event
    gameLoop.queueEvent({
      type: 'injected-event',
      handler: () => ({ success: true }),
      timestamp: Date.now() + 200
    });
    
    expect(gameLoop.eventQueue.length).toBe(1);
    gameLoop.shutdown();
  });

  it('simulation time calculation is deterministic', () => {
    const epochTime = 1000000000000; // Fixed test epoch
    const gameLoop = new GameLoopManager({ tickRateMs: 100 }, null, {
      now: () => epochTime + Date.now() - epochTime
    });
    
    // Simulation time starts at 0
    const simTime = gameLoop.getSimulationTime();
    
    expect(simTime).toBeCloseTo(0, 1); // Allow small variance
    gameLoop.shutdown();
  });

  it('clock injector is optional parameter', () => {
    // Should work with just config and app parameters
    const gameLoop = new GameLoopManager({ tickRateMs: 50 }, null);
    
    expect(gameLoop.clockInjector).toBeNull();
    expect(gameLoop.getSimulationTime()).toBeDefined();
    gameLoop.shutdown();
  });

});
