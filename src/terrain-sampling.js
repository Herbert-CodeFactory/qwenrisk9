'use strict';

const { distanceKm } = require('./movement-distance');

// Values represent pixel centres in an eastward, north-to-south geographic grid.
// A full-world grid wraps longitude; partial grids never wrap.
function sample(raster, longitude, latitude) {
  if (!raster || !Number.isInteger(raster.width) || raster.width < 1 || !Number.isInteger(raster.height) || raster.height < 1 ||
      !raster.values || raster.values.length !== raster.width * raster.height ||
      ![raster.west, raster.east, raster.north, raster.south, longitude, latitude].every(Number.isFinite) ||
      raster.east <= raster.west || raster.north <= raster.south || latitude < raster.south || latitude > raster.north) return null;
  const span = raster.east - raster.west;
  const global = Math.abs(span - 360) < 1e-9;
  if (global) longitude = ((longitude - raster.west) % 360 + 360) % 360 + raster.west;
  else if (longitude < raster.west || longitude > raster.east) return null;
  let x = (longitude - raster.west) * raster.width / span - 0.5;
  const y = Math.max(0, Math.min(raster.height - 1, (raster.north - latitude) * raster.height / (raster.north - raster.south) - 0.5));
  if (!global) x = Math.max(0, Math.min(raster.width - 1, x));
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const wrapX = n => global ? ((n % raster.width) + raster.width) % raster.width : Math.min(raster.width - 1, n);
  let sum = 0;
  for (const [col, row, weight] of [
    [x0, y0, (1 - fx) * (1 - fy)], [x0 + 1, y0, fx * (1 - fy)],
    [x0, Math.min(y0 + 1, raster.height - 1), (1 - fx) * fy], [x0 + 1, Math.min(y0 + 1, raster.height - 1), fx * fy]
  ]) {
    if (weight === 0) continue;
    const value = raster.values[row * raster.width + wrapX(col)];
    if (!Number.isFinite(value) || value === raster.nodata) return null;
    sum += value * weight;
  }
  return sum;
}

// Returns signed rise / horizontal distance, without any gameplay speed policy.
function segmentGrade(from, to) {
  if (!Array.isArray(from) || from.length !== 3 || !from.every(Number.isFinite) ||
      !Array.isArray(to) || to.length !== 3 || !to.every(Number.isFinite)) return null;
  let distance;
  try { distance = distanceKm(from.slice(0, 2), to.slice(0, 2)); } catch (_) { return null; }
  if (distance <= 0) return null;
  return { distanceKm: distance, grade: (to[2] - from[2]) / (distance * 1000) };
}

module.exports = { sample, segmentGrade };
