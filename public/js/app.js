// QwenRisk9 Frontend Application - Enhanced with playability
class GameApp {
  constructor() {
    this.engine = new GameEngine();
    
    // Generate world map data
    const provinceCount = 500;
    this.mapData = {};
    let idCounter = 0;
    
    for (let i = 0; i < provinceCount; i++) {
      const countryName = ['usa', 'china', 'russia', 'brazil', 'india', 
        'japan', 'australia', 'canada', 'uk', 'france', 'germany', 'italy',
        'spain', 'argentina', 'egypt', 'mexico'][i % 16];
      
      this.mapData[`p_${idCounter++}`] = {
        provinceId: `p_${idCounter - 1}`,
        ownerId: null, // Unclaimed initially
        terrain: i % 4 === 0 ? 'mountain' : i % 4 === 1 ? 'plains' : 
                   i % 4 === 2 ? 'jungle' : 'desert',
        troops: 0,
        x: Math.random() * this.canvas.width - this.canvas.width/4,
        y: Math.random() * this.canvas.height - this.canvas.height/4,
        radius: 15 + Math.random() * 20
      };
    }
    
    // Initialize players and map
    const p1Country = document.getElementById('player-country-1').value;
    const p2Country = document.getElementById('player-country-2').value;
    const p1Name = document.getElementById('player-name-1').value;
    const p2Name = document.getElementById('player-name-2').value;
    
    this.engine.state.players = [
      {
        id: 'player1',
        name: p1Name,
        ownerId: `p1_${p1Country}`,
        color: '#e74c3c'
      },
      {
        id: 'player2', 
        name: p2Name,
        ownerId: `p2_${p2Country}`,
        color: '#2ecc71'
      }
    ];
    
    // Assign initial territories - give each player some provinces around their capital
    const allProvinceIds = Object.keys(this.mapData);
    let territoryCount = 0;
    for (const provinceId of allProvinceIds) {
      const province = this.mapData[provinceId];
      
      // Give first few provinces to P1, next few to P2, rest neutral/AI
      if (territoryCount < 4) {
        province.ownerId = 'p1_usa';
        province.countryId = 'usa';
      } else if (territoryCount < 8) {
        province.ownerId = 'p2_canada';
        province.countryId = 'canada';
      } else if (territoryCount < allProvinceIds.length / 2) {
        // Fill remaining with AI or neutral
        province.ownerId = `ai_${Math.floor((territoryCount - 8) / 4)}`;
      }
      
      territoryCount++;
    }
    
    // Load any saved game
    try {
      const savedGame = JSON.parse(localStorage.getItem('qwenrisk_save') || '{}');
      if (savedGame.map && savedGame.players) {
        this.engine.state.map = savedGame.map;
        this.engine.state.players = savedGame.players;
        this.engine.state.turn = savedGame.turn;
        this.engine.state.day = savedGame.day;
        this.log('Loaded saved game!');
      } else if (savedGame.saveState) {
        this.engine.loadGame(savedGame.saveState);
      }
    } catch (e) { console.warn('No valid save found'); }
    
    // UI elements
    this.canvas = document.getElementById('game-map');
    this.ctx = this.canvas.getContext('2d');
    this.selectedProvinceId = null;
    
    // Bind events
    this.bindEvents();
    
    // Initialize UI
    this.setupMap();
    this.updateUI();
    this.log(`Welcome to ${p1Name} vs ${p2Name}!`);
  }

  bindEvents() {
    document.getElementById('start-game-btn').addEventListener('click', () => {
      const startBtn = document.getElementById('start-game-btn');
      if (!startBtn.disabled) return;
      
      this.log('Game started!', 'event');
      document.getElementById('player-setup').style.display = 'none';
      document.getElementById('active-players').style.display = 'block';
      startBtn.style.display = 'none';
    });

    // Province click handler - delegated
    const canvas = document.getElementById('game-map');
    canvas.addEventListener('click', (e) => this.handleCanvasClick(e));

    document.getElementById('end-turn-btn').addEventListener('click', () => {
      this.endTurn();
      this.updateUI();
    });
  }

  handleCanvasClick(e) {
    const rect = this.canvas.getBoundingClientRect();
    const scaleX = this.canvas.width / rect.width;
    const scaleY = this.canvas.height / rect.height;
    
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;
    
    // Check if clicked on a province circle
    for (const [provinceId, province] of Object.entries(this.mapData)) {
      const dx = x - province.x;
      const dy = y - province.y;
      
      if (Math.sqrt(dx*dx + dy*dy) < province.radius) {
        this.selectProvince(provinceId);
        return;
      }
    }
  }

  selectProvince(provinceId) {
    this.selectedProvinceId = provinceId;
    this.renderMap();
    this.updateProvinceActions(provinceId);
    
    // Check if player owns this province
    const state = this.engine.getGameState();
    const province = this.mapData[provinceId];
    
    if (state) {
      const playerId = state.players.find(p => p.ownerId.startsWith('p1_')).ownerId;
      
      if (province.ownerId === playerId) {
        document.getElementById('recruit-btn').disabled = false;
        document.getElementById('attack-btn').disabled = false;
        
        // Show available neighbors
        const neighborIds = Object.keys(this.mapData).filter(pid => 
          this.isAdjacent(provinceId, pid)
        );
        
        const neighborList = document.createElement('div');
        neighborList.id = 'neighbor-list';
        neighborList.innerHTML = '<strong>Neighbors:</strong><br>' + 
          neighborIds.map(nid => `<span class="province-marker">${this.getColorForProvince(nid)}</span> ${nid}</span>`).join('<br>');
        
        const actionsPanel = document.getElementById('actions-panel');
        if (!actionsPanel.querySelector('#neighbor-list')) {
          // Add to province actions section
        }
      } else {
        // Clicked on enemy or neutral territory - show attack option
        this.log(`You clicked ${provinceId} (owned by ${province.ownerId || 'neutral'})`, 'action');
      }
    }
  }

  isAdjacent(prov1Id, prov2Id) {
    // For Phase 1: consider all provinces adjacent (simplified)
    return true;
  }

  getColorForProvince(provinceId) {
    if (provinceId && this.mapData[provinceId]) {
      const ownerId = this.mapData[provinceId].ownerId;
      if (ownerId.startsWith('p1_')) return '#e74c3c';
      if (ownerId.startsWith('p2_')) return '#2ecc71';
      if (ownerId?.startsWith('ai_')) return '#3498db';
    }
    return '#7f8c8d';
  }

  setupMap() {
    this.renderMap();
  }

  renderMap() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    
    // Draw terrain background
    ctx.fillStyle = '#1a1a2e';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    
    // Draw province circles
    for (const [provinceId, province] of Object.entries(this.mapData)) {
      if (!province) continue;
      
      const state = this.engine.getGameState();
      let fillColor = '#7f8c8d'; // Neutral
      
      if (state && state.players) {
        const p1Owner = state.players.find(p => p.ownerId.startsWith('p1_'))?.ownerId || '';
        const p2Owner = state.players.find(p => p.ownerId.startsWith('p2_'))?.ownerId || '';
        
        if (province.ownerId === p1Owner) fillColor = '#e74c3c'; // P1 color
        else if (province.ownerId === p2Owner) fillColor = '#2ecc71'; // P2 color
        else if (province.ownerId?.startsWith('ai_')) fillColor = '#3498db'; // AI color
      }
      
      // Draw province as circle
      ctx.beginPath();
      ctx.arc(province.x || (Math.random() * this.canvas.width), 
               province.y || (Math.random() * this.canvas.height),
               province.radius || 20, 0, Math.PI * 2);
      ctx.fillStyle = fillColor;
      ctx.fill();
      
      // Province border
      ctx.strokeStyle = '#333';
      ctx.lineWidth = 1;
      ctx.stroke();
      
      // Draw troops count if any
      const ownerColor = this.getColorForProvince(provinceId) || '#7f8c8d';
      ctx.fillStyle = 'white';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      
      let troopText = province.troops || 0;
      
      if (province.ownerId) {
        const p = this.engine.state.players.find(player => player.ownerId === province.ownerId);
        if (p) {
          troopText += ` (${Math.floor(province.troops * 0.3)} units)`; // Show estimated unit count
        }
      }
      
      ctx.fillText(troopText, province.x || this.canvas.width/2, 
                   province.y || this.canvas.height/2);
    }
    
    return this.mapData;
  }

  updateProvinceActions(provinceId) {
    const actionsPanel = document.getElementById('province-actions');
    const troopsDisplay = document.getElementById('troops-display');
    const recruitBtn = document.getElementById('recruit-btn');
    const attackBtn = document.getElementById('attack-btn');
    
    if (this.selectedProvinceId === provinceId) {
      const province = this.mapData[provinceId];
      
      // Update troop display
      troopsDisplay.textContent = `Troops: ${province.troops || 0}`;
      
      // Enable/disable buttons based on game state
      const gameState = this.engine.state.gameState;
      
      recruitBtn.disabled = gameState !== 'recruiting';
      attackBtn.disabled = gameState === 'idle' || gameState === 'end';
    } else {
      actionsPanel.style.display = 'none';
    }
  }

  updateUI() {
    const state = this.engine.getGameState();
    
    if (!state) return;
    
    document.getElementById('turn-display').textContent = `Turn: ${state.turn}`;
    document.getElementById('day-display').textContent = `Day: ${state.day}`;
    
    // Update status display based on game phase
    const phases = { 'idle': 'Setting up...', 'recruiting': 'Recruitment', 'combat': 'Combat' };
    document.getElementById('current-phase').textContent = `Phase: ${phases[state.gameState] || state.gameState}`;
    
    // Calculate stats
    const totalProvinces = Object.keys(this.mapData).length;
    const livingHumans = state.players.filter(p => 
      p.ownerId && !p.ownerId.startsWith('ai_') && p.troops > 0
    ).length;
    const aiCount = Object.values(this.mapData).filter(p => 
      p.ownerId?.startsWith('ai_') && p.troops > 0
    ).length;
    
    document.getElementById('stats-content').innerHTML = `
      <p>Total Provinces: ${totalProvinces}</p>
      <p>Living Human Players: ${livingHumans}</p>
      <p>Active AI Opponents: ${aiCount}</p>
      <p>Status: ${state.gameState === 'idle' ? 'Initialize game...' : 'Game in progress'}</p>
    `;
    
    this.engine.saveGame();
  }

  startDay() {
    this.log(`Starting Day ${++this.engine.state.day}...`, 'turn');
    this.renderMap();
    this.updateUI();
    this.engine.startDay();
  }

  endTurn() {
    this.log('Ending turn, moving to next day...', 'action');
    setTimeout(() => this.startDay(), 300);
  }

  log(message, type = '') {
    const log = document.getElementById('log-content');
    const entry = document.createElement('div');
    entry.className = `log-entry ${type}`;
    entry.textContent = `[Turn ${this.engine.state.turn}] ${message}`;
    log.appendChild(entry);
    log.scrollTop = log.scrollHeight;
  }
}

// Initialize when DOM ready
document.addEventListener('DOMContentLoaded', () => new GameApp());
