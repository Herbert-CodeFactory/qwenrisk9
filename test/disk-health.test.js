/**
 * Tests for Disk Write Health Check (Task 28)
 */

'use strict';

const { describe, it, expect } = require('@jest/globals');
const fs = require('fs');
const os = require('os');
const path = require('path');
const diskHealth = require('../src/disk-health.js');

describe('Disk Write Health Check', () => {
  let directory;
  let previousStateFile;

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'disk-health-tests-'));
    previousStateFile = process.env.GAME_STATE_FILE;
  });

  afterEach(() => {
    jest.restoreAllMocks();
    if (previousStateFile === undefined) delete process.env.GAME_STATE_FILE;
    else process.env.GAME_STATE_FILE = previousStateFile;
    fs.rmSync(directory, { recursive: true, force: true });
  });
  
  it('should check disk health and return healthy status when available', () => {
    const result = diskHealth.checkDiskHealth(directory);
    
    expect(result.healthy).toBe(true);
    expect(result.status).toBe('OK');
    expect(typeof result.message).toBe('string');
    expect(fs.readdirSync(directory)).toEqual([]);
  });

  it('should handle write failures gracefully', () => {
    jest.spyOn(fs, 'writeFileSync').mockImplementation(() => {
      throw Object.assign(new Error('disk full'), { code: 'ENOSPC' });
    });
    const result = diskHealth.checkDiskHealth(directory);
    expect(result).toMatchObject({ healthy: false, status: 'DEGRADED', error: 'ENOSPC' });
    expect(fs.readdirSync(directory)).toEqual([]);
  });

  it('should return safeWriteFile function that handles errors', () => {
    const target = path.join(directory, 'state.json');
    const result = diskHealth.safeWriteFile(target, { test: true });
    expect(result).toEqual({ success: true, written: true });
    expect(JSON.parse(fs.readFileSync(target, 'utf8'))).toEqual({ test: true });
  });

  it('should create a missing parent directory', () => {
    const target = path.join(directory, 'missing', 'state.json');
    expect(diskHealth.safeWriteFile(target, { test: true })).toEqual({ success: true, written: true });
    expect(JSON.parse(fs.readFileSync(target, 'utf8'))).toEqual({ test: true });
  });

  it('should clean up temp files on success', () => {
    const target = path.join(directory, 'state.json');
    expect(diskHealth.safeWriteFile(target, { timestamp: 123 })).toEqual({ success: true, written: true });
    expect(fs.readdirSync(directory)).toEqual(['state.json']);
  });

  it('should accept JSON-serializable data', () => {
    const testData = {
      gameState: { turn: 1, day: 1 },
      tickId: 1234567890,
      timestamp: Date.now()
    };
    
    const target = path.join(directory, 'data.json');
    const result = diskHealth.safeWriteFile(target, testData);
    expect(result).toEqual({ success: true, written: true });
    expect(JSON.parse(fs.readFileSync(target, 'utf8'))).toEqual(testData);
  });

  it('should handle game state path from environment variable', () => {
    process.env.GAME_STATE_FILE = '/custom/game-state.json';
    const path = diskHealth.getGameStatePath();
    
    expect(path).toBe('/custom/game-state.json');
  });

  it('should use default path when env not set', () => {
    delete process.env.GAME_STATE_FILE;
    const path = diskHealth.getGameStatePath();
    
    expect(path).toContain('game-state.json');
  });

  it('should create parent directories if missing', () => {
    const nestedPath = path.join(directory, 'nested', 'test', 'state.json');
    expect(diskHealth.safeWriteFile(nestedPath, { test: true })).toEqual({ success: true, written: true });
    expect(JSON.parse(fs.readFileSync(nestedPath, 'utf8'))).toEqual({ test: true });
  });

  it('should respect write mode for security', () => {
    const testPath = path.join(directory, 'permissions.json');
    expect(diskHealth.safeWriteFile(testPath, { test: true })).toEqual({ success: true, written: true });
    expect(fs.statSync(testPath).mode & 0o777).toBe(0o600);
  });

  it('should be importable without errors', () => {
    expect(diskHealth.checkDiskHealth).toBeDefined();
    expect(typeof diskHealth.safeWriteFile).toBe('function');
    expect(typeof diskHealth.getGameStatePath).toBe('function');
  });
});
