# Game Design Document

## Core Concept

A territory-conquest strategy game where players compete to control the most land on Earth. Starting as their home country, players expand outward, conquering neighboring provinces and eliminating AI opponents along the way.

---

## World Generation

### Map Architecture (Clarified Design)

**RISK+ is a custom illustrated strategy-game map, NOT a GIS application or conventional web map.**

#### Map Rendering Principles

1. **Custom Illustrated Board**: The game uses locally stored SVG geometry
2. **No External Dependencies**: No OSM tiles, external basemaps, or street-map services
3. **Stylized Geography**: Recognizable world continents with artistic simplification
4. **Gameplay-Optimized**: Boundaries designed for clear playability over geographic precision

#### Visual Design Requirements

- Custom illustrated strategy-game map with recognizable world geography
- Artistically simplified coastlines and province boundaries for gameplay readability  
- Locally controlled SVG/Canvas rendering (no external tile loading)
- Clear territory ownership, troop counts, capitals, terrain visible
- Meaningful geographical adjacency including strategic land connections
- Responsive zooming, panning, territory selection with interaction feedback

**Note:** Real geographical datasets MAY be used as source material for creating stylized geometry, but gameplay and visual clarity take priority over geographic precision. An illustrative map should NOT use random shapes, scattered circles, or unrecognizable abstract blobs.

#### Map Structure

- ~328 provinces distributed across ~56 countries representing all continents
- Stylized polygon territories (not circles or random shapes)  
- Adjacency graph for strategic land connections and naval routes
- Terrain types: mountains, plains, jungle, desert based on geographic logic

---

## Player Types

### Humans (2 players)

- Choose a starting country from available options
- Direct control of all units in their territory
- Can see AI moves (optional transparency mode)

### AI Opponents (~6)

- Each manages territories for strategic balance
- Territory size: Multiple provinces per AI entity
- Behavior: Defensive near capitals, aggressive at frontiers
- Difficulty levels: Novice, competent, cunning

---

## Core Mechanics (Phase 1)

### Starting Conditions

- Player 1: Starts with their home country (capital + adjacent provinces)
- Player 2: Same setup as Player 1
- All AI: Each controls multiple provinces near strategic chokepoints
- Spawn rate: **1 troop per player per day** (adjustable difficulty)

### Combat System

**Turn Structure:**
1. Recruitment phase (spawns troops at home country, up to X/day)
2. Movement & attack phase (each side acts in alternating order)
3. Resolution of all attacks
4. End of turn

**Attacking:**
- Attack force: 1-5 units per move
- Adjacency only (no jumping; roads matter)
- Defense bonus: +1 troop per defender's home country territory
- Terrain modifiers apply (+2 mountains, -1 jungles, etc.)

### Territory Control

- Conquered province = full control
- Home country provinces: 2x spawning rate, terrain bonuses
- AI home countries: Defended with AI spawn pool
- No "conquest bonus" for humans yet — pure territory defense

---

## Map Architecture (Technical)

### Three-Layer Separation

The map system uses three distinct layers to separate concerns:

1. **Geographical Data Layer** (`game-state.json`)
   - Province coordinates (x, y) and adjacency graph
   - Terrain types and resources per territory
   - Player ownership tracking
   - Game state and turn progression

2. **Gameplay Logic Layer** (`src/game-engine.js`)
   - Turn loop mechanics
   - Combat resolution algorithms  
   - AI behavior and decision making
   - Recruitment and spawning rules

3. **Visual Rendering Layer** (`public/js/app.js`)
   - SVG-based map visualization
   - Province styling and color coding
   - Interactive element creation (click handlers, tooltips)
   - Animation and visual feedback

**These layers remain independent:** Changes to gameplay logic do not require rendering changes, and vice versa. The graphical layer can be redesigned without affecting game mechanics.

### Rendering Technology

- SVG-based rendering for scalable, interactive map elements
- Local geometry generation (no external tile loading)
- Stylized continent shapes optimized for playability
- Ownership colors applied to territorial boundaries

---

## Expansion Phases

### Phase 1: Foundation (CURRENTLY ACTIVE) ✅

**Features:**
- Basic map generation with SVG rendering
- Turn-based combat system
- Territory control and visualization
- Single unit type (infantry)
- Server-side persistence via JSON file

### Phase 2: Units & Research

**Features:**
- Multiple unit types (infantry, cavalry, artillery, naval)
- Research tree UI and logic
- Unit counters in territory display
- Terrain-based resource generation with MINERALS, FUEL, RARE_METALS, TECH

### Phase 3: Naval & Special Mechanics

**Features:**
- Ocean provinces and naval unit deployment
- Ship movement/attack mechanics along routes
- Supply lines and logistics visualization
- Historical event system

### Phase 4: Polish & Optimization

**Work:**
- Performance profiling (map rendering under 200ms)
- Accessibility improvements
- UI polish and animations
- Playtesting with partner for balance tuning

---

## Winning Conditions

1. **Last Standing**: Eliminate all opponents (including last AI player)
2. **Majority Control**: Control >50% of all provinces
3. **Capital Conquest**: Capture enough enemy capitals
4. **Research Victory**: First to max research level wins

---

## Balance Considerations

- Player vs AI: Players should survive 1-2 weeks (game days)
- Map size: Large enough for multiple frontiers, small enough to visualize on stylized board
- Spawn rates: Keep armies from overwhelming the map too quickly
- Defensive advantage: Territory holders should outnumber attackers initially
