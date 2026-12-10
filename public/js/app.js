// QwenRisk9 Frontend Application - HTTP API Multiplayer (Phase 1)
window.GameEngine = window.GameEngine || {};

class GameApp {
  constructor() {
    this.engine = null;
    this.isRunning = false;
    this.lastServerState = null;
    this.selectedProvinceId = null;
    this.localPlayerId = null;
  }

  async init() {
    console.log('Initializing QwenRisk9 game (HTTP API mode)...');
    
    this.engine = new GameEngine();
    
    // Fetch initial game state from server
    try {
      const response = await fetch('/api/game');
      if (response.ok) {
        const gameState = await response.json();
        this.handleGameState(gameState);
        console.log('[Game] Loaded existing game state');
      } else {
        // Generate fresh game state with default players
        this.lastServerState = this.engine.createInitialGameState();
        
        const p1Country = document.getElementById('player-country-1')?.value || 'usa';
        const p2Country = document.getElementById('player-country-2')?.value || 'china';
        
        this.engine.startGame(p1Country, p2Country);
      }
    } catch (e) {
      console.error('[Game] Error loading state:', e.message);
      this.lastServerState = this.engine.createInitialGameState();
    }
    
    this.isRunning = true;
  }

  handleGameState(gameState) {
    if (!gameState || !gameState.provinces) return;
    
    this.lastServerState = gameState;
    
    // Render map and update UI
    this.renderMap();
    this.updateUI();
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
        
        if (province.ownerId === p1Owner) fillColor = '#e74c3c'; // Player 1 (red)
        else if (province.ownerId === p2Owner) fillColor = '#2ecc71'; // Player 2 (green)
      }
      
      ctx.beginPath();
      ctx.arc(province.x || this.canvas.width / 2, 
               province.y || this.canvas.height / 2,
               province.radius || 20, 0, Math.PI * 2);
      ctx.fillStyle = fillColor;
      ctx.fill();
      
      // Draw troop count
      const troops = province.troops || 0;
      ctx.fillStyle = 'white';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(troops, province.x || this.canvas.width/2, 
                   province.y || this.canvas.height/2);
    }
  }

  updateUI() {
    const gameStateDisplay = document.getElementById('game-status-display');
    if (gameStateDisplay && this.lastServerState) {
      gameStateDisplay.textContent = `Turn: ${this.lastServerState.turn} | Day: ${this.lastServerState.day}`;
    }
  }

  async endTurn() {
    try {
      const response = await fetch('/api/actions/end-turn', { method: 'POST' });
      const result = await response.json();
      
      if (result.newTurn) {
        console.log('[Game] Turn advanced:', result.newTurn);
        this.renderMap();
        
        // Fetch updated state
        const stateResp = await fetch('/api/game');
        if (stateResp.ok) {
          this.handleGameState(await stateResp.json());
        }
      }
    } catch (e) {
      console.error('[Game] Error ending turn:', e.message);
    }
  }

  async attackProvince(fromProv, toProv) {
    if (!this.lastServerState || this.lastServerState.gameState !== 'combat') return;
    
    try {
      const response = await fetch('/api/actions/attack', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({action: 'attack', attackerProvinceId: fromProv, defenderProvinceId: toProv})
      });
      
      const result = await response.json();
      
      if (result.success) {
        console.log('[Combat] Attack succeeded');
        this.renderMap();
      } else {
        console.log('[Combat] Attack failed:', result.error);
      }
    } catch (e) {
      console.error('[Combat] Error:', e.message);
    }
  }

  bindEvents() {
    const canvas = document.getElementById('game-map');
    
    if (canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      
      canvas.addEventListener('click', (e) => this.handleCanvasClick(e));
    }
    
    // End turn button
    const endTurnBtn = document.getElementById('end-turn-btn');
    if (endTurnBtn) {
      endTurnBtn.addEventListener('click', () => this.endTurn());
    }
  }

  handleCanvasClick(e) {
    console.log('[Canvas] Click at:', e.clientX, e.clientY);
  }
}

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  const app = new GameApp();
  window.app = app;
  
  if (document.getElementById('game-map')) {
    app.init();
  }
});
