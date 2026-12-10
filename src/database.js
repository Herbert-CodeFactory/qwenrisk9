/**
 * Database Adapter Module
 * Supports multiple backends: SQLite (dev/local), PostgreSQL (production VPS)
 * Falls back gracefully to JSON file persistence if database unavailable
 */

const fs = require('fs');
const path = require('path');

// Configuration for different database backends
const CONFIG = {
  // Local development / simple deployments
  sqlite: {
    enabled: process.env.DATABASE_URL?.includes('sqlite') || !process.env.DATABASE_URL,
    path: process.env.SQLITE_PATH || 'game-state.json',
    connectionString: () => `file:${CONFIG.sqlite.path}?mode=ro`
  },
  
  // Production PostgreSQL on VPS
  postgresql: {
    enabled: process.env.DATABASE_URL?.includes('postgresql://') && 
              process.env.NODE_ENV !== 'development',
    connectionString: () => process.env.DATABASE_URL,
    poolSize: parseInt(process.env.DB_POOL_SIZE) || 10
  },
  
  // Fallback to JSON file (current behavior)
  json: {
    enabled: true,
    path: 'game-state.json'
  }
};

// Active database backend (single source of truth)
let dbAdapter = CONFIG.json;

/**
 * Initialize the appropriate database adapter based on environment
 */
function initDatabase() {
  if (CONFIG.postgresql.enabled && CONFIG.sqlite.enabled) {
    console.log('[Database] Using PostgreSQL for production');
    // Import PostgreSQL adapter when available
    dbAdapter = require('./adapters/postgresql.js').createAdapter(CONFIG.postgresql);
  } else if (CONFIG.sqlite.enabled) {
    console.log('[Database] Using SQLite for local development');
    dbAdapter = require('./adapters/sqlite.js').createAdapter(CONFIG.sqlite);
  } else {
    console.log('[Database] Using JSON file persistence (fallback mode)');
    dbAdapter = require('./adapters/json.js').createAdapter(CONFIG.json);
  }
  
  return dbAdapter;
}

/**
 * Save game state to database or file
 * @param {Object} gameState - Full game state object
 */
async function saveGameState(gameState) {
  try {
    await dbAdapter.save(gameState);
    return true;
  } catch (error) {
    console.error('[Database] Save error:', error.message);
    // Fallback to file if database fails
    fs.writeFileSync('game-state.json', JSON.stringify(gameState, null, 2));
    return true;
  }
}

/**
 * Load game state from database or file
 */
async function loadGameState() {
  try {
    const saved = await dbAdapter.load();
    
    if (saved && saved.provinces) {
      console.log('[Database] Loaded game from persistent storage');
      return saved;
    }
  } catch (error) {
    console.warn('[Database] Could not load from database:', error.message);
  }
  
  // Fallback to existing JSON file
  if (fs.existsSync('game-state.json')) {
    try {
      return JSON.parse(fs.readFileSync('game-state.json', 'utf8'));
    } catch (e) {
      console.error('[Database] Error reading game-state.json:', e.message);
    }
  }
  
  // Fresh game initialization needed
  console.log('[Database] No saved state found, initializing new game');
  return null;
}

/**
 * Create a new game session
 */
function createNewGame() {
  // Inline state creation (state-new-game.js no longer exists)
  const gameState = require('../map-generation.js').generateMap();
  return {
    id: 'GAME_' + Date.now().toString(36).toUpperCase(),
    turn: 1,
    day: 1,
    gameState: 'idle',
    settings: {
      maxTroopsPerDay: 5,
      combatModifier: 0.8,
      spawnRate: 1
    },
    provinces: gameState.provinces || {},
    players: [],
    created_at: new Date().toISOString()
  };
}

/**
 * End current game (mark as completed or moved to archive)
 */
async function endGame(gameId, winner) {
  try {
    await dbAdapter.endGame(gameId, winner);
  } catch (error) {
    console.warn('[Database] Could not persist game end:', error.message);
  }
}

/**
 * Get available backends for configuration display
 */
function getAvailableBackends() {
  return {
    sqlite: CONFIG.sqlite.enabled,
    postgresql: CONFIG.postgresql.enabled,
    jsonFile: true
  };
}

module.exports = {
  initDatabase,
  saveGameState,
  loadGameState,
  createNewGame,
  endGame,
  getAvailableBackends
};
