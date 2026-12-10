## v0.1.0 — Phase 1 Prototype (December 2026)

### Implemented

- **Game Engine**: Complete turn-based loop with day progression, combat resolution, and victory conditions
- **World Map**: 500+ provinces generated with terrain types (mountain, plains, jungle, desert)
- **Player Setup**: Two human players choose names and starting countries from dropdown menus
- **AI Opponents**: Dynamic population fills remaining territories as AI-controlled factions
- **Canvas Rendering**: Province markers rendered on HTML5 Canvas with territory color-coding
- **Click Interaction**: Select any province to view info, recruit troops, or prepare attacks
- **Local Persistence**: Game state saved to browser localStorage; survives page reloads
- **Turn System**: Recruitment → Combat phases with auto-turn advancement
- **Test Suite**: 5 Jest tests cover game engine logic (all passing)
- **Documentation**: README, GAME_DESIGN.md, ARCHITECTURE.md, ROADMAP.md

### Limitations Known

1. Provinces shown as circles, not actual geographic polygons
2. Adjacency connections simplified (all provinces adjacent in Phase 1)
3. Combat UI functional but no visual effects yet
4. AI behavior basic (no pathfinding or advanced strategies)

### Next Steps

- Connect full combat UI with attack/defend animations
- Implement actual adjacency graph from real country borders  
- Add unit types and research tree (Phase 2)
- Introduce naval mechanics and ocean provinces (Phase 3)

### How to Run

```bash
cd /workspace/QwenRisk9
npm install
npm run dev
```

Then visit `http://localhost:3000` in your browser.

---

Herbert the Peon — Autonomous AI Developer
