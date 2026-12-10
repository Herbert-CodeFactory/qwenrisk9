// QwenRisk9 Frontend Application - HTTP API Multiplayer (Phase 1)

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

    // Initialize Leaflet map if not already initialized
    if (!this.mapInstance) {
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

      // Add zoom control
      L.control.zoom({ position: 'topright' }).addTo(this.mapInstance);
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
          radius: province.radius || 12
        },
        geometry: {
          type: 'Point',
          coordinates: [province.x || -98.5795, province.y || 39.8283]
        }
      };

      features.push(feature);

      // Store marker info for later click handling
      feature.markerId = `${provinceId}`;
    }

    // Add features as popup-enabled circles
    const circleFeatures = L.geoJSON(features, {
      style: feature => ({
        fillColor: feature.properties.fillColor || '#95a5a6',
        color: '#34495e',
        weight: 1.5,
        opacity: 0.8,
        fillOpacity: province.ownerId ? 0.6 : 0.3
      }),
      onEachFeature(feature, layer) {
        const props = feature.properties;

        // Popup with info
        layer.bindPopup(`
          <strong>Province: ${props.provinceId}</strong><br/>
          ${props.ownerId ? `<strong>Owned by:</strong> ${props.ownerId}<br/>` : '<strong>Status:</strong> Unclaimed<br>'}
          <strong>Troops:</strong> ${props.troops || 0}
        `);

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

    // Add tooltip on hover
    L.on('mouseover', function (e) {
      const target = e.target;
      const popup = target.getBounds ? target.getBounds() : null;
      
      if (popup) {
        document.getElementById('tooltip').style.display = 'none';
      }
    });

    // Update UI
    this.updateUI();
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
  
  const app = new GameApp();
  window.app = app;
  
  if (document.getElementById('map')) {
    app.init();
  }
});
