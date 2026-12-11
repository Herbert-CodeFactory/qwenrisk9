// QwenRisk9 - Simplified Map Rendering with Reliable Tiles

class GameApp {
  constructor() {
    this.engine = null;
    this.isRunning = false;
    this.lastServerState = null;
    this.selectedProvinceId = null;
    this.localPlayerId = null;
    this.mapInstance = null;
    this.markers = [];
    this.zoomLevel = 3;
    this.minZoom = 2;
    this.maxZoom = 10;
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
    this.renderMap();
    this.updateUI();
  }

  // Convert lat/lng to approximate tile coordinates for OSM tiles
  latLngToTile(lat, lng, zoom) {
    const n = Math.pow(2, zoom);
    const x = Math.floor((lng + 180) / 360 * n);
    const y = Math.floor((1 - Math.log(Math.tan(lat * Math.PI / 180) + 1 / Math.cos(lat * Math.PI / 180)) / Math.PI) / 2 * n);
    return { x, y };
  }

  renderMap() {
    console.log('[GameApp] Starting map rendering');
    
    const mapContainer = document.getElementById('map');
    if (!mapContainer || !this.lastServerState) return;

    this.cleanupMarkers();

    try {
      // Use simpler OpenStreetMap tiles
      this.mapInstance = L.map('map', {
        zoomControl: true,
        attributionControl: true
      }).setView([20, 0], 2);

      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="http://www.openstreetmap.org/copyright">OpenStreetMap</a>'
      }).addTo(this.mapInstance);

      console.log('[GameApp] Map and tiles initialized');

      // Build simple GeoJSON for all provinces
      const features = [];
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;

      for (const [provinceId, province] of Object.entries(this.lastServerState.provinces)) {
        if (!province || !province.x) continue;

        // Calculate tile coordinates for OSM tiles
        const tileCoords = this.latLngToTile(province.y, province.x, 2);
        
        // Create circle with proper size
        let fillColor = '#95a5a6';
        if (province.terrain === 'ocean') {
          fillColor = '#3498db';
        }

        const players = this.lastServerState.players || [];
        if (players.length > 0) {
          const p1Owner = players[0]?.ownerId || '';
          const p2Owner = players[1]?.ownerId || '';
          if (province.ownerId === p1Owner) fillColor = '#e74c3c';
          else if (province.ownerId === p2Owner) fillColor = '#2ecc71';
          else if (province.ownerId?.startsWith('ai_')) fillColor = '#3498db';
        }

        // Add to GeoJSON
        const feature = {
          type: 'Feature',
          properties: { provinceId, ownerId: province.ownerId || null, troops: province.troops || 0 },
          geometry: {
            type: 'Point',
            coordinates: [province.x, province.y]
          }
        };

        features.push(feature);

        // Track bounds
        if (tileCoords.x < minX) minX = tileCoords.x;
        if (tileCoords.x > maxX) maxX = tileCoords.x;
        if (tileCoords.y < minY) minY = tileCoords.y;
        if (tileCoords.y > maxY) maxY = tileCoords.y;
      }

      console.log(`[GameApp] Built ${features.length} province features`);

      // Add as simple circles on OSM tiles
      let layerCounter = 0;
      for (const feature of features) {
        const coords = feature.geometry.coordinates;
        
        L.circle(coords, {
          color: '#34495e',
          fillColor: feature.properties.ownerId ? 'white' : '#bdc3c7',
          fillOpacity: 0.6,
          radius: province.radius || 12
        })
        .addTo(this.mapInstance)
        .bindPopup(`<strong>${feature.properties.provinceId}</strong><br>Troops: ${feature.properties.troops}`);

        layerCounter++;
      }
      
      console.log(`[GameApp] Added ${layerCounter} province circles to map`);

      // Fit view to show all provinces
      if (features.length > 0) {
        const bounds = new L.latLngBounds([minY, minX], [maxY, maxX]);
        this.mapInstance.fitBounds(bounds);
        console.log('[GameApp] Map fitted to province bounds');
      }

    } catch (err) {
      console.error('[GameApp] Render error:', err.message);
      if (this.mapInstance) {
        this.mapInstance.setView([20, 0], 2);
      }
    }

    // Determine local player ID
    const players = this.lastServerState?.players || [];
    if (players.length > 0) {
      this.localPlayerId = players[0]?.ownerId;
    }

    console.log('[GameApp] Map rendering completed');
    this.updateUI();
  }

  cleanupMarkers() {
    this.markers.forEach(marker => {
      if (marker && typeof marker.remove === 'function') marker.remove();
    });
    this.markers = [];
  }

  updateUI() {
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

    // Update province actions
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
        <p>Map Size: Simplified prototype</p>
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
