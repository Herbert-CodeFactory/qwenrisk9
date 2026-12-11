// QwenRisk9 Frontend Application - HTTP API Multiplayer (Phase 1)

// Export App class for window.GameEngine.App reference
class App {
  constructor(engine) {
    this.engine = engine;
    this.gameApp = new GameApp(); // Store GameApp instance
    this.localPlayerId = null;
    this.selectedProvinceId = null;
  }
  
  async init() {
    console.log('[QwenRisk9] App initializing...');
    
    const gameState = await (async () => {
      try {
        const response = await fetch('/api/game');
        if (response.ok) return await response.json();
      } catch (e) {
        console.error('[App] Error fetching game state:', e.message);
      }
      
      // Generate fresh game state if server not responding
      const engineId = 'GAME_' + Date.now().toString(36).toUpperCase();
      return {
        id: engineId,
        turn: 1,
        day: 2,
        gameState: this.engine.lastGameState?.gameState || 'combat',
        provinces: this.engine.provinces || {},
        players: this.engine.players || []
      };
    });
    
    if (this.gameApp) {
      this.gameApp.lastServerState = gameState;
      
      // Initialize map if GameApp exists and doesn't have map yet
      if (!this.gameApp.mapInstance && document.getElementById('map')) {
        this.gameApp.renderMap();
      } else {
        // Map already initialized, just update state
        const existingMap = document.querySelector('#map').__leaflet_map__;
        if (existingMap) {
          console.log('[Map] Using existing map instance');
          this.gameApp.lastServerState = gameState;
          this.gameApp.updateUI();
          this.gameApp.updateActionPanel();
        } else {
          this.gameApp.renderMap();
        }
      }
      
      this.gameApp.updateUI();
      this.gameApp.updateActionPanel();
    }
    
    console.log('[QwenRisk9] App initialized successfully');
    
    // Set up form submission handler for joining game
    const startGameBtn = document.getElementById('start-game-btn');
    if (startGameBtn) {
      startGameBtn.addEventListener('click', async () => {
        console.log('[App] Starting game with player info...');
        
        const p1Name = document.getElementById('player-name-1').value.trim() || 'Anonymous';
        const p1Country = document.querySelector('#player-country-1 option:checked')?.value || 'usa';
        
        // POST to /api/join to register first player
        try {
          const joinResponse = await fetch('/api/join', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({name: p1Name, country: p1Country})
          });
          
          if (joinResponse.ok) {
            const joinResult = await joinResponse.json();
            console.log('[App] Join successful:', joinResult);
            
            // Update lastServerState with new players list
            try {
              const updatedGame = await fetch('/api/game').then(r => r.json());
              this.gameApp.lastServerState = updatedGame;
              
              // Update map and UI with player data
              if (this.gameApp.mapInstance) {
                this.gameApp.renderMap();
                this.gameApp.updateUI();
                this.gameApp.updateActionPanel();
              }
              
              console.log('[QwenRisk9] Game started successfully!');
            } catch (e) {
              console.error('[App] Could not fetch updated game state:', e.message);
            }
          } else {
            console.error('[App] Join failed with status:', joinResponse.status);
          }
        } catch (err) {
          console.error('[App] Error calling /api/join:', err.message);
        }
      });
    }
  }
  
  async handleGameState(gameState) {
    if (!gameState || !gameState.provinces) return;
    
    this.lastServerState = gameState;
    
    // Render map and update UI
    this.gameApp.renderMap();
    this.gameApp.updateUI();
    this.gameApp.updateActionPanel();
  }
}

class GameApp {
  constructor() {
    this.engine = null;
    this.isRunning = false;
    this.lastServerState = null;
    this.selectedProvinceId = null;
    this.localPlayerId = null;
    this.mapInstance = null;
    this.markers = [];
    
    // Zoom control state
    this.zoomLevel = 3;
    this.minZoom = 2;
    this.maxZoom = 10;
  }

  async init() {
    console.log('Initializing QwenRisk9 game (HTTP API mode)...');
    
    this.engine = new GameEngine();

    // Hook up zoom controls
    const btnZoomIn = document.getElementById('zoom-in');
    const btnZoomOut = document.getElementById('zoom-out');
    const btnZoomFit = document.getElementById('zoom-fit');
    const btnResetView = document.getElementById('reset-view');

    if (btnZoomIn) btnZoomIn.addEventListener('click', () => {
      this.zoomLevel = Math.min(this.maxZoom, this.zoomLevel + 1);
      if (this.mapInstance) {
        const currentCenter = this.mapInstance.getCenter();
        const currentZoom = this.mapInstance.getZoom();
        this.mapInstance.fitBounds(this.mapInstance.getBounds(), {padding:[50,50]});
        // Zoom in to center area after fit
        setTimeout(() => {
          const bounds = this.mapInstance.getBounds();
          const southWest = bounds.getSouthWest();
          const northEast = bounds.getNorthEast();
          const width = Math.abs(northEast.lat - southWest.lat);
          const south = (southWest.lat + northEast.lat) / 2 - width/4;
          const east = (southWest.lng + northEast.lng) / 2 + width/4;
          this.mapInstance.fitBounds([
            [south, east],
            [northEast.lat, northEast.lng]
          ]);
        }, 500);
      }
    });

    if (btnZoomOut) btnZoomOut.addEventListener('click', () => {
      this.zoomLevel = Math.max(this.minZoom, this.zoomLevel - 1);
      if (this.mapInstance) {
        const bounds = this.mapInstance.getBounds();
        const southWest = bounds.getSouthWest();
        const northEast = bounds.getNorthEast();
        const width = Math.abs(northEast.lat - southWest.lat);
        const south = (southWest.lat + northEast.lat) / 2 + width/4;
        const east = (southWest.lng + northEast.lng) / 2 - width/4;
        this.mapInstance.fitBounds([
          [northEast.lat, southEast],
          [southWest.lat, southWest.lng]
        ]);
      }
    });

    if (btnZoomFit) btnZoomFit.addEventListener('click', () => {
      this.zoomLevel = 3;
      if (this.mapInstance && L.latLngBounds) {
        const bounds = this.mapInstance.getBounds();
        const southWest = bounds.getSouthWest();
        const northEast = bounds.getNorthEast();
        this.mapInstance.fitBounds(bounds, {padding:[50,50]});
      }
    });

    if (btnResetView) btnResetView.addEventListener('click', () => {
      // Reset to default view - will be handled by renderMap()
    });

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
    if (!this.lastServerState) return;
    
    const container = document.getElementById('map');
    if (!container) return;
    
    // Check if map already initialized (by checking if L is defined and has instance)
    const existingMapInstance = typeof window !== 'undefined' && 
                                  typeof L !== 'undefined' && 
                                  typeof L.map === 'function';
    
    // Initialize Leaflet map only once if not already initialized
    if (!this.mapInstance) {
      try {
        this.mapInstance = L.map('map', {
          center: [39.8283, -98.5795],  // US center
          zoom: 3,
          minZoom: 2,
          maxZoom: 10,
          scrollWheelZoom: true,
          doubleClickZoom: false  // Disable default double-click zoom (we have our own)
        });
        
        // Add dark tile layer
        L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
          subdomains: 'abcd',
          maxZoom: 19
        }).addTo(this.mapInstance);
        
        // Add zoom control with enhanced positioning and feedback
        L.control.zoom({ position: 'topright' }).addTo(this.mapInstance);
        
        // Phase 2 Enhanced: Custom pan indicator showing current view info
        const mapInfoControl = L.control({position: 'bottomleft'});
        mapInfoControl.onAdd(map => {
          const div = L.DomUtil.create('div', 'qwenrisk9-map-info');
          div.style.cssText = `
            background: rgba(255, 255, 255, 0.9);
            border: 1px solid #ccc;
            padding: 8px;
            font-family: sans-serif;
            font-size: 11px;
            color: #333;
            min-width: 180px;
          `;
          
          // Initial display
          div.innerHTML = `<div style="margin-bottom:4px;"><strong>Map Controls:</strong></div>`;
          
          if (map) {
            map.on('move', function(e) {
              div.innerHTML = `
                <div style="margin-bottom:2px;"><strong>📍 Position:</strong></div>
                ${e.center.lat.toFixed(4)}, ${e.center.lng.toFixed(4)}
              `.trim();
            });
            
            map.on('zoom', function(e) {
              const currentZoom = this.getZoom();
              div.innerHTML += `<div style="margin-top:4px;"><strong>🔍 Zoom:</strong> Level ${currentZoom} of ${this.maxZoom}</div>`;
            }.bind(map));
          }
          
          return div;
        });
        mapInfoControl.addTo(this.mapInstance);
      } catch (e) {
        console.warn('[Map] Map container may already be initialized:', e.message);
        return;  // Skip if map already exists
      }
    }
    // Clear existing markers
    this.markers.forEach(m => this.mapInstance.removeLayer(m));
    this.markers = [];

    // Get province bounds for fitting
    let bounds;
    
    // Build GeoJSON-like feature collection from provinces
    const features = [];
    for (const [provinceId, province] of Object.entries(this.lastServerState.provinces)) {
      if (!province) continue;

      const country = province.countryId || 'neutral';
      let fillColor = '#95a5a6';  // Neutral
      
      // Phase 3: Ocean terrain gets special blue coloring
      if (province.terrain === 'ocean') {
        fillColor = '#3498db';  // Blue for ocean/coastal provinces
      }
      
      // Apply owner colors (override ocean base for owned coastlines)
      if (this.lastServerState.players && this.lastServerState.players.length > 0) {
        const p1Owner = this.lastServerState.players[0]?.ownerId || '';
        const p2Owner = this.lastServerState.players[1]?.ownerId || '';
        
        if (province.ownerId === p1Owner) fillColor = '#e74c3c';  // Player 1 (red)
        else if (province.ownerId === p2Owner) fillColor = '#2ecc71';  // Player 2 (green)
        else if (province.ownerId?.startsWith('ai_')) fillColor = '#3498db';  // AI (blue)
      }

      const feature = {
        type: 'Feature',
        properties: {
          provinceId,
          country,
          ownerId: province.ownerId || null,
          troops: province.troops || 0,
          radius: province.radius || 12,
          terrain: province.terrain || 'plains'
        },
        geometry: {
          type: 'Point',
          coordinates: [province.x || -98.5795, province.y || 39.8283]
        }
      };

      features.push(feature);

      // Store marker info for later click handling  
      feature.markerId = `${provinceId}`;

      // Determine action buttons based on game state and terrain
      const isCombatPhase = this.lastServerState?.gameState === 'combat';
      const isOceanProvince = province.terrain === 'ocean';

      // Build province info for popup and controls
      feature.provinceData = {
        provinceId,
        ownerId: province.ownerId,
        troops: province.troops || 0,
        terrain: province.terrain,
        neighbors: province.neighbors || []
      };
    }

    // Add features as popup-enabled circles with proper click handlers
    const circleFeatures = L.geoJSON(features, {
      style: feature => ({
        fillColor: feature.properties.fillColor || '#95a5a6',
        color: '#34495e',
        weight: 1.5,
        opacity: 0.8,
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

        // Add click handler for province selection
        layer.on('click', async (e) => {
          if (!this.lastServerState) return;
          
          const provId = props.provinceId;
          const ownerId = props.ownerId;
          
          // Only allow clicking on provinces we own (or AI for testing)
          if (ownerId && !ownerId.startsWith('ai_') && this.localPlayerId && ownerId !== this.localPlayerId) {
            console.log('[App] Cannot select opponent province');
            return;
          }
          
          // Select province and show action buttons
          this.selectProvince(provId);
        });

        // Add troop count as text label
        L.circleMarker(feature.geometry.coordinates, {
          radius: props.radius || 8,
          fillColor: '#ffffff',
          color: '#2c3e50',
          weight: 1,
          fillOpacity: 0.9
        }).addTo(this.mapInstance).bindTooltip(props.troops > 0 ? `+${props.troops}` : '', {
          permanent: false,
          direction: 'top'
        });

        this.markers.push(layer);
      }
    }).addTo(this.mapInstance);

    // Fit bounds to show all provinces (with padding)
    if (features.length > 0 && L.latLngBounds) {
      const coords = features.map(f => f.geometry.coordinates);
      bounds = new L.latLngBounds(coords);
      this.mapInstance.fitBounds(bounds, { padding: [50, 50] });
    } else {
      this.mapInstance.setView([39.8283, -98.5795], 4);
    }
    
    // Determine local player ID for action validation
    const p1Owner = this.lastServerState?.players?.[0]?.ownerId;
    if (p1Owner) {
      this.localPlayerId = p1Owner;
    }
    
    // Update UI with proper state detection
    this.updateUI();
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
    const recruitBtn = document.getElementById('recruit-btn');
    const attackBtn = document.getElementById('attack-btn');
    const endTurnBtn = document.getElementById('end-turn-btn');
    
    if (!provinceActions || !this.lastServerState) return;
    
    // Defensive check: ensure provinces object exists and is not null
    const provincesData = typeof this.lastServerState === 'object' && this.lastServerState ? this.lastServerState.provinces : {};
    if (typeof provincesData !== 'object' || Array.isArray(provincesData)) return;
    
    // Check if we own a province to show actions - defensive filter for missing ownerId property
    const ownedProvinces = Object.keys(provincesData).reduce((acc, key) => {
      const p = provincesData[key];
      const ownerId = p && typeof p === 'object' ? (p.ownerId || null) : null;
      if (ownerId && (ownerId === this.localPlayerId || ownerId.startsWith('ai_'))) {
        acc.push(p);
      }
      return acc;
    }, []);
    
    if (ownedProvinces.length > 0) {
      provinceActions.style.display = 'block';
      
      // Update troop count display
      const troopsDisplay = document.getElementById('troops-display');
      if (troopsDisplay && this.selectedProvinceId) {
        // Defensive: ensure provincesData is a valid object before accessing it
        const prov = typeof provincesData === 'object' && !Array.isArray(provincesData) ? provincesData[this.selectedProvinceId] : null;
        if (prov) {
          troopsDisplay.textContent = `Troops: ${prov.troops || 0}`;
          
          // Phase 2: Recruit button available in idle phase
          if (recruitBtn && this.lastServerState.gameState === 'idle') {
            recruitBtn.disabled = false;
            recruitBtn.title = 'Recruit +1 troop';
          } else if (recruitBtn) {
            recruitBtn.disabled = true;
            recruitBtn.title = 'Can only recruit during idle phase';
          }
          
          // Phase 2: Attack button available in combat phase
          if (attackBtn && this.lastServerState.gameState === 'combat') {
            attackBtn.disabled = false;
            attackBtn.title = 'Attack neighboring province';
            
            // Add neighbor list using provincesData instead of lastServerState.provinces
            const prov = typeof provincesData === 'object' && !Array.isArray(provincesData) ? provincesData[this.selectedProvinceId] : null;
            if (prov && Array.isArray(prov.neighbors)) {
              attackBtn.title = `Attack one of these: ${prov.neighbors.join(', ')}`;
            }
          } else if (attackBtn) {
            attackBtn.disabled = true;
            attackBtn.title = 'Can only attack during combat phase';
          }
          
          // End turn always available (advances day, switches to combat)
          if (endTurnBtn) endTurnBtn.disabled = false;
        }
      }
    } else {
      provinceActions.style.display = 'none';
    }
  }
  
  selectProvince(provinceId) {
    // Deselect any previously selected province
    if (this.selectedProvinceId && this.selectedProvinceId !== provinceId) {
      const prevDiv = document.getElementById('province-name');
      const prevInfo = document.getElementById('troops-display');
      if (prevDiv) {
        prevDiv.textContent = `Province: ${this.selectedProvinceId}`;
      }
      if (prevInfo) prevInfo.textContent = 'Troops: —';
    }
    
    // Select new province
    this.selectedProvinceId = provinceId;
    const prov = this.lastServerState.provinces[provinceId];
    
    if (!prov) return;
    
    const nameEl = document.getElementById('province-name');
    const troopsEl = document.getElementById('troops-display');
    
    if (nameEl) {
      nameEl.textContent = `Province: ${provinceId}`;
    }
    if (troopsEl) {
      troopsEl.textContent = `Troops: ${prov.troops || 0}`;
    }
    
    // Update action panel visibility
    this.updateActionPanel();
  }

  async recruitTroops(provinceId) {
    if (!this.lastServerState || this.lastServerState.gameState !== 'idle') {
      console.log('[App] Cannot recruit - not idle phase');
      return;
    }
    
    try {
      const response = await fetch('/api/actions/recruit', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({provinceId})
      });
      
      const result = await response.json();
      console.log('[App] Recruit result:', result);
      
      if (result.success) {
        this.renderMap(); // Refresh map to show new troop count
      } else {
        console.log('[App] Recruit failed:', result.error);
      }
    } catch (e) {
      console.error('[App] Error recruiting:', e.message);
    }
  }

  async collectResources(provinceId) {
    // Phase 2: Resource collection for economic decisions
    try {
      const response = await fetch('/api/actions/resource', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({provinceId})
      });
      
      const result = await response.json();
      console.log('[App] Resource collection:', result);
      
      if (result.success) {
        // Update troop display to show resources collected
        this.renderMap();
      }
    } catch (e) {
      console.error('[App] Error collecting resources:', e.message);
    }
  }

  async spawnNavalUnit(provinceId, unitType) {
    // Phase 3: Naval unit spawning in ocean provinces
    try {
      const response = await fetch('/api/actions/naval-spawn', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({provinceId, unitType})
      });
      
      const result = await response.json();
      console.log('[App] Naval spawn:', result);
      
      if (result.success) {
        this.renderMap(); // Refresh to show new naval unit
      } else {
        console.log('[App] Naval spawn failed:', result.error);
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
    
    // Recruit button - Phase 2 action
    const recruitBtn = document.getElementById('recruit-btn');
    if (recruitBtn) {
      recruitBtn.addEventListener('click', async () => {
        if (this.selectedProvinceId) {
          await this.recruitTroops(this.selectedProvinceId);
        }
      });
    }
    
    // Resource collection button - Phase 2 action
    const resourceBtn = document.getElementById('resource-btn');
    if (resourceBtn) {
      resourceBtn.addEventListener('click', async () => {
        if (this.selectedProvinceId) {
          await this.collectResources(this.selectedProvinceId);
        }
      });
    }
    
    // Attack button - Phase 2 action
    const attackBtn = document.getElementById('attack-btn');
    if (attackBtn) {
      attackBtn.addEventListener('click', async () => {
        if (this.selectedProvinceId) {
          // Simple test attack - in real game would ask for target
          console.log('[App] Clicked attack on selected province');
          // For now, just log the action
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

  handleCanvasClick(e) {
    console.log('[Canvas] Click at:', e.clientX, e.clientY);
  }
}

// Initialize when DOM is ready - wait for Leaflet to load
let leafletLoaded = false;

async function waitForLeaflet() {
  return new Promise((resolve) => {
    if (typeof L !== 'undefined') {
      resolve();
      return;
    }
    // Check periodically until Leaflet loads
    const checkInterval = setInterval(() => {
      if (typeof L !== 'undefined') {
        clearInterval(checkInterval);
        resolve();
      }
    }, 50);
  });
}

document.addEventListener('DOMContentLoaded', async () => {
  // Wait for Leaflet to load from CDN
  await waitForLeaflet();
  
  const engine = new GameEngine();
  window.GameEngine = { App: App, engine };
  
  if (document.getElementById('map')) {
    const app = new App(engine);
    await app.init();
    window.app = app;
    console.log('[QwenRisk9] DOM loaded and app initialized');
  } else {
    console.warn('[QwenRisk9] No map element found in DOM');
  }
});
