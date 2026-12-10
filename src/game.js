// Core Game State and Engine
class GameEngine {
  constructor() {
    this.state = {
      turn: 0,
      day: 1,
      players: [],
      map: {}, // provinceId -> province data
      selectedProvince: null,
      gameState: 'idle', // idle, recruiting, moving, combat, end
    };
    
    this.provinceSpawns = new Map(); // provinceId -> spawn count per day
  }

  // Initialize game with players and map
  initialize(mapData, players) {
    this.state.map = mapData;
    this.state.players = players;
    
    // Set initial spawns for each player's territory
    const playerTerritories = new Map();
    players.forEach(player => {
      player.territories = [];
    });
    
    // Will be populated when territories are assigned
  }

  // Start a new day (recruitment phase)
  startDay() {
    this.state.day++;
    this.state.gameState = 'recruiting';
    
    // Each territory spawns troops
    for (const [provinceId, province] of Object.entries(this.state.map)) {
      if (this.isPlayerTerritory(province)) {
        const spawnCount = this.provinceSpawns.get(provinceId) || 1;
        province.troops += spawnCount;
      }
    }
  }

  // Move to next combat phase
  startCombat() {
    this.state.gameState = 'combat';
    
    // Calculate turn order (alternating between player territories)
    this.turnOrder = [];
    for (const provinceId in this.state.map) {
      const p = this.state.map[provinceId];
      if (this.isPlayerTerritory(p)) {
        this.turnOrder.push(provinceId);
      }
    }
  }

  // Resolve combat between attacker and defender
  resolveCombat(attackerProvinceId, defenderProvinceId) {
    const attacker = this.state.map[attackerProvinceId];
    const defender = this.state.map[defenderProvinceId];
    
    const attackersCount = Math.floor(attacker.troops * 0.6); // Attackers have penalty
    const defendersCount = Math.floor(defender.troops * 1.0); // Defenders get bonus
    
    const wins = Math.max(0, attackersCount - defendersCount + Math.random() * 2);
    
    if (wins > 0) {
      attacker.troops -= (attacker.troops - wins);
      defender.troops -= wins;
      
      // Province transfers ownership if defender is wiped out
      if (defender.troops <= 0) {
        const ownerKey = this.getTerritoryOwner(defender);
        this.state.map[defender.provinceId].owner = attacker.ownerId;
      }
    } else {
      attacker.troops -= attackersCount;
      defender.troops -= Math.max(1, defendersCount - wins + 2); // Defenders survive better
    }
    
    return { winner: wins > 0 ? 'attacker' : 'defender', losses: Math.min(wins, Math.floor(attacker.troops / 10)) };
  }

  // Check if province belongs to a player (not AI)
  isPlayerTerritory(province) {
    return province && province.ownerId && !province.ownerId.startsWith('ai_');
  }

  // Get owner of a province
  getTerritoryOwner(province) {
    return province.ownerId || null;
  }

  // End game check
  isGameOver() {
    const livingPlayers = this.state.players.filter(p => p.troops > 0);
    const livingAI = Object.values(this.state.map).filter(p => 
      p.ownerId?.startsWith('ai_') && p.troops > 0
    );
    
    // Victory if only human players remain (and AI defeated) or one player wins
    return livingPlayers.length === 1 || (livingPlayers.length + livingAI.length) < 2;
  }

  getGameState() {
    return JSON.parse(JSON.stringify(this.state));
  }

  saveGame() {
    // Save to localStorage or file system
    try {
      localStorage.setItem('qwenrisk_save', JSON.stringify(this.getGameState()));
    } catch (e) {
      console.error('Failed to save game:', e);
    }
  }

  loadGame(savedState) {
    this.state = savedState;
  }
}

// Export for Node.js usage
module.exports = GameEngine;
