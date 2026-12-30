const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const MapGeometry = require('../public/js/map-geometry');
const { buildProvinceMesh, pickProvinceAt } = require('../public/js/map-province-mesh');

const assetPath = path.resolve(__dirname, '../assets/provinces-8857.json');
const sourceBytes = fs.statSync(assetPath).size;
const data = JSON.parse(fs.readFileSync(assetPath, 'utf8'));
assert.equal(data.crs, 'EPSG:8857', 'province asset must use the verified projected CRS');
assert.ok(Array.isArray(data.features) && data.features.length > 0, 'province asset must contain features');

const started = performance.now();
const mesh = buildProvinceMesh(data.features, { width: 800, height: 450, margin: 20 });
const buildMs = performance.now() - started;
assert.equal(mesh.stats.featureCount, data.features.length, 'every source feature must be represented');
assert.equal(Object.keys(mesh.ranges).length, data.features.length, 'every feature needs a draw range');
assert.equal(mesh.positions.length, mesh.stats.vertexCount * 2, 'mesh buffer must contain every vertex');
assert.equal(mesh.stats.vertexCount, mesh.stats.triangleCount * 3, 'all indices must form complete triangles');
assert.ok(mesh.stats.maxRelativeAreaError <= 1e-7, 'all triangulated components must match source area');

let nextVertex = 0;
for (const feature of data.features) {
  const range = mesh.ranges[feature.code];
  assert.ok(range, `missing mesh range for ${feature.code}`);
  assert.equal(range.firstVertex, nextVertex, `non-contiguous range for ${feature.code}`);
  assert.ok(range.vertexCount > 0, `empty mesh for ${feature.code}`);
  nextVertex += range.vertexCount;
}
assert.equal(nextVertex, mesh.stats.vertexCount, 'province ranges must cover the complete mesh');

function boundsForGeometry(geometry) {
  const bounds = [Infinity, Infinity, -Infinity, -Infinity];
  function visit(value) {
    if (!Array.isArray(value)) return;
    if (typeof value[0] === 'number' && typeof value[1] === 'number') {
      bounds[0] = Math.min(bounds[0], value[0]);
      bounds[1] = Math.min(bounds[1], value[1]);
      bounds[2] = Math.max(bounds[2], value[0]);
      bounds[3] = Math.max(bounds[3], value[1]);
      return;
    }
    for (const child of value) visit(child);
  }
  visit(geometry.coordinates);
  return bounds;
}

const sourceBounds = new Map(data.features.map(feature => [feature.code, boundsForGeometry(feature.geometry)]));
function canvasPickAtScreen(x, y) {
  const projected = MapGeometry.screenToProjected(mesh.fit, x, y);
  for (let index = data.features.length - 1; index >= 0; index -= 1) {
    const feature = data.features[index];
    const bounds = sourceBounds.get(feature.code);
    if (projected.x < bounds[0] || projected.x > bounds[2] || projected.y < bounds[1] || projected.y > bounds[3]) continue;
    if (MapGeometry.geometryContains(feature.geometry, projected.x, projected.y)) return feature.code;
  }
  return null;
}

let comparedSamples = 0;
let landSamples = 0;
let waterSamples = 0;
const pickedFeatures = new Set();
for (let row = 0; row < 16; row += 1) {
  for (let column = 0; column < 28; column += 1) {
    const x = 5.37 + column * 28.19;
    const y = 7.61 + row * 27.31;
    const canvasCode = canvasPickAtScreen(x, y);
    const meshCode = pickProvinceAt(mesh, x, y);
    assert.equal(meshCode, canvasCode, `inverse-pick mismatch at ${x.toFixed(2)},${y.toFixed(2)}`);
    comparedSamples += 1;
    if (canvasCode) {
      landSamples += 1;
      pickedFeatures.add(canvasCode);
    } else {
      waterSamples += 1;
    }
  }
}

function pointInRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function ringInteriorPoint(ring) {
  const bounds = boundsForGeometry({ coordinates: ring });
  for (let yStep = 1; yStep < 32; yStep += 1) {
    for (let xStep = 1; xStep < 32; xStep += 1) {
      const x = bounds[0] + (bounds[2] - bounds[0]) * xStep / 32;
      const y = bounds[1] + (bounds[3] - bounds[1]) * yStep / 32;
      if (pointInRing(x, y, ring)) return { x, y };
    }
  }
  return null;
}

let holeSamples = 0;
let multiPolygonSamples = 0;
for (const feature of data.features) {
  const geometry = feature.geometry;
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  for (const polygon of polygons) {
    for (const hole of polygon.slice(1)) {
      const point = ringInteriorPoint(hole);
      assert.ok(point, `could not find an interior point for a hole in ${feature.code}`);
      const screen = MapGeometry.projectedToScreen(mesh.fit, point.x, point.y);
      assert.equal(pickProvinceAt(mesh, screen.x, screen.y), canvasPickAtScreen(screen.x, screen.y),
        `hole inverse-pick mismatch for ${feature.code}`);
      holeSamples += 1;
    }
  }

  if (geometry.type === 'MultiPolygon') {
    const range = mesh.ranges[feature.code];
    const offset = range.firstVertex * 2;
    const point = {
      x: (mesh.positions[offset] + mesh.positions[offset + 2] + mesh.positions[offset + 4]) / 3,
      y: (mesh.positions[offset + 1] + mesh.positions[offset + 3] + mesh.positions[offset + 5]) / 3
    };
    assert.equal(pickProvinceAt(mesh, point.x, point.y), canvasPickAtScreen(point.x, point.y),
      `MultiPolygon island inverse-pick mismatch for ${feature.code}`);
    multiPolygonSamples += 1;
  }
}

console.log(JSON.stringify({
  status: 'PASS',
  source: path.relative(path.resolve(__dirname, '..'), assetPath),
  sourceBytes,
  crs: data.crs,
  projectedBounds: mesh.projectedBounds,
  fit: mesh.fit,
  ...mesh.stats,
  inversePicking: {
    comparedSamples,
    landSamples,
    waterSamples,
    distinctPickedFeatures: pickedFeatures.size,
    holeSamples,
    multiPolygonSamples
  },
  bufferBytes: mesh.positions.byteLength,
  buildMs: Number(buildMs.toFixed(2))
}, null, 2));
