'use strict';

const { segmentGrade } = require('./terrain-sampling');
const { findPath } = require('./terrain-pathfinder');

// Diagnostic adapter: caller must supply a cost policy. This is not yet a
// game route: land-cell centres do not validate borders, roads or crossings.
function routeGrid(terrain, start, destination, policy, maxVisited) {
  if (typeof policy !== 'function') throw new Error('Terrain cost policy required');
  if (terrain && terrain.canEnterCell !== undefined && typeof terrain.canEnterCell !== 'function') throw new Error('Invalid terrain access policy');
  if (!terrain || !Number.isSafeInteger(terrain.width) || terrain.width < 1 ||
      !Number.isSafeInteger(terrain.height) || terrain.height < 1 ||
      !Number.isSafeInteger(terrain.width * terrain.height) || !terrain.values || !terrain.land ||
      terrain.values.length !== terrain.width * terrain.height || terrain.land.length !== terrain.values.length ||
      ![terrain.west, terrain.east, terrain.north, terrain.south].every(Number.isFinite) ||
      terrain.west < -180 || terrain.east > 180 || terrain.south < -90 || terrain.north > 90 ||
      terrain.east <= terrain.west || terrain.north <= terrain.south) throw new Error('Invalid terrain grid');
  const { width, height, west, east, north, south, values, land, nodata } = terrain;
  const position = index => [west + ((index % width) + 0.5) * (east - west) / width,
    north - (Math.floor(index / width) + 0.5) * (north - south) / height];
  const canTraverse = index => {
    if (land[index] !== 1 || !Number.isFinite(values[index]) || values[index] === nodata) return false;
    if (!terrain.canEnterCell) return true;
    const allowed = terrain.canEnterCell(index);
    if (typeof allowed !== 'boolean') throw new Error('Invalid terrain access policy');
    return allowed;
  };
  const result = findPath({ width, height, canTraverse, canCross: terrain.canCross, wrapX: Math.abs(east - west - 360) < 1e-9, maxVisited,
    edgeCost: (a, b) => {
      const from = position(a), to = position(b);
      const metrics = segmentGrade([...from, values[a]], [...to, values[b]]);
      if (!metrics) throw new Error('Invalid terrain edge cost');
      const multiplier = policy({ ...metrics, fromElevation: values[a], toElevation: values[b], from, to });
      if (!Number.isFinite(multiplier) || multiplier <= 0) throw new Error('Invalid terrain edge cost');
      return metrics.distanceKm * multiplier;
    } }, start, destination);
  if (!result || result.error) return result;
  return { path: result.path, coordinates: result.path.map(position), costKm: result.cost };
}

module.exports = { routeGrid };
