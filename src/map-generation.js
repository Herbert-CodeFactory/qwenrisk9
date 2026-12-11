/**
 * Real World Geographical Map Generation for QwenRisk9
 * Phase 3: Added ocean province generation and naval capabilities
 */

const fs = require('fs');
const path = require('path');

// Map dimensions and cell size constants
const WORLD_WIDTH = 300;
const WORLD_HEIGHT = 180;
const CELL_SIZE = 6;

// Import resource generation module
const ResourceSystem = require('./resource-generation.js');

let COUNTRY_DATA;

function loadCountryData() {
  const geoJsonPath = './src/data/ne_110m_admin_0_countries.geojson';
  
  if (COUNTRY_DATA) return COUNTRY_DATA;
  
  try {
    if (!fs.existsSync(geoJsonPath)) {
      console.warn('Using approximate geography - GeoJSON data not found');
      return loadApproximateData();
    }
    
    const geojson = JSON.parse(fs.readFileSync(geoJsonPath, 'utf8'));
    
    // Check for countryCenters array format (our new GeoJSON)
    if (geojson.countryCenters && Array.isArray(geojson.countryCenters)) {
      COUNTRY_DATA = {};
      // Build object keyed by code with center coordinates and geometry for map-generation.js
      const WORLD_WIDTH = 300;
      const WORLD_HEIGHT = 180;
      for (const cc of geojson.countryCenters) {
        const countryId = cc.code.toUpperCase();
        
        // Use the enhanced geometry we added if available, otherwise create simple square
        let polygonData;
        if (Array.isArray(cc.geometry) && cc.geometry.length > 0) {
          // Our enhanced GeoJSON format - transform polygon from WGS84 to screen coordinates
          const centerX = cc.x * WORLD_WIDTH - 15;
          const centerY = cc.y * WORLD_HEIGHT - 12;
          // Transform each vertex point from WGS84 range [0,1] to screen space [0,300]x[0,180]
          polygonData = cc.geometry.map(pt => ({
            x: centerX + (pt.x || pt.lng) * CELL_SIZE,  // Small offset around center
            y: centerY + (pt.y || pt.lat) * CELL_SIZE   // Small offset around center
          }));
        } else {
          // Fallback: simple square polygon
          const centerX = cc.x * 300 - 15;
          const centerY = cc.y * 180 - 12;
          polygonData = [
            { x: centerX + 18, y: centerY - 8 },
            { x: centerX + 30, y: centerY - 15 },
            { x: centerX + 60, y: centerY - 20 },
            { x: centerX + 75, y: centerY },
            { x: centerX + 72, y: centerY + 8 },
            { x: centerX + 68, y: centerY + 18 },
            { x: centerX + 38, y: centerY + 20 },
            { x: centerX + 18, y: centerY }
          ];
        }
        
        COUNTRY_DATA[countryId] = {
          id: countryId,
          name: cc.name || cc.code.replace(/_/g, '_'),
          geometry: polygonData,
          population: Math.floor(Math.random() * 2e8) + 1e6
        };
      }
      console.log(`Loaded ${Object.keys(COUNTRY_DATA).length} countries from GeoJSON`);
      return COUNTRY_DATA;
    }
    
    // Old format: load from features array
    COUNTRY_DATA = {};
    for (const feature of geojson.features) {
      const countryId = feature.properties.ADM || feature.properties.ISO_A2;
      if (countryId && feature.geometry.type === 'Polygon') {
        const outerRing = feature.geometry.coordinates[0];
        COUNTRY_DATA[countryId.toUpperCase()] = {
          id: countryId.toUpperCase(),
          name: feature.properties.ADM,
          geometry: simplifyPolygon(outerRing),
          population: feature.properties.POP_EST || 1e6
        };
      } else if (feature.geometry.type === 'MultiPolygon') {
        const firstPart = feature.geometry.coordinates[0][0];
        COUNTRY_DATA[countryId.toUpperCase()] = {
          id: countryId.toUpperCase(),
          name: feature.properties.ADM,
          geometry: simplifyPolygon(firstPart),
          population: feature.properties.POP_EST || 1e6
        };
      }
    }
    
    console.log(`Loaded ${Object.keys(COUNTRY_DATA).length} countries from GeoJSON`);
    return COUNTRY_DATA;
  } catch (error) {
    console.warn('Failed to load GeoJSON, using approximate data:', error.message);
    return loadApproximateData();
  }
}

function simplifyPolygon(ring) {
  const EPSILON = 0.5;
  const simplified = ring.slice();
  
  if (ring.length > 100) {
    const step = Math.floor(ring.length / 2);
    simplified.splice(0, step);
    for (let i = step; i < ring.length - 4; i += step) {
      simplified.push(ring[i]);
    }
    simplified.push(ring[ring.length - 1]);
  }
  
  return simplified.map(coord => ({ x: coord[0], y: coord[1] }));
}

function generateInitialMapWithRealData() {
  let countries;
  
  // Load GeoJSON data from the module-level function
  try {
    const countryData = loadCountryData();
    if (countryData && typeof countryData === 'object' && Array.isArray(countryData) === false) {
      countries = countryData;
    } else {
      console.warn('GeoJSON data not available or invalid format');
      return generateInitialMapFromCountryCenters(loadApproximateData());
    }
  } catch (e) {
    console.warn('Error loading GeoJSON:', e.message);
    return generateInitialMapFromCountryCenters(loadApproximateData());
  }
  
  const provinces = {};
  
  // If GeoJSON loaded successfully (object format), process each country
  if (countries && typeof countries === 'object' && Array.isArray(countries) === false) {
    for (const [countryId, country] of Object.entries(countries)) {
      if (!country.geometry || country.geometry.length === 0) continue;
      
      const polygon = country.geometry;
      const idPrefix = country.id.toLowerCase().replace(/[^a-z0-9]/g, '_');
      
      const centerX = polygon.reduce((sum, pt) => sum + pt.x, 0) / polygon.length;
      const centerY = polygon.reduce((sum, pt) => sum + pt.y, 0) / polygon.length;
      
      const xOffset = centerX * 300 / 360;
      const yOffset = centerY * 180 / 180;
      
      const provinceCount = Math.min(4, Math.max(1, Math.floor(country.geometry.length / 5)));
      
      for (let i = 0; i < provinceCount; i++) {
        const pid = `${idPrefix}_${i}`;
        
        const startIndex = Math.floor((polygon.length / provinceCount) * i);
        const endIndex = Math.min(polygon.length, startIndex + 15);
        
        const samplePoints = [];
        for (let j = startIndex; j < endIndex; j += 2) {
          if (j < polygon.length) {
            samplePoints.push({
              x: xOffset + (polygon[j].x - centerX),
              y: yOffset + (polygon[j].y - centerY)
            });
          }
        }
        
        if (samplePoints.length > 0) {
          samplePoints.push(samplePoints[0]);
        } else {
          samplePoints.push({ x: xOffset, y: yOffset });
        }
        
        const avgLat = country.geometry.reduce((sum, pt) => sum + pt.y, 0) / 
                       (country.geometry.length || 1);
        const avgLon = country.geometry.reduce((sum, pt) => sum + pt.x, 0) / 
                        (country.geometry.length || 1);
        
        let terrain = 'plains';
        if (Math.abs(avgLat) > 45) terrain = 'mountain';
        else if ((avgLon > 35 && avgLon < 60) && avgLat > 20) terrain = 'desert';
        else if (avgLat > 10 && avgLat < 30 && Math.abs(avgLon) < 80) terrain = 'jungle';
        
        const capital = i === 0;
        
        provinces[pid] = {
          provinceId: pid,
          countryId: idPrefix.toUpperCase(),
          ownerId: null,
          capital,
          terrain,
          neighbors: [], // Will be populated after all provinces created
          x: xOffset + (polygon[startIndex]?.x || centerX),
          y: yOffset + (polygon[startIndex]?.y || centerY),
          radius: 15,
          vertices: polygon.slice(startIndex, endIndex + 1).map(pt => ({
            x: xOffset + (pt.x - centerX),
            y: yOffset + (pt.y - centerY)
          })),
          troops: capital ? Math.floor(Math.random() * 3) + 1 : 0,
          resources: {} // Resource levels (minerals, fuel, tech, rare)
        };
      }
    }
    
    // Build adjacency graph by checking geographic proximity
    const provinceList = Object.values(provinces);
    for (let i = 0; i < provinceList.length; i++) {
      const p1 = provinceList[i];
      if (!p1 || !p1.neighbors) continue;
      
      for (let j = i + 1; j < provinceList.length; j++) {
        const p2 = provinceList[j];
        if (!p2) continue;
        
        // Calculate center points
        const p1Center = { x: p1.x, y: p1.y };
        const p2Center = { x: p2.x, y: p2.y };
        
        // Distance threshold (smaller values = more neighbors)
        const distanceThreshold = 40;
        const dx = p1Center.x - p2Center.x;
        const dy = p1Center.y - p2Center.y;
        const distSq = dx * dx + dy * dy;
        
        if (distSq < distanceThreshold * distanceThreshold) {
          // Add bidirectional adjacency
          if (!p1.neighbors.includes(p2.provinceId)) {
            p1.neighbors.push(p2.provinceId);
          }
          if (!p2.neighbors.includes(p1.provinceId)) {
            p2.neighbors.push(p1.provinceId);
          }
        }
      }
    }
    
    return provinces;
  } else {
    console.warn('Using approximate geography - GeoJSON not available');
    const countryCenters = loadApproximateData();
    return generateInitialMapFromCountryCenters(countryCenters);
  }
}

function generateInitialMapFromCountryCenters(countryCenters) {
  const WORLD_WIDTH = 300;
  const WORLD_HEIGHT = 180;
  let CELL_SIZE = 6;

  let provinces = {};
  
  for (let i = 0; i < countryCenters.length; i++) {
    const cc = countryCenters[i];
    if (!cc) continue;
    
    const code = cc.code.replace(/_/g, '_');
    const radius = 30 + Math.random() * 15;
    const vertices = [];
    
    for (let angle = 0; angle < 2 * Math.PI; angle += 0.5) {
      const irregularity = 0.1 * Math.sin(i * 3 + angle * 7);
      const x = cc.x * WORLD_WIDTH + radius * Math.cos(angle) * (1 + irregularity);
      const y = cc.y * WORLD_HEIGHT + radius * Math.sin(angle) * (1 + irregularity);
      vertices.push({ x, y });
    }
    
    vertices.push({ x: vertices[0].x, y: vertices[0].y });
    
    const provinceCount = 4;
    const provincesForThisCountry = {};
    
    for (let p = 0; p < provinceCount; p++) {
      const pid = `${code}_${p}`;
      
      const startAngle = (p / provinceCount) * 2 * Math.PI;
      const sampleIndices = [];
      for (let idx = Math.floor(startAngle / 0.5); idx < vertices.length - 4; idx += 1) {
        sampleIndices.push(idx % vertices.length);
      }
      
      const simplifiedVertices = [vertices[0], ...sampleIndices.slice(0, 8).map(idx => vertices[idx])];
      
      let terrain = 'plains';
      if (cc.y < 0.2 || cc.y > 0.7) terrain = 'mountain';
      else if ((cc.x > 0.35 && cc.x < 0.45) && (cc.y > 0.44 && cc.y < 0.48)) terrain = 'desert';
      else if (cc.x > 0.65 && cc.x < 0.72 && (cc.y > 0.52 && cc.y < 0.60)) terrain = 'jungle';
      
      const capital = p === 0;
      
      provincesForThisCountry[pid] = {
        provinceId: pid,
        countryId: code.toUpperCase(),
        ownerId: null,
        capital,
        terrain,
        neighbors: [], // Will be populated after all provinces created
        x: cc.x * WORLD_WIDTH + Math.random() * CELL_SIZE,
        y: cc.y * WORLD_HEIGHT + Math.random() * CELL_SIZE,
        radius: CELL_SIZE * 2.5,
        vertices: simplifiedVertices,
        troops: capital ? Math.floor(Math.random() * 3) + 1 : 0,
        resources: {} // Resource levels (minerals, fuel, tech, rare)
      };
    }
    
    Object.assign(provinces, provincesForThisCountry);

    // Build adjacency graph by checking geographic proximity
    const provinceList = Object.values(provinces);
    for (let i = 0; i < provinceList.length; i++) {
      const p1 = provinceList[i];
      if (!p1 || !p1.neighbors) continue;
      
      for (let j = i + 1; j < provinceList.length; j++) {
        const p2 = provinceList[j];
        if (!p2) continue;
        
        // Calculate center points
        const p1Center = { x: p1.x, y: p1.y };
        const p2Center = { x: p2.x, y: p2.y };
        
        // Distance threshold (smaller values = more neighbors)
        const distanceThreshold = 50; // Increased slightly for illustrative map
        const dx = p1Center.x - p2Center.x;
        const dy = p1Center.y - p2Center.y;
        const distSq = dx * dx + dy * dy;
        
        if (distSq < distanceThreshold * distanceThreshold) {
          // Add bidirectional adjacency
          if (!p1.neighbors.includes(p2.provinceId)) {
            p1.neighbors.push(p2.provinceId);
          }
          if (!p2.neighbors.includes(p1.provinceId)) {
            p2.neighbors.push(p1.provinceId);
          }
        }
      }
    }
    
    return provinces;
  }
  
  // Apply resource generation after map is built
  const provinceIds = Object.keys(provinces).sort();
  const resourceAssignments = ResourceSystem.assignResourcesToProvinces(provinceIds);
  
  for (const [pid, resources] of Object.entries(resourceAssignments)) {
    if (provinces[pid]) {
      provinces[pid].resources = resources;
    }
  }

  // Phase 3: Ocean provinces generation disabled - will re-enable in future iterations
  return provinces;
}

function loadApproximateData() {
  const countryCenters = [
    { code: 'usa', x: 0.50, y: 0.32 },
    { code: 'canada', x: 0.45, y: 0.28 },
    { code: 'mexico', x: 0.55, y: 0.36 },
    { code: 'cuba', x: 0.54, y: 0.39 },
    { code: 'jamaica', x: 0.53, y: 0.41 },
    { code: 'haiti', x: 0.55, y: 0.39 },
    { code: 'puerto_rico', x: 0.54, y: 0.40 },
    { code: 'dominica', x: 0.56, y: 0.38 },
    { code: 'brazil', x: 0.75, y: 0.62 },
    { code: 'argentina', x: 0.82, y: 0.68 },
    { code: 'chile', x: 0.90, y: 0.63 },
    { code: 'peru', x: 0.78, y: 0.58 },
    { code: 'colombia', x: 0.72, y: 0.54 },
    { code: 'venezuela', x: 0.73, y: 0.52 },
    { code: 'ecuador', x: 0.77, y: 0.61 },
    { code: 'bolivia', x: 0.78, y: 0.64 },
    { code: 'uk', x: 0.23, y: 0.33 },
    { code: 'ireland', x: 0.21, y: 0.33 },
    { code: 'france', x: 0.27, y: 0.38 },
    { code: 'spain', x: 0.21, y: 0.36 },
    { code: 'italy', x: 0.25, y: 0.40 },
    { code: 'germany', x: 0.28, y: 0.37 },
    { code: 'poland', x: 0.29, y: 0.36 },
    { code: 'netherlands', x: 0.25, y: 0.35 },
    { code: 'belgium', x: 0.25, y: 0.37 },
    { code: 'sweden', x: 0.24, y: 0.28 },
    { code: 'norway', x: 0.20, y: 0.26 },
    { code: 'finland', x: 0.18, y: 0.30 },
    { code: 'denmark', x: 0.23, y: 0.34 },
    { code: 'portugal', x: 0.19, y: 0.36 },
    { code: 'greek', x: 0.24, y: 0.42 },
    { code: 'russia', x: 0.22, y: 0.32 },
    { code: 'belarus', x: 0.24, y: 0.33 },
    { code: 'ukraine', x: 0.26, y: 0.35 },
    { code: 'moldova', x: 0.27, y: 0.36 },
    { code: 'estonia', x: 0.21, y: 0.29 },
    { code: 'latvia', x: 0.22, y: 0.29 },
    { code: 'lithuania', x: 0.23, y: 0.29 },
    { code: 'egypt', x: 0.33, y: 0.45 },
    { code: 'algeria', x: 0.31, y: 0.48 },
    { code: 'libya', x: 0.35, y: 0.46 },
    { code: 'tunisia', x: 0.32, y: 0.44 },
    { code: 'morocco', x: 0.30, y: 0.44 },
    { code: 'nigeria', x: 0.36, y: 0.52 },
    { code: 'ghana', x: 0.37, y: 0.53 },
    { code: 'senegal', x: 0.35, y: 0.51 },
    { code: 'mali', x: 0.34, y: 0.50 },
    { code: 'kenya', x: 0.39, y: 0.54 },
    { code: 'ethiopia', x: 0.37, y: 0.51 },
    { code: 'somalia', x: 0.40, y: 0.52 },
    { code: 'south_africa', x: 0.37, y: 0.62 },
    { code: 'zimbabwe', x: 0.36, y: 0.59 },
    { code: 'mozambique', x: 0.38, y: 0.60 },
    { code: 'tanzania', x: 0.38, y: 0.55 },
    { code: 'saudi_arabia', x: 0.38, y: 0.48 },
    { code: 'iraq', x: 0.36, y: 0.49 },
    { code: 'iran', x: 0.41, y: 0.50 },
    { code: 'turkey', x: 0.28, y: 0.46 },
    { code: 'israel', x: 0.37, y: 0.47 },
    { code: 'syria', x: 0.35, y: 0.49 },
    { code: 'yemen', x: 0.39, y: 0.52 },
    { code: 'oman', x: 0.43, y: 0.51 },
    { code: 'jordan', x: 0.36, y: 0.48 },
    { code: 'china', x: 0.66, y: 0.40 },
    { code: 'japan', x: 0.95, y: 0.41 },
    { code: 'hawaii', x: -160, y: 20 },
    { code: 'mongolia', x: 0.48, y: 0.36 },
    { code: 'india', x: 0.70, y: 0.50 },
    { code: 'pakistan', x: 0.61, y: 0.49 },
    { code: 'bengal', x: 0.68, y: 0.52 },
    { code: 'srilanka', x: 0.72, y: 0.53 },
    { code: 'vietnam', x: 0.69, y: 0.47 },
    { code: 'thailand', x: 0.67, y: 0.46 },
    { code: 'indonesia', x: 0.73, y: 0.57 },
    { code: 'philippines', x: 0.88, y: 0.48 },
    { code: 'myanmar', x: 0.69, y: 0.48 },
    { code: 'afghanistan', x: 0.58, y: 0.49 },
    { code: 'tajikistan', x: 0.49, y: 0.47 },
    { code: 'kyrgyzstan', x: 0.46, y: 0.45 },
    { code: 'uzbekistan', x: 0.47, y: 0.46 },
    { code: 'turkmenistan', x: 0.45, y: 0.48 },
    { code: 'north_korea', x: 0.92, y: 0.39 },
    { code: 'south_korea', x: 0.94, y: 0.39 }
  ];
  
  return countryCenters;
}

/** Phase 3: Generate ocean provinces for naval movement */
/** Phase 3: Add ocean provinces for naval movement */
/** Uses static defaults - does not depend on countryCenters being in scope */
function addOceanProvinces(provinceCollection) {
  const states = ['alaska', 'hawaii'];
  const hawaiiDefault = { x: -160, y: 20 }; // Static fallback

  for (const state of states) {
    // Add ocean province to the north/west of each state
    if (!provinceCollection[`ocean_${state.replace('-', '_')}_north`]) {
      provinceCollection[`ocean_${state.replace('-', '_')}_north`] = {
        provinceId: `ocean_${state.replace('-', '_')}_north`,
        x: -150,  // West of Alaska
        y: 68,    // North of Alaska
        countryId: 'ocean',
        neighbors: ['alaska'],
        capital: false,
        terrain: 'ocean',
        troops: 0,
        radius: 25,
        state: 'idle'  // Idle until connected via naval routes
      };
    }
    
    if (!provinceCollection[`ocean_${state.replace('-', '_')}_south`]) {
      provinceCollection[`ocean_${state.replace('-', '_')}_south`] = {
        provinceId: `ocean_${state.replace('-', '_')}_south`,
        x: -150,  // West of Alaska
        y: 38,    // South of Alaska
        countryId: 'ocean',
        neighbors: ['alaska'],
        capital: false,
        terrain: 'ocean',
        troops: 0,
        radius: 25,
        state: 'idle'
      };
    }
    
    if (!provinceCollection[`ocean_${state.replace('-', '_')}_east`]) {
      provinceCollection[`ocean_${state.replace('-', '_')}_east`] = {
        provinceId: `ocean_${state.replace('-', '_')}_east`,
        x: -130,  // East of Alaska
        y: 68,    // North of Alaska  
        countryId: 'ocean',
        neighbors: ['alaska'],
        capital: false,
        terrain: 'ocean',
        troops: 0,
        radius: 25,
        state: 'idle'
      };
    }
    
    if (!provinceCollection[`ocean_${state.replace('-', '_')}_south_east`]) {
      provinceCollection[`ocean_${state.replace('-', '_')}_south_east`] = {
        provinceId: `ocean_${state.replace('-', '_')}_south_east`,
        x: -130,  // East of Alaska
        y: 38,    // South of Alaska
        countryId: 'ocean',
        neighbors: ['alaska'],
        capital: false,
        terrain: 'ocean',
        troops: 0,
        radius: 25,
        state: 'idle'
      };
    }
  }
  
  // Add Pacific Ocean provinces near Hawaii (uses static fallback)
  for (let dir_idx = 0; dir_idx < 4; dir_idx++) {
    const dirs = ['north', 'south', 'east', 'west'];
    const dir = dirs[dir_idx];
    const provId = `ocean_hawaii_${dir}`;
    if (!provinceCollection[provId]) {
      const xOffset = dir === 'east' ? 3 : dir === 'west' ? -3 : 0;
      const yOffset = dir === 'north' ? -2 : dir === 'south' ? 2 : 0;
      
      provinceCollection[provId] = {
        provinceId: provId,
        x: hawaiiDefault.x + xOffset,
        y: hawaiiDefault.y + yOffset,
        countryId: 'ocean',
        neighbors: ['hawaii'],
        capital: false,
        terrain: 'ocean',
        troops: 0,
        radius: 25,
        state: 'idle'
      };
    }
  }
  
  return provinceCollection;
}

/** Phase 3: Add naval unit support */
function configureNavalUnits() {
  // Naval units can traverse ocean provinces and attack coastal defenses
  const NAVAIL_TYPES = {
    CORVETTE: {
      id: 'corvette',
      name: 'Corvette',
      cost: 20,
      combatPower: 3,
      speed: 2.5,  // Faster than infantry on ocean
      range: 4      // Can attack from ocean provinces
    },
    DESTROYER: {
      id: 'destroyer',
      name: 'Destroyer', 
      cost: 50,
      combatPower: 8,
      speed: 3.5,
      range: 5
    },
    CARRIER: {
      id: 'carrier',
      name: 'Air Carrier',
      cost: 100,
      combatPower: 20,
      speed: 4,
      range: 8,
      canAttackFromOcean: true  // Can attack land from ocean
    }
  };
  
  return NAVAIL_TYPES;
}

module.exports = {
  loadCountryData,
  simplifyPolygon,
  generateInitialMapWithRealData,
  addOceanProvinces,
  configureNavalUnits,
  loadApproximateData,
  generateInitialMap: function() {
    // Use real map generation which handles both GeoJSON and approximate data
    // with proper adjacency building in both paths
    return generateInitialMapWithRealData();
  }
};
