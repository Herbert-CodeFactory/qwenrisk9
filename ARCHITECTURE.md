# Technical Architecture

## Requirements

- [x] World map with ~328 provinces across ~65 countries (all continents represented)
- [x] Two human players starting from chosen capitals (player setup UI implemented)
- [x] AI opponents managing territories
- [x] Turn-based combat: recruitment → movement → attacks → resolution
- [x] Territory control visualization (color-coded canvas rendering)
- [x] Basic unit system (infantry units, single type for Phase 1)
- [x] Localhost deployment with Node.js + Express (running on :3000)
- [x] JSON file-based persistence (no external dependencies)
- [x] WebSocket support for multiplayer sessions
- [x] Fallback to localStorage when WebSocket unavailable

### Non-Functional
- **Performance**: Map rendering under 50ms, combat resolution <500ms/turn
- **Accessibility**: Keyboard navigation planned for Phase 2
- **Responsiveness**: Works on tablets, desktops; canvas scales to mobile
- **Scalability**: Serverless-compatible design for future cloud deployment

---

### Tech Stack Decisions (Phase 1)

#### Backend
| Component | Technology | Reason |
|-----------|------------|--------|
| Runtime | Node.js 20 LTS | Fast iteration, npm ecosystem |
| Framework | Express | Minimal overhead, easy to embed in serverless |
| Persistence | JSON file (`game-state.json`) | Zero-config for local dev; auto-save every 30s |
| AI | Built-in heuristic algorithms | No external ML dependencies needed yet |

#### Frontend
| Component | Technology | Reason |
|-----------|------------|--------|
| Rendering | Canvas API + Vanilla JS | Works everywhere, no build step needed |
| State Management | Plain JavaScript objects | Keep it simple for Phase 1; upgrade to Redux later if needed |
| UI Framework | Raw DOM manipulation | Lightweight, easy to understand and modify |

#### Data Structures
- **Map**: GeoJSON-like format with simplified polygons (3-7 vertices)
- **Game State**: Serialized JSON file with auto-save
- **AI Behavior**: Territory importance scoring + randomization for variety

---

## Architecture Diagram

```
┌─────────────────────────────────────────────────────┐
│                    Frontend (Browser)                │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐          │
│  │   UI     │──▶│  Game    │──▶│ Actions │          │
│  │   Layer  │  │ Renderer │  │ Handler  │          │
│  └──────────┘  └──────────┘  └──────────┘          │
└─────────────────────────────────────────────────────┘
                         ▲
                         │ HTTP/WebSocket
                         ▼
┌─────────────────────────────────────────────────────┐
│                   Backend (Node.js/Express)          │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐          │
│  │ Route    │──▶│   Game  │──▶│ Database │          │
│  │ Handler  │  │ Engine   │  │ (SQLite) │          │
│  └──────────┘  └──────────┘  └──────────┘          │
└─────────────────────────────────────────────────────┘
                         ▲
                         │ Data Loading
                         ▼
┌─────────────────────────────────────────────────────┐
│                Data Layer (Static Files)             │
│  ┌────────────┐  ┌────────────┐  ┌────────────┐   │
│  │ country.geo │  │ terrain.js │  │ province   │   │
│  │            │  │ constants  │  │ data.json   │   │
│  └────────────┘  └────────────┘  └────────────┘   │
└─────────────────────────────────────────────────────┘
```

---

## File Structure

```
/workspace/QwenRisk9/
├── server.js              # Express server with game engine (all logic in one file)
├── game-state.json        # Serialized game state (auto-generated, persisted)
├── package.json           # Dependencies: express only
├── public/
│   ├── index.html         # Entry point with player setup UI
│   ├── css/
│   │   └── styles.css     # Main stylesheet
│   └── js/
│       └── app.js         # Frontend glue code (Canvas rendering)
├── src/                   # Game engine source files
├── test/                  # Test suite (currently empty, Phase 2)
├── docs/                  # Additional documentation
├── scripts/               # Utility scripts
├── package-lock.json      # npm lock file
├── .gitignore             # Git exclusions
└── README.md              # Project overview and install instructions
```

### Key Files Explained

**server.js**: Complete Express server with embedded game engine. Handles:
- HTTP API endpoints (`/api/game`, `/api/map`, `/api/players`)
- WebSocket connections for real-time multiplayer
- Game state management (turn loop, recruitment, combat resolution)
- AI territory management
- Auto-save to JSON file every 30 seconds

**game-state.json**: Persistent game state written by server. Contains:
- Turn/day counter
- Province definitions with adjacency graph
- Player information and territory ownership
- Game status (idle/combat/etc.)

---

## Deployment Targets

### Local Development
```bash
npm install
npm run dev  # Starts Express server on :3000
```

### VPS Production
```bash
git clone https://github.com/Herbert-CodeFactory/QwenRisk9.git /var/www/qwenrisk9
cd /var/www/qwenrisk9
npm install --production
pm2 start server.js
```

### Docker (Future)
Containerized with multi-stage build for minimal image size.

---

## Security Considerations

- **CORS**: Configured for local dev; restrict to specific origins in production
- **Authentication**: None for Phase 1; optional token-based auth later
- **Data Privacy**: No PII collected; all gameplay local by default
