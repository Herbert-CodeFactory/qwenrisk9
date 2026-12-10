// QwenRisk9 Frontend Application
class GameApp {
  constructor() {
    this.engine = new GameEngine();
    this.mapData = WORLD.generate(500); // Generate ~500 provinces
    this.mapData = WORLD.addNeighbors(this.mapData); // Add connections
    
    // UI elements
    this.canvas = document.getElementById('game-map');
    this.ctx = this.canvas.getContext('2d');
    
    // Game state from backend or localStorage
    let savedGame;
    try {
      savedGame = JSON.parse(localStorage.getItem('qwenrisk_save') || '{}');
    } catch (e) { console.warn('No saved game found'); }
    
    if (savedGame && savedGame.map) {
      this.engine.state.map = savedGame.map;
      this.engine.state.turn = savedGame.turn;
      this.engine.state.day = savedGame.day;
    } else {
      // Initialize new game
      const player1Name = document.getElementById('player-name-1').value;
      const player2Name = document.getElementById('player-name-2').value;
      
      // Create human players with their chosen countries
      const p1Country = document.getElementById('player-country-1').value;
      const p2Country = document.getElementById('player-country-2').value;
      
      this.engine.state.players = [
        {
          id: 'player1',
          name: player1Name,
          ownerId: `p1_${p1Country}`,
          color: '#e74c3c'
        },
        {
          id: 'player2',
          name: player2Name,
          ownerId: `p2_${p2Country}`,
          color: '#2ecc71'
        }
      ];
      
      // Generate AI players for territories not chosen by humans
      const allTerritories = Object.keys(this.engine.state.map);
      const humanTerritories = [
        ...this.getTerritoryIds(p1Country),
        ...this.getTerritoryIds(p2Country)
      ];
      
      let aiOwnerId = 0;
      for (const provinceId of allTerritories) {
        if (!humanTerritories.includes(provinceId)) {
          const aiOwner = `ai_${++aiOwnerId}`;
          const aiPlayerIdx = this.engine.state.players.findIndex(p => p.ownerId.startsWith('ai_'));
          if (aiPlayerIdx >= 0) {
            const existingAI = this.engine.state.players[aiPlayerIdx];
            this.engine.state.players.splice(aiPlayerIdx + 1, 0, {
              id: `ai_${aiOwnerId}`,
              name: `AI ${aiOwnerId}`,
              ownerId: aiOwner,
              color: '#3498db'
            });
          } else {
            this.engine.state.players.push({
              id: `ai_${aiOwnerId}`,
              name: `AI ${aiOwnerId}`,
              ownerId: aiOwner,
              color: '#3498db'
            });
          }
        }
      }
      
      // Assign initial territories to players (simple nearest neighbor assignment)
      this.assignInitialTerritories(p1Country, p2Country);
    }
    
    // Bind events
    this.bindEvents();
    
    // Initialize game UI
    this.renderMap();
    this.updateUI();
    
    // Start game loop
    this.startGamePhase();
  }

  getTerritoryIds(countryCode) {
    // Simplified mapping - in production use actual province ID prefixes
    const prefix = countryCode.replace('_', '');
    return Object.keys(this.engine.state.map).filter(id => 
      id.includes(prefix) || id.endsWith(countryCode)
    );
  }

  assignInitialTerritories(p1Country, p2Country) {
    // For now, give players one capital and its neighbors
    this.startDay();
  }

  bindEvents() {
    document.getElementById('start-game-btn').addEventListener('click', () => {
      const startBtn = document.getElementById('start-game-btn');
      if (!startBtn.disabled) return; // Prevent multiple clicks
      
      document.getElementById('player-setup').style.display = 'none';
      document.getElementById('active-players').style.display = 'block';
      
      startBtn.style.display = 'none';
      
      this.log('Game started! Good luck!', 'event');
    });

    document.getElementById('end-turn-btn').addEventListener('click', () => {
      this.endTurn();
    });
  }

  log(message, type = '') {
    const log = document.getElementById('log-content');
    const entry = document.createElement('div');
    entry.className = `log-entry ${type}`;
    entry.textContent = message;
    log.appendChild(entry);
    log.scrollTop = log.scrollHeight;
  }

  renderMap() {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    
    // Scale canvas to fit in available space
    const container = document.getElementById('map-container');
    const scaleX = container.clientWidth / this.canvas.width;
    const scaleY = container.clientHeight / this.canvas.height;
    const scale = Math.min(scaleX, scaleY, 1);
    
    const ctx = this.ctx;
    const w = this.canvas.width * scale;
    const h = this.canvas.height * scale;
    
    // Render each province as a circle for simplicity (Phase 1)
    // In Phase 2: render actual polygons with proper borders
    
    const sortedProvinceIds = Object.keys(this.engine.state.map);
    
    ctx.fillStyle = '#0f3460'; // Default/neutral color
    
    for (const id of sortedProvinceIds) {
      const province = this.engine.state.map[id];
      if (!province) continue;
      
      let fillColor = '#7f8c8d'; // Neutral
      
      if (province.ownerId.startsWith('p1_')) fillColor = '#e74c3c';
      else if (province.ownerId.startsWith('p2_')) fillColor = '#2ecc71';
      else if (province.ownerId?.startsWith('ai_')) fillColor = '#3498db';
      
      // Draw province as circle with label
      const x = (Math.random() * w) + 5; // Random position for now
      const y = (Math.random() * h) + 5;
      const radius = 20;
      
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fillStyle = fillColor;
      ctx.fill();
      ctx.strokeStyle = '#333';
      ctx.stroke();
      
      // Add troop count if has troops
      const owner = this.getTerritoryOwner(province);
      if (owner && province.troops > 0) {
        ctx.fillStyle = 'white';
        ctx.font = '10px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${province.troops}`, x, y);
      }
    }
    
    // Draw grid or terrain hints (simplified)
    this.drawTerrainHints();
  }

  drawTerrainHints() {
    const ctx = this.ctx;
    
    for (const id in this.engine.state.map) {
      const province = this.engine.state.map[id];
      if (!province.terrain) continue;
      
      const colorMap = {
        mountain: '#3498db',
        plains: '#2ecc71',
        jungle: '#f1c40f',
        desert: '#e67e22'
      };
      
      ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
      // Simplified terrain rendering would go here
    }
  }

  getTerritoryOwner(province) {
    return province.ownerId || null;
  }

  updateUI() {
    const state = this.engine.getGameState();
    
    document.getElementById('turn-display').textContent = `Turn: ${state.turn}`;
    document.getElementById('day-display').textContent = `Day: ${state.day}`;
    
    const phases = ['idle', 'recruiting', 'combat'];
    const phaseDisplay = phases.find(p => state.gameState === p);
    document.getElementById('current-phase').textContent = 
      phaseDisplay ? `Phase: ${phaseDisplay.charAt(0).toUpperCase() + phaseDisplay.slice(1)}` : '—';
    
    // Update status display
    const statusEl = document.getElementById('game-state-display');
    if (state.gameState === 'idle') {
      statusEl.textContent = 'Status: Setting up game...';
      statusEl.className = 'game-state-idle';
    } else if (state.gameState === 'recruiting') {
      statusEl.textContent = 'Status: Recruitment phase — gather troops!';
      statusEl.className = 'game-state-recruiting';
    } else if (state.gameState === 'combat') {
      statusEl.textContent = 'Status: Combat phase — make your attacks!';
      statusEl.className = 'game-state-combat';
    }
    
    // Update stats panel
    const totalProvinces = Object.keys(this.engine.state.map).length;
    const aiCount = Object.values(this.engine.state.map).filter(p => 
      p.ownerId?.startsWith('ai_') && p.troops > 0
    ).length;
    
    document.getElementById('stats-content').innerHTML = `
      <p>Total Provinces: ${totalProvinces}</p>
      <p>AI Opponents: ${aiCount}</p>
      <p>Map Size: Simplified prototype</p>
    `;
    
    // Save to localStorage periodically
    this.engine.saveGame();
  }

  startGamePhase() {
    // Auto-advance to recruiting phase after setup
    setTimeout(() => {
      this.startDay();
    }, 100);
  }

  startDay() {
    this.log(`Day ${++this.engine.state.day} has begun.`, 'turn');
    this.renderMap();
    this.updateUI();
  }

  endTurn() {
    // Reset for next day
    this.startDay();
  }
}

// Initialize game when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  new GameApp();
});
