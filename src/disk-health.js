/**
 * Disk Write Health Check Module (Task 28)
 * 
 * Provides disk health checking and safe write operations for game state persistence.
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

/**
 * Check if disk is healthy for writing
 * @returns {Object} Health check result with status and message
 */
function checkDiskHealth(directory = os.tmpdir()) {
  try {
    const probeDirectory = fs.mkdtempSync(path.join(directory, '.fossrisk-health-'));
    try {
      const probe = path.join(probeDirectory, 'probe');
      fs.writeFileSync(probe, '0', { mode: 0o600, flag: 'wx' });
      const fd = fs.openSync(probe, 'r+');
      try {
        fs.fsyncSync(fd);
      } finally {
        fs.closeSync(fd);
      }
    } finally {
      fs.rmSync(probeDirectory, { recursive: true, force: true });
    }
    
    return {
      healthy: true,
      status: 'OK',
      message: 'Disk is healthy and writable'
    };
  } catch (error) {
    return {
      healthy: false,
      status: 'DEGRADED',
      message: `Disk health check failed: ${error.message}`,
      error: error.code || 'UNKNOWN'
    };
  }
}

/**
 * Safe write wrapper with atomic operation
 * Uses temp file + rename pattern for atomic writes
 */
function safeWriteFile(filePath, data) {
  try {
    const dirPath = path.dirname(filePath);
    
    // Ensure directory exists
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }

    const health = checkDiskHealth(dirPath);
    if (!health.healthy) {
      return {
        success: false,
        errorCode: 'DISK_HEALTH_UNAVAILABLE',
        error: health.message
      };
    }
    
    // Write to a temp file first (atomic operation)
    const tempFile = filePath + '.tmp.' + Date.now();
    fs.writeFileSync(tempFile, JSON.stringify(data), { mode: 0o600 });
    
    // Atomic rename is guaranteed by OS
    fs.renameSync(tempFile, filePath);
    
    return {
      success: true,
      written: true
    };
  } catch (error) {
    return {
      success: false,
      errorCode: error.code || 'WRITE_ERROR',
      error: error.message
    };
  }
}

/**
 * Get or create game state file path
 */
function getGameStatePath() {
  const defaultPath = process.env.GAME_STATE_FILE || path.resolve(__dirname, '..', 'game-state.json');
  return defaultPath;
}

// Export for testing and use in server.js
module.exports = {
  checkDiskHealth,
  safeWriteFile,
  getGameStatePath
};
