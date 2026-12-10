const express = require('express');
const path = require('path');
const fs = require('fs');
const sqlite3 = require('sqlite3').verbose();
const WebSocketServer = require('ws');

const app = express();
const PORT = process.env.PORT || 3000;
const BASE_DIR = '/workspace/QwenRisk9';

// Middleware
app.use(express.json());
app.use(express.static(path.join(BASE_DIR, 'public')));

// SQLite database for server-side persistence
const dbPath = path.join(BASE_DIR, 'game.db');
let db;
try {
  db = sqlite3.open(dbPath, (err) => {
    if (err) console.error('SQLite error:', err.message);
  });
} catch (e) {
  console.error('Could not open SQLite database:', e.message);
}

// Create tables
const createTables = () => {
  db.run(`CREATE TABLE IF NOT EXISTS games (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT DEFAULT 'New Game',
    map_state TEXT,
    players TEXT,
    turn INTEGER DEFAULT 0,
    day INTEGER DEFAULT 1,
    game_state TEXT DEFAULT 'idle',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    last_active DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS games_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    game_id INTEGER,
    event_type TEXT,
    message TEXT,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);
};
createTables();

// WebSocket server for multiplayer
const wss = new WebSocketServer({ port: 4002 });

wss.on('connection', (ws) => {
  console.log('[WS] Client connected');
  
  ws.on('message', (data) => {
    try {
      const msg = JSON.parse(data);
      
      switch(msg.type) {
        case 'getGameState':
          sendToAll({ type: 'gameState', gameState: game.getState() });
          break;
          
        case 'joinGame':
          addPlayer(ws, msg.playerName || 'Anonymous', msg.country || 'default');
          ws.send(JSON.stringify({ 
            type: 'joined', 
            playerId: Date.now().toString(36).toUpperCase(),
            playerName: msg.playerName || 'Unknown Player'
          }));
          break;
          
        case 'startGame':
          startGame(msg.country1, msg.country2);
          break;
          
        case 'action':
          handleAction(msg, ws);
          break;
          
        case 'endTurn':
          endTurn();
          break;
      }
    } catch (e) {
      console.error('Message error:', e.message);
    }
  });
  
  ws.on('close', () => {
    removePlayer(ws.id);
  });
});

// Broadcast to all clients
const sendToAll = (msg) => {
  wss.clients.forEach(client => {
    if (client.readyState === 1) client.send(JSON.stringify(msg));
  });
};

// Game state manager
class GameStateManager {
  constructor() {
    this.gameState = {
      id: 'GAME_' + Date.now().toString(36).toUpperCase(),
      turn: 0,
      day: 1,
      gameState: 'idle',
      provinces: {},
      players: [],
      settings: {
        spawnRate: 1,
        maxTroopsPerDay: 5,
        combatModifier: 0.8
      }
    };
    
    this.loadGameState();
  }
  
  loadGameState() {
    if (db) {
      const stmt = db.prepare(`SELECT state_data FROM games WHERE id = ?`);
      stmt.run(this.gameState.id, function(err) {
        if (this.rows.length === 0) {
          // Create new game state
          generateInitialMap();
          this.saveGameState();
        }
      }.bind(this));
    } else {
      generateInitialMap();
    }
    
    // Broadcast initial state
    broadcastState();
  }
  
  getState() {
    return JSON.parse(JSON.stringify(this.gameState));
  }
  
  saveGameState() {
    if (!db) return;
    const stmt = db.prepare(`UPDATE games SET map_state=?, turn=?, day=?, game_state=? WHERE id=?`);
    stmt.run([
      JSON.stringify(this.gameState.provinces),
      this.gameState.turn,
      this.gameState.day,
      this.gameState.gameState,
      this.gameState.id
    ]);
    
    // Also save log entry
    const logStmt = db.prepare(`INSERT INTO games_log (game_id, event_type, message) VALUES (?, ?, ?)`);
    logStmt.run([this.gameState.id, 'save', `Game saved at turn ${this.gameState.turn}`]);
  }
  
  getProvinceStats() {
    return Object.values(this.gameState.provinces).map(p => ({
      provinceId: p.provinceId,
      ownerId: p.ownerId,
      troops: p.troops || 0,
      terrain: p.terrain,
      capital: p.capital
    }));
  }
}

const game = new GameStateManager();
let playerConnections = new Map(); // socketId -> player

// Generate initial world map with geography data
function generateInitialMap() {
  const countryCenters = [
    { code: 'usa', x: 0.50, y: 0.32 },
    { code: 'canada', x: 0.45, y: 0.28 },
    { code: 'mexico', x: 0.55, y: 0.36 },
    { code: 'brazil', x: 0.75, y: 0.62 },
    { code: 'argentina', x: 0.82, y: 0.68 },
    { code: 'chile', x: 0.90, y: 0.63 },
    { code: 'peru', x: 0.78, y: 0.58 },
    { code: 'colombia', x: 0.72, y: 0.54 },
    { code: 'venezuela', x: 0.73, y: 0.52 },
    { code: 'russia', x: 0.22, y: 0.32 },
    { code: 'china', x: 0.66, y: 0.40 },
    { code: 'japan', x: 0.95, y: 0.41 },
    { code: 'india', x: 0.70, y: 0.50 },
    { code: 'australia', x: 0.86, y: 0.73 },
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
    { code: 'egypt', x: 0.33, y: 0.45 },
    { code: 'saudi_arabia', x: 0.38, y: 0.48 },
    { code: 'iraq', x: 0.36, y: 0.49 },
    { code: 'iran', x: 0.41, y: 0.50 },
    { code: 'turkey', x: 0.28, y: 0.46 },
    { code: 'israel', x: 0.37, y: 0.47 },
    { code: 'egypt', x: 0.35, y: 0.44 }
  ];

  game.gameState.provinces = {};
  let idCounter = 0;
  
  // Generate provinces for each region (3 per country)
  for (const center of countryCenters) {
    const countryId = center.code;
    
    for (let i = 0; i < 3; i++) {
      const provinceId = `${countryId}_${idCounter++}`;
      
      // Generate polygon vertices around center point
      const radius = 25 + Math.random() * 15;
      const numVertices = 4 + Math.floor(Math.random() * 3);
      
      let polygonPoints = [];
      for (let j = 0; j < numVertices; j++) {
        const angle = (j / numVertices) * Math.PI * 2 + Math.random() * 0.2 - 0.1;
        polygonPoints.push({
          x: center.x + Math.cos(angle) * radius,
          y: center.y + Math.sin(angle) * radius
        });
      }
      
      // Determine terrain type
      let terrain = 'plains';
      if (center.x < 0.15 || center.y > 0.75) terrain = 'mountain';
      else if (countryId === 'egypt' || countryId === 'saudi_arabia' || countryId === 'iran') 
        terrain = 'desert';
      else if ((center.x + Math.random()) > 0.8 && center.y > 0.6) 
        terrain = 'jungle';
      
      game.gameState.provinces[provinceId] = {
        provinceId,
        countryId,
        ownerId: null, // Will be assigned later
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
  const provinceList = Object.values(game.gameState.provinces);
  const idCount = provinceList.length;
  
  for (let i = 0; i < idCount; i++) {
    const p1 = provinceList[i];
    if (!p1) continue;
    
    // Connect to ~3-5 random neighbors (simulating real adjacency)
    let connections = 0;
    while (connections < 4) {
      const randomIdx = Math.floor(Math.random() * idCount);
      const p2 = provinceList[randomIdx];
      
      if (!p2 || p2.provinceId === p1.provinceId) continue;
      
      if (!p1.neighbors.includes(p2.provinceId)) {
        p1.neighbors.push(p2.provinceId);
      }
      connections++;
    }
  }
  
  // Ensure adjacency is bidirectional
  for (const [pid, prov] of Object.entries(game.gameState.provinces)) {
    if (!prov.neighbors) continue;
    
    for (const neighborId of prov.neighbors) {
      const neighbor = game.gameState.provinces[neighborId];
      if (neighbor && !neighbor.neighbors.includes(pid)) {
        neighbor.neighbors.push(pid);
      }
    }
  }
}

function broadcastState() {
  sendToAll({ type: 'gameState', gameState: game.getState() });
}

function startGame(country1, country2) {
  const players = game.gameState.players;
  
  if (!players[0]) {
    // Player 1 joins
    players[0] = {
      playerId: 'PLAYER_1',
      socketId: '', // Will be set on join
      name: 'Player 1',
      country: country1 || 'usa',
      ownerId: `player_${Date.now()}_p1`,
      color: '#e74c3c'
    };
  }
  
  if (!players[1]) {
    // Player 2 joins
    players[1] = {
      playerId: 'PLAYER_2',
      socketId: '',
      name: 'Player 2',
      country: country2 || 'china',
      ownerId: `player_${Date.now()}_p2`,
      color: '#2ecc71'
    };
  }
  
  // Assign territories to players
  assignTerritories();
  
  game.gameState.turn += 1;
  endTurn();
}

function assignTerritories() {
  let territoryIndex = 0;
  
  for (const [provinceId, province] of Object.entries(game.gameState.provinces)) {
    if (territoryIndex % 2 === 0) {
      province.ownerId = game.gameState.players[0]?.ownerId || null;
    } else {
      province.ownerId = game.gameState.players[1]?.ownerId || null;
    }
    
    territoryIndex++;
  }
}

function endTurn() {
  game.gameState.turn += 1;
  game.gameState.day += 1;
  
  // Each owned province spawns troops
  for (const [provinceId, province] of Object.entries(game.gameState.provinces)) {
    if (province.ownerId && !province.ownerId.startsWith('ai_')) {
      const owner = game.gameState.players.find(p => p.ownerId === province.ownerId);
      if (owner) {
        province.troops = (province.troops || 0) + game.gameState.settings.spawnRate;
      }
    }
  }
  
  // Run AI actions if any AI exists
  runAIActions();
  
  game.gameState.gameState = 'combat';
}

function runAIActions() {
  const aiProvinces = Object.values(game.gameState.provinces).filter(p => 
    p.ownerId?.startsWith('ai_') && p.troops > 2
  );
  
  for (const province of aiProvinces) {
    if (province.neighbors && province.neighbors.length > 0) {
      const targets = province.neighbors.map(id => game.gameState.provinces[id]).filter(Boolean);
      
      // Pick a random neighbor to attack or skip
      if (targets.some(t => !t.ownerId?.startsWith('ai_'))) {
        const randomNeighborId = province.neighbors[Math.floor(Math.random() * province.neighbors.length)];
        
        if (Math.random() > 0.3) {
          resolveCombat(province, game.gameState.provinces[randomNeighborId]);
        }
      }
    }
  }
}

function handleAction(msg, ws) {
  const { action, provinceId, targetProvinceId } = msg;
  
  if (!provinceId || !game.gameState.provinces[provinceId]) return;
  
  switch(action) {
    case 'recruit':
      game.gameState.provinces[provinceId].troops += 1;
      break;
      
    case 'attack':
      if (targetProvinceId && game.gameState.provinces[targetProvinceId]) {
        resolveCombat(game.gameState.provinces[provinceId], 
                     game.gameState.provinces[targetProvinceId]);
      }
      break;
      
    case 'endTurn':
      endTurn();
      break;
  }
}

function resolveCombat(attacker, defender) {
  const attackerStrength = Math.floor((attacker.troops || 1) * game.gameState.settings.combatModifier);
  const defenderStrength = Math.floor((defender.troops || 1) * 1.2); // Defense bonus
  
  const randomFactor = Math.random() * 0.5;
  
  if (attackerStrength + randomFactor > defenderStrength) {
    // Attacker wins
    const wins = Math.max(1, attackerStrength - Math.floor(defenderStrength / 2));
    
    attacker.troops -= (attacker.troops - wins);
    defender.troops = Math.max(0, defender.troops - wins * 1.3);
    
    if (defender.troops === 0 && !defender.ownerId.startsWith('ai_')) {
      // Province transfers ownership
      defender.ownerId = attacker.ownerId;
    }
  } else {
    // Defender wins or holds
    const loss = Math.min(attackerStrength, Math.floor(attacker.troops / 3));
    attacker.troops -= loss;
    
    return 'defender_wins';
  }
  
  return 'attacker_wins';
}

function addPlayer(ws, name, country) {
  const socketId = ws.id;
  const players = game.gameState.players;
  
  // Check if already connected
  if (players.find(p => p.socketId === socketId)) return;
  
  const playerIndex = players.findIndex(p => !p.socketId);
  
  if (playerIndex >= 0) {
    players[playerIndex].socketId = socketId;
    players[playerIndex].name = name || `Player ${playerIndex + 1}`;
    players[playerIndex].country = country || 'default';
    players[playerIndex].ownerId = `player_${Date.now()}_${players[playerIndex].id}`;
  }
  
  playerConnections.set(socketId, { ws, playerName: name || 'Unknown' });
}

function removePlayer(socketId) {
  const index = game.gameState.players.findIndex(p => p.socketId === socketId);
  if (index !== -1) {
    game.gameState.players.splice(index, 1);
  }
  
  playerConnections.delete(socketId);
}

// REST API endpoints
app.get('/api/game', (req, res) => {
  res.json(game.getState());
});

app.get('/api/map', (req, res) => {
  res.json(Object.values(game.gameState.provinces));
});

app.get('/api/players', (req, res) => {
  res.json({ players: game.gameState.players });
});

// Auto-save periodically
setInterval(() => {
  if (game.gameState.turn > 0) {
    const stmt = db.prepare(`UPDATE games SET last_active=? WHERE id=?`);
    stmt.run([new Date().toISOString(), game.gameState.id]);
  }
}, 30000);

// Handle process signals
process.on('SIGINT', () => {
  console.log('Shutting down server...');
});

app.listen(PORT, () => {
  console.log(`QwenRisk9 server running at http://localhost:${PORT}`);
  console.log('WebSocket server at ws://localhost:4002/qwenrisk');
  console.log('Database saved to:', dbPath);
});

module.exports = { app, game };
