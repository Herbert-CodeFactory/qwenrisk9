// QwenRisk9 - Abstract Illustrative World Map (SVG-based game board)

class GameApp {
  constructor() {
    this.engine = null;
    this.isRunning = false;
    this.lastServerState = null;
    this.selectedProvinceId = null;
    this.localPlayerId = null;
    this.canvas = null;
    this.zoomLevel = 1;
    this.scaleX = 1, this.scaleY = 1;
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
    }

    this.renderMap();
    this.updateUI();
  }

  // Render an abstract, illustrative world map using simple SVG
  renderMap() {
    console.log('[GameApp] Rendering illustrative map...');

    if (!this.lastServerState) return;

    // Find or create canvas element
    const canvasContainer = document.getElementById('map');
    if (!canvasContainer) {
      console.error('[GameApp] Map container not found');
      return;
    }

    this.canvas = canvasContainer.querySelector('canvas') || null;

    if (!this.canvas) {
      console.error('[GameApp] Canvas element not found, creating one...');
      
      // Create SVG canvas as fallback if no HTML canvas exists
      const svgNS = 'http://www.w3.org/2000/svg';
      this.canvas = document.createElementNS(svgNS, 'svg');
      this.canvas.id = 'map-canvas';
      this.canvas.style.cssText = `
        width: 100%;
        height: 500px;
        border-radius: 8px;
        background: linear-gradient(180deg, #6b7f8e 0%, #4a5a62 100%);
      `;
      
      canvasContainer.appendChild(this.canvas);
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

      // Create simple world map background (outline style)
      const worldBg = document.createElementNS(svgNS, 'g');
      
      // Draw simplified continent silhouettes
      worldBg.appendChild(this.createWorldOutline(width, height));
      
      // Draw oceans/background grid
      this.drawOceans(svgCanvas, width, height);

      // Add provinces as colored circles grouped by country/continent
      const provinceGroups = {
        'usa': [], 'canada': [], 'mexico': [],
        'brazil': [], 'argentina': [],
        'china': [], 'india': [],
        'japan': [], 'russia': [],
        'uk': [], 'france': [], 'germany': [],
        'australia': [], 'newzealand': []
      };

      // Group provinces by logical region for clustering
      let minLong = Infinity, maxLong = -Infinity, minLat = Infinity, maxLat = -Infinity;
      
      const provinceFeatures = [];
      const allProvinces = Object.values(this.lastServerState.provinces || {}).filter(p => p && p.x !== undefined);

      // Calculate bounds for proper sizing
      if (allProvinces.length > 0) {
        const bounds = allProvinces.reduce((acc, prov) => {
          const x = prov.x;
          const y = prov.y;
          if (x < acc[0]) acc[0] = x;
          if (x > acc[1]) acc[1] = x;
          if (y < acc[2]) acc[2] = y;
          if (y > acc[3]) acc[3] = y;
          return acc;
        }, [Infinity, -Infinity, Infinity, -Infinity]);

        minLong = bounds[0]; maxLong = bounds[1];
        minLat = bounds[2]; maxLat = bounds[3];
      }

      // Calculate scale to fit all provinces on the map
      const longitudeSpan = (maxLong - minLong) || 1;
      const latitudeSpan = (maxLat - minLat) || 1;
      
      this.scaleX = width / (longitudeSpan * 2.5); // Scale longitudes
      this.scaleY = height / (latitudeSpan * 3.5); // Scale latitudes

      // Transform world to center and fit
      const centerX = width / 2;
      const centerY = height / 2;

      // Draw province circles on top of map
      for (const prov of allProvinces) {
        if (!prov || !prov.x) continue;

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

        const featureGroup = document.createElementNS(svgNS, 'g');
        
        // Draw province circle
        const circle = document.createElementNS(svgNS, 'circle');
        const radius = 12;
        const cx = centerX + (prov.x - minLong) * this.scaleX;
        const cy = centerY - (prov.y - minLat) * this.scaleY;

        circle.setAttribute('cx', cx);
        circle.setAttribute('cy', cy);
        circle.setAttribute('r', radius);
        circle.setAttribute('fill', fillColor);
        circle.setAttribute('stroke', '#34495e');
        circle.setAttribute('stroke-width', '1.5');
        
        // Add province ID label on hover (tooltip)
        const title = document.createElementNS(svgNS, 'title');
        title.textContent = `Province: ${prov.provinceId || 'Unknown'}\n${prov.ownerId ? 'Owner: ' + prov.ownerId : ''}\nTroops: ${prov.troops || 0}`;
        featureGroup.appendChild(title);

        // Add clickable circle
        const clickCircle = document.createElementNS(svgNS, 'circle');
        clickCircle.setAttribute('cx', cx);
        clickCircle.setAttribute('cy', cy);
        clickCircle.setAttribute('r', radius * 1.5);
        clickCircle.setAttribute('fill', 'transparent');
        
        // Add click handler
        if (window.SVGElement && window.SVGElement.prototype.addEventListener) {
          featureGroup.onclick = () => {
            this.selectProvince(prov.provinceId || prov.id || null);
          };
        }

        featureGroup.appendChild(clickCircle);
        featureGroup.appendChild(circle);
        
        provinceFeatures.push({ group: featureGroup, circle, radius, cx, cy });
      }

      // Add all feature groups to SVG
      for (const pf of provinceFeatures) {
        svgCanvas.insertBefore(pf.group, svgCanvas.firstChild);
      }

      console.log(`[GameApp] Rendered ${provinceFeatures.length} provinces on illustrative map`);

    } catch (err) {
      console.error('[GameApp] Render error:', err.message);
    }

    // Determine local player ID
    const players = this.lastServerState?.players || [];
    if (players.length > 0) {
      this.localPlayerId = players[0]?.ownerId;
    }

    console.log('[GameApp] Map rendering completed');
    this.updateUI();
  }

  createWorldOutline(width, height) {
    const svgNS = 'http://www.w3.org/2000/svg';
    const worldGroup = document.createElementNS(svgNS, 'g');
    
    // Simple continental silhouettes (illustrative, not accurate geographically)
    const path = document.createElementNS(svgNS, 'path');
    
    // Abstract world shape - a simplified representation
    const d = `M0,50 Q150,20 300,80 T600,90 T850,40 T900,100 T700,160 T500,200 
               M100,180 Q200,160 350,180 T600,160 T750,200 T700,280 T400,320 T100,280 Z`;
    
    path.setAttribute('d', d);
    path.setAttribute('fill', 'rgba(74, 90, 98, 0.6)');
    path.setAttribute('stroke', 'rgba(92, 108, 117, 0.8)');
    path.setAttribute('stroke-width', '1');
    
    worldGroup.appendChild(path);
    return worldGroup;
  }

  drawOceans(svgCanvas, width, height) {
    const svgNS = 'http://www.w3.org/2000/svg';
    const oceans = document.createElementNS(svgNS, 'rect');
    oceans.setAttribute('width', width);
    oceans.setAttribute('height', height);
    oceans.setAttribute('fill', 'rgba(51, 65, 85, 0.8)');
    svgCanvas.insertBefore(oceans, svgCanvas.firstChild);
  }

  selectProvince(provinceId) {
    if (!provinceId) return;
    this.selectedProvinceId = provinceId;
    console.log('[GameApp] Province selected:', provinceId);
    this.updateUI();
  }

  updateUI() {
    if (!this.lastServerState) return;

    // Update turn/day display
    const turnDisplay = document.getElementById('turn-display');
    if (turnDisplay) turnDisplay.textContent = `Turn: ${this.lastServerState.turn || '—'}`;

    const dayDisplay = document.getElementById('day-display');
    if (dayDisplay) dayDisplay.textContent = `Day: ${this.lastServerState.day || '—'}`;

    // Update game state display
    const gameStateDisplay = document.getElementById('game-state-display');
    if (gameStateDisplay) {
      const statusText = this.lastServerState.gameState === 'idle' ? 'Recruitment Phase' : 
                        this.lastServerState.gameState === 'combat' ? 'Combat Phase' : 'Unknown';
      gameStateDisplay.textContent = `Status: ${statusText}`;
    }

    // Update province actions visibility
    const provinceActions = document.getElementById('province-actions');
    if (this.selectedProvinceId && this.lastServerState.provinces[this.selectedProvinceId]) {
      const prov = this.lastServerState.provinces[this.selectedProvinceId];
      const provinceNameDisplay = document.getElementById('province-name');
      if (provinceNameDisplay) provinceNameDisplay.textContent = `Select a Province: ${prov.provinceId || 'Unknown'}`;

      const troopsDisplay = document.getElementById('troops-display');
      if (troopsDisplay) troopsDisplay.textContent = `Troops: ${prov.troops || 0}`;

      // Enable/disable buttons based on phase and ownership
      this.toggleActionButtons();
    } else {
      provinceActions.style.display = 'none';
    }

    // Update stats panel
    const statsContent = document.getElementById('stats-content');
    if (statsContent) {
      statsContent.innerHTML = `
        <p>Total Provinces: ${Object.keys(this.lastServerState.provinces || {}).length}</p>
        <p>AI Opponents: ${(this.lastServerState.aiOpponents || []).length}</p>
        <p>Map Type: Abstract World Illustration</p>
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
