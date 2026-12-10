// State Manager for server-side game persistence
class GameStateManager {
  constructor() {
    this.gameState = null;
    this.db = null;
  }

  // Initialize with world data (would load from file in production)
  init(worldData) {
    if (!worldData) return;
    
    this.generateGameStateFromWorld(worldData);
  }

  // Generate initial game state with geographic map
  generateGameStateFromWorld(worldData) {
    const gameState = {
      id: 'GAME_' + Date.now().toString(36).toUpperCase(),
      turn: 0,
      day: 1,
      gameState: 'idle',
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
      ],
      settings: {
        spawnRate: 1,
        maxTroopsPerDay: 5,
        combatModifier: 0.8
      },
      provinces: {}
    };

    // Generate world map (600+ provinces)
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

    return gameState;
  }

  getCountryCenters() {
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
    
    // Generate polygon vertices around center
    let polygonPoints = [];
    for (let j = 0; j < numVertices; j++) {
      const angle = (j / numVertices) * Math.PI * 2 + Math.random() * 0.2 - 0.1;
      polygonPoints.push({
        x: centerX + Math.cos(angle) * radius,
        y: centerY + Math.sin(angle) * radius
      });
    }

    // Determine terrain type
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
      
      // Connect to ~4 random neighbors (simulating real adjacency)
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

  getState() {
    return JSON.parse(JSON.stringify(this.gameState));
  }

  assignTerritories(p1Owner, p2Owner) {
    let territoryIndex = 0;
    
    for (const [provinceId, province] of Object.entries(this.gameState.provinces)) {
      if (territoryIndex % 2 === 0) {
        province.ownerId = p1Owner || null;
      } else {
        province.ownerId = p2Owner || null;
      }
      
      territoryIndex++;
    }
    
    return this.gameState.provinces;
  }

  startDay() {
    // Each owned province spawns troops
    for (const [provinceId, province] of Object.entries(this.gameState.provinces)) {
      if (province.ownerId && !province.ownerId.startsWith('ai_')) {
        const owner = this.gameState.players.find(p => p.ownerId === province.ownerId);
        if (owner) {
          province.troops = (province.troops || 0) + this.gameState.settings.spawnRate;
        }
      }
    }
    
    // AI actions
    this.runAIActions();
  }

  runAIActions() {
    const aiProvinces = Object.values(this.gameState.provinces).filter(p => 
      p.ownerId?.startsWith('ai_') && (p.troops || 0) > 2
    );
    
    for (const province of aiProvinces) {
      if (province.neighbors && province.neighbors.length > 0) {
        const neighbors = province.neighbors.map(id => 
          this.gameState.provinces[id]
        ).filter(Boolean);
        
        // AI may attack or not
        const randomNeighborId = province.neighbors[
          Math.floor(Math.random() * province.neighbors.length)
        ];
        
        const neighbor = this.gameState.provinces[randomNeighborId];
        
        if (neighbor && !neighbor.ownerId?.startsWith('ai_') && 
            Math.random() > 0.3) {
          resolveCombat(province, neighbor);
        }
      }
    }
  }

  resolveCombat(attacker, defender) {
    const attackerStrength = Math.floor(
      (attacker.troops || 1) * this.gameState.settings.combatModifier
    );
    const defenderStrength = Math.floor((defender.troops || 1) * 1.2); // Defense bonus
    
    const randomFactor = Math.random() * 0.5;
    
    if (attackerStrength + randomFactor > defenderStrength) {
      // Attacker wins some troops
      const wins = Math.max(1, attackerStrength - Math.floor(defenderStrength / 2));
      
      attacker.troops -= (attacker.troops - wins);
      defender.troops = Math.max(0, Math.floor(defender.troops - wins * 1.3));
      
      if (defender.troops === 0 && !defender.ownerId.startsWith('ai_')) {
        // Province transfers to attacker
        defender.ownerId = attacker.ownerId;
        defender.countryId = attacker.countryId;
      }
      
      return 'attacker_wins';
    } else {
      // Defender wins
      const loss = Math.min(attackerStrength, Math.floor(attacker.troops / 3));
      attacker.troops -= loss;
      
      return 'defender_wins';
    }
  }

  endTurn() {
    this.gameState.turn += 1;
    this.gameState.day += 1;
    this.gameState.gameState = 'combat';
    
    // Auto AI actions after turn advances
    this.startDay();
  }

  saveState() {
    console.log('Game state saved');
    return JSON.stringify(this.gameState);
  }
}

module.exports = GameStateManager;
