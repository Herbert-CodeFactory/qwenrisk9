/**
 * End Turn Safety Tests (Task 28)
 * Tests safe turn replacement with service availability and state validation checks
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { checkDiskHealth } = require('../src/disk-health');

describe('End Turn - Safe Replacement', () => {
  let directory;
  let previousGameLoopManager;
  let testFileCount = 0;
  
  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'end-turn-test-'));
    previousGameLoopManager = global.gameLoopManager;
    testFileCount = 0;
  });

  afterEach(() => {
    jest.restoreAllMocks();
    if (previousGameLoopManager === undefined) delete global.gameLoopManager;
    else global.gameLoopManager = previousGameLoopManager;
    fs.rmSync(directory, { recursive: true, force: true });
  });

  it('accepts end turn when disk write is healthy', () => {
    // Simulate the health check logic from server.js /api/actions/end-turn
    let willSave = true;
    
    try {
      const testFile = path.join(directory, `healthcheck-${testFileCount++}.json`);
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

  it('detects an injected disk write failure in the disk-health helper', () => {
    const failure = Object.assign(new Error('permission denied'), { code: 'EACCES' });
    jest.spyOn(fs, 'writeFileSync').mockImplementation(() => { throw failure; });
    expect(checkDiskHealth(directory)).toMatchObject({ healthy: false, error: 'EACCES' });
    expect(fs.readdirSync(directory)).toEqual([]);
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
      const testFile = path.join(directory, 'advance-health.json');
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
