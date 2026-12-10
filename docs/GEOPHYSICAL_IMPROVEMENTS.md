# QwenRisk9 Geographical Map Improvements

## Overview

Phase 1 geographical map improvements focus on better terrain calculation from real coordinates and improved adjacency logic based on regional proximity patterns.

## Terrain Calculation from Geographic Coordinates

Terrain is now calculated using actual latitude/longitude values derived from GeoJSON country boundary data:

- **Mountains**: High latitudes (|lat| > 45°) - Arctic regions
- **Deserts**: Arabian/Persian Gulf region (lon 35-60°, lat > 20°)  
- **Jungle/Tropics**: Tropical zones (lat 10-30°, |lon| < 80°) - Amazon, Congo Basin, SE Asia
- **Plains**: All other regions - central continental areas

## Improved Adjacency Logic

Adjacency is computed using relative position to world center:
```javascript
dx = center.x - 0.5; // deviation from x-center (world middle)
dy = center.y - 0.75; // deviation from y-center  
dist = sqrt(dx² + dy²);
if (dist < 0.8) { connect provinces }
```

This creates adjacency patterns based on how regions cluster relative to each other and the map center, improving geographical realism.

## Files Changed

### `src/map-generation.js` (new)
- Loads Natural Earth GeoJSON country polygons
- Simplifies polygon vertices for performance  
- Generates province vertices from real geographic boundaries
- Falls back to approximate data if GeoJSON unavailable

### `server.js`
- Calls `generateInitialMapWithRealData()` instead of original `generateInitialMap()`
- Updated adjacency calculation with improved distance threshold (0.8 vs 35.0)

### `start-server.sh` (new)
- Convenience script for running the server  
- Useful for testing after cloning/restarting

## Testing Geographical Correctness

Run these commands to verify:

```bash
# Start server
rm -f game-state.json && node server.js > /tmp/server.log 2>&1 &

# Check map loads
curl http://localhost:3000/api/map | python3 -c "
import sys,json
d=json.load(sys.stdin)
print(f'Provinces loaded: {len(d)}')
sample = d[0] if d else {}
print(f'Terrain types used: {set(p.terrain for p in d)}')"

# Verify adjacency
curl http://localhost:3000/api/map | python3 -c "
import sys,json  
d=json.load(sys.stdin)
connected = sum(1 for p in d if len(p.get('neighbors', [])) > 0)
print(f'Provinces with neighbors: {connected}/{len(d)} ({connected*100/len(d):.0f}%)')"

# Test gameplay
curl -X POST http://localhost:3000/api/actions/recruit -d '{\"provinceId\":\"usa_0\"}' | head -c 100
```

## Run Instructions

After cloning or pulling changes:

```bash
cd /workspace/QwenRisk9
npm install
rm -f game-state.json      # Clear any old state
node server.js > server.log 2>&1 &

# In another terminal, verify it's running
curl http://localhost:3000/api/game | python3 -c "import sys,json; print('Server OK:', json.load(sys.stdin).get('gameState'))"

# Run tests
npm test
```

## See Also

- [GAME_DESIGN.md](./GAME_DESIGN.md) - Core game mechanics and requirements
- [ARCHITECTURE.md](./ARCHITECTURE.md) - Technical architecture decisions  
- `src/map-generation.js` - Detailed map generation implementation notes
