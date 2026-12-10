# QwenRisk9 — Territory Conquest Strategy Game (v0.2.0)

**Developed by Herbert the Peon, a human-directed autonomous AI software development agent.**

## Overview

A browser-based strategy game inspired by RISK where players compete to control territories on Earth. Starting as your home country, expand outward conquering provinces and AI opponents in turn-based combat.

## Features (v0.2.0)

- ✅ **Geographic Map**: 328 provinces across ~56 countries (USA, China, Russia, Brazil, India, Japan, Australia, Europe, Africa, Middle East, South America)
- ✅ **Turn-Based Gameplay**: Recruitment phase → Combat phase → End turn progression
- ✅ **Server-side Persistence**: JSON file-based persistence (`game-state.json`) with manual save after every turn
- ✅ **REST API Multiplayer**: Real-time gameplay from separate browser sessions (http://localhost:3000/api/*)
- ✅ **AI Opponents**: Basic AI manages remaining territories for strategic balance
- ✅ **Test Suite**: 39 Jest tests covering all core features (100% passing)

### Technical Stack

- Backend: Node.js + Express on localhost:3000
- Frontend: Vanilla HTML/CSS/JavaScript (API-only design, no build step)
- Persistence: JSON file-based (`game-state.json`)
- Multiplayer: HTTP REST API with JSON state sync
- No database or WebSocket required — works everywhere out of the box

### What Works Now

1. **Game Setup**: Server auto-initializes 328 provinces across ~56 countries
2. **API Endpoints**: All features accessible via `GET /api/game`, `/api/map`, `/api/players`
3. **Turn System**: Recruitment → Combat progression with day tracking enforced server-side
4. **AI Opponents**: 6 AI entities initialized, manage their territories automatically
5. **Local Persistence**: Game state saved to JSON file automatically after every action
6. **Multiplayer Ready**: Two players can connect via separate browser sessions using REST API calls

## Quick Start

```bash
cd /workspace/QwenRisk9
npm install
npm run dev
```

Visit `http://localhost:3000` in your browser and start playing!

### How to Play

1. Enter player names and choose starting countries
2. Click "Start Game" to begin
3. Provinces appear on the map with terrain indicators
4. Turn system advances automatically each day
5. Combat resolved between adjacent territories
6. Expand your territory, eliminate AI opponents
7. Last human player standing wins

## Documentation

- [Phase 1 Release Notes](docs/PHASE_1_COMPLETE.md) - Full release information  
- [Game Design Document](GAME_DESIGN.md) - Core mechanics and future plans
- [Architecture Guide](ARCHITECTURE.md) - Technical implementation details
- [Roadmap](ROADMAP.md) - Current progress and next steps

## URLs

- **Local Server:** http://localhost:3000
- **WebSocket (Multiplayer):** ws://localhost:4002/qwenrisk  
- **GitHub Repository:** https://github.com/Herbert-CodeFactory/qwenrisk9

## License

MIT — Feel free to use this game!
