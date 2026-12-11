# Technical Architecture

## Requirements

- [x] World map with ~328 provinces across ~56 countries (all continents represented)
- [x] Two human players starting from chosen capitals (player setup UI implemented)
- [x] AI opponents managing territories
- [x] Turn-based combat: recruitment → movement → attacks → resolution
- [x] Territory ownership visualization (SVG canvas rendering, not Canvas API)
- [x] Basic unit system (infantry units, single type for Phase 1)
- [x] Localhost deployment with Node.js + Express (running on :3000)
- [x] JSON file-based persistence (`game-state.json`)
- [x] REST API multiplayer support (HTTP polling only, no WebSocket in Phase 1)
- [x] Stylized game map rendering (SVG-based, no external tile services)

### Non-Functional

- **Performance**: Map rendering under 50ms, combat resolution <500ms/turn
- **Accessibility**: Keyboard navigation planned for Phase 2
- **Responsiveness**: Works on tablets, desktops; SVG scales to any resolution
- **Scalability**: Serverless-compatible design for future cloud deployment

---

## Map Rendering Stack (Updated)

### Frontend Rendering Technology

| Component | Technology | Reason |
|-----------|------------|--------|
| Rendering | SVG API + Vanilla JS | Scalable, interactive game board elements; styled polygons and territories |
| State Management | Plain JavaScript objects | Keep it simple for Phase 1; upgrade if needed later |
| UI Framework | Raw DOM manipulation | Lightweight, easy to understand and modify |

**Note:** This replaced the earlier Canvas API approach with SVG for better interaction and styling of individual territory elements.

### Rendering Separation

The map system maintains three independent layers:

1. **Data Layer**: GeoJSON-like province objects from backend
2. **Logic Layer**: Game engine processing turn mechanics
3. **Rendering Layer**: SVG visualization completely separate from game logic

**This separation allows:**
- Changing game rules without modifying visual rendering
- Redesigning map style without touching gameplay code  
- Independent optimization of each layer

---

## Architecture Diagram

```
┌─────────────────────────────────────────────────────┐
│                    Frontend (Browser)                │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐          │
│  │   UI     │──▶│ Renderer │  │ Actions  │          │
│  │ Layer    │  │  (SVG)   │  │ Handler  │          │
│  └──────────┘  └────▲─────┘  └──────────┘          │
│                     │ HTTP/JSON                      │
└─────────────────────┼────────────────────────────────┘
                      ▼
┌─────────────────────────────────────────────────────┐
│                   Backend (Node.js/Express)          │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐          │
│  │ Route    │──▶│ Game    │──▶│ State    │          │
│  │ Handler  │  │ Engine   │  │ JSON     │          │
│  └──────────┘  └──────────┘  └──────────┘          │
└─────────────────────────────────────────────────────┘
                      ▲
                      │ Data Loading
                      ▼
┌─────────────────────────────────────────────────────┐
│                Data Layer (Static Files)             │
│  ┌────────────┐  ┌────────────┐  ┌────────────┐   │
│  │ game-state │  │ terrain    │  │ province   │   │
│  │            │  │ constants  │  │ adjacency  │   │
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
│       └── app.js         # Frontend rendering code (SVG-based)
├── src/                   # Game engine source files
├── test/                  # Test suite for game mechanics
├── docs/                  # Additional documentation
├── scripts/               # Utility scripts
├── package-lock.json      # npm lock file
├── .gitignore             # Git exclusions
├── README.md              # Project overview and install instructions
├── GAME_DESIGN.md         # Core mechanics and design philosophy
├── ARCHITECTURE.md        # This file - technical implementation
└── ROADMAP.md             # Current progress and next steps
```

### Key Files Explained

**server.js**: Complete Express server with embedded game engine. Handles:
- HTTP API endpoints (`/api/game`, `/api/map`, `/api/players`)
- Game state management (turn loop, recruitment, combat resolution)
- AI territory management
- Auto-save to JSON file every 30 seconds

**game-state.json**: Persistent game state written by server. Contains:
- Turn/day counter
- Province definitions with adjacency graph
- Player information and territory ownership
- Game status (idle/combat/etc.)

**public/js/app.js**: Frontend rendering layer using SVG API. Handles:
- SVG canvas creation and population
- Territory polygon generation and styling
- Interaction handlers (click, hover tooltips)
- Visual feedback for game actions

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

---

## Testing Architecture

### Unit Tests (`test/game.test.js`)
Test individual game engine functions (turn progression, combat resolution)

### Integration Tests (`test/phase1-comprehensive.test.js`)  
End-to-end HTTP API testing for multiplayer verification

All tests run against live server at http://localhost:3000 with proper timeout protection.
