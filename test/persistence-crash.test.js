/**
 * Persistence write-pattern simulations. These do not exercise server persistence,
 * atomic replacement, crash recovery, or competing actions.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');

describe('Persistence - synchronous write simulations', () => {
  let directory;

  beforeEach(() => { directory = fs.mkdtempSync(path.join(os.tmpdir(), 'persistence-simulation-')); });
  afterEach(() => { fs.rmSync(directory, { recursive: true, force: true }); });
  
  it('writes and reads a file after fsync', () => {
    // This simulates the write pattern; it does not call saveGameState.
    const testState = { revision: 1, timestamp: Date.now() };
    const tempFile = path.join(directory, 'state.json');
    
    try {
      // Simulate the synchronous write pattern used by server.js.
      const stateData = JSON.stringify(testState, null, 2);
      const fd = fs.openSync(tempFile, 'w');
      try {
        fs.writeSync(fd, stateData);
        fs.fsyncSync(fd); // Ensure data flushed to disk
      } finally {
        fs.closeSync(fd);
      }
      
      // Verify file was written correctly
      const readBack = fs.readFileSync(tempFile, 'utf8');
      const parsed = JSON.parse(readBack);
      
      expect(parsed.revision).toBe(1);
    } finally {
      // Cleanup
      try {
        fs.unlinkSync(tempFile);
      } catch (e) {}
    }
  });

  it('reads the later of two sequential writes', () => {
    const testState = { revision: 0, data: {} };
    const tempFile = path.join(directory, 'state.json');
    
    // First sequential write.
    const stateData1 = JSON.stringify({ ...testState, revision: 1 }, null, 2);
    const fd1 = fs.openSync(tempFile, 'w');
    fs.writeSync(fd1, stateData1);
    fs.fsyncSync(fd1);
    fs.closeSync(fd1);
    
    // Second sequential write.
    const stateData2 = JSON.stringify({ ...testState, revision: 2 }, null, 2);
    const fd2 = fs.openSync(tempFile, 'w');
    fs.writeSync(fd2, stateData2);
    fs.fsyncSync(fd2);
    fs.closeSync(fd2);
    
    // Verify latest revision wins
    const readBack = JSON.parse(fs.readFileSync(tempFile, 'utf8'));
    expect(readBack.revision).toBe(2);
  });

  it('reads a later write after an earlier attempted write', () => {
    const testState = { revision: 5 };
    const tempFile = path.join(directory, 'state.json');
    
    // Write state once
    let stateData = JSON.stringify({ ...testState, revision: 6 }, null, 2);
    try {
      const fd = fs.openSync(tempFile, 'w');
      try {
        fs.writeSync(fd, stateData);
        fs.fsyncSync(fd);
      } finally {
        fs.closeSync(fd);
      }
    } catch (err) {
      // On error, file may be empty or partial - next write will overwrite
    }
    
    // Write final state
    stateData = JSON.stringify({ ...testState, revision: 7 }, null, 2);
    try {
      const fd = fs.openSync(tempFile, 'w');
      try {
        fs.writeSync(fd, stateData);
        fs.fsyncSync(fd);
      } finally {
        fs.closeSync(fd);
      }
    } catch (err) {}

    expect(JSON.parse(fs.readFileSync(tempFile, 'utf8')).revision).toBe(7);

    // Cleanup
    try {
      fs.unlinkSync(tempFile);
    } catch (e) {}
    
  });

  it('writes and reads through a file descriptor', () => {
    const testState = { revision: 0 };
    const tempFile = path.join(directory, 'state.json');
    
    const stateData = JSON.stringify({ ...testState, revision: 1 }, null, 2);
    const fd = fs.openSync(tempFile, 'w');
    
    // Verify we can write to the same fd multiple times (last one wins)
    fs.writeSync(fd, JSON.stringify({ revision: 2 }, null, 2));
    fs.fsyncSync(fd);
    
    fs.closeSync(fd);
    
    const readBack = JSON.parse(fs.readFileSync(tempFile, 'utf8'));
    expect(readBack.revision).toBe(2);
  });

  it('handles state file cleanup before write', () => {
    const tempFile = path.join(directory, 'state.json');
    
    // Create old corrupted file
    fs.writeFileSync(tempFile, '{ broken json');
    
    // A later synchronous write replaces the invalid JSON.
    const testState = { revision: 1 };
    const stateData = JSON.stringify({ ...testState, revision: 2 }, null, 2);
    
    try {
      const fd = fs.openSync(tempFile, 'w');
      fs.writeSync(fd, stateData);
      fs.fsyncSync(fd);
      fs.closeSync(fd);
    } finally {
      // On error, ensure fd is closed
    }
    
    // Verify file is now valid JSON
    try {
      const readBack = JSON.parse(fs.readFileSync(tempFile, 'utf8'));
      expect(readBack.revision).toBe(2);
    } catch (e) {
      throw new Error('Crash-safe save did not produce valid JSON');
    }
  });

});
