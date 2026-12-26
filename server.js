const express = require('express');
const path = require('path');
const fs = require('fs');
const { AsyncLocalStorage } = require('async_hooks');

// Import unit system definitions
const UnitsModule = require('./src/unit-system.js');
const UNIT_TYPES = UnitsModule.UNIT_TYPES;

// Import resource generation module
const ResourceSystem = require('./src/resource-generation.js');

// NOTE: State filtering (fog-of-war) removed to restore test stability.
// Can be re-added from scratch when ready with proper cleanup patterns.

// Export gameState globally for game-engine module to access
global.gameStateObj = null;

function setGlobalGameState(g) {
  global.gameStateObj = g;
}

/**
 * Semi-real-time game loop integration
 */
const GameLoopManager = require('./src/game-loop.js');
const DEFAULT_LOOP_CONFIG = GameLoopManager.DEFAULT_CONFIG;

/**
 * Session management for player authentication
 */
class PlayerSessionStore {
  constructor() {
    this.sessions = new Map();  // sessionId -> { playerId, token, expires }
    this.players = new Map();   // playerId -> { name, country, ownerId: serialized format }
  }

  /**
   * Generate a cryptographically random session token
   */
  generateToken() {
    return require('crypto').randomBytes(16).toString('hex');
  }

  /**
   * Register a new player and issue a session token
   */
  register(name, country) {
    const playerId = `p_${require('crypto').randomUUID().replace(/-/g, '')}`;
    const sessionToken = this.generateToken();
    
    const player = {
      name,
      country,
      ownerId: null,  // Will be set when they claim a province
      createdAt: Date.now()
    };
    
    const session = {
      playerId,
      token: sessionToken,
      expires: Date.now() + 7 * 24 * 60 * 60 * 1000, // 7 days
      lastActivity: Date.now()
    };
    
    this.players.set(playerId, player);
    this.sessions.set(sessionToken, session);
    
    return { playerId, token: sessionToken };
  }

  /**
   * Validate session token
   */
  validateSession(token) {
    const session = this.sessions.get(token);
    if (!session) return null;
    if (Date.now() > session.expires) {
      // Expired - cleanup and return null
      this.sessions.delete(token);
      return null;
    }
    return session;
  }

  /**
   * Get player by ID
   */
  getPlayer(playerId) {
    return this.players.get(playerId) || null;
  }

  /**
   * Delete expired sessions (cleanup)
   */
  cleanup() {
    const now = Date.now();
    for (const [token, session] of this.sessions.entries()) {
      if (now > session.expires) {
        this.sessions.delete(token);
      }
    }
  }

  /**
   * Get all active player IDs for API /api/players endpoint
   */
  getAllPlayers() {
    return Array.from(this.players.values());
  }
}

// Global session store instance
const playerStore = new PlayerSessionStore();

/**
 * Cleanup expired sessions periodically
 */
setInterval(() => playerStore.cleanup(), 60 * 1000);

function getGameState() {
  return global.gameStateObj || {};
}


// Game engine functions (combat, turn logic)
const gameEngine = require('./src/game-engine.js');
const { createProvinceWorld, getCountryCatalog, applyCountryNeighbors, initializePopulations } = require('./src/map/country-world.js');
const humanCountries = new Set(getCountryCatalog().filter(c => c.playable).map(c => c.code));
const { getAttackTargets, validateAttack, validCombatModifier } = require('./src/attack-rules.js');
const WorldOperations = require('./src/world-operations.js');
const Cities = require('./src/cities');
const CityEconomy = require('./src/city-economy');


const app = express();

let aiOpponents = [];
const PORT = process.env.PORT || 3000;
const BASE_DIR = __dirname;
const STATE_FILE = process.env.GAME_STATE_FILE || path.join(BASE_DIR, 'country-game-state.json');
const { dayMs: ECONOMY_DAY_MS, speed: GAME_SPEED } = require('./src/game-clock').clockConfig(process.env);
const UNIT_MOVE_MS = Number(process.env.UNIT_MOVE_MS) > 0 ? Number(process.env.UNIT_MOVE_MS) : 8000;
const INFANTRY_SPEED_KMH = Number.isFinite(Number(process.env.INFANTRY_SPEED_KMH)) && Number(process.env.INFANTRY_SPEED_KMH) > 0 ? Number(process.env.INFANTRY_SPEED_KMH) : 2;
const MOVEMENT_TIMING = { dayMs: ECONOMY_DAY_MS, speedKmPerGameHour: INFANTRY_SPEED_KMH,
  minDurationMs: Math.ceil(2 * UNIT_MOVE_MS / (process.env.ECONOMY_DAY_MS ? 1 : GAME_SPEED)) };
if (process.env.TERRAIN_WINDOW_DIR) {
  const proj4 = require('proj4');
  const { loadWindow } = require('./scripts/probe-terrain-route');
  const { createTerrainPlanner } = require('./src/terrain-movement');
  const districts = require('./assets/city-districts.json');
  const terrain = loadWindow(process.env.TERRAIN_WINDOW_DIR);
  if (!terrain.anchors || Object.keys(terrain.anchors).length === 0) throw new Error('Terrain window has no validated map anchors');
  const projection = '+proj=eqearth +datum=WGS84 +units=m +no_defs';
  const project = coordinate => { const [x, y] = proj4('WGS84', projection, coordinate); return { x, y }; };
  const unproject = point => proj4(projection, 'WGS84', [point.x, point.y]);
  for (const [id, connector] of Object.entries(terrain.anchors)) {
    const anchor = districts[id]?.anchor;
    const projected = project(connector.geographic);
    if (!anchor || anchor[0] !== connector.geographic[0] || anchor[1] !== connector.geographic[1] ||
        Math.hypot(projected.x - connector.projected[0], projected.y - connector.projected[1]) > 0.01) {
      throw new Error('Terrain window anchors do not match the map');
    }
  }
  MOVEMENT_TIMING.routePlanner = createTerrainPlanner({ terrain, territories: terrain.territories, anchors: terrain.anchors, project, unproject });
}

// Serve the main game page before the public directory's alternate index.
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
app.use((error, _req, res, next) => {
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON body' });
  }
  if (error.type === 'entity.too.large') {
    return res.status(413).json({ error: 'JSON body too large' });
  }
  return next(error);
});
// Serve only public files and map assets, with paths used by the main page.
const { gzip } = require('node:zlib');
const mapTransfers = new Map();
// Compress large public data once per file version, not once per viewer.
for (const asset of ['provinces-8857.json','sea-zones.json','terrain/waterways.json']) {
  const file = path.join(BASE_DIR,'assets',asset);
  app.get(`/assets/${asset}`, (req,res,next) => {
    res.vary('Accept-Encoding');
    if (!req.headers['accept-encoding'] || !req.acceptsEncodings('gzip')) return next();
    fs.stat(file,(error,stat) => {
      if (error) return next();
      const stamp = `${stat.mtimeMs}:${stat.size}`;
      if (mapTransfers.get(asset)?.stamp !== stamp) {
        const bytes = fs.promises.readFile(file).then(data => new Promise((resolve,reject) =>
          gzip(data,{level:1},(err,out) => err ? reject(err) : resolve(out))));
        mapTransfers.set(asset,{stamp,bytes});
      }
      mapTransfers.get(asset).bytes.then(bytes => res.type('json').set('Content-Encoding','gzip').send(bytes),next);
    });
  });
}
app.use('/public', express.static(path.join(BASE_DIR, 'public')));
app.use('/assets', express.static(path.join(BASE_DIR, 'assets')));
// Keep existing unprefixed asset paths available to alternate pages.
app.use(express.static(path.join(BASE_DIR, 'public')));
app.use(express.static(path.join(BASE_DIR, 'assets')));

let gameState;
const saveContext = new AsyncLocalStorage();

function captureSaveRollback() {
  return {
    state: structuredClone(gameState),
    players: structuredClone(playerStore.players),
    sessions: structuredClone(playerStore.sessions)
  };
}

function restoreSaveRollback(rollback) {
  for (const key of Object.keys(gameState)) delete gameState[key];
  Object.defineProperties(gameState, Object.getOwnPropertyDescriptors(rollback.state));
  playerStore.players = rollback.players;
  playerStore.sessions = rollback.sessions;
}

// Request handlers mutate state synchronously; preserve a pre-request rollback point.
app.use('/api', (req, _res, next) => {
  if (req.method === 'POST' && gameState) {
    req.saveRollback = captureSaveRollback();
    return saveContext.run(req.saveRollback, next);
  }
  next();
});

function loadGameState() {
  console.log('QwenRisk9 server starting at http://localhost:3000');
  let loadedExisting = false;
  
  // Check if state file exists and load it
  try {
    const fs = require('fs');
    const path = require('path');
    const gameStatePath = STATE_FILE;
    
    let hasSave = true;
    try {
      fs.lstatSync(gameStatePath);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      hasSave = false;
    }
    if (hasSave) {
      loadedExisting = true;
      const savedState = JSON.parse(fs.readFileSync(gameStatePath, 'utf8'));
      if (!savedState || typeof savedState !== 'object' || !savedState.provinces ||
          typeof savedState.provinces !== 'object' || Array.isArray(savedState.provinces)) {
        throw new Error('Saved game has no valid province map');
      }
      if (Object.values(savedState.provinces).some(province =>
        !province || typeof province !== 'object' || Array.isArray(province))) {
        throw new Error('Saved game contains an invalid province');
      }
      if (Object.prototype.hasOwnProperty.call(savedState, 'players') && !Array.isArray(savedState.players)) {
        throw new Error('Saved game has invalid player list');
      }
      if (Array.isArray(savedState.players) && savedState.players.some(player =>
        player && typeof player === 'object' && Object.prototype.hasOwnProperty.call(player, 'cash') &&
        (!Number.isFinite(player.cash) || player.cash < 0 || player.cash > Number.MAX_SAFE_INTEGER))) {
        throw new Error('Saved game contains an invalid player balance');
      }
      if (!Object.prototype.hasOwnProperty.call(savedState, 'id')) {
        // Keep the legacy file unchanged until an explicit save commits its new identity.
        savedState.id = `GAME_${require('crypto').randomUUID()}`;
      } else if (typeof savedState.id !== 'string' || !savedState.id) {
        throw new Error('Saved game has invalid game ID');
      }
      
      // Keep persisted owner and roster strings unchanged until an explicit migration.
      
      gameState = savedState;
      applyCountryNeighbors(gameState.provinces);
      initializePopulations(gameState.provinces);
      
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
    // Never replace an existing save after a read, parse or initialization failure.
    console.error('Error loading saved game state:', e.message);
    throw e;
  }
  
  // Expose gameEngine as Express singleton so routes can access it
  if (gameEngine) {
    app.set('gameEngine', gameEngine);
  }
  return loadedExisting;
}

// Import simulation advance domain functions (Task 22)
const SimulationAdvance = require('./src/simulation-advance');

/**
 * Save game state - wraps domain function for server integration
 */
function saveGameState() {
  let committed = false;
  try {
    const gameStatePath = STATE_FILE;

    // Every save must invalidate polling clients, including saves from legacy actions.
    const revision = gameState.revision;
    gameState.revision = Number.isSafeInteger(revision) && revision >= 0 && revision < Number.MAX_SAFE_INTEGER
      ? revision + 1 : 1;

    // Normalize province owners before saving
    if (gameState.provinces) {
      for (const provId in gameState.provinces) {
        SimulationAdvance.normalizeProvinceOwner(
          gameState.provinces[provId],
          gameState.provinces[provId].ownerId || null
        );
      }
    }

    // Persist the new snapshot without truncating the previous save.
    const stateData = JSON.stringify(gameState, null, 2);
    require('./src/atomic-save').writeAtomicSave(gameStatePath, stateData);
    committed = true;
    const rollback = saveContext.getStore();
    if (rollback) Object.assign(rollback, captureSaveRollback());
  } catch (error) {
    error.saveFailure = true;
    if (committed) error.saveRenamed = true;
    throw error;
  }
}

function initializeNewGame() {
  gameState = {
    id: 'GAME_' + Date.now().toString(36).toUpperCase(),
    turn: 0,
    day: 1,
    gameState: 'setup', // setup -> idle -> combat
    revision: 0,  // State revision number for client polling
    provinces: {},
    players: [],
    aiOpponents: [],
    settings: { spawnRate: 1, maxTroopsPerDay: 5, combatModifier: 0.8 }
  };
  
  gameState.provinces = createProvinceWorld();
  gameState.aiOpponents = Object.values(gameState.provinces)
    // Åland is a transit node; an automatic legacy garrison would block it permanently.
    .filter(province => province.capital && !province.playable && province.provinceId !== 'ALD')
    .map(province => ({ id: province.ownerId, homeProvince: province.provinceId }));
  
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
  // Get full game state for backward compatibility
  const gameState = global.gameStateObj || require('./src/game.js').createInitialGameState();

  if (gameState.players != null && !Array.isArray(gameState.players)) {
    return res.status(500).json({ error: 'Invalid player list in game state' });
  }
  res.set('X-Server-Time', String(Date.now()));
  res.set('Cache-Control','no-store');
  if (Number.isSafeInteger(gameState.revision) && req.get('X-Game-Version') ===
      `${gameState.id}:${gameState.revision}:${gameState.economy?.dayLengthMs}`) return res.status(204).end();
  const bonuses = CityEconomy.bonuses(gameState);
  const rates = CityEconomy.forecast(gameState, Cities.ownerOf, bonuses);
  const players = Array.isArray(gameState.players) ? gameState.players.map(player => {
    if (!player || typeof player !== 'object' || Array.isArray(player)) return player;
    const publicPlayer = { ...player, daily: rates.get(player.ownerId) };
    for (const key of ['sessionHash', 'sessionExpiresAt', 'sessionToken', 'sessionId', 'token', 'recruitRequests']) delete publicPlayer[key];
    return publicPlayer;
  }) : gameState.players;
  // Keep the map client compatible without persisting duplicate settlement data.
  const provinces = Object.fromEntries(Object.entries(gameState.provinces || {}).map(([id,p]) => {
    const city = gameState.cities?.[p?.cityId];
    return [id, city ? { ...p, city: city.name, population: city.population } : p];
  }));
  const cities = Object.fromEntries(Object.entries(gameState.cities || {}).map(([id,c]) =>
    [id, { ...c, ...CityEconomy.output(c, bonuses), ownerId: Cities.ownerOf(provinces[c.provinceId]) }]));
  const buildingCatalog = Object.keys(cities).length ? require('./src/buildings').catalog : undefined;
  const snapshot = { ...gameState, players, provinces, cities, buildingCatalog };
  if (!buildingCatalog || !req.headers['accept-encoding'] || !req.acceptsEncodings('gzip')) return res.json(snapshot);
  gzip(JSON.stringify(snapshot),{level:1},(err,bytes) => {
    if (err) return res.status(500).end();
    res.type('json').set('Content-Encoding','gzip').send(bytes);
  });
});

app.get('/api/map', (req, res) => {
  const mapData = Object.values(gameState.provinces || {}).map(prov => ({
    provinceId: prov.provinceId,
    countryId: prov.countryId,
    ownerId: prov.ownerId,
    capital: prov.capital,
    cityId: prov.cityId,
    city: gameState.cities?.[prov.cityId]?.name,
    population: gameState.cities?.[prov.cityId]?.population,
    playable: prov.playable,
    terrain: prov.terrain,
    x: Math.round(prov.x * 100) / 100,
    y: Math.round(prov.y * 100) / 100,
    radius: Math.round(prov.radius || 25),
    vertices: (prov.vertices || []).map(v => [Math.round(v[0] * 100) / 100, Math.round(v[1] * 100) / 100]),
    troops: prov.troops || 0,
    neighbors: [...(prov.neighbors || [])]
  }));
  res.json(mapData);
});

app.get('/api/players', (req, res) => {
  const allPlayers = Array.isArray(gameState.players) ? gameState.players : [];

  // Return public participant fields, not session credentials.
  const playersInfo = allPlayers.filter(p => p && typeof p === 'object' && !Array.isArray(p)).map(p => ({
    name: p.name,
    ownerId: p.ownerId,
    country: p.country,
    sessionId: null  // Never expose session token in responses
  }));
  
  res.json({ players: playersInfo, turn: gameState.turn });
});

app.post('/api/join', (req, res) => {
  const player = req.body;
  if (typeof player?.name !== 'string' || !player.name || typeof player.country !== 'string' || !player.country) {
    return res.status(400).json({ error: 'Missing name and country' });
  }
  if (Object.prototype.hasOwnProperty.call(player, 'gameId')) {
    if (typeof player.gameId !== 'string' || !player.gameId) return res.status(400).json({ error: 'Invalid game ID' });
    if (player.gameId !== gameState.id) return res.status(409).json({ error: 'Game has changed' });
  }
  if (!Array.isArray(gameState.players)) {
    return res.status(500).json({ error: 'Invalid player list in game state' });
  }

  advanceWorld();
  const homeProv = Object.prototype.hasOwnProperty.call(gameState.provinces, player.country)
    ? gameState.provinces[player.country] : null;
  if (!humanCountries.has(player.country) || !homeProv?.playable)
    return res.status(400).json({ error: 'Country is not playable' });
  if (homeProv.ownerId) 
    return res.status(409).json({ error: 'Country is already taken' });

  const joinResult = playerStore.register(player.name, player.country);
  const { playerId, token: sessionToken } = joinResult;

  const joined = { 
    name: player.name, 
    country: player.country, 
    playerId,
    sessionToken,
    ownerId: `p_${playerId}`
  };
  
  // Store reference in gameState for compatibility with existing code
  const statePlayer = {
    name: joined.name,
    ownerId: joined.ownerId,
    country: joined.country,
    sessionHash: require('crypto').createHash('sha256').update(sessionToken).digest('hex'),
    sessionExpiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000
  };
  gameState.players.push(statePlayer);

  // A late join must not reclaim a district already conquered by someone else.
  for (const province of Object.values(gameState.provinces)) {
    if (province.countryId === player.country && !province.ownerId) province.ownerId = joined.ownerId;
  }
  homeProv.ownerId = joined.ownerId;
  WorldOperations.initializePlayer(gameState, statePlayer);
  homeProv.troops = 2;
  gameState.revision = (Number.isSafeInteger(gameState.revision) ? gameState.revision : 0) + 1;

  saveGameState();
  
  res.json({ 
    success: true, 
    gameId: gameState.id,
    player: joined,
    sessionId: sessionToken,
    expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000
  });
});

app.post('/api/start-game', (req, res) => {
  res.status(410).json({ error: 'Legacy game setup is unavailable; choose a country via /api/join.' });
});

function isOwnedByPlayer(ownerId, playerId) {
  if (typeof ownerId !== 'string' || typeof playerId !== 'string' || !ownerId || !playerId) return false;
  const baseOwner = ownerId.split('|')[0];
  return !!baseOwner && baseOwner === playerId.split('|')[0];
}

function uniqueOwner(players, ownerId) {
  if (typeof ownerId !== 'string' || !ownerId.split('|')[0]) return false;
  return players.filter(p => p && typeof p === 'object' && isOwnedByPlayer(p.ownerId, ownerId)).length === 1;
}

function findWorldPlayer(token) {
  const tokenHash = token ? require('crypto').createHash('sha256').update(token).digest('hex') : '';
  const players = Array.isArray(gameState.players) ? gameState.players : [];
  const matches = tokenHash ? players.filter(p => p && typeof p === 'object' && p.sessionHash === tokenHash) : [];
  const player = matches.length === 1 ? matches[0] : null;
  if (!player || typeof player.ownerId !== 'string' || !player.ownerId ||
      !Number.isSafeInteger(player.sessionExpiresAt) || player.sessionExpiresAt <= Date.now() ||
      !uniqueOwner(players, player.ownerId)) {
    return null;
  }
  return player;
}

function requireWorldPlayer(req, res, next) {
  const authorization = req.headers.authorization || '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  const player = findWorldPlayer(token);
  if (!player) return res.status(401).json({ error: 'Valid player session required' });
  req.worldPlayer = player;
  next();
}

app.post('/api/session/restore', requireWorldPlayer, (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (typeof gameState.id !== 'string' || !gameState.id || typeof req.worldPlayer.country !== 'string' || !req.worldPlayer.country) {
    return res.status(500).json({ error: 'Invalid saved player identity' });
  }
  return res.json({ gameId: gameState.id, country: req.worldPlayer.country, ownerId: req.worldPlayer.ownerId });
});


app.post('/api/cities/upgrade', requireWorldPlayer, (req, res) => {
  const { gameId, cityId, type, level } = req.body || {};
  if (!gameId || gameId !== gameState.id) return res.status(400).json({ error: 'Game mismatch' });
  const now = Date.now();
  advanceWorld(now);
  const result = Cities.upgrade(gameState, req.worldPlayer.ownerId, cityId, type, level, now);
  if (result.error) return res.status(400).json(result);
  if (result.changed) saveGameState();
  res.json(result);
});

app.post('/api/cities/cancel-construction', requireWorldPlayer, (req, res) => {
  const { gameId, cityId, type } = req.body || {};
  if (typeof gameId !== 'string' || gameId !== gameState.id || typeof cityId !== 'string' || typeof type !== 'string') {
    return res.status(400).json({ error: 'Invalid construction cancellation' });
  }
  const now = Date.now();
  advanceWorld(now);
  const result = Cities.cancelConstruction(gameState, req.worldPlayer.ownerId, cityId, type, now);
  if (result.error) return res.status(400).json(result);
  if (result.changed) saveGameState();
  return res.json(result);
});

app.post('/api/units/garrison', requireWorldPlayer, (req, res) => {
  advanceWorld();
  const result = WorldOperations.setGarrison(gameState, req.worldPlayer.ownerId, req.body?.unitId, req.body?.active);
  if (result.error) return res.status(400).json(result);
  saveGameState();
  res.json(result);
});

app.post('/api/units/blockade', requireWorldPlayer, (req, res) => {
  const { unitId, passageId, active } = req.body || {};
  if (typeof unitId !== 'string' || typeof passageId !== 'string' || typeof active !== 'boolean') {
    return res.status(400).json({ error: 'Invalid blockade order' });
  }
  advanceWorld();
  const result = WorldOperations.setPassageBlockade(gameState, req.worldPlayer.ownerId, unitId, passageId, active);
  if (result.error) return res.status(400).json(result);
  saveGameState();
  return res.json(result);
});

app.post('/api/units/recruit', requireWorldPlayer, queueInfantry);
function queueInfantry(req, res) {
  const { requestId, provinceId } = req.body || {};
  if (requestId !== undefined && (typeof requestId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(requestId))) {
    return res.status(400).json({ error: 'Invalid request ID' });
  }
  const requests = req.worldPlayer.recruitRequests;
  if (requests !== undefined && !Array.isArray(requests)) throw new Error('Invalid recruitment request history');
  if (requests) {
    const ids = new Set();
    for (const entry of requests) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry) ||
          typeof entry.requestId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(entry.requestId) || ids.has(entry.requestId) ||
          typeof entry.provinceId !== 'string' || !entry.provinceId ||
          !entry.unit || typeof entry.unit !== 'object' || Array.isArray(entry.unit) ||
          typeof entry.unit.id !== 'string' || !entry.unit.id || entry.unit.ownerId !== req.worldPlayer.ownerId ||
          entry.unit.provinceId !== entry.provinceId || entry.unit.typeId !== 'infantry') {
        throw new Error('Invalid recruitment request history');
      }
      ids.add(entry.requestId);
    }
  }
  if (requestId !== undefined) {
    const prior = (requests || []).find(entry => entry.requestId === requestId);
    if (prior) {
      if (prior.provinceId !== provinceId) return res.status(409).json({ error: 'Request ID already used for a different territory' });
      return res.json({ unit: prior.unit });
    }
  }
  advanceWorld();
  const result = WorldOperations.recruitInfantry(gameState, req.worldPlayer.ownerId, provinceId);
  if (result.error) return res.status(400).json(result);
  if (requestId !== undefined) {
    if (!requests) req.worldPlayer.recruitRequests = [];
    req.worldPlayer.recruitRequests.push({ requestId, provinceId, unit: structuredClone(result.unit) });
  }
  saveGameState();
  res.json(result);
}

app.post('/api/units/move', requireWorldPlayer, (req, res) => {
  advanceWorld();
  const result = WorldOperations.orderMovement(gameState, req.worldPlayer.ownerId, req.body.unitId, req.body.destinationId, Date.now(), MOVEMENT_TIMING, req.body.append);
  if (result.error) return res.status(400).json(result);
  saveGameState();
  res.json(result);
});

app.post('/api/units/attack', requireWorldPlayer, (req, res) => {
  advanceWorld();
  const result = WorldOperations.attackUnit(gameState, req.worldPlayer.ownerId, req.body.unitId, req.body.targetId, Date.now());
  if (result.error) return res.status(400).json(result);
  saveGameState();
  res.json(result);
});

function optionalActionSession(req) {
  const body = req.body || {};
  const hasBodyToken = Object.prototype.hasOwnProperty.call(body, 'sessionId');
  const hasHeader = Object.prototype.hasOwnProperty.call(req.headers, 'authorization');
  if (!hasBodyToken && !hasHeader) return { valid: true, playerId: null };

  const bodyToken = hasBodyToken ? body.sessionId : null;
  const header = hasHeader ? req.headers.authorization : null;
  if ((hasBodyToken && (typeof bodyToken !== 'string' || !bodyToken)) ||
      (hasHeader && (typeof header !== 'string' || !header.startsWith('Bearer ') || !header.slice(7))) ||
      (hasBodyToken && hasHeader && bodyToken !== header.slice(7))) return { valid: false };

  const player = findWorldPlayer(hasBodyToken ? bodyToken : header.slice(7));
  return player ? { valid: true, playerId: player.ownerId } : { valid: false };
}

app.post('/api/actions/recruit', (req, res) => {
  const { provinceId } = req.body;
  
  if (!provinceId || typeof provinceId !== 'string') {
    return res.status(400).json({ error: 'Missing or invalid provinceId' });
  }
  
  // Security: Validate session token if provided (optional for backward compatibility)
  const actionSession = optionalActionSession(req);
  if (!actionSession.valid) return res.status(401).json({ error: 'Invalid or expired session' });
  const playerId = actionSession.playerId;
  
  // Access gameState directly (initialized via loadGameState() on startup)
  const gs = global.gameStateObj;
  if (!gs || !gs.provinces) {
    console.log('[recruit] ERROR: gameState not loaded');
    return res.status(500).json({ error: 'No provinces loaded - initialize game first' });
  }
  
  // Do not allow the old troop counter to bypass production in district games.
  if (Object.keys(gs.cities || {}).length) {
    if (!playerId) return res.status(401).json({ error: 'Valid player session required' });
    if (Object.hasOwn(gs.provinces, provinceId) && !isOwnedByPlayer(gs.provinces[provinceId].ownerId, playerId)) {
      return res.status(403).json({ error: 'Territory is not owned by player' });
    }
    req.worldPlayer = gs.players.find(player => player.ownerId === playerId);
    return queueInfantry(req, res);
  }
  const normalizedProvinceId = provinceId.trim();
  
  console.log(`[recruit] Looking for: "${normalizedProvinceId}" in ${Object.keys(gs.provinces).length} provinces`);
  
  // Normalize province ID to match actual key format in gameState.provinces
  // Try: direct match (e.g., 'country_USA'), then fallback strategies

  let targetProv = null;
  let targetKey = null;

  // Strategy 1: Direct exact key match
  if (Object.prototype.hasOwnProperty.call(gs.provinces, normalizedProvinceId) && gs.provinces[normalizedProvinceId]) {
    targetProv = gs.provinces[normalizedProvinceId];
    targetKey = normalizedProvinceId;
  }

  // Strategy 2: Try matching by country name from internal key format (e.g., 'usa_0' -> 'country_USA')
  if (!targetProv) {
    const countryMatches = Object.entries(gs.provinces).filter(([key, prov]) => {
      if (!prov || typeof prov !== 'object') return false;
      const expectedKey = `country_${key.split('_')[0].toUpperCase()}`;
      return normalizedProvinceId === key || normalizedProvinceId === expectedKey;
    });
    if (countryMatches.length > 1) return res.status(400).json({ error: 'Ambiguous province ID' });
    if (countryMatches.length === 1) {
      [targetKey, targetProv] = countryMatches[0];
    }
  }

  // Strategy 3: Case-insensitive base key match
  if (!targetProv) {
    const baseMatches = Object.entries(gs.provinces).filter(([key, prov]) => {
      if (!prov || typeof prov !== 'object') return false;
      const baseKey = key.split('_')[0].toLowerCase();
      return normalizedProvinceId.toLowerCase() === baseKey;
    });
    if (baseMatches.length > 1) return res.status(400).json({ error: 'Ambiguous province ID' });
    if (baseMatches.length === 1) {
      [targetKey, targetProv] = baseMatches[0];
    }
  }

  // If found, check ownership (if using sessions) and increment troops
  if (targetProv && targetProv.troops !== undefined) {
    // If playerId is set from session validation, verify province belongs to that player
    if (playerId) {
      if (!isOwnedByPlayer(targetProv.ownerId, playerId)) {
        return res.status(403).json({ error: "Cannot perform action on another player's territory" });
      }
    }
    
    if (!Number.isFinite(targetProv.troops) || targetProv.troops < 0 || targetProv.troops >= Number.MAX_SAFE_INTEGER) {
      return res.status(400).json({ error: 'Invalid troop count in province' });
    }
    targetProv.troops = targetProv.troops + 1;
    saveGameState();
    return res.json({ success: true, provinceId: targetKey, troops: targetProv.troops });
  }

  // If still not found, error
  return res.status(400).json({ error: `Province '${normalizedProvinceId}' not found in game state` });
});

// Resource collection & research - Phase 2 Milestone 2
app.post('/api/actions/resource', (req, res) => {
  const { provinceId } = req.body;
  
  if (typeof provinceId !== 'string' || !provinceId ||
      !Object.prototype.hasOwnProperty.call(gameState.provinces, provinceId) || !gameState.provinces[provinceId]) {
    return res.status(400).json({ error: 'Invalid province' });
  }

  const actionSession = optionalActionSession(req);
  if (!actionSession.valid) return res.status(401).json({ error: 'Invalid or expired session' });
  if (actionSession.playerId && !isOwnedByPlayer(gameState.provinces[provinceId].ownerId, actionSession.playerId)) {
    return res.status(403).json({ error: "Cannot perform action on another player's territory" });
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
  
  if (typeof provinceId !== 'string' || !provinceId || typeof unitType !== 'string' || !unitType) {
    return res.status(400).json({ 
      error: 'Missing required fields: provinceId, unitType' 
    });
  }

  const actionSession = optionalActionSession(req);
  if (!actionSession.valid) return res.status(401).json({ error: 'Invalid or expired session' });
  const province = Object.prototype.hasOwnProperty.call(gameState.provinces, provinceId)
    ? gameState.provinces[provinceId] : null;
  if (!province) {
    return res.status(400).json({ error: 'Province not found' });
  }
  if (actionSession.playerId && !isOwnedByPlayer(province.ownerId, actionSession.playerId)) {
    return res.status(403).json({ error: "Cannot perform action on another player's territory" });
  }
  
  // Call game engine naval spawn function
  const result = gameEngine.spawnNavalUnit(provinceId, unitType);
  if (result && result.success === false) return res.status(400).json(result);
  res.json(result);
});

// Unit deployment - add units to a province
app.post('/api/actions/unit-deploy', (req, res) => {
  const { provinceId, unitType, count } = req.body;
  
  if (typeof provinceId !== 'string' || !provinceId || typeof unitType !== 'string' || !unitType ||
      !Number.isSafeInteger(count) || count <= 0) {
    return res.status(400).json({ 
      error: 'provinceId and unitType must be strings; count must be a positive safe integer'
    });
  }

  const actionSession = optionalActionSession(req);
  if (!actionSession.valid) return res.status(401).json({ error: 'Invalid or expired session' });
  
  const province = Object.prototype.hasOwnProperty.call(gameState.provinces, provinceId)
    ? gameState.provinces[provinceId] : null;
  if (!province) {
    return res.status(400).json({ error: 'Province not found' });
  }
  if (actionSession.playerId && !isOwnedByPlayer(province.ownerId, actionSession.playerId)) {
    return res.status(403).json({ error: "Cannot perform action on another player's territory" });
  }
  
  // Must be combat phase to deploy units
  if (gameState.gameState !== 'combat') {
    return res.status(400).json({ 
      error: 'Can only deploy units during combat phase' 
    });
  }
  
  // Keep unrelated roster entries and metadata intact when changing one unit.
  const ownerId = province.ownerId === null || province.ownerId === undefined ? '' : province.ownerId;
  if (typeof ownerId !== 'string') {
    return res.status(400).json({ error: 'Invalid owner roster' });
  }
  const sections = ownerId.split('|');
  
  // Parse unitType - convert lowercase to uppercase to match UNIT_TYPES keys
  const normalizedUnitTypeKey = typeof unitType === 'string' ? unitType.toUpperCase() : unitType;
  const unitTypeDef = UNIT_TYPES[normalizedUnitTypeKey];
  
  if (!unitTypeDef) {
    return res.status(400).json({ error: 'Unknown unit type' });
  }
  
  let match = null;
  for (let sectionIndex = 1; sectionIndex < sections.length; sectionIndex++) {
    const entries = sections[sectionIndex].split(',');
    for (let entryIndex = 0; entryIndex < entries.length; entryIndex++) {
      const entry = entries[entryIndex];
      const separator = entry.indexOf(':');
      const name = separator < 0 ? entry : entry.slice(0, separator);
      if (name.toUpperCase() !== normalizedUnitTypeKey) continue;
      const value = separator < 0 ? '' : entry.slice(separator + 1);
      const currentCount = Number(value);
      if (match || !/^\d+$/.test(value) || !Number.isSafeInteger(currentCount)) {
        return res.status(400).json({ error: 'Invalid or ambiguous unit roster' });
      }
      match = { sectionIndex, entryIndex, entries, name, currentCount };
    }
  }
  
  // Add units up to the requested count
  const currentCount = match ? match.currentCount : 0;
  const toAdd = Math.min(count - currentCount, 10); // Max 10 per deployment

  if (toAdd <= 0) {
    return res.status(400).json({ 
      error: 'Unit type already deployed' 
    });
  }

  const totalCount = currentCount + toAdd;
  if (match) {
    match.entries[match.entryIndex] = `${match.name}:${totalCount}`;
    sections[match.sectionIndex] = match.entries.join(',');
  } else {
    if (sections.length === 1) sections.push('');
    sections[1] += `${sections[1] ? ',' : ''}${unitTypeDef.id}:${totalCount}`;
  }
  province.ownerId = sections.join('|');

  console.log('DEBUG after update:', {provinceId, ownerId: province.ownerId});

  // Save game state with serialization
  saveGameState();
  
  res.json({
    success: true,
    provinceId,
    unitType: normalizedUnitTypeKey || 'infantry',  // Use the uppercase normalized key or default
    deployed: toAdd,
    totalCount
  });
});

/**
 * Research tech point system - research levels unlock better units and abilities
 */
app.post('/api/actions/research', (req, res) => {
  const { provinceId, targetUnit } = req.body;
  
  if (typeof provinceId !== 'string' || !provinceId || typeof targetUnit !== 'string' || !targetUnit) {
    return res.status(400).json({ 
      error: 'Missing required fields: provinceId, targetUnit' 
    });
  }

  const actionSession = optionalActionSession(req);
  if (!actionSession.valid) return res.status(401).json({ error: 'Invalid or expired session' });
  
  const province = Object.prototype.hasOwnProperty.call(gameState.provinces, provinceId)
    ? gameState.provinces[provinceId] : null;
  if (!province) {
    return res.status(400).json({ error: 'Province not found' });
  }
  if (actionSession.playerId && !isOwnedByPlayer(province.ownerId, actionSession.playerId)) {
    return res.status(403).json({ error: "Cannot perform action on another player's territory" });
  }
  
  const ownerId = province.ownerId === null || province.ownerId === undefined ? '' : province.ownerId;
  if (typeof ownerId !== 'string') {
    return res.status(400).json({ error: 'Invalid owner roster' });
  }
  const sections = ownerId.split('|');
  let researchEntry = null;
  for (let sectionIndex = 1; sectionIndex < sections.length; sectionIndex++) {
    const entries = sections[sectionIndex].split(',');
    for (let entryIndex = 0; entryIndex < entries.length; entryIndex++) {
      const entry = entries[entryIndex];
      const separator = entry.indexOf(':');
      const name = separator < 0 ? entry : entry.slice(0, separator);
      if (name !== 'research') continue;
      const value = separator < 0 ? '' : entry.slice(separator + 1);
      const level = Number(value);
      if (researchEntry || !/^\d+$/.test(value) || !Number.isSafeInteger(level)) {
        return res.status(400).json({ error: 'Invalid or ambiguous research level' });
      }
      researchEntry = { sectionIndex, entryIndex, entries, level };
    }
  }
  const researchLevel = researchEntry && researchEntry.level > 0 ? researchEntry.level : 1;
  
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
  
  // Update only research; leave every unrelated roster entry unchanged.
  if (researchEntry) {
    researchEntry.entries[researchEntry.entryIndex] = `research:${researchLevel + 1}`;
    sections[researchEntry.sectionIndex] = researchEntry.entries.join(',');
  } else {
    sections.splice(1, 0, `research:${researchLevel + 1}`);
  }
  province.ownerId = sections.join('|');
  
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

app.get('/api/actions/attack', (req, res) => {
  const provinceId = req.query.province;
  if (typeof provinceId !== 'string' || !provinceId) {
    return res.status(400).json({ error: 'Missing province ID' });
  }
  if (!Object.prototype.hasOwnProperty.call(gameState.provinces, provinceId)) {
    return res.status(404).json({ error: 'Province not found' });
  }
  const actionSession = optionalActionSession(req);
  if (!actionSession.valid) return res.status(401).json({ error: 'Invalid or expired session' });
  if (actionSession.playerId && !isOwnedByPlayer(gameState.provinces[provinceId]?.ownerId, actionSession.playerId)) {
    return res.status(403).json({ error: "Cannot perform action on another player's territory" });
  }
  if (gameState.gameState !== 'combat' || !validCombatModifier(gameState.settings?.combatModifier)) return res.json({ targets: [] });
  return res.json({ targets: getAttackTargets(gameState.provinces, provinceId) });
});

app.post('/api/actions/attack', (req, res) => {
  const { attackerProvinceId, defenderProvinceId } = req.body;
  
  // Security: Validate session token if provided (optional for backward compatibility with old saves)
  const actionSession = optionalActionSession(req);
  if (!actionSession.valid) return res.status(401).json({ error: 'Invalid or expired session' });
  const playerId = actionSession.playerId;
  
  if (!attackerProvinceId || !defenderProvinceId) {
    return res.status(400).json({ error: 'Missing province IDs' });
  }

  // If using sessions, verify attacker owns the source province
  if (playerId) {
    const attackerProv = gameState.provinces[attackerProvinceId];
    if (!attackerProv || !attackerProv.ownerId) {
      return res.status(403).json({ error: 'Cannot attack from unowned territory' });
    }
    
    if (!isOwnedByPlayer(attackerProv.ownerId, playerId)) {
      return res.status(403).json({ error: 'Cannot attack from another player\'s territory' });
    }
  }
  const validation = validateAttack(gameState.provinces, attackerProvinceId, defenderProvinceId);
  if (!validation.valid) {
    const response = { error: validation.error };
    if (validation.error === 'Cannot attack friendly territory') {
      response.attacker = gameState.provinces[attackerProvinceId].provinceId;
      response.defender = gameState.provinces[defenderProvinceId].provinceId;
    }
    return res.status(400).json(response);
  }
  const result = gameEngine.processPlayerAttack(attackerProvinceId, defenderProvinceId);
  if (result && result.success === false) return res.status(400).json(result);
  saveGameState();
  res.json(result);
});

app.post('/api/actions/end-turn', (req, res) => {
  const actionSession = optionalActionSession(req);
  if (!actionSession.valid) return res.status(401).json({ error: 'Invalid or expired session' });
  const gs = global.gameStateObj;
  
  if (!gs || !gs.provinces) {
    console.log('[endTurn] ERROR: gameState not loaded');
    return res.status(500).json({ error: 'No game state available - initialize game first' });
  }

  if (![gs.turn, gs.day].every(value => Number.isSafeInteger(value) && value >= 0 && value < Number.MAX_SAFE_INTEGER)) {
    return res.status(400).json({ error: 'Invalid turn or day in game state' });
  }
  
  // Probe the same filesystem as the configured save, without a shared fixed path.
  const health = require('./src/disk-health').checkDiskHealth(path.dirname(STATE_FILE));
  if (!health.healthy) {
    console.log('[endTurn] WARNING: Cannot write state - rejecting end turn:', health.message);
    return res.status(503).json({ 
      error: 'Service unavailable',
      reason: 'Cannot persist state right now - try again later'
    });
  }
  
  // Safety check 2: Check game loop is not in an invalid state
  if (global.gameLoopManager && global.gameLoopManager.isPaused() === true) {
    console.log('[endTurn] WARNING: Game loop paused, but proceeding anyway');
  }
  
  // Advance turn counter and phase
  gs.turn++;
  gs.day++;
  gs.gameState = 'combat';
  
  // A successful preflight does not guarantee this write will succeed.
  saveGameState();
  
  return res.json({
    newTurn: gs.turn,
    newDay: gs.day,
    phase: gs.gameState
  });
});

function validateRecoverySocket(socketPath) {
  if (!socketPath) return null;
  if (!path.isAbsolute(socketPath) || typeof process.getuid !== 'function') throw new Error('Recovery socket requires an absolute Unix path');
  const directory = path.dirname(socketPath);
  const directoryStat = fs.lstatSync(directory);
  if (!directoryStat.isDirectory() || directoryStat.uid !== process.getuid() || (directoryStat.mode & 0o077) !== 0 || fs.realpathSync(directory) !== directory) {
    throw new Error('Recovery socket directory must be private and owned by the server account');
  }
  try {
    fs.lstatSync(socketPath);
    throw new Error('Recovery socket path already exists');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  return socketPath;
}

const recoverySocketPath = validateRecoverySocket(process.env.ADMIN_RECOVERY_SOCKET);
function advanceWorld(now = Date.now()) {
  if (WorldOperations.advanceWorld(gameState, now, ECONOMY_DAY_MS)) saveGameState();
}

function startGame() {
console.log(`QwenRisk9 server starting at http://localhost:${PORT}`);
const loadedExisting = loadGameState();
const savedDayLength = gameState.economy?.dayLengthMs;
setInterval(() => {
  if (gameState.turn > 0 && gameState.gameState === 'combat') {
    saveGameState();
  }
}, 30000);
WorldOperations.initializeWorld(gameState, Date.now());
const dayLengthChanged = WorldOperations.changeDayLength(gameState, Date.now(), ECONOMY_DAY_MS);
gameState.economy.moveDurationMs = MOVEMENT_TIMING.minDurationMs;
gameState.economy.speed = GAME_SPEED;
console.log(`[World] ${GAME_SPEED}x, ${ECONOMY_DAY_MS} ms per game day`);
gameState.economy.infantrySpeedKmPerGameHour = INFANTRY_SPEED_KMH;
// Creating missing economy fields in memory is not itself a migration write.
if (dayLengthChanged && (!loadedExisting || (Number.isFinite(savedDayLength) && savedDayLength > 0))) saveGameState();
advanceWorld();
setInterval(advanceWorld, Math.min(1000, ECONOMY_DAY_MS, UNIT_MOVE_MS));

// Initialize semi-real-time game loop if not disabled
const shouldEnableGameLoop = process.env.ENABLE_GAME_LOOP !== 'false';
if (shouldEnableGameLoop) {
  const gameLoop = new GameLoopManager(
    {
      resourceCollectionIntervalMs: parseInt(process.env.RESOURCE_INTERVAL_MS, 10) || DEFAULT_LOOP_CONFIG.resourceCollectionIntervalMs,
      aiDecisionIntervalMs: parseInt(process.env.AI_DECISION_INTERVAL_MS, 10) || DEFAULT_LOOP_CONFIG.aiDecisionIntervalMs
    },
    app
  );
  
  global.gameLoop = gameLoop;
  
  // Register resource collection handler
  gameLoop.onResourceCollection((state) => {
    const collectors = ResourceSystem.getCollectors();
    if (collectors) {
      for (const collector of collectors) {
        collector.collectResources(global.gameStateObj, DEFAULT_LOOP_CONFIG.resourceCollectionIntervalMs);
        saveGameState();
      }
    }
  });
  
  // Register AI decision handler (placeholder - actual implementation later)
  gameLoop.onAiDecision(() => {
    console.log('[GameLoop] AI decision trigger fired');
    // TODO: Implement AI decision logic
  });
  
  console.log('[GameLoop] Semi-real-time loop initialized');
  console.log(`  Resource collection interval: ${DEFAULT_LOOP_CONFIG.resourceCollectionIntervalMs / 1000}s`);
  console.log(`  AI decision interval: ${DEFAULT_LOOP_CONFIG.aiDecisionIntervalMs / 1000}s`);
  
  // Add endpoints for game loop control
  app.get('/api/game-loop/status', (req, res) => {
    const loop = global.gameLoop;
    if (!loop) {
      return res.json({ enabled: false });
    }
    res.json({
      enabled: true,
      simulationTime: loop.getSimulationTime(),
      tickRateMs: DEFAULT_LOOP_CONFIG.tickRateMs,
      resourceCollectionIntervalMs: DEFAULT_LOOP_CONFIG.resourceCollectionIntervalMs,
      aiDecisionIntervalMs: DEFAULT_LOOP_CONFIG.aiDecisionIntervalMs
    });
  });
  
  app.post('/api/game-loop/start', (req, res) => {
    // Ensure loop is initialized and running
    if (!global.gameLoop) {
      global.gameLoop = new GameLoopManager(DEFAULT_LOOP_CONFIG);
    }
    console.log('[GameLoop] Loop ensured active');
    saveGameState();
    res.json({ enabled: true });
  });
  
  app.post('/api/game-loop/stop', (req, res) => {
    if (global.gameLoop) {
      global.gameLoop.shutdown();
      delete global.gameLoop;
    }
    console.log('[GameLoop] Loop stopped');
    saveGameState();
    res.json({ enabled: false });
  });
} else {
  // Disable game loop for testing or old saves compatibility
  console.log('[GameLoop] Disabled by environment variable');
}

// Do not return Express's HTML error pages or stack traces to API clients.
app.use((error, req, res, next) => {
  if (!/^\/api(?:\/|$)/i.test(req.path) || res.headersSent) return next(error);
  if (error.saveFailure && !error.saveRenamed && req.saveRollback) {
    restoreSaveRollback(req.saveRollback);
  }
  console.error('[api] Unhandled request error:', error.name);
  return res.status(500).json({ error: 'Internal server error' });
});

app.listen(PORT, process.env.HOST || undefined, () => {
  console.log(`QwenRisk9 HTTP server running at http://localhost:${PORT}`);
  console.log('API endpoints available:');
  console.log('  - GET /api/game - Full game state');
  console.log('  - GET /api/map - Province data for rendering');
  console.log('  - GET /api/players - Active players');
  console.log('  - POST /api/join - Player joins game');
  console.log('  - POST /api/start-game - Initialize new game with players');
  console.log('State file:', STATE_FILE);
});
module.exports.gameState = gameState;
}

// Optional local-only administration. Bind before loading or advancing state.
function startRecoverySocket(socketPath) {
  const recoveryApp = express();
  recoveryApp.use(express.json({ limit: '1kb' }));
  recoveryApp.post('/recover', (req, res) => {
    res.set('Cache-Control', 'no-store');
    const ownerId = req.body?.ownerId;
    if (typeof ownerId !== 'string' || !ownerId) return res.status(400).json({ error: 'Invalid owner ID' });
    const players = Array.isArray(gameState.players) ? gameState.players : [];
    const matches = players.filter(player => player && player.ownerId === ownerId);
    if (matches.length !== 1 || !uniqueOwner(players, ownerId)) return res.status(404).json({ error: 'Player not found or ambiguous' });
    const rollback = captureSaveRollback();
    try {
      const token = playerStore.generateToken();
      const expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000;
      const oldHash = matches[0].sessionHash;
      matches[0].sessionHash = require('crypto').createHash('sha256').update(token).digest('hex');
      matches[0].sessionExpiresAt = expiresAt;
      for (const oldToken of playerStore.sessions.keys()) {
        if (oldHash && require('crypto').createHash('sha256').update(oldToken).digest('hex') === oldHash) playerStore.sessions.delete(oldToken);
      }
      playerStore.sessions.set(token, { playerId: ownerId, token, expires: expiresAt, lastActivity: Date.now() });
      saveContext.run(rollback, saveGameState);
      return res.json({ sessionId: token, expiresAt });
    } catch (error) {
      if (!error.saveRenamed) restoreSaveRollback(rollback);
      console.error('[recovery] Request failed:', error.name);
      return res.status(500).json({ error: 'Recovery failed' });
    }
  });
  recoveryApp.use((_error, _req, res, _next) => res.status(400).json({ error: 'Invalid request' }));
  const recoveryServer = recoveryApp.listen(socketPath, () => {
    fs.chmodSync(socketPath, 0o600);
    startGame();
  });
  recoveryServer.on('error', error => { console.error('[recovery] Socket failed:', error.message); process.exitCode = 1; process.exit(); });
}

module.exports = { app, gameState };
if (recoverySocketPath) startRecoverySocket(recoverySocketPath);
else startGame();
