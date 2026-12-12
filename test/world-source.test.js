const fs = require('fs');
const path = require('path');

const asset = path.join(__dirname, '../assets/natural-earth-50m-countries.geojson');

test('world source has real geographic country polygons and islands', () => {
  const data = JSON.parse(fs.readFileSync(asset, 'utf8'));
  expect(data.type).toBe('FeatureCollection');
  expect(data.features.length).toBeGreaterThan(200);
  const usa = data.features.find(f => f.properties.ADM0_A3 === 'USA');
  expect(usa.geometry.type).toBe('MultiPolygon');
  expect(usa.geometry.coordinates.length).toBeGreaterThan(1);
  const france = data.features.find(f => f.properties.ADM0_A3 === 'FRA');
  expect(france.geometry.type).toBe('MultiPolygon');
  for (const feature of data.features) {
    expect(['Polygon', 'MultiPolygon']).toContain(feature.geometry.type);
    const polygons = feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates;
    for (const polygon of polygons) for (const ring of polygon) {
      expect(ring.length).toBeGreaterThanOrEqual(4);
      expect(ring[0]).toEqual(ring[ring.length - 1]);
      for (const point of ring) {
        expect(Number.isFinite(point[0]) && point[0] >= -180 && point[0] <= 180).toBe(true);
        expect(Number.isFinite(point[1]) && point[1] >= -90 && point[1] <= 90).toBe(true);
      }
    }
  }
});
