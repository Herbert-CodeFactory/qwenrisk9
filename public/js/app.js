// QwenRisk9 Frontend Application - Multiplayer WebSocket Integration
class GameApp {
  constructor() {
    this.engine = null;
    this.socket = null;
    this.isRunning = false;
    this.lastServerState = null;
    
    // UI state
    this.selectedProvinceId = null;
    this.localPlayerId = null;
  }

  async init() {
    console.log('Initializing QwenRisk9 game...');
    
    this.engine = new GameEngine();
    const serverUrl = 'ws://' + window.location.hostname + ':4002/qwenrisk';
    
    // Connect to WebSocket server
    try {
      this.socket = new WebSocket(serverUrl);
      
      this.socket.onopen = () => {
        console.log('[WebSocket] Connected to game server');
        this.sendToServer({ type: 'getGameState' });
      };
      
      this.socket.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data);
          
          switch(message.type) {
            case 'gameState':
              this.handleGameState(message.gameState);
              break;
              
            case 'joined':
              this.localPlayerId = message.playerId;
              console.log('[Multiplayer] You joined as:', message.playerName);
              document.getElementById('game-status-display').textContent = 
                `You are playing as ${message.playerName}`;
              break;
          }
        } catch (e) {
          console.error('[WebSocket] Message parse error:', e.message);
        }
      };
      
      this.socket.onclose = () => {
        console.log('[WebSocket] Connection closed');
        this.isRunning = false;
        document.getElementById('game-state-display').textContent = 
          'Status: Connection lost - will reconnect automatically';
      };
    } catch (e) {
      console.warn('[WebSocket] Failed to connect, running in local mode:', e.message);
      this.runLocalMode();
    }
    
    // Bind UI events
    this.bindEvents();
  }

  handleGameState(gameState) {
    console.log('[Game] State received from server');
    
    if (!gameState || !gameState.provinces) return;
    
    this.lastServerState = gameState;
    this.engine.state = gameState;
    
    // Check if this is a fresh game or continuing state
    if (this.lastServerState.turn === 0 && this.lastServerState.players.length >= 2) {
      console.log('[Game] Game loaded');
      
      // Start game with player selections
      const p1Country = document.getElementById('player-country-1').value;
      const p2Country = document.getElementById('player-country-2').value;
      
      this.sendToServer({ type: 'startGame', country1: p1Country, country2: p2Country });
    } else {
      // Load existing state
      this.renderMap();
      this.updateUI();
    }
  }

  sendToServer(message) {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(message));
    }
  }

  bindEvents() {
    const canvas = document.getElementById('game-map');
    
    canvas.addEventListener('click', (e) => this.handleCanvasClick(e));
    
    // End turn button
    const endTurnBtn = document.getElementById('end-turn-btn');
    if (endTurnBtn) {
      endTurnBtn.addEventListener('click', () => this.endTurn());
    }

    // Start game button
    const startBtn = document.getElementById('start-game-btn');
    if (startBtn) {
      startBtn.addEventListener('click', () => {
        startBtn.disabled = true;
      });
    }
  }

  handleCanvasClick(e) {
    if (!this.lastServerState || !this.isRunning) return;
    
    const rect = this.canvas.getBoundingClientRect();
    const scaleX = this.canvas.width / rect.width;
    const scaleY = this.canvas.height / rect.height;
    
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;
    
    // Check which province was clicked
    for (const [provinceId, province] of Object.entries(this.lastServerState.provinces)) {
      const dx = x - province.x;
      const dy = y - province.y;
      
      if (Math.sqrt(dx*dx + dy*dy) < province.radius) {
        this.selectProvince(provinceId);
        return;
      }
    }
  }

  selectProvince(provinceId) {
    if (!this.lastServerState || !provinceId) return;
    
    const province = this.lastServerState.provinces[provinceId];
    
    // Show troop count and controls if it's own territory
    this.updateProvinceActions(provinceId);
    this.renderMap();
  }

  updateProvinceActions(provinceId) {
    const actionsPanel = document.getElementById('province-actions');
    if (!actionsPanel) return;
    
    actionsPanel.style.display = 'block';
    
    const province = this.lastServerState.provinces[provinceId];
    
    // Show troop count
    const troopsDisplay = document.getElementById('troops-display');
    if (troopsDisplay) {
      troopsDisplay.textContent = `Troops: ${province.troops || 0}`;
    }
    
    // Enable/disable buttons based on game state
    const recruitBtn = document.getElementById('recruit-btn');
    const attackBtn = document.getElementById('attack-btn');
    
    if (recruitBtn) {
      recruitBtn.disabled = this.lastServerState.gameState !== 'combat';
    }
    
    if (attackBtn) {
      // Only enable attack for owned territories or AI-controlled ones (not neutral)
      const myOwnerId = this.localPlayerId || '';
      
      if (province.ownerId === myOwnerId || province.ownerId?.startsWith('ai_')) {
        attackBtn.disabled = false;
      } else {
        attackBtn.disabled = true;
      }
    }
  }

  renderMap() {
    if (!this.canvas || !this.lastServerState) return;
    
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    
    // Draw background
    ctx.fillStyle = '#1a1a2e';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    
    // Draw province circles
    for (const [provinceId, province] of Object.entries(this.lastServerState.provinces)) {
      if (!province) continue;
      
      let fillColor = '#7f8c8d'; // Neutral
      
      if (this.lastServerState.players && this.lastServerState.players.length > 0) {
        const p1Owner = this.lastServerState.players[0]?.ownerId || '';
        const p2Owner = this.lastServerState.players[1]?.ownerId || '';
        
        if (province.ownerId === p1Owner) fillColor = '#e74c3c'; // Player 1 color
        else if (province.ownerId === p2Owner) fillColor = '#2ecc71'; // Player 2 color
        else if (province.ownerId?.startsWith('ai_')) fillColor = '#3498db'; // AI color
      }
      
      ctx.beginPath();
      ctx.arc(province.x || this.canvas.width / 2, 
               province.y || this.canvas.height / 2,
               province.radius || 20, 0, Math.PI * 2);
      ctx.fillStyle = fillColor;
      ctx.fill();
      
      ctx.strokeStyle = '#333';
      ctx.lineWidth = 1;
      ctx.stroke();
      
      // Draw troop count
      const ownerColor = this.getColorForProvince(provinceId) || '#7f8c8d';
      ctx.fillStyle = 'white';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      
      let troopText = province.troops || 0;
      
      if (province.ownerId) {
        const p = this.lastServerState.players.find(player => player.ownerId === province.ownerId);
        if (p) {
          troopText += ` (${Math.floor(province.troops * 0.3)} units)`;
        }
      }
      
      ctx.fillText(troopText, province.x || this.canvas.width/2, 
                   province.y || this.canvas.height/2);
    }
    
    return this.lastServerState.provinces;
  }

  getColorForProvince(provinceId) {
    if (!provinceId || !this.lastServerState) return '#7f8c8d';
    
    const province = this.lastServerState.provinces[provinceId];
    if (!province) return '#7f8c8d';
    
    const ownerId = province.ownerId;
    if (ownerId.startsWith('p1_')) return '#e74c3c';
    if (ownerId.startsWith('p2_')) return '#2ecc71';
    if (ownerId?.startsWith('ai_')) return '#3498db';
    
    return '#7f8c8d';
  }

  updateUI() {
    if (!this.lastServerState) return;
    
    const state = this.lastServerState;
    
    document.getElementById('turn-display').textContent = `Turn: ${state.turn}`;
    document.getElementById('day-display').textContent = `Day: ${state.day}`;
    
    // Update stats panel
    const totalProvinces = Object.keys(state.provinces).length;
    const livingHumans = state.players.filter(p => 
      p.ownerId && !p.ownerId.startsWith('ai_') && (p.troops || 0) > 0
    ).length;
    
    let aiCount = 0;
    if (state.provinces) {
      aiCount = Object.values(state.provinces).filter(p => 
        p.ownerId?.startsWith('ai_') && (p.troops || 0) > 0
      ).length;
    }
    
    const statsContent = document.getElementById('stats-content');
    if (statsContent) {
      statsContent.innerHTML = `
        <p>Total Provinces: ${totalProvinces}</p>
        <p>Living Human Players: ${livingHumans}</p>
        <p>Active AI Opponents: ${aiCount}</p>
        <p>Status: ${state.gameState || 'Initializing'}</p>
      `;
    }
    
    // Save to localStorage for persistence
    this.engine.saveGame();
  }

  endTurn() {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.sendToServer({ type: 'endTurn' });
    } else {
      // Local mode - auto advance next turn
      setTimeout(() => {
        this.updateUI();
      }, 500);
    }
    
    console.log('[Game] Advancing to next turn...');
  }

  runLocalMode() {
    console.log('[Game] Running in local mode (WebSocket unavailable)');
    
    try {
      const savedGame = JSON.parse(localStorage.getItem('qwenrisk_save') || '{}');
      
      if (savedGame && savedGame.provinces) {
        this.lastServerState = savedGame;
        this.renderMap();
        this.updateUI();
      } else {
        // Generate new game state locally
        this.lastServerState = this.engine.createInitialGameState();
        this.state = this.lastServerState;
        
        const p1Country = document.getElementById('player-country-1').value;
        const p2Country = document.getElementById('player-country-2').value;
        
        this.engine.startGame(p1Country, p2Country);
      }
    } catch (e) {
      console.error('[Local Mode] Error loading state:', e.message);
      // Generate fresh game state
      this.lastServerState = this.engine.createInitialGameState();
    }
    
    this.isRunning = true;
  }
}

// Initialize when DOM ready
document.addEventListener('DOMContentLoaded', () => {
  new GameApp().init();
});
