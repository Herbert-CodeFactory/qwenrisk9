'use strict';

const TerrainSampling = require('../src/terrain-sampling');

test('bilinearly samples pixel-centred elevations and wraps the antimeridian', () => {
  const raster = { width: 4, height: 2, west: -180, east: 180, north: 90, south: -90,
    values: [0, 100, 200, 300, 400, 500, 600, 700], nodata: -9999 };
  expect(TerrainSampling.sample(raster, -135, 45)).toBe(0);
  expect(TerrainSampling.sample(raster, -90, 45)).toBe(50);
  expect(TerrainSampling.sample(raster, 180, 45)).toBe(150);
  expect(TerrainSampling.sample(raster, -180, 45)).toBe(150);
  expect(TerrainSampling.sample(raster, 540, 45)).toBe(150);
});

test('does not silently invent heights outside coverage or across missing pixels', () => {
  const raster = { width: 2, height: 2, west: 0, east: 2, north: 2, south: 0,
    values: [10, -9999, 20, 30], nodata: -9999 };
  expect(TerrainSampling.sample(raster, 0.5, 1.5)).toBe(10);
  expect(TerrainSampling.sample(raster, 1, 1.5)).toBeNull();
  expect(TerrainSampling.sample(raster, -0.5, 1)).toBeNull();
  expect(TerrainSampling.sample(raster, 0.5, 2.1)).toBeNull();
});

test('calculates physical segment grade from elevation and geographic distance', () => {
  const result = TerrainSampling.segmentGrade([0, 0, 0], [0.01, 0, 100]);
  expect(result.distanceKm).toBeCloseTo(1.11195, 4);
  expect(result.grade).toBeCloseTo(100 / (result.distanceKm * 1000), 8);
  expect(TerrainSampling.segmentGrade([0, 0, 0], [0, 0, 100])).toBeNull();
  expect(TerrainSampling.segmentGrade([0, 0, NaN], [0.01, 0, 100])).toBeNull();
});
