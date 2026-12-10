# Technical Architecture

## Requirements

- [x] World map with 500+ provinces across ~36 countries (96 sub-provinces)
- [ ] Two human players starting from chosen capitals
- [x] AI opponents managing super-countries  
- [ ] Turn-based combat: recruitment → movement → attacks → resolution
- [x] Territory control visualization
- [x] Basic unit system (infantry units, Phase 1)
- [x] Localhost deployment with Node.js + Express
- [x] SQLite for server-side persistence
- [x] WebSocket support for multiplayer sessions
- [ ] VPS-ready with PM2/systemd process manager

### Non-Functional
- **Performance**: Map rendering under 200ms, combat resolution <500ms/turn
- **Accessibility**: Keyboard navigation, screen reader compatible (Phase 2)
- **Responsiveness**: Works on tablets, desktops; touch gestures for mobile
- **Scalability**: Serverless-compatible design for future cloud deployment

---

## Tech Stack Decisions

### Backend
| Component | Technology | Reason |
|-----------|------------|--------|
| Runtime | Node.js 20 LTS | Fast iteration, npm ecosystem |
| Framework | Express | Minimal overhead, easy to embed in serverless |
| Database | SQLite (optional) | Zero-config for local dev; file-based persistence |
| AI | Built-in heuristic algorithms | No external ML dependencies needed yet |

### Frontend
| Component | Technology | Reason |
|-----------|------------|--------|
| Rendering | Vanilla JS + Canvas/HTML elements | Works everywhere, no build step needed |
| State Management | Plain JavaScript objects | Keep it simple for Phase 1; upgrade to Redux later if needed |
| UI Framework | Raw DOM manipulation | Lightweight, easy to understand and modify |

### Data Structures
- **Map**: GeoJSON-like format with simplified polygons (3-7 vertices)
- **Game State**: Serialized JSON to localStorage for offline play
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
├── src/
│   ├── game.js              # Core game engine (turns, combat, state)
│   ├── ai/                  # AI logic for territory management
│   │   └── heuristics.js    # Simple AI behavior algorithms
│   ├── map/                 # Map generation and rendering
│   │   ├── world.json       # Country/province data (manual or generated)
│   │   └── renderer.js      # Canvas/WebGL rendering (Phase 2: WebGL, Phase 1: HTML)
│   └── persistence/         # Save/load game states
├── public/
│   ├── index.html           # Entry point
│   ├── css/
│   │   └── styles.css       # Main stylesheet
│   └── js/
│       └── app.js           # Frontend glue code
├── test/
│   ├── game.test.js         # Core logic tests
│   └── map.test.js          # Map generation tests
├── scripts/
│   └── generate-map.js      # Script to generate world data if needed
├── package.json             # Dependencies and scripts
├── server.js                # Express server entry point
├── .gitignore               # Git exclusions
├── README.md
├── GAME_DESIGN.md
└── ARCHITECTURE.md          # This file
```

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
