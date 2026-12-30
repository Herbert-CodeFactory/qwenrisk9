const meshModule = (() => {
  try { return require('../public/js/map-province-mesh'); } catch (_) { return null; }
})();
const MapGeometry = require('../public/js/map-geometry');

function pointInMesh(mesh, x, y) {
  const points = mesh.positions;
  for (let index = 0; index < points.length; index += 6) {
    const ax = points[index], ay = points[index + 1];
    const bx = points[index + 2], by = points[index + 3];
    const cx = points[index + 4], cy = points[index + 5];
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const u = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / area;
    const v = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / area;
    const w = 1 - u - v;
    if (u >= -1e-6 && v >= -1e-6 && w >= -1e-6) return true;
  }
  return false;
}

function polygonFeature(code, coordinates) {
  return { type: 'Feature', code, geometry: { type: 'Polygon', coordinates } };
}

test('triangulates a projected polygon while preserving an enclave hole', () => {
  expect(typeof meshModule?.buildProvinceMesh).toBe('function');
  if (!meshModule?.buildProvinceMesh) return;

  const feature = polygonFeature('RING', [
    [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]],
    [[3, 3], [3, 7], [7, 7], [7, 3], [3, 3]]
  ]);
  const mesh = meshModule.buildProvinceMesh([feature], { width: 100, height: 100, margin: 10 });
  const range = mesh.ranges.RING;

  expect(mesh.positions).toBeInstanceOf(Float32Array);
  expect(mesh.positions.length).toBe(range.vertexCount * 2);
  expect(range.vertexCount % 3).toBe(0);
  expect(range.holeCount).toBe(1);
  expect(range.sourceArea).toBeCloseTo(84, 8);
  expect(range.triangleArea).toBeCloseTo(range.sourceArea, 7);
  expect(range.relativeAreaError).toBeLessThan(1e-7);
  expect(pointInMesh(mesh, 50, 50)).toBe(false);
  expect(pointInMesh(mesh, 18, 82)).toBe(true);
});

test('preserves disjoint MultiPolygon islands and stable per-province ranges', () => {
  expect(typeof meshModule?.buildProvinceMesh).toBe('function');
  if (!meshModule?.buildProvinceMesh) return;

  const feature = {
    type: 'Feature',
    code: 'ISLANDS',
    geometry: {
      type: 'MultiPolygon',
      coordinates: [
        [[[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]]],
        [[[4, 0], [6, 0], [6, 2], [4, 2], [4, 0]]]
      ]
    }
  };
  const mesh = meshModule.buildProvinceMesh([feature], { width: 100, height: 100, margin: 10 });
  const range = mesh.ranges.ISLANDS;

  expect(range.componentCount).toBe(2);
  expect(range.sourceArea).toBeCloseTo(8, 8);
  expect(range.triangleArea).toBeCloseTo(8, 7);
  expect(pointInMesh(mesh, 20, 50)).toBe(true);
  expect(pointInMesh(mesh, 80, 50)).toBe(true);
  expect(pointInMesh(mesh, 50, 50)).toBe(false);
});

test('picks the triangulated province while leaving its hole unclaimed', () => {
  expect(typeof meshModule?.pickProvinceAt).toBe('function');
  if (!meshModule?.pickProvinceAt) return;

  const feature = polygonFeature('RING', [
    [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]],
    [[3, 3], [3, 7], [7, 7], [7, 3], [3, 3]]
  ]);
  const mesh = meshModule.buildProvinceMesh([feature], { width: 100, height: 100, margin: 10 });

  expect(meshModule.pickProvinceAt(mesh, 18, 82)).toBe('RING');
  expect(meshModule.pickProvinceAt(mesh, 50, 50)).toBeNull();
  expect(MapGeometry.geometryContains(feature.geometry, 1, 1)).toBe(true);
  expect(MapGeometry.geometryContains(feature.geometry, 5, 5)).toBe(false);
});

test('picks each MultiPolygon island without filling the water between them', () => {
  expect(typeof meshModule?.pickProvinceAt).toBe('function');
  if (!meshModule?.pickProvinceAt) return;

  const feature = {
    type: 'Feature',
    code: 'ISLANDS',
    geometry: {
      type: 'MultiPolygon',
      coordinates: [
        [[[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]]],
        [[[4, 0], [6, 0], [6, 2], [4, 2], [4, 0]]]
      ]
    }
  };
  const mesh = meshModule.buildProvinceMesh([feature], { width: 100, height: 100, margin: 10 });

  expect(meshModule.pickProvinceAt(mesh, 20, 50)).toBe('ISLANDS');
  expect(meshModule.pickProvinceAt(mesh, 80, 50)).toBe('ISLANDS');
  expect(meshModule.pickProvinceAt(mesh, 50, 50)).toBeNull();
  expect(MapGeometry.geometryContains(feature.geometry, 1, 1)).toBe(true);
  expect(MapGeometry.geometryContains(feature.geometry, 3, 1)).toBe(false);
});

test('does not pick when the mesh has no source geometry for inverse picking', () => {
  expect(typeof meshModule?.pickProvinceAt).toBe('function');
  if (!meshModule?.pickProvinceAt) return;

  const mesh = {
    positions: new Float32Array([0, 0, 2, 0, 1, 2]),
    featureOrder: ['DEGENERATE'],
    ranges: {
      DEGENERATE: {
        firstVertex: 0,
        vertexCount: 3,
        projectedBounds: [0, 0, 2, 2],
        screenBounds: { left: 0, top: 0, right: 2, bottom: 2 }
      }
    }
  };

  expect(meshModule.pickProvinceAt(mesh, 1, 1)).toBeNull();
});

test('matches source-geometry picking when Float32 vertices shift a narrow triangle', () => {
  expect(typeof meshModule?.pickProvinceAt).toBe('function');
  if (!meshModule?.pickProvinceAt) return;

  const mesh = {
    positions: new Float32Array([
      488.5788272888476, 184.878318983321,
      488.5842926017832, 184.86460540669125,
      488.6163200061762, 184.78420160043663
    ]),
    featureOrder: ['NARROW'],
    fit: { scale: 1, x: 0, y: 0 },
    sourceFeatures: {
      NARROW: polygonFeature('NARROW', [[
        [488.5788272888476, 184.878318983321],
        [488.5842926017832, 184.86460540669125],
        [488.6163200061762, 184.78420160043663],
        [488.5788272888476, 184.878318983321]
      ]])
    },
    ranges: {
      NARROW: {
        firstVertex: 0,
        vertexCount: 3,
        projectedBounds: [488.57, 184.78, 488.62, 184.88],
        screenBounds: { left: 488.57, top: 184.78, right: 488.62, bottom: 184.88 }
      }
    }
  };

  const x = 488.59314982096356;
  const y = 184.84237670898438;
  expect(MapGeometry.geometryContains(mesh.sourceFeatures.NARROW.geometry, x, y)).toBe(false);
  expect(meshModule.pickProvinceAt(mesh, x, y)).toBeNull();
});

test('rejects duplicate province IDs and unclosed source rings', () => {
  expect(typeof meshModule?.buildProvinceMesh).toBe('function');
  if (!meshModule?.buildProvinceMesh) return;

  const square = polygonFeature('DUP', [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]]);
  expect(() => meshModule.buildProvinceMesh([square, square])).toThrow('Duplicate province ID: DUP');
  const open = polygonFeature('OPEN', [[[0, 0], [1, 0], [1, 1], [0, 1]]]);
  expect(() => meshModule.buildProvinceMesh([open])).toThrow('Ring must be closed');
});
