// QwenRisk9 - Abstract Illustrative World Map (SVG-based game board)
const SVG_NS = "http://www.w3.org/2000/svg"; // Module-level constant for createElementNS

class GameApp {
  constructor() {
    this.engine = null;
    this.isRunning = false;
    this.lastServerState = null;
    this.selectedProvinceId = null;
    this.localPlayerId = null;
    this.canvas = null;
    this.zoomLevel = 1;
  }

  async init() {
    console.log('[GameApp] Initializing...');

    const GameEngineClass = window.GameEngine || window.GameEngine_GameEngine;
    if (!GameEngineClass) {
      console.error('[GameApp] GameEngine class not found');
      return;
    }

    this.engine = new GameEngineClass();

    try {
      const response = await fetch('/api/game');
      if (response.ok) {
        const gameState = await response.json();
        this.handleGameState(gameState);
      } else {
        console.log('Could not load game state, creating initial');
        this.lastServerState = this.engine.createInitialGameState();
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
    
    // Find or create canvas element
    const canvasContainer = document.getElementById('map');
    if (canvasContainer && !this.canvas) {
      this.canvas = canvasContainer.querySelector('canvas') || null;
      
      // If no canvas exists, create it now before rendering
      if (!this.canvas) {
        console.log('[GameApp] Creating SVG canvas element...');
        
        // Create SVG canvas and append to container
        const mapSvg = document.createElementNS(SVG_NS, 'svg');
        mapSvg.id = 'map-canvas';
        mapSvg.style.cssText = `width: 100%; height: 500px; border-radius: 8px; background: #6b7f8e;`;
        
        canvasContainer.appendChild(mapSvg);
        this.canvas = mapSvg;
      }
    }

    this.renderMap();
    this.updateUI();
  }

  renderMap() {
    console.log('[GameApp] Rendering illustrative map...');

    if (!this.lastServerState) return;

    const canvasContainer = document.getElementById('map');
    if (!canvasContainer) {
      console.error('[GameApp] Map container not found');
      return;
    }

    this.canvas = this.canvas || null;

    if (!this.canvas) {
      console.error('[GameApp] No canvas element available after creation');
      return; // Cannot render without canvas
    }

    try {
      const svgCanvas = this.canvas;
      const width = Math.min(800, svgCanvas.clientWidth || 800);
      const height = 500;

      // Set SVG size
      svgCanvas.setAttribute('width', width);
      svgCanvas.setAttribute('height', height);
      svgCanvas.setAttribute('viewBox', `0 0 ${width} ${height}`);
      svgCanvas.style.background = '#3d4a54';

      // Draw oceans/background first
      const ocean = document.createElementNS(SVG_NS, 'rect');
      ocean.setAttribute('width', width);
      ocean.setAttribute('height', height);
      ocean.setAttribute('fill', 'rgba(51, 65, 85, 0.7)');
      svgCanvas.appendChild(ocean);

      // Get all provinces from server state
      const allProvinces = Object.values(this.lastServerState.provinces || {}).filter(p => p && typeof p.x !== 'undefined');

      if (allProvinces.length === 0) {
        console.warn('[GameApp] No provinces found in game state');
        return;
      }

      // Calculate bounding box of all provinces
      const bounds = allProvinces.reduce((acc, prov) => {
        const x = parseFloat(prov.x || 0);
        const y = parseFloat(prov.y || 0);
        if (x < acc[0]) acc[0] = x;
        if (x > acc[1]) acc[1] = x;
        if (y < acc[2]) acc[2] = y;
        if (y > acc[3]) acc[3] = y;
        return acc;
      }, [Infinity, -Infinity, Infinity, -Infinity]);

      const minLong = bounds[0]; 
      const maxLong = bounds[1];
      const minLat = bounds[2]; 
      const maxLat = bounds[3];

      // Calculate scale to fit all provinces on the map with padding
      const longitudeSpan = (maxLong - minLong) || 180;
      const latitudeSpan = (maxLat - minLat) || 360;
      
      this.scaleX = width / (longitudeSpan * 2.5); 
      this.scaleY = height / (latitudeSpan * 3.5); 

      const centerX = width / 2;
      const centerY = height / 2;

      // Draw province circles on top of map
      for (const prov of allProvinces) {
        if (!prov || typeof prov.x === 'undefined') continue;

        let fillColor = '#95a5a6';
        
        // Apply owner colors
        const players = this.lastServerState.players || [];
        if (players.length > 0) {
          const p1Owner = players[0]?.ownerId || '';
          const p2Owner = players[1]?.ownerId || '';
          
          if (prov.ownerId === p1Owner) fillColor = '#e74c3c'; // Red for player 1
          else if (prov.ownerId === p2Owner) fillColor = '#2ecc71'; // Green for player 2
          else if (prov.ownerId?.startsWith('ai_')) fillColor = '#3498db'; // Blue for AI
        }

        // Draw province circle using module-level SVG_NS constant
        const featureGroup = document.createElementNS(SVG_NS, 'g');
        
        // Draw province circle
        const circle = document.createElementNS(SVG_NS, 'circle');
        const radius = 12;
        const cx = centerX + (prov.x - minLong) * this.scaleX;
        const cy = centerY - (prov.y - minLat) * this.scaleY;

        circle.setAttribute('cx', cx);
        circle.setAttribute('cy', cy);
        circle.setAttribute('r', radius);
        circle.setAttribute('fill', fillColor);
        circle.setAttribute('stroke', '#34495e');
        circle.setAttribute('stroke-width', '1.5');
        
        // Add tooltip with province info
        const title = document.createElementNS(SVG_NS, 'title');
        title.textContent = `Province: ${prov.provinceId || 'Unknown'}\n${prov.ownerId ? 'Owner: ' + prov.ownerId : ''}\nTroops: ${prov.troops || 0}`;
        featureGroup.appendChild(title);

        // Add click handler on the group
        featureGroup.addEventListener('click', (e) => {
          e.stopPropagation(); // Prevent bubbling
          if (window.console) console.log('[GameApp] Province clicked:', prov.provinceId);
          this.selectProvince(prov.provinceId || prov.id || null);
        });

        // Make circle clickable area
        const clickArea = document.createElementNS(SVG_NS, 'circle');
        clickArea.setAttribute('cx', cx);
        clickArea.setAttribute('cy', cy);
        clickArea.setAttribute('r', radius * 1.5);
        clickArea.setAttribute('fill', 'transparent');

        featureGroup.appendChild(clickArea);
        featureGroup.appendChild(circle);
        
        // Add group to SVG canvas
        svgCanvas.insertBefore(featureGroup, svgCanvas.firstChild);
      }

      console.log(`[GameApp] Rendered ${allProvinces.length} provinces on illustrative map`);

    } catch (err) {
      console.error('[GameApp] Render error:', err.message);
      console.error(err.stack);
    }

    // Determine local player ID
    const players = this.lastServerState?.players || [];
    if (players.length > 0) {
      this.localPlayerId = players[0]?.ownerId;
    }

    console.log('[GameApp] Map rendering completed');
    this.updateUI();
  }

  selectProvince(provinceId) {
    if (!provinceId) return;
    this.selectedProvinceId = provinceId;
    console.log('[GameApp] Province selected:', provinceId);
    this.updateUI();
  }

  updateUI() {
    if (!this.lastServerState) return;

    const turnDisplay = document.getElementById('turn-display');
    if (turnDisplay) turnDisplay.textContent = `Turn: ${this.lastServerState.turn || '—'}`;

    const dayDisplay = document.getElementById('day-display');
    if (dayDisplay) dayDisplay.textContent = `Day: ${this.lastServerState.day || '—'}`;

    const gameStateDisplay = document.getElementById('game-state-display');
    if (gameStateDisplay) {
      const statusText = this.lastServerState.gameState === 'idle' ? 'Recruitment Phase' : 
                        this.lastServerState.gameState === 'combat' ? 'Combat Phase' : 'Unknown';
      gameStateDisplay.textContent = `Status: ${statusText}`;
    }

    const provinceActions = document.getElementById('province-actions');
    if (this.selectedProvinceId && this.lastServerState.provinces[this.selectedProvinceId]) {
      const prov = this.lastServerState.provinces[this.selectedProvinceId];
      const provinceNameDisplay = document.getElementById('province-name');
      if (provinceNameDisplay) provinceNameDisplay.textContent = `Select a Province: ${prov.provinceId || 'Unknown'}`;

      const troopsDisplay = document.getElementById('troops-display');
      if (troopsDisplay) troopsDisplay.textContent = `Troops: ${prov.troops || 0}`;

      this.toggleActionButtons();
    } else {
      provinceActions.style.display = 'none';
    }

    const statsContent = document.getElementById('stats-content');
    if (statsContent) {
      statsContent.innerHTML = `
        <p>Total Provinces: ${Object.keys(this.lastServerState.provinces || {}).length}</p>
        <p>AI Opponents: ${(this.lastServerState.aiOpponents || []).length}</p>
        <p>Map Type: Abstract Illustration</p>
      `;
    }
  }

  toggleActionButtons() {
    const actionsPanel = document.getElementById('province-actions');
    if (!actionsPanel) return;

    const players = this.lastServerState.players || [];
    const localPlayerId = this.localPlayerId || (players[0]?.ownerId);
    
    const actionButtons = actionsPanel.querySelectorAll('button');
    actionButtons.forEach(btn => {
      if (!this.selectedProvinceId) {
        btn.disabled = true;
      } else if (localPlayerId && !btn.id.includes('end-turn-btn')) {
        const prov = this.lastServerState.provinces[this.selectedProvinceId];
        if (prov && prov.ownerId === localPlayerId) {
          btn.disabled = false;
        } else {
          btn.disabled = true;
        }
      }
    });
  }

  deployUnit(unitType) {
    console.log('[GameApp] Deploying unit:', unitType);
  }
}

window.GameApp = GameApp;
