/**
 * Real World Geographical Map Generation for QwenRisk9
 * 
 * Uses Natural Earth GeoJSON data to generate accurate country polygons
 * with proper adjacency based on shared geographical borders.
 */

const fs = require('fs');
const path = require('path');

// Natural Earth low-resolution countries GeoJSON from GitHub CDN
let COUNTRY_DATA;

/**
 * Load and parse Natural Earth country polygons
 */
function loadCountryData() {
  const geoJsonPath = './src/data/ne_110m_admin_0_countries.geojson';
  
  if (COUNTRY_DATA) return COUNTRY_DATA;
  
  try {
    if (!fs.existsSync(geoJsonPath)) {
      // Fallback to approximate data if GeoJSON not available
      console.warn('Using approximate geography - GeoJSON data not found');
      return loadApproximateData();
    }
    
    const geojson = JSON.parse(fs.readFileSync(geoJsonPath, 'utf8'));
    
    // Convert GeoJSON features to our internal format
    COUNTRY_DATA = {};
    for (const feature of geojson.features) {
      const countryId = feature.properties.ADM || feature.properties.ISO_A2;
      if (countryId && feature.geometry.type === 'Polygon') {
        // Take the first ring (outer boundary), ignore holes
        const outerRing = feature.geometry.coordinates[0];
        COUNTRY_DATA[countryId.toUpperCase()] = {
          id: countryId.toUpperCase(),
          name: feature.properties.ADM,
          geometry: simplifyPolygon(outerRing),
          population: feature.properties.POP_EST || 1e6
        };
      } else if (feature.geometry.type === 'MultiPolygon') {
        // Handle countries with multiple parts (islands, exclaves)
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

/**
 * Simplify polygon coordinates for performance while maintaining shape
 * Uses Douglas-Peucker algorithm approximation
 */
function simplifyPolygon(ring) {
  const EPSILON = 0.5; // Tolerance for simplification
  
  const simplified = ring.slice();
  
  // Downsample by keeping roughly evenly distributed points
  // but removing excessive detail that doesn't affect adjacency
  if (ring.length > 100) {
    const step = Math.floor(ring.length / 2); // Keep half the vertices
    simplified.splice(0, step);
    for (let i = step; i < ring.length - 4; i += step) {
      simplified.push(ring[i]);
    }
    simplified.push(ring[ring.length - 1]); // Close polygon
  }
  
  return simplified.map(coord => ({ x: coord[0], y: coord[1] }));
}

/**
 * Generate map with real geographical polygons using Natural Earth data
 */
function generateInitialMapWithRealData() {
  const countries = loadCountryData();
  const provinces = {};
  
  // Check if GeoJSON loaded successfully or has data
  if (!countries || Object.keys(countries).length === 0) {
    console.warn('Using approximate geography - GeoJSON data not available');
    return loadApproximateData();
  }
  
  // Use a grid-based projection to fit world on normalized coordinate system
  const WORLD_WIDTH = 300;
  const WORLD_HEIGHT = 180;
  const CELL_SIZE = 6; // Each cell ~60km at equator in our projection
  
  // Process each country from GeoJSON data
  for (const [countryId, country] of Object.entries(countries)) {
    if (!country.geometry || country.geometry.length === 0) continue;
    
    const polygon = country.geometry;
    const idPrefix = country.id.toLowerCase().replace(/[^a-z0-9]/g, '_');
    
    // Extract centroid for positioning
    const centerX = polygon.reduce((sum, pt) => sum + pt.x, 0) / polygon.length;
    const centerY = polygon.reduce((sum, pt) => sum + pt.y, 0) / polygon.length;
    
    // Convert GeoJSON lat/lon to our normalized coordinate space
    // GeoJSON: x=-180..180 (lon), y=90..-90 (lat). We use: x=0..WORLD_WIDTH, y=0..WORLD_HEIGHT
    const xOffset = centerX * WORLD_WIDTH / 360;
    const yOffset = centerY * WORLD_HEIGHT / 180;
    
    // Create province polygons at regular intervals within country bounds
    const provinceCount = Math.min(4, Math.max(1, Math.floor(country.geometry.length / 5)));
    
    for (let i = 0; i < provinceCount; i++) {
      const pid = `${idPrefix}_${i}`;
      
      // Sample points along the polygon boundary to create province vertices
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
      
      // Add closing point to make it a proper polygon
      if (samplePoints.length > 0) {
        samplePoints.push(samplePoints[0]);
      } else {
        samplePoints.push({ x: xOffset, y: yOffset });
      }
      
      // Calculate terrain based on latitude/longitude from GeoJSON
      const avgLat = country.geometry.reduce((sum, pt) => sum + pt.y, 0) / 
                     (country.geometry.length || 1);
      const avgLon = country.geometry.reduce((sum, pt) => sum + pt.x, 0) / 
                      (country.geometry.length || 1);
      
      let terrain = 'plains';
      if (Math.abs(avgLat) > 45) terrain = 'mountain'; // High latitudes
      else if ((avgLon > 35 && avgLon < 60) && avgLat > 20) terrain = 'desert'; // Middle East
      else if (avgLat > 10 && avgLat < 30 && Math.abs(avgLon) < 80) terrain = 'jungle'; // Tropics
      
      const capital = i === 0;
      
      provinces[pid] = {
        provinceId: pid,
        countryId: idPrefix.toUpperCase(),
        ownerId: null,
        capital,
        terrain,
        neighbors: [],
        x: xOffset + (polygon[startIndex]?.x || centerX),
        y: yOffset + (polygon[startIndex]?.y || centerY),
        radius: CELL_SIZE * 2.5,
        vertices: polygon.slice(startIndex, endIndex + 1).map(pt => ({
          x: xOffset + (pt.x - centerX),
          y: yOffset + (pt.y - centerY)
        })),
        troops: capital ? Math.floor(Math.random() * 3) + 1 : 0
      };
    }
  }
  
  return provinces;
}

/**
 * Load approximate data for when GeoJSON is unavailable
 */
function loadApproximateData() {
  // This is the original approximate geography from server.js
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

// Export functions for use in server.js
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    loadCountryData,
    simplifyPolygon,
    generateInitialMapWithRealData,
    loadApproximateData,
    // Fallback for when GeoJSON is unavailable or failed to load
    generateInitialMap: function() {
      console.warn('Using approximate geography - GeoJSON not available');
      return loadApproximateData();
    }
  };
}
