// Core Game State and Engine
class GameEngine {
  constructor() {
    this.state = {
      turn: 0,
      day: 1,
      players: [],
      map: {}, // provinceId -> province data
      selectedProvince: null,
      gameState: 'idle', // idle, recruiting, combat, end
    };
    
    this.provinceSpawns = new Map(); // provinceId -> spawn count per day
  }

  // Initialize game with players and map
  initialize(mapData, players) {
    this.state.map = mapData;
    this.state.players = players;
    
    // Will be populated when territories are assigned
  }

  // Start a new day (recruitment phase)
  startDay() {
    this.state.day++;
    this.state.gameState = 'recruiting';
    
    // Each territory spawns troops
    for (const provinceId in this.state.map) {
      const province = this.state.map[provinceId];
      if (this.isPlayerTerritory(province)) {
        const spawnCount = this.provinceSpawns.get(provinceId) || 1;
        province.troops = (province.troops || 0) + spawnCount;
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
    
    if (!attacker || !defender) return { winner: 'defender', losses: 0 };
    
    // Attackers have disadvantage, defenders have advantage
    const attackerStrength = Math.floor(attacker.troops * 0.7); 
    const defenderStrength = Math.floor(defender.troops * 1.3); // Defense bonus
    
    // Random factor for variability (0-1)
    const randomFactor = Math.random();
    
    if (attackerStrength + randomFactor > defenderStrength) {
      const wins = Math.max(1, attackerStrength - Math.floor(defenderStrength / 2));
      attacker.troops -= (attacker.troops - wins);
      defender.troops -= Math.min(Math.ceil(wins * 1.3), Math.floor(defender.troops / 1.1) + 1);
      
      if (defender.troops <= 0) {
        this.state.map[defender.provinceId].owner = attacker.ownerId;
      }
      return { winner: 'attacker', losses: Math.min(Math.ceil(wins / 3), Math.floor(attacker.troops / 8)) };
    } else {
      attacker.troops -= attackerStrength;
      defender.troops = Math.max(1, Math.floor(defender.troops - (defenderStrength - 1)));
      
      return { winner: 'defender', losses: 0 };
    }
  }

  // Check if province belongs to a player (not AI)
  isPlayerTerritory(province) {
    const ownerId = this.getTerritoryOwner(province);
    return province && ownerId && !ownerId.startsWith('ai_');
  }

  // Get owner of a province
  getTerritoryOwner(province) {
    return province.ownerId || null;
  }

  // End game check - true if game is over (all human players eliminated OR all AI eliminated)
  isGameOver() {
    const livingHumans = this.state.players.filter(p => 
      p.ownerId && !p.ownerId.startsWith('ai_') && p.troops > 0
    );
    
    // Game over if: only 1 human player remains (victory condition)
    return livingHumans.length === 1;
  }

  getGameState() {
    return JSON.parse(JSON.stringify(this.state));
  }

  saveGame() {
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
