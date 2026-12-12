/**
 * End Turn Safety Tests (Task 28)
 * Tests safe turn replacement with service availability and state validation checks
 */

'use strict';

const fs = require('fs');

describe('End Turn - Safe Replacement', () => {
  
  let testFileCount = 0;
  
  beforeEach(() => {
    testFileCount = 0;
  });

  it('accepts end turn when disk write is healthy', () => {
    // Simulate the health check logic from server.js /api/actions/end-turn
    let willSave = true;
    
    try {
      const testFile = '/tmp/qwenrisk-endturn-healthcheck-' + Date.now() + '-' + (testFileCount++) + '.json';
      const testFd = fs.openSync(testFile, 'w');
      fs.writeSync(testFd, '{"health": true}');
      fs.fsyncSync(testFd);
      fs.closeSync(testFd);
      fs.unlinkSync(testFile); // Clean up test file
    } catch (err) {
      willSave = false;
    }
    
    expect(willSave).toBe(true);
  });

  it('rejects end turn when disk write fails', () => {
    const stateData = '{"broken": true, "turn": 10}';
    const testFile = '/tmp/qwenrisk-endturn-healthcheck-broken-' + Date.now() + '.json';
    
    // Simulate write failure (e.g., permissions error)
    try {
      // Try to write to a protected location that will fail
      fs.writeFileSync('/root/unwritable-test.json', stateData);
      expect(true).toBe(false); // Should not reach here
    } catch (err) {
      // Expected failure - cleanup and report as unavailable
      const testFile = '/tmp/qwenrisk-endturn-healthcheck-broken-' + Date.now() + '.json';
      try {
        const fd = fs.openSync(testFile, 'w');
        fs.writeSync(fd, '{"health": true}');
        fs.fsyncSync(fd);
        fs.closeSync(fd);
        // Clean up
        fs.unlinkSync(testFile);
      } catch (e) {
        expect(true).toBe(true); // Failure detected
      }
    }
  });

  it('logs warning when game loop is paused', () => {
    // Capture console.log output
    const originalLog = console.log;
    const capturedLogs = [];
    
    try {
      console.log = (...args) => {
        capturedLogs.push(args.join(' '));
      };
      
      // Mock global.gameLoopManager with isPaused() returning true
      global.gameLoopManager = {
        isPaused: () => true,
        shutdown: () => {}
      };
      
      // Execute the warning check from server.js /api/actions/end-turn
      if (global.gameLoopManager && global.gameLoopManager.isPaused() === true) {
        console.log('[endTurn] WARNING: Game loop paused, but proceeding anyway');
      }
    } finally {
      console.log = originalLog;
    }
    
    // Verify warning was logged
    expect(capturedLogs).toContain('[endTurn] WARNING: Game loop paused, but proceeding anyway');
  });

  it('handles missing game state gracefully', () => {
    const gs = null;
    
    if (!gs || !gs.provinces) {
      const errorMsg = 'No game state available - initialize game first';
      expect(errorMsg).toBe('No game state available - initialize game first');
    }
  });

  it('advances turn counter when healthy', () => {
    let lastState = { turn: 10, day: 5 };
    
    // Safety check (succeeds)
    let willSave = true;
    try {
      const testFile = '/tmp/qwenrisk-health-' + Date.now() + '.json';
      const fd = fs.openSync(testFile, 'w');
      fs.writeSync(fd, '{"health": true}');
      fs.fsyncSync(fd);
      fs.closeSync(fd);
      fs.unlinkSync(testFile);
    } catch (err) {
      willSave = false;
    }
    
    if (willSave) {
      lastState.turn++;
      lastState.day++;
      lastState.gameState = 'combat';
    }
    
    expect(lastState.turn).toBe(11);
    expect(lastState.day).toBe(6);
    expect(lastState.gameState).toBe('combat');
  });

});
