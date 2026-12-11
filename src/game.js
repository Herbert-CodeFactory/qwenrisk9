// Core Game State and Engine - Enhanced with geographic map, server persistence, and Phase 3 naval support
const mapGeneration = require('./map-generation.js');
const fs = require('fs');
const path = require('path');

class GameEngine {
  constructor() {
    this.state = null; // Game state object
    this.engineId = 'GAME_' + Date.now().toString(36).toUpperCase();
  }

  // Initialize game with geographic map data
  initialize(worldData, players) {
    if (!worldData && !this.state) {
      // Generate world if not provided
      const gameState = this.createInitialGameState();
      this.state = gameState;
    } else {
      // Use provided state or existing one
      this.state = worldData || (worldData ? worldData : {});
    }
    
    // Set up players if provided
    if (players && players.length > 0) {
      this.state.players = players;
    }

    return this.state;
  }

  // Create initial game state with geographic map
  createInitialGameState() {
    const gameState = {
      id: this.engineId,
      turn: 0,
      day: 1,
      gameState: 'idle',
      settings: {
        spawnRate: 1,
        maxTroopsPerDay: 5,
        combatModifier: 0.7
      },
      provinces: {},
      players: [
        {
          playerId: 'PLAYER_1',
          socketId: '',
          name: 'Player 1',
          country: 'usa',
          ownerId: null,
          color: '#e74c3c'
        },
        {
          playerId: 'PLAYER_2', 
          socketId: '',
          name: 'Player 2',
          country: 'china',
          ownerId: null,
          color: '#2ecc71'
        }
      ]
    };

    // Generate world map with geography data
    const centerData = this.getCountryCenters();
    
    for (const center of centerData) {
      const countryId = center.code;
      
      for (let i = 0; i < 3; i++) {
        const provinceId = `${countryId}_${Date.now()}_${i}`;
        
        gameState.provinces[provinceId] = this.createProvince(
          provinceId,
          countryId,
          center.x,
          center.y
        );
      }
    }

    // Build adjacency graph
    this.buildAdjacencyGraph(gameState);
    
    // Phase 3: Add ocean provinces for naval movement around Alaska/Hawaii coasts
    let tempState = gameState;
    if (mapGeneration && mapGeneration.addOceanProvinces) {
      tempState = mapGeneration.addOceanProvinces(gameState);
    }
    
    return tempState;
  }

  getCountryCenters() {
    // Load country centers from GeoJSON file or fall back to hardcoded list if not found
    try {
      const geojsonPath = path.join(__dirname, 'data/ne_110m_admin_0_countries.geojson');
      const geojsonData = JSON.parse(fs.readFileSync(geojsonPath, 'utf8'));
      
      // Extract center points from GeoJSON
      if (geojsonData.countryCenters && Array.isArray(geojsonData.countryCenters)) {
        // Normalize geometry data to simple x,y coordinates
        const centers = geojsonData.countryCenters.map(c => {
          // If it has a geometry array, use the first point; otherwise use direct x,y
          const geom = c.geometry || [];
          if (Array.isArray(geom) && geom.length > 0) {
            return {
              code: c.code,
              name: c.name || `Country_${c.code}`,
              x: Math.min(...geom.map(p => p[0])),
              y: Math.min(...geom.map(p => p[1]))
            };
          }
          return c;
        });
        
        console.log(`✅ Loaded ${centers.length} country centers from GeoJSON`);
        return centers;
      } else {
        console.log('⚠️ No countryCenters in GeoJSON, using fallback');
      }
    } catch (e) {
      console.log('Using fallback country centers (GeoJSON not found):', e.message);
    }
    
    // Fallback to hardcoded centers if GeoJSON unavailable
    return [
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
      { code: 'turkey', x: 0.28, y: 0.46 }
    ];
  }

  createProvince(provinceId, countryId, centerX, centerY) {
    const radius = 25 + Math.random() * 15;
    const numVertices = 4 + Math.floor(Math.random() * 3);
    
    let polygonPoints = [];
    for (let j = 0; j < numVertices; j++) {
      const angle = (j / numVertices) * Math.PI * 2 + Math.random() * 0.2 - 0.1;
      polygonPoints.push({
        x: centerX + Math.cos(angle) * radius,
        y: centerY + Math.sin(angle) * radius
      });
    }

    let terrain = 'plains';
    if (centerX < 0.15 || centerY > 0.75) {
      terrain = 'mountain';
    } else if (countryId === 'egypt' || countryId === 'saudi_arabia' || countryId === 'iran') {
      terrain = 'desert';
    } else if ((centerX + Math.random()) > 0.8 && centerY > 0.6) {
      terrain = 'jungle';
    }

    return {
      provinceId,
      countryId,
      ownerId: null,
      capital: false,
      terrain,
      neighbors: [],
      x: centerX + (Math.random() - 0.5) * radius,
      y: centerY + (Math.random() - 0.5) * radius,
      vertices: polygonPoints,
      troops: 0
    };
  }

  buildAdjacencyGraph(gameState) {
    const provinceList = Object.values(gameState.provinces);
    const idCount = provinceList.length;
    
    for (let i = 0; i < idCount; i++) {
      const p1 = provinceList[i];
      if (!p1 || !p1.neighbors) continue;
      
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
    for (const [pid, prov] of Object.entries(gameState.provinces)) {
      if (!prov.neighbors) continue;
      
      for (const neighborId of prov.neighbors) {
        const neighbor = gameState.provinces[neighborId];
        if (neighbor && !neighbor.neighbors.includes(pid)) {
          neighbor.neighbors.push(pid);
        }
      }
    }
  }

  // Start game - assigns territories to players
  startGame(country1, country2) {
    // Initialize state if needed
    if (!this.state || !this.state.players) {
      this.state = {
        id: this.engineId,
        turn: 0,
        day: 1,
        gameState: 'idle',
        players: [
          { playerId: 'P1', socketId: '', name: 'Player 1', country: country1 || 'usa', ownerId: null, color: '#e74c3c' },
          { playerId: 'P2', socketId: '', name: 'Player 2', country: country2 || 'china', ownerId: null, color: '#2ecc71' }
        ],
        settings: { spawnRate: 1, maxTroopsPerDay: 5, combatModifier: 0.7 },
        provinces: {}
      };
    }
    
    const players = this.state.players;
    
    if (!players[0]) {
      players[0] = {
        playerId: 'PLAYER_1',
        socketId: '',
        name: 'Player 1',
        country: country1 || 'usa',
        ownerId: `player_${Date.now()}_p1`,
        color: '#e74c3c'
      };
    }
    
    if (!players[1]) {
      players[1] = {
        playerId: 'PLAYER_2',
        socketId: '',
        name: 'Player 2',
        country: country2 || 'china',
        ownerId: `player_${Date.now()}_p2`,
        color: '#2ecc71'
      };
    }
    
    // Assign territories round-robin style
    this.assignTerritories();
    
    this.advanceTurn();
  }

  assignTerritories() {
    let territoryIndex = 0;
    
    for (const [provinceId, province] of Object.entries(this.state.provinces)) {
      if (territoryIndex % 2 === 0) {
        province.ownerId = this.state.players[0]?.ownerId || null;
      } else {
        province.ownerId = this.state.players[1]?.ownerId || null;
      }
      
      territoryIndex++;
    }
  }

  // Advance turn - spawn troops, AI actions
  advanceTurn() {
    this.state.turn += 1;
    this.state.day += 1;
    
    // Spawn troops for each owned province
    for (const [provinceId, province] of Object.entries(this.state.provinces)) {
      if (province.ownerId && !province.ownerId.startsWith('ai_')) {
        const owner = this.state.players.find(p => p.ownerId === province.ownerId);
        if (owner) {
          province.troops = (province.troops || 0) + this.state.settings.spawnRate;
        }
      }
    }
    
    // AI actions after spawning
    this.runAIActions();
    
    this.state.gameState = 'combat';
  }

  runAIActions() {
    const aiProvinces = Object.values(this.state.provinces).filter(p => 
      p.ownerId?.startsWith('ai_') && (p.troops || 0) > 2
    );
    
    for (const province of aiProvinces) {
      if (province.neighbors && province.neighbors.length > 0) {
        const neighborIds = province.neighbors.map(id => 
          this.state.provinces[id]
        ).filter(Boolean);
        
        // AI may attack random neighbor
        if (neighborIds.length > 0 && Math.random() > 0.3) {
          const randomNeighborId = province.neighbors[
            Math.floor(Math.random() * province.neighbors.length)
          ];
          
          const neighbor = this.state.provinces[randomNeighborId];
          
          resolveCombat(province, neighbor);
        }
      }
    }
  }

  // Combat resolution with defense bonus
  resolveCombat(attacker, defender) {
    if (!attacker || !defender) return 'defender_wins';
    
    const attackerStrength = Math.floor(
      (attacker.troops || 1) * this.state.settings.combatModifier
    );
    const defenderStrength = Math.floor((defender.troops || 1) * 1.2); // Defense bonus
    
    const randomFactor = Math.random() * 0.5;
    
    if (attackerStrength + randomFactor > defenderStrength) {
      // Attacker wins some troops
      const wins = Math.max(1, attackerStrength - Math.floor(defenderStrength / 2));
      
      attacker.troops -= (attacker.troops - wins);
      defender.troops = Math.max(0, Math.floor(defender.troops - wins * 1.3));
      
      if (defender.troops === 0 && !defender.ownerId.startsWith('ai_')) {
        // Province transfers ownership
        defender.ownerId = attacker.ownerId;
        defender.countryId = attacker.countryId;
      }
      
      return 'attacker_wins';
    } else {
      // Defender wins or holds
      const loss = Math.min(attackerStrength, Math.floor(attacker.troops / 3));
      attacker.troops -= loss;
      
      return 'defender_wins';
    }
  }

  // End game check
  isGameOver() {
    const livingHumans = this.state.players.filter(p => 
      p.ownerId && !p.ownerId.startsWith('ai_') && (p.troops || 0) > 0
    );
    
    return livingHumans.length === 1;
  }

  // Get current game state (deep copy)
  getState() {
    return JSON.parse(JSON.stringify(this.state));
  }

  // Save game state to localStorage
  saveGame() {
    try {
      localStorage.setItem('qwenrisk_save', JSON.stringify(this.getState()));
      return true;
    } catch (e) {
      console.error('Failed to save game:', e.message);
      return false;
    }
  }

  // Get map data (all provinces)
  getMap() {
    return Object.values(this.state.provinces);
  }

  // Helper for accessing province stats
  getProvinceStats() {
    return Object.values(this.state.provinces).map(p => ({
      provinceId: p.provinceId,
      ownerId: p.ownerId,
      troops: p.troops || 0,
      terrain: p.terrain,
      capital: p.capital
    }));
  }
}

// Export for Node.js usage
module.exports = GameEngine;
