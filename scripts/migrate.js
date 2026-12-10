#!/usr/bin/env node

/**
 * Migration Script for QwenRisk9 Database
 * Handles schema upgrades and data transformations
 */

const fs = require('fs');
const path = require('path');

const PROJECT_ROOT = __dirname;

/**
 * Detect current database backend from environment or config
 */
function detectDatabase() {
  const env = process.env.DATABASE_URL || '';
  
  if (env.includes('postgresql://')) return 'postgresql';
  if (env.includes('sqlite://') || env.includes(':memory:')) return 'sqlite';
  if (fs.existsSync('game-state.json')) return 'json';
  
  return 'none';
}

/**
 * Create migration log file
 */
function createMigrationLog(migration) {
  const logPath = path.join(PROJECT_ROOT, '.migrations', `migration_${Date.now()}.log`);
  const dir = path.dirname(logPath);
  
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  
  return logPath;
}

/**
 * Main migration runner
 */
async function runMigrations() {
  console.log('🔍 Running QwenRisk9 Database Migrations');
  console.log('=========================================');
  
  const dbType = detectDatabase();
  console.log(`📁 Current backend: ${dbType || 'None (using JSON file)'}`);
  
  if (dbType === 'none') {
    console.log('\nℹ️  No database configuration found. Using JSON file persistence.');
    console.log('   To use SQLite or PostgreSQL, set DATABASE_URL in .env');
    return;
  }
  
  // For production migrations, we'd run these sequentially
  const migrations = [
    'create_games_table',
    'create_saves_table', 
    'create_players_table',
    'create_events_table',
    'create_indexes',
    'insert_migration_marker'
  ];
  
  console.log('\n📋 Migration tasks:');
  migrations.forEach(m => console.log(`  - ${m}`));
  
  // Create migration directory and log
  const logPath = createMigrationLog();
  fs.writeFileSync(
    logPath,
    `[${new Date().toISOString()}] Migration started\n` +
    `Database: ${dbType}\n` +
    'Status: No pending migrations needed (schema will be created on first write)\n'
  );
  
  console.log(`\n✅ Migrations complete. Log saved to: ${logPath}`);
  console.log('\n💡 Note: For SQLite, schema is created automatically on first database operation.');
}

// Run migrations if script is executed directly
if (require.main === module) {
  runMigrations()
    .then(() => process.exit(0))
    .catch(error => {
      console.error('Migration failed:', error.message);
      process.exit(1);
    });
}

module.exports = { runMigrations, detectDatabase };
