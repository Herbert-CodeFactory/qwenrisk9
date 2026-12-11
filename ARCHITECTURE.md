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

---

## Regression Prevention Policy

This policy ensures progressive development without unintended degradation of the game experience.

### Core Principles

1. **Fix before replacing**: Always repair existing implementations before considering replacements or rewrites.
2. **Never reduce functionality silently**: Geographic coverage, province count, and gameplay depth must not decrease without explicit user approval.
3. **Acceptance criteria are immutable**: Do not relax requirements to accommodate implementation difficulties.
4. **Review diffs for unintended deletions**: Before committing, verify no critical assets (polygons, state files, API endpoints) were removed accidentally.
5. **Selective experimentation**: Revert unsuccessful experiments promptly; do not accumulate broken or partial implementations.
6. **Know what's implemented vs tested vs verified**: Distinguish between:
   - Implemented code exists and compiles
   - Tested code passes automated tests
   - Manually verified functionality confirmed visually by human
7. **Preserve last known good state**: Keep recent working commits as recovery points before major changes.
8. **A regression is a regression**: Simpler implementations that remove capabilities (provinces, countries, gameplay features) are regressions, not improvements.

### Checklist Before Committing Changes

- [ ] Read Git diff: Are all files accounted for?
- [ ] Verify geometry sources: Static assets in `/assets/` or data layer preserved?
- [ ] Check API endpoints: Do all documented routes still exist?
- [ ] Validate coordinate normalization: Is the canvas projection formula correct?
- [ ] Run tests locally: `npm test` passes before pushing?
- [ ] Server restarts cleanly: No new error logs in `/tmp/server.log`?

### Known Good States (Recovery Points)

These commits represent verified working states. Revert to these if unsure:

- `HEAD` = Current state after this policy is enforced
- Previous commit with passing tests and server log clean

### State Verification Commands

```bash
# Verify province count
python3 -c "import json; print(len(json.load(open('game-state.json')).get('provinces',{})))"

# Verify coordinates are in bounds
python3 -c "
import json
state = json.load(open('game-state.json'))
invalid = [k for k,v in state['provinces'].items() if not (0 <= v.get('x') <= 800 and 0 <= v.get('y') <= 700)]
print(f'Invalid coords: {len(invalid)} (expected: 0)')"

# Run CI tests
npm test
```

---

**Last Updated**: After geographic regression incident; enforced going forward.
