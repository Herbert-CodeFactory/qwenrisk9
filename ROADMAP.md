# Roadmap & Milestones

## Current Status: Phase 1 - Foundation Complete (v0.2.1)

### ✅ Completed Features (Phase 1)

**Geographic Map Generation:**
- Real world country centers mapped to stylized SVG polygons
- ~328 provinces across ~56 countries (USA, China, Russia, Brazil, India, Japan, Australia + Europe, Africa, Middle East)
- Adjacency graph with bidirectional connections between neighboring provinces
- Terrain types: mountain, plains, jungle, desert based on geographic location

**Server-side Persistence:**
- JSON file-based persistence (`game-state.json` in project root)
- Manual save after every turn/action
- State survives server restarts (verified working)

**REST API Multiplayer Support:**
- HTTP endpoints at `http://localhost:3000/api/*`
- Player join/start via POST requests
- Real-time state sync through JSON polling responses
- No WebSocket required in Phase 1 (API-only design)

**Enhanced Testing:**
- 20+ unit tests in `test/game.test.js` - verify game engine functions
- HTTP integration tests in `test/phase1-comprehensive.test.js` - end-to-end multiplayer verification  
- Integration tests validate: player actions, phase gating, AI behavior, state sharing
- All tests passing

**Stylized Map Rendering (Latest):**
- SVG-based custom game board (no OSM tiles or external basemaps)
- Recognizable continent shapes with stylized boundaries
- Province polygons instead of circles
- Clear ownership colors: Red (Player 1), Green (Player 2), Blue (AI), Gray (Neutral)

---

## Roadmap Phases

### Phase 1: Foundation ✅ **COMPLETE**

**Goal:** Playable prototype with basic mechanics on localhost.

**Completed Items:**
- [x] Project scaffolding and initialization
- [x] Architecture documentation written
- [x] Map data structure defined (~328 provinces)
- [x] Basic game engine (turn loop, recruitment, combat)
- [x] HTML UI for map display (SVG rendering layer)
- [x] Two-player local mode (separate browser sessions via REST API)
- [x] Local persistence with JSON file auto-save
- [x] Combat system logic implemented
- [x] AI opponent behavior
- [x] Stylized game board SVG rendering

**Deliverable:** `http://localhost:3000` with playable prototype — **COMPLETE.**

---

### Phase 2: Units & Research (IN PROGRESS ⏳)

**Timeline:** ~3-4 weeks after Phase 1 completion.

**Features to Implement:**
- Multiple unit types (infantry, cavalry, artillery, naval)
- Research tree UI and logic
- Unit counters in territory display
- Terrain-based resource generation with MINERALS, FUEL, RARE_METALS, TECH
- Unit-specific modifiers to combat system

**Milestones:**
- [x] Define unit balance constants
- [x] Implement resource collection endpoint (`/api/actions/resource`)
- [x] Resource generation during turn cycle
- [ ] Build research system integration (UI + logic)
- [ ] Build unit deployment/upgrade UI
- [ ] Add unit-specific modifiers to combat resolution

**Recent Changes:**
- Added `/api/actions/resource` endpoint for terrain-based resource generation
- Implemented `parseOwnerId()` in game-engine.js for tracking research progression
- Enhanced AI with resource-aware strategic behavior
- AI now considers mineral surplus when attacking

---

### Phase 3: Naval & Special Mechanics (PLANNED 📋)

**Timeline:** ~4 weeks after Phase 2 completion.

**Features to Plan:**
- Ocean provinces and naval unit deployment
- Ship movement/attack mechanics along routes
- Supply lines and logistics visualization  
- Historical event system (battles, strategic moments)
- Economic resources affecting spawn rates
- Temporary alliances between AI players

---

### Phase 4: Polish & Optimization (PLANNED 📋)

**Timeline:** After core gameplay is fun.

**Work Items:**
- Performance profiling (map rendering under 200ms)
- Accessibility improvements (keyboard navigation, screen reader support)
- UI polish and animations for visual feedback
- Playtesting with partners for balance tuning
- Documentation refinement

---

## Testing Strategy

### Unit Tests
```bash
npm test              # Run test suite
```

### Manual Testing Checklist  
Before each commit to GitHub:
- [ ] Map loads correctly (stylized SVG board visible)
- [ ] Two players can spawn in same session via API
- [ ] Turn loop advances properly (recruitment → combat → end turn)
- [ ] Combat resolves as expected between adjacent provinces
- [ ] No console errors or crashes

### Playtest Protocol
1. Localhost deployment on developer machine
2. Partner plays against 3 different AI difficulties
3. Log balance issues (spawns too fast/weak, combat too easy/hard)
4. Adjust constants and re-test
5. Commit only after balance feels "fair"

---

## Documentation Maintenance

### Existing Documents (Authoritative Sources)
- **README.md** — Project overview, features, installation
- **GAME_DESIGN.md** — Core mechanics and map design philosophy  
- **ARCHITECTURE.md** — Technical implementation details
- **ROADMAP.md** — Current progress and next steps

### Documentation Update Protocol
1. Check existing docs first before creating new files
2. Update relevant existing documents rather than creating duplicates
3. Keep docs concise and current
4. Document changes in commit messages

---

## GitHub Workflow

```bash
# After completing work or milestone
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
| Map data too complex to generate | Low | High | Start with simplified SVG geometry; use real geo as reference only |
| Combat system unbalanced | Medium | Medium | Extensive playtesting phase before finalizing balance |
| AI too predictable | Medium | Low | Add randomization from day one; multiple decision trees |
| UI doesn't scale to many provinces | Low | High | SVG rendering handles any number of elements efficiently |

---

## Current Priorities

### Immediate (This Week)
1. Complete Phase 2 unit system implementation
2. Add research tree logic
3. Implement resource collection and distribution
4. Update documentation with completed features

### Short-term (Next Month)
1. Unit deployment UI
2. Research progression mechanics  
3. Balance tuning through playtesting
4. Performance optimization

### Long-term
1. Phase 3 naval mechanics planning
2. Accessibility improvements
3. Final polish and release preparation

---

## Version Status

- **v0.2.1** - Phase 1 Foundation Complete, Phase 2 In Progress
- Stable production build available at `http://localhost:3000`
- Git branch: `main` → origin/main
- Latest commit: SVG map rendering with stylized game board
