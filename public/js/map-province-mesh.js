/* Static EPSG:8857 province triangulation with per-feature draw ranges. */
(function (root, factory) {
  const geometry = root && root.MapGeometry
    ? root.MapGeometry
    : (typeof require === 'function' ? require('./map-geometry') : null);
  const earcut = root && root.earcut
    ? root.earcut
    : (typeof require === 'function' ? require('earcut') : null);
  const api = factory(geometry, earcut);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.MapProvinceMesh = api;
})(typeof window !== 'undefined' ? window : globalThis, function (MapGeometry, earcut) {
  'use strict';

  function fail(message) {
    throw new Error(message);
  }

  function featureId(feature) {
    const id = feature && feature.code;
    if (typeof id !== 'string' || !id) fail('Each province feature must have a non-empty code');
    return id;
  }

  function polygonsFor(feature, id) {
    const geometry = feature && feature.geometry;
    if (!geometry || !Array.isArray(geometry.coordinates)) fail(`Province ${id} has no polygon coordinates`);
    if (geometry.type === 'Polygon') return [geometry.coordinates];
    if (geometry.type === 'MultiPolygon') return geometry.coordinates;
    fail(`Province ${id} has unsupported geometry type: ${geometry.type}`);
  }

  function ringArea(flat, start) {
    const end = flat.length;
    let area = 0;
    for (let i = start, j = end - 2; i < end; j = i, i += 2) {
      area += flat[j] * flat[i + 1] - flat[i] * flat[j + 1];
    }
    return area / 2;
  }

  function validateAndFlattenPolygon(polygon, id, componentIndex) {
    if (!Array.isArray(polygon) || polygon.length === 0) {
      fail(`Province ${id} component ${componentIndex} has no rings`);
    }
    let originX;
    let originY;
    const flat = [];
    const holes = [];
    let sourceArea = 0;

    polygon.forEach((ring, ringIndex) => {
      if (!Array.isArray(ring) || ring.length < 4) {
        fail(`Province ${id} component ${componentIndex} ring ${ringIndex} has fewer than three vertices`);
      }
      const first = ring[0];
      const last = ring[ring.length - 1];
      if (!Array.isArray(first) || !Array.isArray(last) || first[0] !== last[0] || first[1] !== last[1]) {
        fail(`Province ${id} component ${componentIndex} ring ${ringIndex}: Ring must be closed`);
      }
      if (ringIndex === 0) {
        originX = first[0];
        originY = first[1];
      } else {
        holes.push(flat.length / 2);
      }

      const start = flat.length;
      const unique = new Set();
      for (let index = 0; index < ring.length - 1; index += 1) {
        const point = ring[index];
        if (!Array.isArray(point) || point.length < 2 || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) {
          fail(`Province ${id} component ${componentIndex} ring ${ringIndex} has a non-finite coordinate`);
        }
        const x = point[0] - originX;
        const y = point[1] - originY;
        flat.push(x, y);
        unique.add(`${x},${y}`);
      }
      if (unique.size < 3) fail(`Province ${id} component ${componentIndex} ring ${ringIndex} has fewer than three distinct vertices`);
      const area = ringArea(flat, start);
      sourceArea += ringIndex === 0 ? Math.abs(area) : -Math.abs(area);
    });

    if (!(sourceArea > 0) || !Number.isFinite(sourceArea)) {
      fail(`Province ${id} component ${componentIndex} has non-positive polygon area`);
    }
    const indices = earcut(flat, holes, 2);
    if (!Array.isArray(indices) || indices.length === 0 || indices.length % 3 !== 0) {
      fail(`Province ${id} component ${componentIndex} could not be triangulated`);
    }

    let triangleArea = 0;
    for (let index = 0; index < indices.length; index += 3) {
      const a = indices[index] * 2;
      const b = indices[index + 1] * 2;
      const c = indices[index + 2] * 2;
      if ([a, b, c].some(vertex => vertex < 0 || vertex + 1 >= flat.length)) {
        fail(`Province ${id} component ${componentIndex} triangulation returned an invalid index`);
      }
      const ax = flat[a], ay = flat[a + 1];
      const bx = flat[b], by = flat[b + 1];
      const cx = flat[c], cy = flat[c + 1];
      triangleArea += Math.abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) / 2;
    }

    const relativeAreaError = Math.abs(triangleArea - sourceArea) / sourceArea;
    return { flat, originX, originY, indices, sourceArea, triangleArea, relativeAreaError };
  }

  function analyzeFeature(feature, id, tolerance) {
    const polygons = polygonsFor(feature, id);
    if (polygons.length === 0) fail(`Province ${id} has no polygon components`);
    const result = {
      componentCount: polygons.length,
      polygonCount: polygons.length,
      ringCount: 0,
      holeCount: 0,
      triangleCount: 0,
      vertexCount: 0,
      sourceArea: 0,
      triangleArea: 0,
      maxRelativeAreaError: 0
    };
    polygons.forEach((polygon, componentIndex) => {
      const mesh = validateAndFlattenPolygon(polygon, id, componentIndex);
      if (mesh.relativeAreaError > tolerance) {
        fail(`Province ${id} component ${componentIndex} triangulation area error ${mesh.relativeAreaError}`);
      }
      result.ringCount += polygon.length;
      result.holeCount += polygon.length - 1;
      result.triangleCount += mesh.indices.length / 3;
      result.vertexCount += mesh.indices.length;
      result.sourceArea += mesh.sourceArea;
      result.triangleArea += mesh.triangleArea;
      result.maxRelativeAreaError = Math.max(result.maxRelativeAreaError, mesh.relativeAreaError);
    });
    result.relativeAreaError = Math.abs(result.triangleArea - result.sourceArea) / result.sourceArea;
    return result;
  }

  function buildProvinceMesh(features, options = {}) {
    if (!Array.isArray(features) || features.length === 0) fail('A non-empty province feature array is required');
    if (!MapGeometry || typeof MapGeometry.fitProjectedBounds !== 'function') fail('MapGeometry helpers are unavailable');
    if (typeof earcut !== 'function') fail('Earcut triangulator is unavailable');

    const width = options.width === undefined ? 800 : options.width;
    const height = options.height === undefined ? 450 : options.height;
    const margin = options.margin === undefined ? 20 : options.margin;
    const tolerance = options.relativeAreaTolerance === undefined ? 1e-7 : options.relativeAreaTolerance;
    if (![width, height, margin, tolerance].every(Number.isFinite) || width <= 0 || height <= 0 || margin < 0 || tolerance < 0) {
      fail('Invalid province mesh viewport or area tolerance');
    }

    const ids = new Set();
    const bounds = [Infinity, Infinity, -Infinity, -Infinity];
    const featureBounds = Object.create(null);
    for (const feature of features) {
      const id = featureId(feature);
      if (ids.has(id)) fail(`Duplicate province ID: ${id}`);
      ids.add(id);
      const localBounds = [Infinity, Infinity, -Infinity, -Infinity];
      for (const polygon of polygonsFor(feature, id)) {
        for (const ring of polygon) {
          if (!Array.isArray(ring)) fail(`Province ${id} has an invalid ring`);
          for (const point of ring) {
            if (!Array.isArray(point) || point.length < 2 || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) {
              fail(`Province ${id} has a non-finite coordinate`);
            }
            bounds[0] = Math.min(bounds[0], point[0]);
            bounds[1] = Math.min(bounds[1], point[1]);
            bounds[2] = Math.max(bounds[2], point[0]);
            bounds[3] = Math.max(bounds[3], point[1]);
            localBounds[0] = Math.min(localBounds[0], point[0]);
            localBounds[1] = Math.min(localBounds[1], point[1]);
            localBounds[2] = Math.max(localBounds[2], point[0]);
            localBounds[3] = Math.max(localBounds[3], point[1]);
          }
        }
      }
      featureBounds[id] = localBounds;
    }

    const fit = MapGeometry.fitProjectedBounds(bounds, width, height, margin);
    const ranges = Object.create(null);
    const audits = Object.create(null);
    const sourceFeatures = Object.create(null);
    let vertexCount = 0;
    let totalTriangles = 0;
    let totalRings = 0;
    let totalHoles = 0;
    let totalComponents = 0;
    let totalSourceArea = 0;
    let totalTriangleArea = 0;
    let maxRelativeAreaError = 0;

    for (const feature of features) {
      const id = featureId(feature);
      const audit = analyzeFeature(feature, id, tolerance);
      sourceFeatures[id] = feature;
      ranges[id] = {
        firstVertex: vertexCount,
        vertexCount: audit.vertexCount,
        projectedBounds: featureBounds[id].slice(),
        screenBounds: {
          left: fit.x + featureBounds[id][0] * fit.scale,
          top: fit.y - featureBounds[id][3] * fit.scale,
          right: fit.x + featureBounds[id][2] * fit.scale,
          bottom: fit.y - featureBounds[id][1] * fit.scale
        },
        triangleCount: audit.triangleCount,
        componentCount: audit.componentCount,
        polygonCount: audit.polygonCount,
        ringCount: audit.ringCount,
        holeCount: audit.holeCount,
        sourceArea: audit.sourceArea,
        triangleArea: audit.triangleArea,
        relativeAreaError: audit.relativeAreaError
      };
      audits[id] = audit;
      vertexCount += audit.vertexCount;
      totalTriangles += audit.triangleCount;
      totalRings += audit.ringCount;
      totalHoles += audit.holeCount;
      totalComponents += audit.componentCount;
      totalSourceArea += audit.sourceArea;
      totalTriangleArea += audit.triangleArea;
      maxRelativeAreaError = Math.max(maxRelativeAreaError, audit.maxRelativeAreaError);
    }

    const positions = new Float32Array(vertexCount * 2);
    let cursor = 0;
    for (const feature of features) {
      const id = featureId(feature);
      const polygons = polygonsFor(feature, id);
      for (let componentIndex = 0; componentIndex < polygons.length; componentIndex += 1) {
        const mesh = validateAndFlattenPolygon(polygons[componentIndex], id, componentIndex);
        for (const index of mesh.indices) {
          const x = mesh.originX + mesh.flat[index * 2];
          const y = mesh.originY + mesh.flat[index * 2 + 1];
          positions[cursor++] = fit.x + x * fit.scale;
          positions[cursor++] = fit.y - y * fit.scale;
        }
      }
    }
    let hasInvalidPosition = cursor !== positions.length;
    for (let index = 0; index < positions.length && !hasInvalidPosition; index += 1) {
      hasInvalidPosition = !Number.isFinite(positions[index]);
    }
    if (hasInvalidPosition) {
      fail('Province mesh contains incomplete or non-finite screen coordinates');
    }

    return {
      positions,
      ranges,
      featureOrder: features.map(featureId),
      sourceFeatures,
      audits,
      projectedBounds: bounds,
      fit,
      stats: {
        featureCount: features.length,
        componentCount: totalComponents,
        polygonCount: totalComponents,
        ringCount: totalRings,
        holeCount: totalHoles,
        triangleCount: totalTriangles,
        vertexCount,
        sourceArea: totalSourceArea,
        triangleArea: totalTriangleArea,
        maxRelativeAreaError
      }
    };
  }

  function pickProvinceAt(mesh, x, y) {
    if (!mesh || !mesh.fit || !Array.isArray(mesh.featureOrder) || !mesh.ranges || !mesh.sourceFeatures ||
        !MapGeometry || typeof MapGeometry.screenToProjected !== 'function' ||
        typeof MapGeometry.geometryContains !== 'function' || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    const point = MapGeometry.screenToProjected(mesh.fit, x, y);

    for (let featureIndex = mesh.featureOrder.length - 1; featureIndex >= 0; featureIndex -= 1) {
      const id = mesh.featureOrder[featureIndex];
      const range = mesh.ranges[id];
      const bounds = range && range.projectedBounds;
      const feature = mesh.sourceFeatures[id];
      if (!bounds || !feature || point.x < bounds[0] || point.x > bounds[2] || point.y < bounds[1] || point.y > bounds[3]) continue;
      if (MapGeometry.geometryContains(feature.geometry, point.x, point.y)) return id;
    }
    return null;
  }

  return { buildProvinceMesh, pickProvinceAt };
});
