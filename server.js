const express = require('express');
const path = require('path');
const fs = require('fs');

// Game engine functions (combat, AI, turn logic)
const gameEngine = require('./src/game-engine.js');

const app = express();
const PORT = process.env.PORT || 3000;
const BASE_DIR = '/workspace/QwenRisk9';
const STATE_FILE = path.join(BASE_DIR, 'game-state.json');

app.use(express.json());
app.use(express.static(path.join(BASE_DIR, 'public')));

let gameState;

function loadGameState() {
  try {
    if (fs.existsSync(STATE_FILE)) {
      gameState = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
      console.log('Loaded existing game state');
    } else {
      initializeNewGame();
    }
  } catch (e) {
    console.error('Error loading state:', e.message);
    initializeNewGame();
  }
}

function saveGameState() {
  fs.writeFileSync(STATE_FILE, JSON.stringify(gameState, null, 2));
  console.log('Game state saved');
}

function initializeNewGame() {
  gameState = {
    id: 'GAME_' + Date.now().toString(36).toUpperCase(),
    turn: 0,
    day: 1,
    gameState: 'idle',
    provinces: {},
    players: [],
    settings: { spawnRate: 1, maxTroopsPerDay: 5, combatModifier: 0.8 }
  };
  generateInitialMap();
  saveGameState();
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

  gameState.provinces = {};
  let idCounter = 0;

  for (const center of countryCenters) {
    const countryId = center.code;
    for (let i = 0; i < 4; i++) {
      const provinceId = `${countryId}_${idCounter++}`;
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
        vertices: polygonPoints,
        troops: 0
      };
    }
  }

  // Add adjacency relationships
  addAdjacency();
}

function addAdjacency() {
  const provinceList = Object.values(gameState.provinces);
  
  for (let i = 0; i < provinceList.length; i++) {
    const p1 = provinceList[i];
    if (!p1) continue;

    for (let j = i + 1; j < provinceList.length; j++) {
      const p2 = provinceList[j];
      if (!p2) continue;

      const dx = p1.x - p2.x;
      const dy = p1.y - p2.y;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist < 0.35 && !p1.neighbors.includes(p2.provinceId) && !p2.neighbors.includes(p1.provinceId)) {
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

function broadcastState() {
  // HTTP-based multiplayer through API endpoints
}

// REST API endpoints
app.get('/api/game', (req, res) => {
  const serializedState = { ...gameState, provinces: {} };
  for (const [pid, prov] of Object.entries(gameState.provinces)) {
    serializedState.provinces[pid] = {
      provinceId: prov.provinceId,
      countryId: prov.countryId,
      ownerId: prov.ownerId,
      capital: prov.capital,
      terrain: prov.terrain,
      neighbors: [...(prov.neighbors || [])],
      x: Math.round(prov.x * 100) / 100,
      y: Math.round(prov.y * 100) / 100,
      radius: Math.round(prov.radius || 25),
      vertices: prov.vertices.map(v => ({ x: Math.round(v.x * 100) / 100, y: Math.round(v.y * 100) / 100 })),
      troops: prov.troops || 0
    };
  }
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
    vertices: prov.vertices.map(v => ({ x: Math.round(v.x * 100) / 100, y: Math.round(v.y * 100) / 100 })),
    troops: prov.troops || 0,
    neighbors: [...(prov.neighbors || [])]
  }));
  res.json(mapData);
});

app.get('/api/players', (req, res) => {
  res.json({ players: gameState.players || [], turn: gameState.turn });
});

app.post('/api/actions/recruit', (req, res) => {
  const { provinceId } = req.body;
  if (!provinceId || !gameState.provinces[provinceId]) {
    return res.status(400).json({ error: 'Invalid province' });
  }
  const result = gameEngine.processPlayerRecruitment(provinceId);
  res.json(result);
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
    return res.status(400).json({ error: 'Cannot attack friendly territory', attacker: attacker.provinceId, defender: defender.provinceId });
  }
  const result = gameEngine.processPlayerAttack(attackerProvinceId, defenderProvinceId);
  if (!result || !result.conquered) {
    saveGameState();
  }
  res.json(result);
});

app.post('/api/actions/end-turn', (req, res) => {
  const result = gameEngine.processEndTurn();
  saveGameState();
  res.json(result);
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
  console.log('State file:', STATE_FILE);
});

module.exports = { app, gameState };
