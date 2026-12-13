'use strict';

const { distanceKm, legDurationMs } = require('../src/movement-distance');

test('measures great-circle distances in kilometers including the antimeridian', () => {
  expect(distanceKm([0, 0], [1, 0])).toBeCloseTo(111.195, 2);
  expect(distanceKm([179, 0], [-179, 0])).toBeCloseTo(222.39, 2);
  expect(distanceKm([0, 0], [0, 0])).toBe(0);
});

test('longer geographic legs take proportionally longer, with a twice-old-duration minimum', () => {
  const config = { dayMs: 48000, speedKmPerGameHour: 2, minDurationMs: 20000 };
  expect(legDurationMs([0, 0], [0.01, 0], config)).toBe(20000);
  const medium = legDurationMs([0, 0], [1, 0], config);
  const long = legDurationMs([0, 0], [10, 0], config);
  expect(medium).toBeCloseTo(111195, -1);
  expect(long / medium).toBeCloseTo(10, 3);
});
