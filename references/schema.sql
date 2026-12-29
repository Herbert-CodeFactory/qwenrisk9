-- QwenRisk9 Database Schema
-- Supports multiple concurrent game sessions on VPS deployment

-- Games table: Each game instance (persistent or temporary)
CREATE TABLE games (
  id TEXT PRIMARY KEY,                  -- Game identifier (e.g., 'GAME_XXXXXX')
  name TEXT NOT NULL,                   -- Optional human-readable name
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  ended_at TIMESTAMP,                   -- When game ended (all AI defeated or abandoned)
  winner TEXT,                          -- Winner ID if known, null otherwise
  settings JSON                         -- Spawn rate, max troops, combat modifiers, etc.
);

-- Saves table: Point-in-time snapshots for restore/sync
CREATE TABLE saves (
  id TEXT PRIMARY KEY,                  -- Unique save identifier
  game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  state JSON NOT NULL,                  -- Full serialized game state (provinces, players, turn/day)
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  note TEXT                             -- Optional comment: "daily_backup", "checkpoint", etc.
);

-- Indexes for performance on large datasets
CREATE INDEX idx_saves_game_id ON saves(game_id);
CREATE INDEX idx_saves_created_at ON saves(created_at);

-- Players table (separate from in-memory player state)
CREATE TABLE players (
  game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  name TEXT NOT NULL,                   -- Human-readable name
  country TEXT NOT NULL,                -- Starting country code
  spawned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (game_id, name)
);

-- Game events log for audit/debugging
CREATE TABLE events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,            -- 'turn_advanced', 'combat_resolved', 'ai_action', etc.
  payload JSON NOT NULL,                -- Details of the event
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Insert default game settings if table is empty (migration marker)
INSERT INTO games (id, name, created_at, ended_at, winner, settings)
VALUES ('_migrated', 'legacy_migration_marker', CURRENT_TIMESTAMP, NULL, NULL, '{}')
WHERE NOT EXISTS (SELECT 1 FROM games WHERE id = '_migrated');

-- View for game statistics
CREATE VIEW game_stats AS
SELECT 
  g.id as game_id,
  g.name,
  COUNT(DISTINCT p.name) as player_count,
  strftime('%Y-%m-%d', g.created_at) as creation_day,
  CASE WHEN e.game_id IS NOT NULL THEN strftime('%Y-%m-%d', e.created_at) ELSE 'active' END as last_activity
FROM games g
LEFT JOIN players p ON p.game_id = g.id AND p.name != '_migration_marker'
LEFT JOIN events e ON e.game_id = g.id ORDER BY e.created_at DESC LIMIT 1
GROUP BY g.id;
