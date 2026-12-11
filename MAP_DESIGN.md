# Map Design Principles for QwenRisk9 (RISK+)

This document establishes the **permanent architectural and design decisions** for RISK+ map rendering, superseding any conflicting previous requirements or implementations.

## Product Vision

**RISK+ is a browser-based territorial conquest strategy game inspired by RISK and grand strategy games. It is a custom illustrated strategy-game board, NOT a GIS application or conventional interactive web map.**

## Core Design Principles

### 1. Custom Illustrated Map Architecture

- ✅ **Custom illustrated strategy-game map** with recognizable world geography
- ✅ **Artistically simplified coastlines and province boundaries** designed for gameplay readability
- ✅ **Locally stored and controlled SVG geometry** (no external tile dependencies)
- ❌ **NO dependency on OpenStreetMap tiles, external basemap services, or conventional street-map rendering**

### 2. Geometry Requirements

#### Valid Approaches:
- Stylized polygon territories with recognizable continent shapes
- Simplified coastlines optimized for playability over geographic precision
- Clear visual distinction between territory boundaries
- Meaningful adjacency relationships (land connections and naval routes)

#### Invalid Approaches:
- ❌ Random shapes without geographic meaning
- ❌ Scattered circles without territorial continuity
- ❌ Placeholder or abstract blob geometry
- ❌ Unrecognizable abstract world representations
- ❌ Direct rendering of OSM tiles as-is without artistic adaptation

### 3. Gameplay Clarity Requirements

**Territory visualization must clearly show:**
- Territory ownership (player vs AI)
- Troop counts within each province
- Capital cities or strategic points
- Terrain types and their military modifiers
- Resources and important gameplay information

### 4. Visual Design Guidelines

#### Stylization Principles:
1. **Recognizability**: Continents should be recognizable even when simplified
2. **Playability**: Boundaries optimized for clear visual distinction during gameplay
3. **Aesthetics**: Artistically pleasing design with consistent visual style
4. **Performance**: Efficient SVG rendering that scales to map size

#### Color Coding:
- **Primary Players**: Distinct, contrasting colors (e.g., red/green)
- **AI Opponents**: Neutral color (blue or gray)
- **Neutral Territories**: Muted gray for unclaimed provinces
- **Selection Feedback**: Highlight color when province is clicked/selected

### 5. Separation of Concerns

The map system maintains three independent layers:

| Layer | Responsibility | Example Files |
|-------|---------------|---------------|
| **Geographical Data** | Province coordinates, adjacency graph, terrain data | `game-state.json` |
| **Gameplay Logic** | Turn mechanics, combat resolution, AI behavior | `src/game-engine.js`, `server.js` |
| **Visual Rendering** | SVG map visualization and styling | `public/js/app.js` |

**Benefits of this separation:**
- Changes to game rules don't require rendering code modifications
- Visual style can be completely redesigned without logic changes
- Each layer can be optimized independently
- Easier testing and debugging across layers

## Data vs. Rendering Decisions

### When to Modify Geographical Data Layer:
- Adjusting province coordinates for better playability
- Modifying adjacency relationships for balanced gameplay
- Adding/removing terrain types
- Updating resource distribution

### When to Modify Rendering Layer:
- Changing SVG styling and visual design
- Modifying color schemes
- Adjusting territory shape rendering
- Implementing new interactive feedback mechanisms

**Never modify:**
- Game state data through the rendering layer
- Combat logic through visual elements
- Core turn mechanics for cosmetic reasons

## Implementation Standards

### SVG Rendering (Current Approach)

```javascript
// Module-level SVG_NS constant (required for createElementNS)
const SVG_NS = "http://www.w3.org/2000/svg";

// Create SVG element and immediately append to DOM
const svgMap = document.createElementNS(SVG_NS, 'svg');
container.appendChild(svgMap);  // Critical: must append before use

// Draw territories as polygons (not circles)
territoryPath.setAttribute('d', stylizedPolygonData);
territoryPath.setAttribute('fill', ownershipColor);
```

### Style Requirements

- **Province shapes**: Stylized irregular polygons (game-like, not perfect geometric shapes)
- **Borders**: Clear but not overwhelming stroke width
- **Colors**: Distinct for ownership tracking, muted for neutral territories
- **Background**: Subtle ocean/grid pattern indicating game board aesthetic

## Superseded Requirements

The following previous requirements are **superseded** and should be considered invalid:

1. ❌ "Use OpenStreetMap tiles" → **Superseded by custom SVG rendering**
2. ❌ "GIS application approach" → **Superseded by illustrated strategy board**  
3. ❌ "Canvas API for rendering" → **Superseded by SVG API (better interaction)**
4. ❌ "Abstract blobs or random shapes" → **Superseded by stylized polygons with geographic meaning**

## Verification Checklist

Before committing map-related code:

- [ ] Does the map use locally generated SVG geometry?
- [ ] Are there no external tile service dependencies?
- [ ] Can continent shapes be recognized (even simplified)?
- [ ] Are territory boundaries clear and distinct?
- [ ] Do province colors clearly indicate ownership?
- [ ] Is the rendering separated from game logic?
- [ ] Does the code use module-level SVG_NS constant?

## Future Considerations

### Potential Enhancements:
- Animated troop movement between provinces
- Terrain indicators (mountain icon, desert shading)
- Capital city markers
- Resource icons overlay
- Supply line visualization

### NOT Recommended:
- Switching back to OSM tiles or external services
- Using complex WebGL rendering unless clearly needed
- Adding dependencies that increase bundle size without clear benefit

## Maintenance Notes

When updating this document:
1. Refer to existing documentation (README.md, ARCHITECTURE.md) first
2. Avoid creating redundant files with overlapping content
3. Keep this as the authoritative source for map design decisions
4. Update version number in header when making major changes
