const { fitProjectedBounds, projectedToScreen, screenToProjected, geometryContains, matchingProvinceIds, projectedAnchor, resolveProjectedAnchor } = require('../public/js/map-geometry');

test('fits projected geometry with equal scaling and reversible y-axis', () => {
  const fit = fitProjectedBounds([-20, -10, 20, 10], 800, 700, 40);
  expect(projectedToScreen(fit, -20, 10)).toEqual({ x: 40, y: 170 });
  expect(projectedToScreen(fit, 20, -10)).toEqual({ x: 760, y: 530 });
  expect(screenToProjected(fit, 40, 170)).toEqual({ x: -20, y: 10 });
});

test('selects islands but excludes holes in Polygon and MultiPolygon geometry', () => {
  const geom = { type: 'MultiPolygon', coordinates: [
    [[[0,0],[10,0],[10,10],[0,10],[0,0]], [[2,2],[8,2],[8,8],[2,8],[2,2]]],
    [[[20,0],[24,0],[24,4],[20,4],[20,0]]]
  ]};
  expect(geometryContains(geom, 1, 1)).toBe(true);
  expect(geometryContains(geom, 5, 5)).toBe(false);
  expect(geometryContains(geom, 22, 2)).toBe(true);
  expect(geometryContains(geom, 15, 2)).toBe(false);
});

test('projected anchor chooses the existing interior marker position', () => {
  const geom = { type: 'Polygon', coordinates: [[[0,0],[10,0],[10,10],[0,10],[0,0]]] };
  expect(projectedAnchor(geom)).toEqual([5, 5]);
  expect(projectedAnchor(null)).toBeNull();
});

test('falls back from a stored province center outside its own multipart geometry', () => {
  const feature = require('../assets/provinces-8857.json').features.find(item => item.code === 'RUS_kaliningradg');
  expect(feature).toBeDefined();
  expect(geometryContains(feature.geometry, ...feature.center)).toBe(false);
  const anchor = resolveProjectedAnchor(feature.geometry, feature.center);
  expect(geometryContains(feature.geometry, ...anchor)).toBe(true);
  expect(anchor).not.toEqual(feature.center);
});

test('only enables geographic preview when all game province IDs are represented', () => {
  expect(matchingProvinceIds({ a: {}, b: {} }, { a: {}, b: {} })).toBe(true);
  expect(matchingProvinceIds({ a: {}, b: {} }, { a: {} })).toBe(false);
  expect(matchingProvinceIds({}, {})).toBe(false);
  expect(matchingProvinceIds({ a: {} }, { a: {}, extra: {} })).toBe(true);
});

test('rejects invalid projected bounds instead of guessing coordinates', () => {
  expect(() => fitProjectedBounds([0, 0, 0, 10], 800, 700, 40)).toThrow();
  expect(() => fitProjectedBounds([0, 0, 10, 10], 50, 50, 30)).toThrow();
});
