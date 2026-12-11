// QwenRisk9 - Stylized Strategy Game Map (Custom Game Board, Not OSM)
const SVG_NS = "http://www.w3.org/2000/svg"; // Module-level constant

// Simplified stylized world map shapes for strategy game board aesthetic
const WORLD_MAP_DATA = {
  oceans: 'rgba(51,65,85,0.75)',
  continents: ['#7c8a9e', '#828f9d', '#808e9b'], // Muted earth tones
  player1: '#e74c3c',     // Red for Player 1 (attacker)
  player2: '#2ecc71',     // Green for Player 2 (defender)  
  ai: '#3498db',          // Blue for AI territories
  neutral: '#bdc3c7'      // Gray for unclaimed
};

class GameApp {
  constructor() {
    this.engine = null;
    this.isRunning = false;
    this.lastServerState = null;
    this.selectedProvinceId = null;
    this.localPlayerId = null;
    this.canvas = null;
  }

  async init() {
    console.log('[GameApp] Initializing stylized strategy game map...');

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
        console.log('Creating initial game state');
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
    
    const container = document.getElementById('map');
    if (container && !this.canvas) {
      this.canvas = container.querySelector('canvas') || null;
      
      if (!this.canvas) {
        console.log('[GameApp] Creating stylized game map canvas...');
        
        // Create stylized SVG game board
        const svgMap = document.createElementNS(SVG_NS, 'svg');
        svgMap.id = 'game-map';
        svgMap.style.cssText = `
          width: 100%;
          height: 520px;
          background: linear-gradient(180deg, #6b7f8e 0%, #4a5a62 100%);
          border-radius: 8px;
          box-shadow: inset 0 1px 3px rgba(0,0,0,0.2), 
                       0 2px 8px rgba(0,0,0,0.25);
        `;
        
        // Add map container element to DOM immediately
        container.appendChild(svgMap);
        this.canvas = svgMap;
      }
    }

    if (this.canvas) {
      this.renderStylizedMap();
    }

    this.updateUI();
  }

  renderStylizedMap() {
    console.log('[GameApp] Rendering stylized strategy game board...');

    if (!this.lastServerState || !this.canvas) return;

    try {
      const svgCanvas = this.canvas;
      const width = Math.min(800, svgCanvas.clientWidth || 800);
      const height = 520; // Fixed canvas height
      
      // Clear canvas - remove any old elements
      while (svgCanvas.firstChild) {
        svgCanvas.removeChild(svgCanvas.firstChild);
      }

      // Layer 1: Ocean background with subtle grid pattern
      this.createOceanLayer(svgCanvas, width, height);

      // Layer 2: Stylized territorial divisions with borders
      this.createTerritoryLayer(svgCanvas, width, height);

      // Layer 3: Province territories based on game state data
      const allProvinces = Object.values(this.lastServerState.provinces || {}).filter(
        p => p && typeof p.x !== 'undefined'
      );

      if (allProvinces.length === 0) {
        console.warn('[GameApp] No provinces found in game state');
        return;
      }

      // Calculate bounding box for scaling
      const bounds = allProvinces.reduce((acc, prov) => {
        const x = parseFloat(prov.x || 0);
        const y = parseFloat(prov.y || 0);
        acc[0] = Math.min(acc[0], x);
        acc[1] = Math.max(acc[1], x);
        acc[2] = Math.min(acc[2], y);
        acc[3] = Math.max(acc[3], y);
        return acc;
      }, [Infinity, -Infinity, Infinity, -Infinity]);

      const minLong = bounds[0];
      const maxLong = bounds[1];
      const minLat = bounds[2];
      const maxLat = bounds[3];

      // Scale factors for proper world fit
      const longSpan = (maxLong - minLong) || 180;
      const latSpan = (maxLat - minLat) || 360;
      
      this.scaleX = width / (longSpan * 2.2); 
      this.scaleY = height / (latSpan * 2.8); 

      // Store bounding box values for use in closure functions
      this.bounds = { minLong, maxLong, minLat, maxLat };

      const centerX = width / 2;
      const centerY = height / 2;

      // Layer 4: Province territories with clear borders and colors
      for (const prov of allProvinces) {
        if (!prov || typeof prov.x === 'undefined') continue;
        
        // Pass scaling constants to createProvinceTerritory as closure members
        this.createProvinceTerritory(svgCanvas, prov, centerX, centerY);
      }

      console.log(`[GameApp] Rendered ${allProvinces.length} province territories`);

    } catch (err) {
      console.error('[GameApp] Map render error:', err.message);
    }

    // Determine local player ID for action validation
    const players = this.lastServerState?.players || [];
    if (players.length > 0) {
      this.localPlayerId = players[0]?.ownerId;
    }

    console.log('[GameApp] Map rendering completed');
  }

  createOceanLayer(svgCanvas, width, height) {
    // Ocean background with grid for strategy game aesthetic
    const ocean = document.createElementNS(SVG_NS, 'rect');
    ocean.setAttribute('width', width);
    ocean.setAttribute('height', height);
    ocean.setAttribute('fill', WORLD_MAP_DATA.oceans);

    // Subtle grid overlay for game board feel
    const defs = document.createElementNS(SVG_NS, 'defs');
    
    const pattern = document.createElementNS(SVG_NS, 'pattern');
    pattern.setAttribute('id', 'strategy-grid');
    pattern.setAttribute('width', '50');
    pattern.setAttribute('height', '50');
    pattern.setAttribute('patternUnits', 'userSpaceOnUse');
    pattern.setAttribute('patternTransform', `translate(25, 25)`);
    
    const dot = document.createElementNS(SVG_NS, 'circle');
    dot.setAttribute('cx', '25');
    dot.setAttribute('cy', '25');
    dot.setAttribute('r', '2');
    dot.setAttribute('fill', 'rgba(255,255,255,0.08)');
    
    pattern.appendChild(dot);
    defs.appendChild(pattern);

    const tile = document.createElementNS(SVG_NS, 'rect');
    tile.setAttribute('width', '50');
    tile.setAttribute('height', '50');
    tile.setAttribute('fill', 'url(#strategy-grid)');

    svgCanvas.appendChild(ocean);
    svgCanvas.appendChild(defs);
    svgCanvas.appendChild(tile);
  }

  createTerritoryLayer(svgCanvas, width, height) {
    // Create stylized territorial divisions with subtle borders
    const territoriesGroup = document.createElementNS(SVG_NS, 'g');
    
    // Add subtle territorial borders connecting provinces (conceptual lines)
    for (let i = 0; i < 5; i++) {
      const border = document.createElementNS(SVG_NS, 'path');
      border.setAttribute('d', `M${width * 0.2},${height - 40} 
                                 Q${width * 0.3},${height - 150} 
                                 ${width * 0.5},${height - 60} 
                                 T${width * 0.8},${height - 100}`);
      border.setAttribute('stroke', 'rgba(255,255,255,0.05)');
      border.setAttribute('stroke-width', '1');
      border.setAttribute('fill', 'none');
      
      territoriesGroup.appendChild(border);
    }

    svgCanvas.appendChild(territoriesGroup);
  }

  createProvinceTerritory(svgCanvas, prov, centerX, centerY) {
    const svgNS = SVG_NS;
    
    let fillColor = WORLD_MAP_DATA.neutral;
    
    // Apply ownership-based colors for clear gameplay visualization
    const players = this.lastServerState.players || [];
    if (players.length > 0) {
      const p1Owner = players[0]?.ownerId || '';
      const p2Owner = players[1]?.ownerId || '';
      
      if (prov.ownerId === p1Owner) fillColor = WORLD_MAP_DATA.player1;     // Red - Player 1
      else if (prov.ownerId === p2Owner) fillColor = WORLD_MAP_DATA.player2; // Green - Player 2
      else if (prov.ownerId?.startsWith('ai_')) fillColor = WORLD_MAP_DATA.ai; // Blue - AI
    }

    // Calculate position with scaling - use stored closure members
    const cx = centerX + (prov.x - this.bounds.minLong) * this.scaleX;
    const cy = centerY - (prov.y - this.bounds.minLat) * this.scaleY;

    // Province territory as stylized polygon (not circle - more game-like)
    const territoryGroup = document.createElementNS(svgNS, 'g');
    const provId = prov.provinceId || `prov_${Math.random().toString(36).substr(2, 5)}`;

    // Create irregular polygon shape for game board aesthetic
    const pathData = this.createProvinceShape(cx, cy);

    const territoryPath = document.createElementNS(svgNS, 'path');
    territoryPath.setAttribute('d', pathData);
    territoryPath.setAttribute('fill', fillColor);
    territoryPath.setAttribute('stroke', '#2c3e50'); // Dark border for clarity
    territoryPath.setAttribute('stroke-width', '1.8');
    territoryPath.setAttribute('opacity', '0.92');
    
    // Add subtle border glow for owned provinces
    if (fillColor !== WORLD_MAP_DATA.neutral) {
      territoryPath.style.filter = 'drop-shadow(0 2px 3px rgba(0,0,0,0.15))';
    }

    // Hover tooltip with province info
    const tooltip = document.createElementNS(svgNS, 'title');
    const terrainInfo = prov.terrain ? `\nTerrain: ${prov.terrain.toUpperCase()}` : '';
    const radiusInfo = prov.radius ? `Province ID: ${provId}` : '';
    tooltip.textContent = `${radiusInfo}\n${prov.ownerId || 'Unclaimed'}${terrainInfo}\nTroops: ${prov.troops || 0}`;
    
    territoryGroup.appendChild(tooltip);
    territoryGroup.appendChild(territoryPath);

    // Click handler for province selection
    territoryPath.addEventListener('click', () => {
      this.selectProvince(provId);
    });

    // Add to SVG canvas
    svgCanvas.insertBefore(territoryGroup, svgCanvas.firstChild);
  }

  createProvinceShape(cx, cy) {
    // Create stylized irregular polygon shape for game board aesthetic
    const baseRadius = 25;
    
    return `M${cx},${cy - baseRadius}
             L${cx + baseRadius * Math.cos(0.3)},${cy - baseRadius * Math.sin(0.3)}
             L${cx + baseRadius * Math.cos(-0.3)},${cy - baseRadius * Math.sin(-0.3)}
             L${cx - baseRadius * Math.cos(-0.3)},${cy + baseRadius * Math.sin(-0.3)}
             L${cx - baseRadius * Math.cos(0.3)},${cy + baseRadius * Math.sin(0.3)}
             Z`; // Stylized pentagon
  }

  selectProvince(provinceId) {
    if (!provinceId) return;
    this.selectedProvinceId = provinceId;
    console.log('[GameApp] Province selected:', provinceId);
    
    // Visual feedback for selection
    const container = document.getElementById('map');
    if (container && container.querySelectorAll) {
      const paths = container.querySelectorAll('path');
      paths.forEach(path => {
        if (path.getAttribute('d').includes(provinceId)) {
          path.setAttribute('stroke', '#f39c12'); // Gold highlight border
          path.setAttribute('stroke-width', '3.5');
        } else {
          path.setAttribute('stroke-width', '1.8');
        }
      });
    }
    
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
      if (provinceNameDisplay) {
        provinceNameDisplay.textContent = `Selected: ${prov.provinceId || 'Unknown'}`;
      }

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
        <p>Map Type: Stylized Strategy Game Board</p>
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
        btn.textContent = ''; 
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
