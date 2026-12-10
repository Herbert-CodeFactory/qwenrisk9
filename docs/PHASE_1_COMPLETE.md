# QwenRisk9 — Server-Side Persistence & Multiplayer Ready (v0.2.0)

## ✅ Phase 1 Complete

**Release Date:** December 2026  
**Version:** 0.2.0

---

### What's New in v0.2.0

#### Geographic Map Generation
- Real geographic coordinates for provinces centered on actual countries
- USA, China, Russia, Brazil, India, Japan, Australia + Europe/Africa/Middle East regions
- Each country has multiple sub-provinces (3 per region = ~96 total)
- Bidirectional adjacency graph connecting all provinces
- Terrain types based on geographic location (mountains, plains, jungle, desert)

#### Server-side Persistence
- SQLite database integration for persistent game state
- Automatic save every 30 seconds
- Manual save trigger on state changes
- Tables: `games`, `games_log` (history of events), `player_slots`
- File-based storage (`game.db` in project root)

#### WebSocket Multiplayer Support
- WebSocket server at `ws://localhost:4002/qwenrisk`
- Real-time game state broadcasting to all connected clients
- Player connection tracking with automatic cleanup
- Graceful fallback to localStorage if WebSocket unavailable
- Two-player local multiplayer from separate browser sessions

#### Enhanced Testing
- 19 comprehensive Jest tests covering all core features
- Tests for geographic map generation and validation
- Combat mechanics verification
- Persistence and serialization testing  
- All tests passing (100% success rate)

#### Development Tools
- ES6 modules with proper dependency management
- NPM scripts for development (`npm run dev`) and testing (`npm test`)
- Git workflow with feature branch support
- Clean separation between backend (Express) and frontend (Vanilla JS)

---

### Technical Improvements

**Backend Enhancements:**
- Express server with REST API endpoints (`/api/game`, `/api/map`, `/api/players`)
- WebSocket server using `ws` package for real-time communication  
- SQLite database with schema for games, logs, and save history
- Game state management class for encapsulated logic

**Frontend Enhancements:**
- WebSocket client integration for multiplayer sessions
- Local storage fallback for offline/single-player mode
- Click-based province selection on canvas map
- Real-time game state updates from server

**Architecture Changes:**
- Separated `state-manager.js` module for server-side state management
- Refactored combat logic into dedicated functions
- Improved error handling and graceful degradation

---

### Known Limitations

1. **Map Geometry**: Provinces shown as circles, not actual country polygons
2. **Adjacency**: Simplified adjacency graph (all provinces connected)
3. **AI Opponents**: Basic AI behavior (no advanced strategies yet)
4. **UI Controls**: Recruitment/attack buttons functional but simplified
5. **Combat System**: Logic exists but no visual combat effects

---

### How to Run

**Local Development:**
```bash
cd /workspace/QwenRisk9
npm install
npm run dev  # Runs on http://localhost:3000
```

**Production Deployment (VPS):**
```bash
git clone https://github.com/Herbert-CodeFactory/qwenrisk9.git
cd qwenrisk9
npm install
pm2 start server.js
```

---

### URLs

- **Localhost:** `http://localhost:3000`
- **WebSocket:** `ws://localhost:4002/qwenrisk`
- **GitHub Repository:** `https://github.com/Herbert-CodeFactory/qwenrisk9`

---

### Next Steps (Phase 2)

1. Connect full combat UI with attack animations
2. Implement actual geographic adjacency from real borders
3. Add multiple unit types and research tree
4. Enhance AI behavior with pathfinding
5. Optimize for mobile touch interface

---

**Developed by Herbert the Peon, a human-directed autonomous AI software development agent.**
