# Game Design Document

## Core Concept

A territory-conquest strategy game where players compete to control the most land on Earth. Starting as their home country, players expand outward, conquering neighboring provinces and eliminating AI opponents along the way.

---

## World Generation

### Geography (Phase 1 ✅)
- **~328 provinces** distributed across ~65 countries representing all continents (North America, South America, Europe, Africa, Asia, Middle East)
- Real geographic coordinates from center points of actual countries
- Provinces: simplified polygons (3-7 vertices around geographic centers)
- Countries organized by region: USA, Canada, Mexico + Caribbean; Brazil + Argentina + Chile + Peru + Colombia + Venezuela + Ecuador + Bolivia + Guyana + Suriname + French Guiana; UK, France, Germany, Poland + Nordic + Baltic + Eastern European nations; Egypt, Nigeria, Kenya, South Africa + ~12 other African nations; Saudi Arabia, Iraq, Iran, Turkey + ~5 Middle Eastern nations; China, Japan, India, Korea + Southeast Asian nations
- **Adjacency graph**: Bidirectional connections between neighboring provinces for flexible conquest

### Terrain & Geography ✅
- Terrain generation based on geographic location (mountains in high latitudes, deserts in Middle East)
- Strategic advantages: coastal access, mountain passes
- Climate zones affect unit effectiveness (snow resistance, jungle penalties)

---

## Player Types

### Humans (2 players)
- Choose a starting country from ~50 options
- Direct control of all units in their territory
- Can see AI moves (optional transparency mode)

### AI Opponents (~193)
- Each manages one "super-country" composed of multiple real countries
- Territory size: 2-4 real countries per AI
- Behavior: defensive near capitals, aggressive at frontiers
- Difficulty levels: novice, competent, cunning

---

## Core Mechanics (Phase 1)

### Starting Conditions
- Player 1: Starts with their home country (capital + adjacent provinces)
- Player 2: Starts with same setup
- All AI: Each controls 2-4 real countries near strategic chokepoints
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
- AI home countries: defended with AI spawn pool
- No "conquest bonus" for humans yet — pure territory defense

---

## Expansion Phases

### Phase 1: Foundation (Current)
- Basic map generation
- Turn-based combat
- Territory control
- Single unit type

### Phase 2: Units & Research
- **Unit types**: Infantry, Cavalry, Artillery, Naval, Air units
- **Research tree**: unlocks stronger units, faster spawning
- **Special abilities**: mountain passes, coastal raids, air superiority

### Phase 3: Naval & Special Mechanics
- Ocean provinces
- Naval movement/attack (ships must travel routes)
- Naval research (carriers, aircraft carriers, submarines)
- Supply lines and logistics

### Phase 4: Diplomacy & Events
- Temporary alliances between AI players
- Historical events (historical battle bonuses)
- Economic resources affecting spawn rates

---

## Winning Conditions

1. **Last Standing**: Eliminate all opponents (including last AI player)
2. **Majority Control**: Control >50% of all provinces
3. **Capital Conquest**: Capture enough enemy capitals
4. **Research Victory**: First to max research level wins

---

## Balance Considerations

- Player vs AI: Players should survive 1-2 weeks (game days)
- Map size: Large enough for multiple frontiers, small enough to visualize
- Spawn rates: Keep armies from overwhelming the map too quickly
- Defensive advantage: Territory holders should outnumber attackers initially
