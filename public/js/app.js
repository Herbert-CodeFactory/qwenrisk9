// QwenRisk9 Frontend Application - HTTP API Multiplayer (Phase 4)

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

    // Create GameEngine first
    const GameEngineClass = window.GameEngine || window.GameEngine_GameEngine;
    if (!GameEngineClass) {
      console.error('[GameApp] GameEngine class not found');
      return;
    }

    this.engine = new GameEngineClass();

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
    console.log('[GameApp] renderMap called, mapInstance:', !!this.mapInstance);
    
    // Skip if no map container exists
    const mapContainer = document.getElementById('map');
    if (!mapContainer) {
      console.error('[GameApp] Map container not found');
      return;
    }
    if (!this.lastServerState) {
      console.error('[GameApp] No server state loaded');
      return;
    }

    // Clean up existing markers first
    this.cleanupMarkers();

    try {
      // Initialize map only if instance doesn't exist
      if (!this.mapInstance) {
        console.log('[GameApp] Creating new Leaflet map instance...');
        this.mapInstance = L.map('map', {
          zoomControl: false,
          attributionControl: true
        }).setView([39.8283, -98.5795], 4);

        console.log('[GameApp] Adding tile layer...');
        L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
          attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
          subdomains: 'abcd',
          maxZoom: 19
        }).addTo(this.mapInstance);

        // Custom control for zoom buttons  
        L.control.zoom({ position: 'topright' }).addTo(this.mapInstance);

        // Province info panel control (simplified)
        const mapInfoPanel = L.control({ position: 'bottomleft' });
        mapInfoPanel.onAdd = function(map) {
          const div = L.DomUtil.create('div', 'qwenrisk9-map-info');
          div.style.cssText = `background: rgba(255, 255, 255, 0.95); border: 1px solid #ccc; padding: 8px; font-family: sans-serif; font-size: 11px; min-width: 180px; box-shadow: 0 2px 4px rgba(0,0,0,0.2);`;
          div.innerHTML = '<strong>QwenRisk9</strong><br>A world conquest game';
          return div;
        };
        mapInfoPanel.addTo(this.mapInstance);
      }

      // Build and render provinces directly as circles (simpler approach)
      const features = [];
      for (const [provinceId, province] of Object.entries(this.lastServerState.provinces)) {
        if (!province || !province.x) continue;

        const country = province.countryId || 'neutral';
        let fillColor = '#95a5a6';

        // Ocean gets blue coloring
        if (province.terrain === 'ocean') {
          fillColor = '#3498db';
        }

        // Apply owner colors if players exist
        const players = this.lastServerState.players || [];
        if (players.length > 0) {
          const p1Owner = players[0]?.ownerId || '';
          const p2Owner = players[1]?.ownerId || '';
          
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

      console.log(`[GameApp] Building GeoJSON with ${features.length} provinces`);

      // Add all markers directly to map (not via onEachFeature)
      if (features.length > 0) {
        const geoJson = L.geoJSON(features, {
          style: feature => ({
            fillColor: feature.properties.fillColor || '#95a5a6',
            color: '#34495e', weight: 1.5, opacity: 0.8,
            fillOpacity: feature.properties.ownerId ? 0.6 : 0.3
          })
        });

        // Add click handlers and popups to each layer individually
        const layers = geoJson.getLayers();
        console.log(`[GameApp] Adding ${layers.length} marker layers to map`);
        
        for (let i = 0; i < layers.length; i++) {
          const layer = layers[i];
          const props = layer.feature.properties;

          // Popup with info
          if (layer.bindPopup) {
            try {
              layer.bindPopup(`
                <strong>Province: ${props.provinceId}</strong><br/>
                ${props.terrain ? `<strong>Terrain:</strong> ${props.terrain.toUpperCase()}<br/>` : ''}
                ${props.ownerId ? `<strong>Owned by:</strong> ${props.ownerId}<br/>` : '<strong>Status:</strong> Unclaimed<br>'}
                <strong>Troops:</strong> ${props.troops || 0}
              `);
            } catch (e) {
              console.error('[GameApp] Error binding popup:', e.message);
            }
          }

          // Click handler for province selection
          if (layer.on) {
            try {
              layer.on('click', (e) => {
                const ownerId = props.ownerId;
                if (ownerId && !ownerId.startsWith('ai_') && this.localPlayerId && ownerId !== this.localPlayerId) {
                  console.log('[App] Cannot select opponent province');
                  return;
                }
                this.selectProvince(props.provinceId);
              });
            } catch (e) {
              console.error('[GameApp] Error adding click handler:', e.message);
            }
          }

          // Add troop count marker (outside of feature loop to avoid issues)
          if (props.radius > 0 && L.circleMarker && layer.getLatLng) {
            try {
              const coords = layer.getLatLng();
              const circle = L.circleMarker(coords, {
                radius: props.radius || 8, 
                fillColor: '#ffffff', 
                color: '#2c3e50', 
                weight: 1, 
                fillOpacity: 0.9
              }).addTo(this.mapInstance);
              
              if (props.troops > 0 && circle.bindTooltip) {
                try {
                  circle.bindTooltip(`+${props.troops}`, { permanent: false, direction: 'top' });
                } catch (e) {
                  // Ignore tooltip errors
                }
              }
              
              this.markers.push(circle);
            } catch (err) {
              console.error('[GameApp] Failed to add troop marker:', err.message);
            }
          }
        }

        // Add the geoJSON layer to map using addTo
        if (geoJson.addTo && this.mapInstance) {
          geoJson.addTo(this.mapInstance);
        }
      }

      // Fit bounds to show all provinces
      if (features.length > 0 && L.latLngBounds) {
        try {
          const coords = features.map(f => f.geometry.coordinates);
          const bounds = new L.latLngBounds(coords);
          this.mapInstance.fitBounds(bounds, { padding: [50, 50] });
          console.log('[GameApp] Map bounds fitted to all provinces');
        } catch (e) {
          console.error('[GameApp] Error fitting bounds:', e.message);
        }
      } else if (this.mapInstance && this.mapInstance.setView) {
        this.mapInstance.setView([39.8283, -98.5795], 4);
      }

    } catch (err) {
      console.error('[GameApp] Failed to render map:', err.message);
      // Fallback view if error
      if (this.mapInstance && this.mapInstance.setView) {
        this.mapInstance.setView([39.8283, -98.5795], 4);
      }
    }

    console.log('[GameApp] renderMap completed');

    // Determine local player ID for action validation
    const players = this.lastServerState?.players || [];
    if (players.length > 0) {
      this.localPlayerId = players[0]?.ownerId;
    }

    this.updateUI();
  }

  cleanupMarkers() {
    // Remove all existing markers
    this.markers.forEach(marker => {
      if (marker && typeof marker.remove === 'function') {
        try {
          marker.remove();
        } catch (e) {
          console.error('[GameApp] Error removing marker:', e.message);
        }
      }
    });
    this.markers = [];
  }

  zoomIn() {
    if (this.mapInstance && this.mapInstance.zoomTo) {
      this.zoomLevel = Math.min(this.maxZoom, this.zoomLevel + 1);
      const currentCenter = this.mapInstance.getCenter();
      setTimeout(() => {
        this.mapInstance.setView([currentCenter.lat, currentCenter.lng], this.zoomLevel);
      }, 500);
    }
  }

  zoomOut() {
    if (this.mapInstance && this.mapInstance.zoomTo) {
      this.zoomLevel = Math.max(this.minZoom, this.zoomLevel - 1);
      const currentCenter = this.mapInstance.getCenter();
      setTimeout(() => {
        this.mapInstance.setView([currentCenter.lat, currentCenter.lng], this.zoomLevel);
      }, 500);
    }
  }

  zoomFit() {
    if (this.mapInstance) {
      try {
        const bounds = this.mapInstance.getBounds();
        const southLat = bounds.getSouth().lat;
        const westLng = bounds.getWest().lng;
        const northLat = bounds.getNorth().lat;
        const eastLng = bounds.getEast().lng;
        
        if (L.latLngBounds) {
          this.mapInstance.fitBounds(new L.latLngBounds([
            [southLat, westLng],
            [northLat, eastLng]
          ]), { padding: [50, 50] });
        } else {
          const center = this.mapInstance.getCenter();
          this.mapInstance.setView([center.lat, center.lng], 3);
        }
      } catch (e) {
        console.error('[App] zoomFit error:', e.message);
      }
    }
  }

  selectProvince(provinceId) {
    this.selectedProvinceId = provinceId;
    this.updateUI();
  }

  updateUI() {
    if (!this.lastServerState) return;

    // Update turn display
    const turnDisplay = document.getElementById('turn-display');
    if (turnDisplay) turnDisplay.textContent = `Turn: ${this.lastServerState.turn || '—'}`;

    // Update day display
    const dayDisplay = document.getElementById('day-display');
    if (dayDisplay) dayDisplay.textContent = `Day: ${this.lastServerState.day || '—'}`;

    // Update game state display
    const gameStateDisplay = document.getElementById('game-state-display');
    if (gameStateDisplay) {
      const statusText = this.lastServerState.gameState === 'idle' ? 'Recruitment Phase' : 
                        this.lastServerState.gameState === 'combat' ? 'Combat Phase' : 
                        'Unknown';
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
        <p>Map Size: Simplified prototype</p>
      `;
    }
  }

  toggleActionButtons() {
    const actionsPanel = document.getElementById('province-actions');
    if (!actionsPanel) return;

    // Enable/disable buttons based on current phase and player ownership
    const players = this.lastServerState.players || [];
    const localPlayerId = this.localPlayerId || (players[0]?.ownerId);
    
    const actionButtons = actionsPanel.querySelectorAll('button');
    actionButtons.forEach(btn => {
      // Disable all buttons for opponent provinces or if no province selected
      if (!this.selectedProvinceId) {
        btn.disabled = true;
      } else if (localPlayerId && !btn.id.includes('end-turn-btn')) {
        const prov = this.lastServerState.provinces[this.selectedProvinceId];
        // Enable buttons for own provinces only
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
    // Placeholder for unit deployment logic
  }
}

// Export to global window object
window.GameApp = GameApp;
