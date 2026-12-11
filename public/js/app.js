// QwenRisk9 Frontend Application - HTTP API Multiplayer (Phase 4)
// Single GameApp class handles all initialization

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
    
    if (this.isRunning) {
      console.log('[GameApp] Already initialized, skipping...');
      return;
    }
    
    this.engine = new GameEngine();
    
    // Bind zoom controls
    const btnZoomIn = document.getElementById('zoom-in');
    const btnZoomOut = document.getElementById('zoom-out');
    const btnZoomFit = document.getElementById('zoom-fit');
    const btnResetView = document.getElementById('reset-view');
    
    if (btnZoomIn) btnZoomIn.addEventListener('click', () => this.zoomIn());
    if (btnZoomOut) btnZoomOut.addEventListener('click', () => this.zoomOut());
    if (btnZoomFit) btnZoomFit.addEventListener('click', () => this.zoomFit());
    if (btnResetView) btnResetView.addEventListener('click', () => { this.lastServerState = null; });
    
    // Load initial game state
    try {
      const response = await fetch('/api/game');
      if (response.ok) {
        const gameState = await response.json();
        this.handleGameState(gameState);
        console.log('[Game] Loaded existing game state');
      } else {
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
    this.renderMap();
    this.updateUI();
  }

  renderMap() {
    if (!this.lastServerState || !this.lastServerState.provinces) {
      console.warn('[GameApp] Cannot render map: no province data');
      return;
    }
    
    const mapContainer = document.getElementById('map');
    if (!mapContainer) {
      console.warn('[GameApp] Map container not found');
      return;
    }
    
    // Clean up existing markers
    this.markers.forEach(m => m && this.mapInstance?.removeLayer(m));
    this.markers = [];
    
    try {
      // Initialize map only once if instance doesn't exist
      if (!this.mapInstance) {
        this.mapInstance = L.map('map', {
          zoomControl: false,
          attributionControl: true
        }).setView([39.8283, -98.5795], 4);
        
        L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
          attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
          subdomains: 'abcd',
          maxZoom: 19
        }).addTo(this.mapInstance);
        
        L.control.zoom({ position: 'topright' }).addTo(this.mapInstance);
        
        // Province info panel
        const mapInfoPanel = L.control();
        mapInfoPanel.onAdd = function(map) {
          const div = L.DomUtil.create('div', 'qwenrisk9-map-info');
          div.style.cssText = `background: rgba(255, 255, 255, 0.95); border: 1px solid #ccc; padding: 8px; font-family: sans-serif; font-size: 11px; min-width: 180px; box-shadow: 0 2px 4px rgba(0,0,0,0.2);`;
          div.innerHTML = '<strong>QwenRisk9</strong><br>A world conquest game';
          return div;
        };
        mapInfoPanel.updateInfo = function(prov) {
          if (!prov || typeof prov !== 'object') {
            this._container.innerHTML = '<em>No province selected</em>';
            return;
          }
          const info = `<strong>${prov.countryId || 'Unknown'}</strong><br>Troops: ${prov.troops || 0}<br>Turn: ${prov.provTurn || 1}`;
          this._container.innerHTML = info;
        };
        mapInfoPanel.addTo(this.mapInstance);
      } else {
        console.log('[Map] Using existing map instance');
      }
      
      // Build GeoJSON-like feature collection from provinces
      const features = [];
      for (const [provinceId, province] of Object.entries(this.lastServerState.provinces)) {
        if (!province) continue;
        
        const country = province.countryId || 'neutral';
        let fillColor = '#95a5a6';
        
        // Ocean gets blue coloring
        if (province.terrain === 'ocean') {
          fillColor = '#3498db';
        }
        
        // Apply owner colors
        if (this.lastServerState.players && this.lastServerState.players.length > 0) {
          const p1Owner = this.lastServerState.players[0]?.ownerId || '';
          const p2Owner = this.lastServerState.players[1]?.ownerId || '';
          
          if (province.ownerId === p1Owner) fillColor = '#e74c3c';
          else if (province.ownerId === p2Owner) fillColor = '#2ecc71';
          else if (province.ownerId?.startsWith('ai_')) fillColor = '#3498db';
        }
        
        const feature = {
          type: 'Feature',
          properties: {
            provinceId, country, ownerId: province.ownerId || null,
            troops: province.troops || 0, radius: province.radius || 12,
            terrain: province.terrain || 'plains'
          },
          geometry: {
            type: 'Point',
            coordinates: [province.x || -98.5795, province.y || 39.8283]
          }
        };
        
        features.push(feature);
      }
      
      // Add features as circles with click handlers
      const circleFeatures = L.geoJSON(features, {
        style: feature => ({
          fillColor: feature.properties.fillColor || '#95a5a6',
          color: '#34495e', weight: 1.5, opacity: 0.8,
          fillOpacity: feature.properties.ownerId ? 0.6 : 0.3
        }),
        onEachFeature(feature, layer) {
          const props = feature.properties;
          
          // Popup with info
          layer.bindPopup(`
            <strong>Province: ${props.provinceId}</strong><br/>
            ${props.terrain ? `<strong>Terrain:</strong> ${props.terrain.toUpperCase()}<br/>` : ''}
            ${props.ownerId ? `<strong>Owned by:</strong> ${props.ownerId}<br/>` : '<strong>Status:</strong> Unclaimed<br>'}
            <strong>Troops:</strong> ${props.troops || 0}
          `);
          
          // Click handler for province selection
          layer.on('click', (e) => {
            const ownerId = props.ownerId;
            if (ownerId && !ownerId.startsWith('ai_') && this.localPlayerId && ownerId !== this.localPlayerId) {
              console.log('[App] Cannot select opponent province');
              return;
            }
            this.selectProvince(props.provinceId);
          });
          
          // Add troop count marker
          L.circleMarker(feature.geometry.coordinates, {
            radius: props.radius || 8, fillColor: '#ffffff', color: '#2c3e50', weight: 1, fillOpacity: 0.9
          }).addTo(this.mapInstance).bindTooltip(props.troops > 0 ? `+${props.troops}` : '', { permanent: false, direction: 'top' });
          
          this.markers.push(layer);
        }
      }).addTo(this.mapInstance);
      
      // Fit bounds to show all provinces
      if (features.length > 0 && L.latLngBounds) {
        const coords = features.map(f => f.geometry.coordinates);
        const bounds = new L.latLngBounds(coords);
        this.mapInstance.fitBounds(bounds, { padding: [50, 50] });
      } else {
        this.mapInstance.setView([39.8283, -98.5795], 4);
      }
      
    } catch (err) {
      console.error('[GameApp] Failed to render map:', err.message);
      // Fallback view if error
      if (this.mapInstance) {
        this.mapInstance.setView([39.8283, -98.5795], 4);
      }
    }
    
    // Determine local player ID for action validation
    const p1Owner = this.lastServerState?.players?.[0]?.ownerId;
    if (p1Owner) {
      this.localPlayerId = p1Owner;
    }
    
    this.updateUI();
  }

  zoomIn() {
    if (this.mapInstance) {
      this.zoomLevel = Math.min(this.maxZoom, this.zoomLevel + 1);
      const currentCenter = this.mapInstance.getCenter();
      setTimeout(() => {
        this.mapInstance.setView([currentCenter.lat, currentCenter.lng], this.zoomLevel);
      }, 500);
    }
  }

  zoomOut() {
    if (this.mapInstance) {
      this.zoomLevel = Math.max(this.minZoom, this.zoomLevel - 1);
      const currentCenter = this.mapInstance.getCenter();
      setTimeout(() => {
        this.mapInstance.setView([currentCenter.lat, currentCenter.lng], this.zoomLevel);
      }, 500);
    }
  }

  zoomFit() {
    if (this.mapInstance && L.latLngBounds) {
      const bounds = this.mapInstance.getBounds();
      const coords = [{ lat: bounds.getSouth().lat, lng: bounds.getWest().lng },
                       { lat: bounds.getNorth().lat, lng: bounds.getEast().lng }];
      if (coords.length >= 2 && L.latLngBounds) {
        this.mapInstance.fitBounds(new L.latLngBounds(coords), { padding: [50, 50] });
      }
    }
  }

  updateUI() {
    const gameStateDisplay = document.getElementById('game-status-display');
    if (gameStateDisplay && this.lastServerState) {
      gameStateDisplay.textContent = `Turn: ${this.lastServerState.turn} | Day: ${this.lastServerState.day}`;
    }
    
    // Update action panel visibility
    this.updateActionPanel();
  }

  updateActionPanel() {
    const provinceActions = document.getElementById('province-actions');
    if (!provinceActions || !this.lastServerState) return;
    
    const provincesData = this.lastServerState.provinces || {};
    const ownedProvinces = Object.keys(provincesData).reduce((acc, key) => {
      const p = provincesData[key];
      if (p && typeof p === 'object') {
        const ownerId = p.ownerId || null;
        if (ownerId && (ownerId === this.localPlayerId || ownerId.startsWith('ai_'))) {
          acc.push(p);
        }
      }
      return acc;
    }, []);
    
    if (ownedProvinces.length > 0) {
      provinceActions.style.display = 'block';
    } else {
      provinceActions.style.display = 'none';
    }
  }

  selectProvince(provinceId) {
    const prevDiv = document.getElementById('province-name');
    const prevInfo = document.getElementById('troops-display');
    if (prevDiv) {
      prevDiv.textContent = `Province: ${provinceId}`;
    }
    if (prevInfo) {
      const prov = this.lastServerState.provinces[provinceId];
      prevInfo.textContent = `Troops: ${prov?.troops || 0}`;
    }
    
    this.updateActionPanel();
  }

  async handleAction(actionId, event) {
    event.preventDefault();
    
    const action = this.engine.availableActions[actionId];
    if (!action) return;
    
    console.log('[GameApp] Processing action:', actionId);
    
    try {
      const response = await fetch('/api/actions/' + actionId, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({ provinceId: this.selectedProvinceId })
      });
      
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || `Failed to perform ${actionId}`);
      }
      
      const result = await response.json();
      console.log('[GameApp] Action completed:', result);
      
      // Reload game state and refresh UI
      if (result.success) {
        this.lastServerState = await fetch('/api/game').then(r => r.json());
        this.renderMap();
      }
      
    } catch (err) {
      console.error('[GameApp] Action failed:', err.message);
      alert(err.message || 'Action failed');
    }
  }

  async recruitTroops(provinceId) {
    if (!this.lastServerState || this.lastServerState.gameState !== 'idle') return;
    
    try {
      const response = await fetch('/api/actions/recruit', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({ provinceId })
      });
      
      const result = await response.json();
      console.log('[App] Recruit result:', result);
      
      if (result.success) {
        this.renderMap();
      }
    } catch (e) {
      console.error('[App] Error recruiting:', e.message);
    }
  }

  async collectResources(provinceId) {
    try {
      const response = await fetch('/api/actions/resource', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({ provinceId })
      });
      
      const result = await response.json();
      console.log('[App] Resource collection:', result);
      
      if (result.success) {
        this.renderMap();
      }
    } catch (e) {
      console.error('[App] Error collecting resources:', e.message);
    }
  }

  async spawnNavalUnit(provinceId, unitType) {
    try {
      const response = await fetch('/api/actions/naval-spawn', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({ provinceId, unitType })
      });
      
      const result = await response.json();
      console.log('[App] Naval spawn:', result);
      
      if (result.success) {
        this.renderMap();
      }
    } catch (e) {
      console.error('[App] Error spawning naval unit:', e.message);
    }
  }

  async endTurn() {
    try {
      const response = await fetch('/api/actions/end-turn', { method: 'POST' });
      const result = await response.json();
      
      if (result.newTurn) {
        console.log('[Game] Turn advanced:', result.newTurn);
        this.renderMap();
        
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
        body: JSON.stringify({ action: 'attack', attackerProvinceId: fromProv, defenderProvinceId: toProv })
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
    // End turn button
    const endTurnBtn = document.getElementById('end-turn-btn');
    if (endTurnBtn) {
      endTurnBtn.addEventListener('click', () => this.endTurn());
    }
    
    // Recruit button - Phase 2 action
    const recruitBtn = document.getElementById('recruit-btn');
    if (recruitBtn) {
      recruitBtn.addEventListener('click', async () => {
        if (this.selectedProvinceId) {
          await this.recruitTroops(this.selectedProvinceId);
        }
      });
    }
    
    // Attack button - Phase 2 action
    const attackBtn = document.getElementById('attack-btn');
    if (attackBtn) {
      attackBtn.addEventListener('click', async () => {
        if (this.selectedProvinceId && this.lastServerState.gameState === 'combat') {
          const prov = this.lastServerState.provinces[this.selectedProvinceId];
          const neighbors = prov?.neighbors || [];
          console.log('[App] Attack on selected province:', this.selectedProvinceId);
          // In real game would ask for target province
        }
      });
    }
    
    // Naval spawn button - Phase 3 action
    const navalSpawnBtn = document.getElementById('naval-spawn-btn');
    if (navalSpawnBtn) {
      navalSpawnBtn.addEventListener('click', async () => {
        const unitTypes = ['corvette', 'destroyer', 'carrier'];
        const selectedType = prompt('Select naval unit type: corvette, destroyer, or carrier') || 'corvette';
        if (this.selectedProvinceId) {
          await this.spawnNavalUnit(this.selectedProvinceId, selectedType.toLowerCase());
        }
      });
    }
  }
}

// Initialize when DOM is ready - single entry point
document.addEventListener('DOMContentLoaded', async () => {
  console.log('[QwenRisk9] Initializing game engine...');
  
  const engine = new GameEngine();
  window.GameEngine = { App: GameApp, engine };
  
  if (document.getElementById('map')) {
    try {
      const app = new GameApp();
      await app.init();
      window.gameApp = app;
      console.log('[QwenRisk9] Initialization complete');
    } catch (err) {
      console.error('[QwenRisk9] Failed to initialize:', err.message);
    }
  } else {
    console.warn('[QwenRisk9] No map element found in DOM');
  }
});
