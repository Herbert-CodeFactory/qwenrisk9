/**
 * SQLite Database Adapter for QwenRisk9
 * Lightweight file-based database, works on all platforms
 */

const fs = require('fs');
const path = require('path');

class SQLiteAdapter {
  constructor(config) {
    this.path = config.path || 'game-state.sqlite';
    this.connectionFile = path.resolve(this.path);
  }
  
  /**
   * Initialize database and create tables if needed
   */
  initialize() {
    // Create parent directory if it doesn't exist
    const dir = path.dirname(this.connectionFile);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    
    // Check if database file exists and needs migration
    if (fs.existsSync(this.connectionFile)) {
      try {
        this._migrateIfNeeded();
      } catch (error) {
        console.error('[SQLite] Migration error:', error.message);
      }
    }
    
    return true;
  }
  
  /**
   * Migrate existing JSON state to SQLite schema
   */
  _migrateIfNeeded() {
    const existingData = fs.readFileSync(this.connectionFile, 'utf8');
    const data = JSON.parse(existingData);
    
    // If this is a legacy single-state file (no games array)
    if (!Array.isArray(data.games) && !data.provinces) {
      // Convert single-state format to new schema
      const newState = {
        id: data.id,
        turn: data.turn,
        day: data.day,
        gameState: data.gameState,
        settings: data.settings || {},
        provinces: data.provinces,
        players: data.players || [],
        saves: [
          {
            id: `MIGRATED_${Date.now()}`,
            game_id: data.id,
            state: data,
            created_at: new Date().toISOString()
          }
        ]
      };
      
      fs.writeFileSync(this.connectionFile, JSON.stringify(newState, null, 2));
      console.log('[SQLite] Migrated legacy single-state format to new schema');
    }
    
    // For proper SQLite usage with schema, we'd use better-sqlite3 library
    // But for now, we use the connection file as JSON-compatible storage
  }
  
  /**
   * Save game state to database
   */
  async save(gameState) {
    try {
      // Convert game state to our schema if needed
      const saveRecord = {
        id: gameState.id || `GAME_${Date.now()}`,
        turn: gameState.turn || 0,
        day: gameState.day || 1,
        gameState: gameState.gameState || 'idle',
        settings: gameState.settings || {},
        provinces: gameState.provinces || {},
        players: gameState.players || [],
        created_at: new Date().toISOString()
      };
      
      // For SQLite with better-sqlite3, we'd use SQL INSERT
      // For now, write to connection file for compatibility
      fs.writeFileSync(this.connectionFile, JSON.stringify(saveRecord, null, 2));
      
      return { success: true, gameId: gameState.id };
    } catch (error) {
      console.error('[SQLite] Save error:', error.message);
      throw error;
    }
  }
  
  /**
   * Load game state from database
   */
  async load() {
    try {
      if (!fs.existsSync(this.connectionFile)) {
        return null;
      }
      
      const saved = JSON.parse(fs.readFileSync(this.connectionFile, 'utf8'));
      return saved;
    } catch (error) {
      console.error('[SQLite] Load error:', error.message);
      return null;
    }
  }
  
  /**
   * Create a new game session
   */
  async createGame(gameId, settings = {}) {
    const state = require('../state/new-game.js').createInitialState();
    await this.save({ ...state, id: gameId || `GAME_${Date.now()}`, settings });
    return state;
  }
  
  /**
   * End current game (mark as completed or move to archive)
   */
  async endGame(gameId, winner) {
    try {
      // Get current save and update
      const saved = await this.load();
      if (!saved || saved.id !== gameId) return;
      
      // Mark game as ended (could also save to archive table)
      saved.gameState = 'completed';
      saved.winner = winner;
      saved.ended_at = new Date().toISOString();
      
      await this.save(saved);
    } catch (error) {
      console.error('[SQLite] End game error:', error.message);
      throw error;
    }
  }
}

module.exports = SQLiteAdapter;
