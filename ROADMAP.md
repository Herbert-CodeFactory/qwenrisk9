# Roadmap & Milestones

## Current Status: Phase 1 - Server-side Persistence & Multiplayer Ready (v0.2.0)

### ✅ Recent Improvements

**Geographic Map Generation:**
- Real world country centers (USA, China, Russia, Brazil, India, Japan, Australia + Europe, Africa, Middle East)
- Each country has 3 sub-provinces with proper adjacency graph
- Bidirectional neighbor connections between provinces (geographic adjacency)
- Terrain types: mountain, plains, jungle, desert based on geographic location
- Geographic coordinates for each province center

**Server-side Persistence:**
- JSON file-based persistence (`game-state.json` in project root)
- Manual save after every turn/action
- State survives server restarts
- 328 provinces across ~56 countries

**REST API Multiplayer Support:**
- HTTP endpoints at `http://localhost:3000/api/*`
- Player join/start via POST requests
- Real-time state sync through JSON responses
- No WebSocket required (API-only design)

### Enhanced Testing:
- 19 comprehensive unit tests in `test/game.test.js` - verify game engine functions
- 18 HTTP integration tests in `test/phase1-comprehensive.test.js` - end-to-end multiplayer verification
- Integration tests validate: player actions, phase gating, AI behavior, state sharing, invalid action rejection
- Tests run against live server (http://localhost:3000) with proper timeout protection
- All 39 tests passing


### Phase 1: Foundation (CURRENTLY ACTIVE) ✅

**Goal**: Playable prototype with basic mechanics on localhost.

| Milestone | Target | Status |
|-----------|--------|--------|
| Project scaffolding | Now ✅ | Complete |
| Architecture doc written | Now ✅ | Complete |
| Map data structure defined | Week 1 ✅ | Done (~328 provinces) |
| Basic game engine (turn loop) | Week 2 ✅ | Done |
| HTML UI for map display | Week 2-3 ✅ | Done (Canvas API) |
| Two-player local mode | Week 4 ✅ | Done (separate browser sessions) |
| Local persistence (JSON file) | Phase 1 ✅ | Working (auto-save 30s) |
| Combat system logic | Week 3-4 ✅ | Logic exists, UI connecting |

**Deliverable**: `http://localhost:3000` with playable prototype — COMPLETE.

### Phase 2: Units & Research (IN PROGRESS ⏳)

**Timeline**: ~3-4 weeks after Phase 1 completion.

**Features**:
- Multiple unit types (infantry, cavalry, artillery, naval)
- Research tree UI and logic  
- Unit counters in territory
- Terrain-based resource generation with MINERALS, FUEL, RARE_METALS, TECH

**Milestones**:
- [x] Define unit balance constants ✅
- [x] Implement resource collection endpoint ✅
- [x] Resource generation during turn cycle ✅
- [ ] Build research system integration
- [ ] Build unit deployment/upgrade UI  
- [ ] Add unit-specific modifiers to combat

**Recent Changes**:
- Added `/api/actions/resource` endpoint for terrain-based resource generation
- Implemented `parseOwnerId()` in game-engine.js for tracking research progression
- Enhanced AI with resource-aware strategic behavior and tech-level decision making
- AI now considers mineral surplus when attacking, expands to resource-poor territories

---

### Phase 3: Naval & Special Mechanics

**Timeline**: ~4 weeks after Phase 2.

**Features**:
- Ocean provinces and naval units
- Ship movement/attack mechanics
- Supply lines and logistics
- Historical event system

---

### Phase 4: Polish & Optimization

**Timeline**: After core gameplay is fun.

**Work**:
- Performance profiling (map rendering under 200ms)
- Accessibility improvements
- UI polish and animations
- Playtesting with partner for balance tuning

---

## Testing Strategy

### Unit Tests
```bash
npm test              # Run test suite
```

### Manual Testing Checklist
Before each commit to GitHub:
- [ ] Map loads correctly
- [ ] Two players can spawn in same session
- [ ] Turn loop advances properly
- [ ] Combat resolves as expected
- [ ] No console errors or crashes

### Playtest Protocol
1. Localhost deployment on developer machine
2. Partner plays against 3 different AI difficulties
3. Log balance issues (spawns too fast/weak, combat too easy/hard)
4. Adjust constants and re-test
5. Commit only after balance feels "fair"

---

## Documentation Updates

- [ ] README.md — Update with current features and install instructions
- [ ] GAME_DESIGN.md — Add implemented features section
- [ ] ARCHITECTURE.md — Update with actual tech choices made
- [ ] ROADMAP.md — This file; update progress regularly

---

## GitHub Workflow

```bash
# After completing a milestone
git add .
git commit -m "Describe what was built and why"
git push origin main

# Tag releases
git tag -a v0.1.0 -m "Phase 1 prototype complete"
git push origin --tags
```

---

## Risk Assessment

| Risk | Probability | Impact | Mitigation |
|------|-------------|--------|------------|
| Map data too complex to generate | Medium | High | Start with simplified GeoJSON, fallback to procedural generation |
| Combat system unbalanced | High | Medium | Extensive playtesting phase before "finalizing" |
| AI too predictable | High | Low | Add randomization from day one; multiple decision trees |
| UI doesn't scale to many provinces | Low | High | Use canvas rendering instead of DOM elements for Phase 1+ |

---

## Notes

- Keep code simple and readable over clever optimization in Phase 1.
- Design with serverless in mind (Express is already compatible).
- Don't worry about perfect balance — iterate through playtesting.
- Push to GitHub even if not feature-complete — "works-in-progress" is fine.
