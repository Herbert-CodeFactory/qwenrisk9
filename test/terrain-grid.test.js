'use strict';

const { routeGrid } = require('../src/terrain-grid');

test('terrain grid chooses a longer low pass when the supplied cost penalizes climbing', () => {
  const terrain = { width: 3, height: 3, west: 0, east: 3, north: 3, south: 0,
    values: [0, 0, 0, 0, 5000, 0, 0, 0, 0], land: new Uint8Array(9).fill(1), nodata: -9999 };
  const result = routeGrid(terrain, 3, 5, ({ grade }) => 1 + 100 * Math.abs(grade));
  expect(result.path).toEqual([3, 0, 1, 2, 5]);
  expect(result.coordinates[0]).toEqual([0.5, 1.5]);
  expect(result.coordinates.at(-1)).toEqual([2.5, 1.5]);
  expect(result.costKm).toBeGreaterThan(400);
});

test('rejects missing data and land-mask gaps instead of routing across them', () => {
  const terrain = { width: 3, height: 1, west: 0, east: 3, north: 1, south: 0,
    values: [0, -9999, 0], land: [1, 1, 1], nodata: -9999 };
  expect(routeGrid(terrain, 0, 2, () => 1)).toBeNull();
  terrain.values[1] = 0; terrain.land[1] = 0;
  expect(routeGrid(terrain, 0, 2, () => 1)).toBeNull();
});

test('grid routes honor a directed geographic crossing restriction', () => {
  const terrain = { width: 3, height: 1, west: 0, east: 3, north: 1, south: 0,
    values: [0, 0, 0], land: [1, 1, 1], nodata: -9999, canCross: (a, b) => !(a === 0 && b === 1) };
  expect(routeGrid(terrain, 0, 2, () => 1)).toBeNull();
  expect(routeGrid(terrain, 2, 0, () => 1).path).toEqual([2, 1, 0]);
});

test('grid can reject cells based on territory ownership before pathfinding', () => {
  const terrain = { width: 3, height: 1, west: 0, east: 3, north: 1, south: 0,
    values: [0, 0, 0], land: [1, 1, 1], nodata: -9999, canEnterCell: index => index !== 1 };
  expect(routeGrid(terrain, 0, 2, () => 1)).toBeNull();
  terrain.canEnterCell = () => true;
  expect(routeGrid(terrain, 0, 2, () => 1).path).toEqual([0, 1, 2]);
});

test('requires a valid explicit cost policy', () => {
  const terrain = { width: 2, height: 1, west: 0, east: 2, north: 1, south: 0,
    values: [0, 0], land: [1, 1], nodata: -9999 };
  expect(() => routeGrid(terrain, 0, 1)).toThrow('Terrain cost policy required');
  expect(() => routeGrid(terrain, 0, 1, () => 0)).toThrow('Invalid terrain edge cost');
  expect(() => routeGrid(terrain, 0, 1, () => '2')).toThrow('Invalid terrain edge cost');
});
