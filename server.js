const express = require('express');
const path = require('path');
const fs = require('fs');

// Import unit system definitions
const UnitsModule = require('./src/unit-system.js');
const UNIT_TYPES = UnitsModule.UNIT_TYPES;

// Import research system for tech progression
const ResearchSystem = require('./src/research-system.js');

// Import resource generation module
const ResourceSystem = require('./src/resource-generation.js');

// Export gameState globally for game-engine module to access
global.gameStateObj = null;

function setGlobalGameState(g) {
  global.gameStateObj = g;
}

// Helper function to parse units from owner ID
function parseUnitsFromOwnerId(ownerId) {
  if (!ownerId || typeof ownerId !== 'string') {
    return { baseOwner: ownerId, units: [] };
  }
  
  const parts = ownerId.split('|');
  let baseOwner = parts[0] || '';
  let unitData = parts.slice(1).join('|') || '';
  
  const units = [];
  if (unitData) {
    for (const pair of unitData.split(',')) {
      const [type, count] = pair.split(':');
      // Handle both short names (INFANTRY, CAVALRY, ARTILLERY) and stored format (infantry, cavalry, artillery)
      let normalizedType = type.toUpperCase();
      if (normalizedType in UNIT_TYPES) {
        units.push({ 
          typeId: normalizedType,  // Use uppercase key for UNIT_TYPES lookup
          count: parseInt(count) || 0 
        });
      } else if (type.toLowerCase() in Object.values(UNIT_TYPES).map(u => u.id)) {
        // Fallback: try lowercase id from values
        const unitDef = Object.values(UNIT_TYPES).find(u => u.id === type.toLowerCase());
        if (unitDef) {
          units.push({ 
            typeId: normalizedType,
            count: parseInt(count) || 0 
          });
        }
      }
    }
  }

  
  return { baseOwner, units };
}

function buildUnitsString(units) {
  if (!units || !Array.isArray(units)) return '';
  
  const parts = [];
  for (const u of units) {
    const typeName = UNIT_TYPES[u.typeId]?.id;
    if (typeName && u.count > 0) {
      parts.push(`${typeName}:${u.count}`);
    }
  }
  return parts.join(',');
}

function getGameState() {
  return global.gameStateObj || {};
}


// Game engine functions (combat, turn logic)
const gameEngine = require('./src/game-engine.js');
const mapGeneration = require('./src/map-generation.js'); // Real world geography with GeoJSON support
const aiController = require('./src/ai-controller.js'); // AI opponent behavior controller

const app = express();

let aiOpponents = [];
const PORT = process.env.PORT || 3000;
const BASE_DIR = '/workspace/QwenRisk9';
const STATE_FILE = path.join(BASE_DIR, 'game-state.json');

// Serve frontend HTML at root and index.html file
app.use('/', express.static(path.join(BASE_DIR)));

// Serve frontend if no API routes match
app.get('/', (req, res) => {
  const indexPath = path.join(BASE_DIR, 'index.html');
  fs.readFile(indexPath, 'utf8', (err, content) => {
    if (err) {
      // Fallback: show a welcome page or load from public folder
      const fallbackPath = path.join(BASE_DIR, 'public/index.html');
      fs.readFile(fallbackPath, 'utf8', (err2, fallback) => {
        if (!err2) res.send(fallback);
        else res.status(500).send('No index.html found');
      });
    } else {
      res.set('Content-Type', 'text/html; charset=utf-8');
      res.send(content);
    }
  });
});

app.use(express.json());
app.use(express.static(path.join(BASE_DIR, 'public')));

let gameState;

/**
 * Parse owner ID into object with base + units
 */
function parseUnits(ownerId) {
  if (!ownerId || typeof ownerId !== 'string') return { base: '', units: [] };
  
  const parts = ownerId.split('|');
  const baseOwner = parts[0] || '';
  const unitData = parts.slice(1).join('|') || '';
  const units = [];
  
  if (unitData) {
    for (const entry of unitData.split(',')) {
      const match = entry.match(/([^:]*):?(\d+)/);
      if (match) {
        const [_, typeStr, countStr] = match;
        const normalizedType = UNIT_TYPES[typeStr]?.id || typeStr;
        
        if (normalizedType && parseInt(countStr) > 0) {
          units.push({ typeId: normalizedType, count: parseInt(countStr) });
        }
      }
    }
  }
  
  return { base: baseOwner, units };
}

/**
 * Serialize owner ID to string with unit counts
 * Simple version: just concatenate type names with their counts
 */
function serializeOwnerId(ownerData) {
  const base = ownerData.base || '';
  let parts = [];
  
  for (const u of ownerData.units) {
    // Don't accumulate - use the exact count from unit object
    // Format: type:N,type2:N,etc
    const existingEntry = parts.filter(p => /^(\w+):/.test(p)).slice(-1)[0] || '';
    
    if (existingEntry && existingEntry.startsWith(u.typeId)) {
      // Same unit type - update its count to match the parsed object exactly
      const [_, existingC] = existingEntry.split(':');
      parts[parts.length - 1] = u.typeId + ':' + u.count;
    } else {
      parts.push(u.typeId + ':' + u.count);
    }
  }
  
  return base + '|' + parts.join(',');
}

function loadGameState() {
  console.log('QwenRisk9 server starting at http://localhost:3000');
  
  // Check if state file exists and load it
  try {
    const fs = require('fs');
    const path = require('path');
    const gameStatePath = path.join(BASE_DIR, 'game-state.json');
    
    if (fs.existsSync(gameStatePath)) {
      const savedState = JSON.parse(fs.readFileSync(gameStatePath, 'utf8'));
      
      // Deserialize owner IDs back to string format with units
      for (const [provinceId, province] of Object.entries(savedState.provinces || {})) {
        if (province.ownerId && typeof province.ownerId === 'string') {
          const parsed = parseUnits(province.ownerId);
          province.ownerId = serializeOwnerId(parsed);
        }
      }
      
      gameState = savedState;
      
      // Export to global for game-engine module to access (race-condition fix)
      if (typeof global !== 'undefined') {
        global.gameStateObj = gameState;
      }
      
      console.log(`Loaded game state from disk. Turn: ${gameState.turn}, Provinces: ${Object.keys(gameState.provinces || {}).length}`);
    } else {
      // No state file exists - create new game
      console.log('No game-state.json found - initializing new game');
      initializeNewGame();
    }
  } catch (e) {
    // If any error reading state, initialize fresh
    console.warn('Error loading saved game state:', e.message);
    initializeNewGame();
  }
  
  // Expose gameEngine as Express singleton so routes can access it
  if (gameEngine) {
    app.set('gameEngine', gameEngine);
  }
}

function saveGameState() {
  // Serialize owner IDs with units before saving
  for (const [provinceId, province] of Object.entries(gameState.provinces || {})) {
    if (province.ownerId && typeof province.ownerId === 'string') {
      const parsed = parseUnits(province.ownerId);
      province.ownerId = serializeOwnerId(parsed);
    }
  }
  
  // Save the game state with serialized owner IDs
  fs.writeFileSync(STATE_FILE, JSON.stringify(gameState, null, 2));
}

function initializeNewGame() {
  gameState = {
    id: 'GAME_' + Date.now().toString(36).toUpperCase(),
    turn: 0,
    day: 1,
    gameState: 'setup', // setup -> idle -> combat
    provinces: {},
    players: [],
    aiOpponents: [],
    settings: { spawnRate: 1, maxTroopsPerDay: 5, combatModifier: 0.8 }
  };
  
  // Use real world geography if GeoJSON is available, otherwise fall back to approximate data
  const useRealGeography = typeof mapGeneration === 'object' && mapGeneration.generateInitialMapWithRealData;
  if (mapGeneration && mapGeneration.generateInitialMapWithRealData) {
    const mapData = mapGeneration.generateInitialMapWithRealData();
    console.log(`Loaded ${mapData ? Object.keys(mapData || {}).length : 0} provinces from GeoJSON`);
    gameState.provinces = mapData || {};
  } else if (mapGeneration && typeof mapGeneration.generateInitialMap === 'function') {
    const result = mapGeneration.generateInitialMap();
    console.log(`Loaded ${result ? Object.keys(result || {}).length : 0} provinces from approximate data`);
    gameState.provinces = result || {};
  } else {
    generateInitialMap();
    console.warn('Using approximate geography - GeoJSON not available');
  }

  initAI();
  
  // Register gameState with game engine
  gameEngine.setGameState(gameState);
  
  // Expose gameEngine as Express singleton for request handlers
  app.set('gameEngine', gameEngine);
  
  // Initial game state is setup, then automatically goes to idle for recruitment
  if (gameState.gameState === 'setup') {
    gameState.gameState = 'idle';
  }
  
  // Ensure proper initial phase: start in idle (recruitment) mode
  if (!gameState.combatPhase) {
    // combatPhase is false by default, but ensure it's explicitly set for clarity
    // This allows recruit endpoint to work on first load
  } else {
    gameState.combatPhase = false; // Normalize: start in recruitment phase
  }
  
  // Export to global for game-engine module to access (race-condition fix)
  if (typeof global !== 'undefined') {
    global.gameStateObj = gameState;
  }
}

function generateInitialMap() {
  const countryCenters = [
    // North America - 3 countries
    { code: 'usa', x: 0.50, y: 0.32 },
    { code: 'canada', x: 0.45, y: 0.28 },
    { code: 'mexico', x: 0.55, y: 0.36 },
    // Caribbean - 7 countries
    { code: 'cuba', x: 0.54, y: 0.39 },
    { code: 'jamaica', x: 0.53, y: 0.41 },
    { code: 'haiti', x: 0.55, y: 0.39 },
    { code: 'puerto_rico', x: 0.54, y: 0.40 },
    { code: 'dominica', x: 0.56, y: 0.38 },
    // South America - 12 countries
    { code: 'brazil', x: 0.75, y: 0.62 },
    { code: 'argentina', x: 0.82, y: 0.68 },
    { code: 'chile', x: 0.90, y: 0.63 },
    { code: 'peru', x: 0.78, y: 0.58 },
    { code: 'colombia', x: 0.72, y: 0.54 },
    { code: 'venezuela', x: 0.73, y: 0.52 },
    { code: 'ecuador', x: 0.77, y: 0.61 },
    { code: 'bolivia', x: 0.78, y: 0.64 },
    // Europe - 25 countries (Western + Eastern + Baltic)
    { code: 'uk', x: 0.23, y: 0.33 },
    { code: 'ireland', x: 0.21, y: 0.33 },
    { code: 'france', x: 0.27, y: 0.38 },
    { code: 'spain', x: 0.21, y: 0.36 },
    { code: 'italy', x: 0.25, y: 0.40 },
    { code: 'germany', x: 0.28, y: 0.37 },
    { code: 'poland', x: 0.29, y: 0.36 },
    { code: 'netherlands', x: 0.25, y: 0.35 },
    { code: 'belgium', x: 0.25, y: 0.37 },
    { code: 'sweden', x: 0.24, y: 0.28 },
    { code: 'norway', x: 0.20, y: 0.26 },
    { code: 'finland', x: 0.18, y: 0.30 },
    { code: 'denmark', x: 0.23, y: 0.34 },
    { code: 'portugal', x: 0.19, y: 0.36 },
    { code: 'greek', x: 0.24, y: 0.42 },
    { code: 'russia', x: 0.22, y: 0.32 },
    { code: 'belarus', x: 0.24, y: 0.33 },
    { code: 'ukraine', x: 0.26, y: 0.35 },
    { code: 'moldova', x: 0.27, y: 0.36 },
    { code: 'estonia', x: 0.21, y: 0.29 },
    { code: 'latvia', x: 0.22, y: 0.29 },
    { code: 'lithuania', x: 0.23, y: 0.29 },
    // Africa - 18 countries total
    { code: 'egypt', x: 0.33, y: 0.45 },
    { code: 'algeria', x: 0.31, y: 0.48 },
    { code: 'libya', x: 0.35, y: 0.46 },
    { code: 'tunisia', x: 0.32, y: 0.44 },
    { code: 'morocco', x: 0.30, y: 0.44 },
    { code: 'nigeria', x: 0.36, y: 0.52 },
    { code: 'ghana', x: 0.37, y: 0.53 },
    { code: 'senegal', x: 0.35, y: 0.51 },
    { code: 'mali', x: 0.34, y: 0.50 },
    { code: 'kenya', x: 0.39, y: 0.54 },
    { code: 'ethiopia', x: 0.37, y: 0.51 },
    { code: 'somalia', x: 0.40, y: 0.52 },
    { code: 'south_africa', x: 0.37, y: 0.62 },
    { code: 'zimbabwe', x: 0.36, y: 0.59 },
    { code: 'mozambique', x: 0.38, y: 0.60 },
    { code: 'tanzania', x: 0.38, y: 0.55 },
    // Middle East - 9 countries
    { code: 'saudi_arabia', x: 0.38, y: 0.48 },
    { code: 'iraq', x: 0.36, y: 0.49 },
    { code: 'iran', x: 0.41, y: 0.50 },
    { code: 'turkey', x: 0.28, y: 0.46 },
    { code: 'israel', x: 0.37, y: 0.47 },
    { code: 'syria', x: 0.35, y: 0.49 },
    { code: 'yemen', x: 0.39, y: 0.52 },
    { code: 'oman', x: 0.43, y: 0.51 },
    { code: 'jordan', x: 0.36, y: 0.48 },
    // Asia - 31 countries total (East + South + Southeast + Central + Korea)
    { code: 'china', x: 0.66, y: 0.40 },
    { code: 'japan', x: 0.95, y: 0.41 },
    { code: 'mongolia', x: 0.48, y: 0.36 },
    { code: 'india', x: 0.70, y: 0.50 },
    { code: 'pakistan', x: 0.61, y: 0.49 },
    { code: 'bengal', x: 0.68, y: 0.52 },
    { code: 'srilanka', x: 0.72, y: 0.53 },
    { code: 'vietnam', x: 0.69, y: 0.47 },
    { code: 'thailand', x: 0.67, y: 0.46 },
    { code: 'indonesia', x: 0.73, y: 0.57 },
    { code: 'philippines', x: 0.88, y: 0.48 },
    { code: 'myanmar', x: 0.69, y: 0.48 },
    { code: 'afghanistan', x: 0.58, y: 0.49 },
    { code: 'tajikistan', x: 0.49, y: 0.47 },
    { code: 'kyrgyzstan', x: 0.46, y: 0.45 },
    { code: 'uzbekistan', x: 0.47, y: 0.46 },
    { code: 'turkmenistan', x: 0.45, y: 0.48 },
    { code: 'north_korea', x: 0.92, y: 0.39 },
    { code: 'south_korea', x: 0.94, y: 0.39 }
  ];

  for (const center of countryCenters) {
    const countryId = center.code;
    for (let i = 0; i < 4; i++) {
      const provinceId = `${countryId}_${i}`;
      const radius = 18 + Math.random() * 10;
      const numVertices = 4 + Math.floor(Math.random() * 2);

      let polygonPoints = [];
      for (let j = 0; j < numVertices; j++) {
        const angle = (j / numVertices) * Math.PI * 2 + Math.random() * 0.15 - 0.075;
        polygonPoints.push({
          x: center.x + Math.cos(angle) * radius,
          y: center.y + Math.sin(angle) * radius
        });
      }

      let terrain = 'plains';
      if (center.x < 0.15 || center.y > 0.75) terrain = 'mountain';
      else if ((countryId.includes('arabia') || countryId === 'egypt' || countryId === 'iran')) 
        terrain = 'desert';
      else if ((center.x + Math.random()) > 0.8 && center.y > 0.6) 
        terrain = 'jungle';

      gameState.provinces[provinceId] = {
        provinceId,
        countryId,
        ownerId: null,
        capital: i === 0,
        terrain,
        neighbors: [],
        x: center.x + (Math.random() - 0.5) * radius,
        y: center.y + (Math.random() - 0.5) * radius,
        baseCenterX: center.x,
        baseCenterY: center.y,
        vertices: polygonPoints,
        troops: 0
      };
    }
  }

  addAdjacency();
}

function initAI() {
  const aiCount = Math.min(3, Math.floor(Object.keys(gameState.provinces).length / 40));
  console.log('Initializing', aiCount, 'AI opponents');
  
  for (let i = 0; i < aiCount * 2; i++) {
    const emptyProv = Object.values(gameState.provinces).find(p => !p.ownerId);
    if (emptyProv) {
      emptyProv.ownerId = `ai_${i}`;
      emptyProv.troops = Math.floor(Math.random() * 3) + 1;
      aiOpponents.push({ id: `ai_${i}`, homeProvince: emptyProv.provinceId });
    } else {
      break;
    }
  }
  
  gameState.aiOpponents = aiOpponents;
}

function addAdjacency() {
  const provinceList = Object.values(gameState.provinces);
  
  for (let i = 0; i < provinceList.length; i++) {
    const p1 = provinceList[i];
    if (!p1 || !p1.baseCenterX) continue;

    for (let j = i + 1; j < provinceList.length; j++) {
      const p2 = provinceList[j];
      if (!p2 || !p2.baseCenterX) continue;

    // Use base center coordinates (stored in province during generation) for geographic adjacency
    const dx = p1.x - p2.x;
    const dy = p1.y - p2.y;
    const dist = Math.sqrt(dx*dx + dy*dy);

    if (dist < 0.8 && !p1.neighbors.includes(p2.provinceId) && !p2.neighbors.includes(p1.provinceId)) {
        p1.neighbors.push(p2.provinceId);
        p2.neighbors.push(p1.provinceId);
      }
    }
  }

  for (const [pid, prov] of Object.entries(gameState.provinces)) {
    if (!prov.neighbors) continue;
    const sortedNeighbors = [...new Set(prov.neighbors)].sort();
    prov.neighbors = sortedNeighbors;
  }
}

// REST API endpoints
app.get('/api/game', (req, res) => {
  const serializedState = { ...gameState, provinces: {} };
  
  // First pass: collect province data indexed by EXISTING key from game-state.json
  // Preserve original keys to maintain pixel coordinates and proper mapping
  for (const [pid, prov] of Object.entries(gameState.provinces)) {
    serializedState.provinces[pid] = {
      provinceId: prov.provinceId,
      countryId: prov.countryId,
      ownerId: prov.ownerId,
      capital: prov.capital,
      terrain: prov.terrain,
      neighbors: [...(prov.neighbors || [])],
      x: Math.round(prov.x * 100) / 100,  // Keep pixel coordinates (round to avoid floating point issues)
      y: Math.round(prov.y * 100) / 100,
      radius: Math.round(prov.radius || 25),
      vertices: prov.vertices.map(v => [Math.round(v[0] * 100) / 100, Math.round(v[1] * 100) / 100]), // Keep as [x,y] arrays
      troops: prov.troops || 0
    };
  }
  
  const aiInfo = gameState.aiOpponents ? gameState.aiOpponents.map(ai => ({
    id: ai.id,
    name: ai.id,
    homeProvince: ai.homeProvince,
    territories: Object.values(gameState.provinces).filter(p => p.ownerId === ai.id)
  })) : [];
  
  serializedState.aiOpponents = aiInfo;
  
  // Create index by provinceId for API endpoints that need it
  const provincesById = {};
  for (const [pid, prov] of Object.entries(gameState.provinces)) {
    if (prov.provinceId) {
      provincesById[prov.provinceId] = serializedState.provinces[pid];
      // Add to gameState ONLY if not already present (avoid duplicate keys)
      const exists = pid in gameState.provinces;
      if (!exists) {
        gameState.provinces[prov.provinceId] = serializedState.provinces[pid];
      }
    } else {
      const idx = parseInt(pid.split('_')[1] || 0);
      provincesById[`${pid.split('_')[0]}_int_${idx}`] = serializedState.provinces[pid];
    }
  }
  
  // Store in state for API endpoints to use instead of direct gameState.provinces lookup
  global.gameStateProvincesIndex = Object.assign({}, provincesById);
  
  res.json(serializedState);
});

app.get('/api/map', (req, res) => {
  const mapData = Object.values(gameState.provinces).map(prov => ({
    provinceId: prov.provinceId,
    countryId: prov.countryId,
    ownerId: prov.ownerId,
    capital: prov.capital,
    terrain: prov.terrain,
    x: Math.round(prov.x * 100) / 100,
    y: Math.round(prov.y * 100) / 100,
    radius: Math.round(prov.radius || 25),
    vertices: prov.vertices.map(v => [Math.round(v[0] * 100) / 100, Math.round(v[1] * 100) / 100]),
    troops: prov.troops || 0,
    neighbors: [...(prov.neighbors || [])]
  }));
  
  res.json(mapData);
});

app.get('/api/players', (req, res) => {
  const playersInfo = gameState.players.map(p => ({
    name: p.name,
    ownerId: p.ownerId,
    country: p.country
  }));
  
  if (gameState.aiOpponents) {
    playersInfo.push(...gameState.aiOpponents.map(ai => ({ 
      name: ai.id,
      ownerId: ai.id,
      difficulty: 'medium'
    })));
  }
  
  res.json({ players: playersInfo, turn: gameState.turn });
});

app.post('/api/join', (req, res) => {
  const player = req.body;
  if (!player?.name || !player?.country) {
    return res.status(400).json({ error: 'Missing name and country' });
  }
  
  gameState.players.push({
    name: player.name,
    country: player.country,
    ownerId: `p_${Date.now().toString(36).substr(2,4)}`
  });
  
  const homeProv = Object.values(gameState.provinces).find(p => p.countryId && (p.countryId.toLowerCase() === player.country.toLowerCase()) && p.capital);
  if (homeProv) {
    homeProv.ownerId = gameState.players[gameState.players.length - 1].ownerId;
    homeProv.troops = 2;
  }
  
  saveGameState();
  res.json({ success: true, player });
});

app.post('/api/start-game', (req, res) => {
  const p1Name = req.body.player1Name || 'Player Red';
  const p1Country = req.body.player1Country || 'usa';
  const p2Name = req.body.player2Name || 'Player Blue';
  const p2Country = req.body.player2Country || 'china';
  
  gameState.players = [];
  gameState.aiOpponents.forEach(ai => {
    Object.keys(gameState.provinces).forEach(pid => {
      if (gameState.provinces[pid].ownerId?.startsWith('ai_')) {
        delete gameState.provinces[pid].ownerId;
      }
    });
  });
  
  gameState.players.push({ name: p1Name, country: p1Country, ownerId: `p_${Date.now().toString(36).substr(2,4)}` });
  gameState.players.push({ name: p2Name, country: p2Country, ownerId: `p_${Date.now().toString(36).substr(2,4)}` });
  
  gameState.aiOpponents = aiController.initializeAI();
  gameState.gameState = 'idle';
  
  saveGameState();
  res.json({ success: true, turn: 0 });
});

app.post('/api/actions/recruit', (req, res) => {
  const { provinceId } = req.body;
  
  if (!provinceId || typeof provinceId !== 'string') {
    return res.status(400).json({ error: 'Missing or invalid provinceId' });
  }
  
  // Access gameState directly (initialized via loadGameState() on startup)
  const gs = global.gameStateObj;
  if (!gs || !gs.provinces) {
    console.log('[recruit] ERROR: gameState not loaded');
    return res.status(500).json({ error: 'No provinces loaded - initialize game first' });
  }
  
  const normalizedProvinceId = provinceId.trim();
  
  console.log(`[recruit] Looking for: "${normalizedProvinceId}" in ${Object.keys(gs.provinces).length} provinces`);
  
  // Normalize province ID to match actual key format in gameState.provinces
  // Try: direct match (e.g., 'country_USA'), then fallback strategies

  let targetProv = null;
  let targetKey = null;

  // Strategy 1: Direct exact key match
  if (gs.provinces[normalizedProvinceId]) {
    targetProv = gs.provinces[normalizedProvinceId];
    targetKey = normalizedProvinceId;
  }

  // Strategy 2: Try matching by country name from internal key format (e.g., 'usa_0' -> 'country_USA')
  if (!targetProv) {
    const countryMatch = Object.entries(gs.provinces).find(([key, prov]) => {
      if (!prov || typeof prov !== 'object') return false;
      const expectedKey = `country_${key.split('_')[0].toUpperCase()}`;
      return normalizedProvinceId === key || normalizedProvinceId === expectedKey;
    });
    if (countryMatch) {
      targetProv = countryMatch[1];
      targetKey = countryMatch[0];
    }
  }

  // Strategy 3: Case-insensitive base key match
  if (!targetProv) {
    const baseMatch = Object.entries(gs.provinces).find(([key, prov]) => {
      if (!prov || typeof prov !== 'object') return false;
      const baseKey = key.split('_')[0].toLowerCase();
      return normalizedProvinceId.toLowerCase() === baseKey;
    });
    if (baseMatch) {
      targetProv = baseMatch[1];
      targetKey = baseMatch[0];
    }
  }

  // If found, increment troops and persist to global game state
  if (targetProv && targetProv.troops !== undefined) {
    targetProv.troops = targetProv.troops + 1;
    return res.json({ success: true, provinceId: targetKey, troops: targetProv.troops });
  }

  // If still not found, error
  return res.status(400).json({ error: `Province '${normalizedProvinceId}' not found in game state` });
});

// Resource collection & research - Phase 2 Milestone 2
app.post('/api/actions/resource', (req, res) => {
  const { provinceId } = req.body;
  
  if (!provinceId || !provIndex[provinceId]) {
    return res.status(400).json({ error: 'Invalid province' });
  }
  
  // Must be combat phase to collect resources
  if (gameState.gameState !== 'combat') {
    return res.status(400).json({ 
      error: 'Can only collect resources during combat phase' 
    });
  }
  
  const province = gameState.provinces[provinceId];
  
  // Check if owner has research unlocked for this resource type
  const currentResearchLevel = gameEngine.getProvinceResearchLevel(provinceId);
  const maxResearchLevel = gameEngine.maxGlobalResearch;
  
  // Calculate resources generated by terrain
  const terrainYields = RESOURCES.terrainYields[province.terrain] || { minerals: 0, fuel: 0, rare_metals: 0, tech: 0 };
  
  // Check which research unlocks are available
  const hasMinerals = currentResearchLevel >= RESOURCES.researchCosts.mining;
  const hasFuel = currentResearchLevel >= RESOURCES.researchCosts.oilTech;
  const hasRareMetals = currentResearchLevel >= RESOURCES.researchCosts.metallurgy;
  const hasTech = currentResearchLevel >= RESOURCES.researchCosts.science;
  
  // Calculate total resources generated this turn (multiply by province size/development)
  const provinceFactor = 1 + (province.terrain === 'coast' ? 0.5 : 0);
  
  const generatedResources = {
    minerals: hasMinerals ? Math.floor(terrainYields.minerals * provinceFactor) : 0,
    fuel: hasFuel ? Math.floor(terrainYields.fuel * provinceFactor) : 0,
    rare_metals: hasRareMetals ? Math.floor(terrainYields.rare_metals * provinceFactor) : 0,
    tech: hasTech ? Math.floor(terrainYields.tech * provinceFactor) : 0
  };
  
  // Convert resources to research points
  const newTechPoints = RESOURCES.calculateResourceToTechConversion(generatedResources);
  
  // Add to province research if below global max
  if (currentResearchLevel < maxResearchLevel && currentResearchLevel >= 1) {
    gameEngine.addProvinceResearch(provinceId, Math.min(newTechPoints, maxResearchLevel - currentResearchLevel));
  }
  
  const result = {
    success: true,
    generatedResources,
    totalResources: Object.values(generatedResources).reduce((a, b) => a + b, 0),
    researchProgress: {
      currentLevel: currentResearchLevel,
      techPointsEarned: newTechPoints,
      availableUpgrades: RESEARCH.getAvailableUpgrades(currentResearchLevel),
      nextUnlock: currentResearchLevel < maxResearchLevel ? 
        (RESEARCH.getTechProgression(Object.keys(UNIT_TYPES)[currentResearchLevel], currentResearchLevel) || { unlocked: false }) : null
    }
  };
  
  console.log(`[Resource] ${provinceId}: generated ${Object.values(generatedResources).reduce((a,b)=>a+b,0)} resources`);
  
  saveGameState();
  res.json(result);
});

app.post('/api/actions/naval-spawn', (req, res) => {
  const { provinceId, unitType } = req.body;
  
  if (!provinceId || !unitType) {
    return res.status(400).json({ 
      error: 'Missing required fields: provinceId, unitType' 
    });
  }
  
  if (!gameState.provinces[provinceId]) {
    return res.status(400).json({ error: 'Province not found' });
  }
  
  // Call game engine naval spawn function
  const result = gameEngine.spawnNavalUnit(provinceId, unitType);
  res.json(result);
});

// Unit deployment - add units to a province
app.post('/api/actions/unit-deploy', (req, res) => {
  const { provinceId, unitType, count } = req.body;
  
  if (!provinceId || !unitType || typeof count !== 'number') {
    return res.status(400).json({ 
      error: 'Missing required fields: provinceId, unitType, count' 
    });
  }
  
  const province = gameState.provinces[provinceId];
  if (!province) {
    return res.status(400).json({ error: 'Province not found' });
  }
  
  // Must be combat phase to deploy units
  if (gameState.gameState !== 'combat') {
    return res.status(400).json({ 
      error: 'Can only deploy units during combat phase' 
    });
  }
  
  // Check if owner has units in their roster string
  let ownerId = province.ownerId || '';
  const ownerUnits = parseUnitsFromOwnerId(ownerId);
  
  // Parse unitType - convert lowercase to uppercase to match UNIT_TYPES keys
  const normalizedUnitTypeKey = typeof unitType === 'string' ? unitType.toUpperCase() : unitType;
  const unitTypeDef = UNIT_TYPES[normalizedUnitTypeKey];
  
  if (!unitTypeDef) {
    return res.status(400).json({ error: 'Unknown unit type' });
  }
  
  // Find or create existing entry for this unit type using the normalized key
  let existingEntry = ownerUnits.units.find(u => u.typeId === normalizedUnitTypeKey);
  if (!existingEntry) {
    // Create new entry
    existingEntry = { typeId: normalizedUnitTypeKey, count: 0 };
    ownerUnits.units.push(existingEntry);
  }
  
  // Add units up to the requested count
  const currentCount = existingEntry.count;
  const toAdd = Math.min(count - currentCount, 10); // Max 10 per deployment

  if (toAdd <= 0) {
    return res.status(400).json({ 
      error: 'Unit type already deployed' 
    });
  }

  existingEntry.count += toAdd;

  // Build owner ID string from unit objects using UNIT_TYPES keys
  const unitString = buildUnitsString(ownerUnits.units);
  
  if (unitString) {
    const baseOwner = ownerId.split('|')[0];
    // Store the normalized unit type in owner ID for persistence
    province.ownerId = `${baseOwner}|${unitString}`;
  } else {
    province.ownerId = ownerId;
  }

  console.log('DEBUG after update:', {provinceId, ownerId: province.ownerId});

  // Save game state with serialization
  saveGameState();
  
  res.json({
    success: true,
    provinceId,
    unitType: normalizedUnitTypeKey || 'infantry',  // Use the uppercase normalized key or default
    deployed: toAdd,
    totalCount: existingEntry.count
  });
});

/**
 * Research tech point system - research levels unlock better units and abilities
 */
app.post('/api/actions/research', (req, res) => {
  const { provinceId, targetUnit } = req.body;
  
  if (!provinceId || !targetUnit) {
    return res.status(400).json({ 
      error: 'Missing required fields: provinceId, targetUnit' 
    });
  }
  
  const province = gameState.provinces[provinceId];
  if (!province) {
    return res.status(400).json({ error: 'Province not found' });
  }
  
  // Research increases tech level (enables higher tier units)
  let researchLevel = 1;
  
  // Parse existing research level from owner ID if present
  const parsedResearch = ResearchSystem.parseResearchFromOwnerId(province.ownerId || '');
  if (parsedResearch.researchLevel > 0) {
    researchLevel = parsedResearch.researchLevel;
  }
  
  const baseCost = 50; // Base cost for first tech point
  const multiplier = 1.3;
  const cost = Math.floor(baseCost * (multiplier ** (researchLevel - 1)));
  
  if (researchLevel >= 10) {
    return res.json({
      success: false,
      message: 'Maximum research level reached',
      currentLevel: 10
    });
  }
  
  // Apply research (simplified - in reality would check resources/troops cost)
  province.ownerId = parsedResearch.baseOwner + `|research:${researchLevel + 1}`;
  
  saveGameState();
  
  res.json({
    success: true,
    provinceId,
    previousLevel: researchLevel,
    currentLevel: researchLevel + 1,
    cost,
    message: `Research level increased to ${researchLevel + 1}. Available units: ${getAvailableUnitsString(researchLevel + 1)}`
  });
});

/** Resource actions for economic management */
app.post('/api/actions/resource', (req, res) => {
  const { provinceId, action } = req.body;
  
  if (!provinceId || !action) {
    return res.status(400).json({ error: 'Missing required fields: provinceId, action' });
  }
  
  const province = gameState.provinces[provinceId];
  if (!province) {
    return res.status(400).json({ error: 'Province not found' });
  }
  
  // Must own the province to use resources
  if (!province.ownerId) {
    return res.status(403).json({ 
      error: 'Must own this province first' 
    });
  }
  
  let response;
  
  switch (action) {
    case 'collect':
      // Collect resource income from owned provinces
      const myProvinces = Object.values(gameState.provinces).filter(
        p => p.ownerId && p.ownerId.startsWith(req.body?.playerId || '')
      );
      
      let totalMinerals = 0;
      let totalFuel = 0;
      let totalTech = 0;
      let baseSpawnBonus = 1.0;
      
      for (const prov of myProvinces) {
        if (prov.resources) {
          // Calculate income from each resource type
          const mineralIncome = (prov.resources.minerals || 0) * 3;
          const fuelIncome = (prov.resources.fuel || 0) * 2;
          const techIncome = (prov.resources.tech || 0) * 1;
          const rareIncome = (prov.resources.RARE_METALS || 0) * 5;
          
          totalMinerals += mineralIncome;
          totalFuel += fuelIncome;
          totalTech += techIncome;
          baseSpawnBonus *= 1.0 + ((prov.resources.minerals || 0) * 0.05); // Resource bonus to spawns
        }
      }
      
      response = {
        success: true,
        provinceId,
        collected: {
          minerals: totalMinerals,
          fuel: totalFuel,
          tech: totalTech,
          baseSpawnBonus: Math.floor(baseSpawnBonus * 100) / 100 // Round to 2 decimals
        },
        message: `Collected resources. Spawn rate increased by ${(baseSpawnBonus - 1) * 100}%.`
      };
      
      break;
      
    case 'scavenge':
      // Discover random resources in unclaimed provinces
      const resourceType = Object.keys(RESOURCES)[Math.floor(Math.random() * 3)];
      if (resourceType && !province.resources[resourceType]) {
        province.resources[resourceType] = Math.floor(Math.random() * 2) + 1;
        
        response = {
          success: true,
          provinceId,
          discoveredResource: resourceType,
          level: province.resources[resourceType],
          message: `Scavenge successful! Found ${resourceType}: ${province.resources[resourceType]}`
        };
      } else if (province.ownerId) {
        response = {
          success: false,
          provinceId,
          error: 'This resource is already discovered',
          availableResources: Object.keys(RESOURCES).filter(k => !province.resources[k])
        };
      } else {
        response = {
          success: false,
          provinceId,
          error: 'You must own this province to scavenge'
        };
      }
      
      break;
      
    default:
      response = {
        success: false,
        error: `Unknown resource action: ${action}`
      };
  }
  
  saveGameState();
  res.json(response);
});

/** Helper to get available units string */
function getAvailableUnitsString(level) {
  if (!level || level < 2) return 'infantry';
  
  const available = [];
  for (const unitId of ['INFANTRY', 'CAVALRY', 'ARTILLERY', 'TANK', 'AIRBORNE']) {
    const config = UnitsModule.UNIT_TYPES[unitId];
    if (config && level >= config.unlockLevel) {
      available.push(config.shortName);
    }
  }
  
  return available.join(', ');
}

app.post('/api/actions/attack', (req, res) => {
  
  const province = gameState.provinces[provinceId];
  if (!province) {
    return res.status(400).json({ error: 'Province not found' });
  }
  
  // Research increases tech level in this province
  let techLevelInt = parseInt(techLevel || 1);
  
  // Simple research progression: each point costs more
  const baseResearchCost = 50;
  const multiplier = 1.3;
  const cost = Math.floor(baseResearchCost * (multiplier ** (province.techLevel || 0)));
  
  if ((province.techLevel || 0) + 1 >= 10) {
    // Max tech reached
    return res.json({
      success: true,
      message: 'Maximum research level reached',
      currentLevel: 10
    });
  }
  
  // Apply research (simplified - in reality would check resources)
  province.techLevel = (province.techLevel || 0) + 1;
  
  saveGameState();
  
  res.json({
    success: true,
    provinceId,
    previousLevel: province.techLevel - 1,
    currentLevel: province.techLevel
  });
});

app.post('/api/actions/attack', (req, res) => {
  const { attackerProvinceId, defenderProvinceId } = req.body;
  if (!attackerProvinceId || !defenderProvinceId) {
    return res.status(400).json({ error: 'Missing province IDs' });
  }
  const attacker = gameState.provinces[attackerProvinceId];
  const defender = gameState.provinces[defenderProvinceId];
  if (!attacker || !defender) {
    return res.status(400).json({ error: 'Province not found' });
  }
  if (attacker.ownerId === defender.ownerId && attacker.ownerId) {
    return res.status(400).json({ 
      error: 'Cannot attack friendly territory', 
      attacker: attacker.provinceId, 
      defender: defender.provinceId 
    });
  }
  const result = gameEngine.processPlayerAttack(attackerProvinceId, defenderProvinceId);
  if (!result || !result.conquered) {
    saveGameState();
  }
  res.json(result);
});

app.post('/api/actions/end-turn', (req, res) => {
  // Ensure we use global.gameStateObj for consistency with recruit endpoint
  const gs = global.gameStateObj;
  
  if (!gs || !gs.turn) {
    console.log('[endTurn] ERROR: gameState not loaded');
    return res.status(500).json({ error: 'No game state available - initialize game first' });
  }
  
  // Advance turn counter and phase
  gs.turn++;
  gs.day++;
  gs.gameState = 'combat';
  
  return res.json({
    newTurn: gs.turn,
    newDay: gs.day,
    phase: gs.gameState
  });
});

setInterval(() => {
  if (gameState.turn > 0 && gameState.gameState === 'combat') {
    saveGameState();
  }
}, 30000);

console.log(`QwenRisk9 server starting at http://localhost:${PORT}`);
loadGameState();

app.listen(PORT, () => {
  console.log(`QwenRisk9 HTTP server running at http://localhost:${PORT}`);
  console.log('API endpoints available:');
  console.log('  - GET /api/game - Full game state');
  console.log('  - GET /api/map - Province data for rendering');
  console.log('  - GET /api/players - Active players');
  console.log('  - POST /api/join - Player joins game');
  console.log('  - POST /api/start-game - Initialize new game with players');
  console.log('State file:', STATE_FILE);
});

module.exports = { app, gameState };
