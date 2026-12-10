# Database Support for QwenRisk9

## Overview

QwenRisk9 supports multiple persistence backends:

1. **JSON File** (default): Simple single-file storage, good for local development
2. **SQLite**: Lightweight file-based database, works on all platforms
3. **PostgreSQL**: Production-ready for VPS deployment with concurrent game sessions

---

## Quick Start

### Using JSON File (Default)

```bash
# No configuration needed - uses game-state.json by default
node server.js
```

### Using SQLite (Recommended for local development)

Create a `.env` file:

```bash
cat > .env << EOF
DATABASE_URL=sqlite://./game-state.sqlite
EOF
npm install  # Installs better-sqlite3
node server.js
```

### Using PostgreSQL (Production VPS)

Create `.env` for PostgreSQL:

```bash
cat > .env << EOF
DATABASE_URL=postgresql://qwenrisk9_user:password@localhost:5432/qwenrisk9
EOF
npm install  # Installs pg and better-sqlite3
node server.js
```

---

## Database Migration

### Migrating from JSON to SQLite

```bash
# The database adapter will automatically detect existing game-state.json
# and migrate it to the appropriate schema

npm install
DATABASE_URL=sqlite://./game-state.sqlite node server.js
```

---

## VPS Deployment Configuration

### docker-compose with PostgreSQL

```yaml
version: '3.8'

services:
  qwenrisk9:
    build: .
    ports:
      - "3000:3000"
    environment:
      DATABASE_URL: postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@postgres:5432/qwenrisk9
    depends_on:
      - postgres
    
  postgres:
    image: postgres:16-alpine
    environment:
      POSTGRES_DB: qwenrisk9
      POSTGRES_USER: qwenrisk9_user
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
    volumes:
      - postgres_data:/var/lib/postgresql/data

volumes:
  postgres_data:
```

---

## Multiple Concurrent Game Sessions

With PostgreSQL, you can run multiple game instances simultaneously:

```javascript
// Each player gets their own game session
const gameState1 = await createGame('GAME_PLAYER1', { spawnRate: 1 });
const gameState2 = await createGame('GAME_PLAYER2', { spawnRate: 1 });

// Both games persist independently to the database
await saveGameState(gameState1);
await saveGameState(gameState2);
```

---

## Database Schema Reference

See `docs/schema.sql` for full schema definition including:

- **games** table: Game instances with metadata
- **saves** table: Point-in-time snapshots for restore
- **players** table: Player registration and starting countries
- **events** table: Audit log of game actions

---

## Performance Considerations

### SQLite (Local Development)
- ✅ Zero-config, file-based
- ⚠️ Single-writer (not concurrent writes)
- 📁 Suitable for single user/local network

### PostgreSQL (Production VPS)
- ✅ Multiple concurrent game sessions
- ✅ Proper transaction isolation
- ✅ Connection pooling
- ✅ Replication support

---

## Switching Between Backends

The system auto-detects and uses the appropriate adapter:

1. **No DATABASE_URL set**: Uses JSON file (backward compatible)
2. **DATABASE_URL starts with `sqlite://`**: Uses SQLite
3. **DATABASE_URL starts with `postgresql://`**: Uses PostgreSQL
4. **Invalid URL**: Falls back to JSON file gracefully

---

## Environment Variables

```bash
# Required
DATABASE_URL=sqlite://./game-state.sqlite  # or postgresql://...

# Optional
SQLITE_PATH=./game-state.sqlite            # Custom SQLite path
DB_POOL_SIZE=10                           # PostgreSQL connection pool size
NODE_ENV=production                       # Set for production mode
```

---

## Next Steps for Phase 2

- [ ] Implement `scripts/migrate.js` for schema upgrades
- [ ] Add database backup/restore commands
- [ ] Configure PostgreSQL on VPS
- [ ] Test concurrent game sessions
- [ ] Add health checks for database connectivity
- [ ] Document production PostgreSQL setup
