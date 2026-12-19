'use strict';

const { movementMultiplier } = require('../src/terrain-cost');
const { routeGrid } = require('../src/terrain-grid');

test('applies the approved slope and altitude penalties with a maximum of 2.5', () => {
  expect(movementMultiplier({ grade: 0, fromElevation: 0, toElevation: 0 })).toBe(1);
  expect(movementMultiplier({ grade: 0.1, fromElevation: 1000, toElevation: 1000 })).toBeCloseTo(1.5);
  expect(movementMultiplier({ grade: -0.1, fromElevation: 1000, toElevation: 1000 })).toBeCloseTo(1.5);
  expect(movementMultiplier({ grade: 0, fromElevation: 4000, toElevation: 4000 })).toBe(1.5);
  expect(movementMultiplier({ grade: 1, fromElevation: 8000, toElevation: 8000 })).toBe(2.5);
});

test('diagnostic routing uses the approved policy on each grid edge', () => {
  const terrain = { width: 3, height: 3, west: 0, east: 0.03, north: 0.03, south: 0,
    values: [0, 0, 0, 0, 5000, 0, 0, 0, 0], land: new Uint8Array(9).fill(1), nodata: -9999 };
  const result = routeGrid(terrain, 3, 5, movementMultiplier);
  expect(result.path).toEqual([3, 0, 1, 2, 5]);
});

test('accepts explicit alternative terrain parameters without changing defaults', () => {
  const metrics = { grade: 0.1, fromElevation: 1000, toElevation: 1000 };
  expect(movementMultiplier(metrics, { slopeFactor: 2 })).toBeCloseTo(1.2);
  expect(movementMultiplier(metrics)).toBeCloseTo(1.5);
  expect(() => movementMultiplier(metrics, { slopeFactor: -1 })).toThrow('Invalid terrain configuration');
});

test('rejects invalid elevation and slope instead of inventing a cost', () => {
  expect(() => movementMultiplier({ grade: NaN, fromElevation: 0, toElevation: 0 })).toThrow('Invalid terrain metrics');
  expect(() => movementMultiplier({ grade: 0, fromElevation: null, toElevation: 0 })).toThrow('Invalid terrain metrics');
});
