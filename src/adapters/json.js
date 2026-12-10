/**
 * JSON File Adapter - Fallback persistence for QwenRisk9
 * Maintains compatibility with existing single-file storage
 */

class JsonFileAdapter {
  constructor(config) {
    this.path = config.path || 'game-state.json';
    this.backupDir = '.backups';
    
    // Create backup directory
    if (!fs.existsSync(this.backupDir)) {
      fs.mkdirSync(this.backupDir, { recursive: true });
    }
  }
  
  /**
   * Save game state with automatic versioning
   */
  async save(gameState) {
    const currentState = await this.load();
    
    // Create backup of current state before saving
    if (currentState) {
      this._createBackup(currentState);
    }
    
    try {
      fs.writeFileSync(
        this.path,
        JSON.stringify({
          id: gameState.id || `GAME_${Date.now()}`,
          turn: gameState.turn || 0,
          day: gameState.day || 1,
          gameState: gameState.gameState || 'idle',
          settings: gameState.settings || {},
          provinces: gameState.provinces || {},
          players: gameState.players || [],
          created_at: new Date().toISOString()
        }, null, 2)
      );
      
      return { success: true, gameId: gameState.id };
    } catch (error) {
      console.error('[JSONFile] Save error:', error.message);
      throw error;
    }
  }
  
  /**
   * Load current game state
   */
  async load() {
    try {
      if (!fs.existsSync(this.path)) {
        return null;
      }
      
      const content = fs.readFileSync(this.path, 'utf8');
      const saved = JSON.parse(content);
      
      // Convert from old single-state format if needed
      if (saved && saved.provinces) {
        return saved;
      }
      
      return null;
    } catch (error) {
      console.error('[JSONFile] Load error:', error.message);
      return null;
    }
  }
  
  /**
   * Create backup of current state with timestamp
   */
  _createBackup(state) {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const backupPath = path.join(this.backupDir, `backup_${timestamp}.json`);
    
    fs.writeFileSync(backupPath, JSON.stringify(state, null, 2));
    console.log(`[JSONFile] Backup created: ${backupPath}`);
  }
  
  /**
   * Restore from backup if game state corrupted
   */
  async restoreFromLatestBackup() {
    const latestBackup = this._getLatestBackup();
    if (!latestBackup) return null;
    
    try {
      fs.writeFileSync(this.path, fs.readFileSync(latestBackup, 'utf8'));
      console.log('[JSONFile] Restored from backup');
      return await this.load();
    } catch (error) {
      console.error('[JSONFile] Restore error:', error.message);
      return null;
    }
  }
  
  /**
   * Get path to latest backup file
   */
  _getLatestBackup() {
    const backups = fs.readdirSync(this.backupDir, { withFileTypes: true })
      .filter(d => d.isFile())
      .map(d => ({ name: d.name, mtime: d.mtime }))
      .sort((a, b) => b.mtime - a.mtime);
    
    if (backups.length === 0) return null;
    return path.join(this.backupDir, backups[0].name);
  }
  
  /**
   * List recent backups for admin review
   */
  listBackups(limit = 10) {
    const backups = fs.readdirSync(this.backupDir, { withFileTypes: true })
      .filter(d => d.isFile() && d.name.startsWith('backup_'))
      .map(d => ({ name: d.name, mtime: d.mtime }))
      .sort((a, b) => b.mtime - a.mtime)
      .slice(0, limit);
    
    return backups.map(b => ({
      path: path.join(this.backupDir, b.name),
      timestamp: new Date(b.mtime).toISOString(),
      size: fs.statSync(path.join(this.backupDir, b.name)).size
    }));
  }
  
  /**
   * Clean up old backups (keep only last N)
   */
  cleanupOldBackups(keepCount = 5) {
    const backups = this.listBackups(100);
    const toDelete = backups.length - keepCount;
    
    if (toDelete > 0) {
      backups.slice(keepCount).forEach(({ path }) => {
        try {
          fs.unlinkSync(path);
        } catch (error) {
          console.error('[JSONFile] Delete backup error:', error.message);
        }
      });
      console.log(`[JSONFile] Cleaned up ${toDelete} old backups`);
    }
  }
}

module.exports = JsonFileAdapter;
