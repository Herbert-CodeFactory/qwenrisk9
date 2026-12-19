'use strict';

const { routeGrid } = require('./terrain-grid');
const { sample, segmentGrade } = require('./terrain-sampling');
const { movementMultiplier } = require('./terrain-cost');
const { canEnter } = require('../public/js/unit-routing');

// Grid cells and crossing bits must be prepared from authoritative geometry.
// Anchor connectors and crossing bits are validated during preparation.
function createTerrainPlanner({ terrain, territories, anchors, project, unproject, costOptions = {} }) {
  if (!terrain || typeof terrain.canCross !== 'function' || !Array.isArray(territories) ||
      territories.length !== terrain.width * terrain.height || !anchors || typeof project !== 'function') {
    throw new Error('Invalid terrain planner data');
  }
  return ({ state, ownerId, unitId, origin, destinationId, timing }) => {
    const { dayMs, speedKmPerGameHour, minDurationMs } = timing || {};
    if (![dayMs, speedKmPerGameHour, minDurationMs].every(Number.isFinite) ||
        dayMs <= 0 || speedKmPerGameHour <= 0 || minDurationMs <= 0) throw new Error('Invalid movement timing');
    let startEntry = Object.prototype.hasOwnProperty.call(anchors, origin) ? anchors[origin] : null;
    const endEntry = Object.prototype.hasOwnProperty.call(anchors, destinationId) ? anchors[destinationId] : null;
    const unit = state.units.find(candidate => candidate.id === unitId);
    if (unit?.status === 'moving' && unit.movement?.waypoints !== undefined &&
        (!Array.isArray(unit.movement.waypoints) || unit.movement.waypoints.length < 2)) throw new Error('Invalid terrain endpoint');
    const endpoint = unit?.status === 'moving' && Array.isArray(unit.movement?.waypoints) ? unit.movement.waypoints.at(-1) : null;
    if (endpoint) {
      if (!Number.isFinite(endpoint.x) || !Number.isFinite(endpoint.y)) throw new Error('Invalid terrain endpoint');
      const anchorPoint = startEntry && typeof startEntry === 'object' && project(startEntry.geographic);
      if (!anchorPoint || Math.hypot(anchorPoint.x - endpoint.x, anchorPoint.y - endpoint.y) > 0.01) {
        if (typeof unproject !== 'function') throw new Error('Terrain endpoint projection unavailable');
        const coordinate = unproject(endpoint);
        if (!Array.isArray(coordinate) || coordinate.length !== 2 || !coordinate.every(Number.isFinite) ||
            coordinate[0] < terrain.west || coordinate[0] >= terrain.east || coordinate[1] <= terrain.south || coordinate[1] > terrain.north) {
          throw new Error('Invalid terrain endpoint');
        }
        const col = Math.floor((coordinate[0] - terrain.west) * terrain.width / (terrain.east - terrain.west));
        const row = Math.floor((terrain.north - coordinate[1]) * terrain.height / (terrain.north - terrain.south));
        const center = [terrain.west + (col + 0.5) * (terrain.east - terrain.west) / terrain.width,
          terrain.north - (row + 0.5) * (terrain.north - terrain.south) / terrain.height];
        const projected = project(center);
        if (!projected || Math.hypot(projected.x - endpoint.x, projected.y - endpoint.y) > 0.01) throw new Error('Invalid terrain endpoint');
        startEntry = row * terrain.width + col;
      }
    }
    const start = typeof startEntry === 'number' ? startEntry : startEntry?.index;
    const end = typeof endEntry === 'number' ? endEntry : endEntry?.index;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || territories[start] !== origin || territories[end] !== destinationId) {
      throw new Error('Invalid terrain endpoints');
    }
    const grid = { ...terrain,
      canEnterCell: index => typeof territories[index] === 'string' &&
        (territories[index] === origin || canEnter(state, ownerId, territories[index], unitId)),
      canCross: (a, b) => {
        const crossing = terrain.canCross(a, b);
        if (typeof crossing !== 'boolean') throw new Error('Invalid terrain crossing');
        if (!crossing) return false;
        const from = territories[a], to = territories[b];
        return from === to || (Array.isArray(state.provinces[from]?.neighbors) && state.provinces[from].neighbors.includes(to));
      } };
    const result = routeGrid(grid, start, end, metrics => movementMultiplier(metrics, costOptions));
    if (!result || result.error || result.path.length < 2) throw new Error('No terrain route');
    const legs = [];
    let positions = [result.coordinates[0]], weights = [], target = null;
    function addConnector(entry, cellIndex, cellPosition, before) {
      if (typeof entry === 'number') return;
      const coordinate = entry?.geographic;
      if (!Array.isArray(coordinate) || coordinate.length !== 2 || !coordinate.every(Number.isFinite) ||
          coordinate[0] < terrain.west || coordinate[0] >= terrain.east || coordinate[1] <= terrain.south || coordinate[1] > terrain.north) {
        throw new Error('Invalid terrain connector');
      }
      const col = Math.floor((coordinate[0] - terrain.west) * terrain.width / (terrain.east - terrain.west));
      const row = Math.floor((terrain.north - coordinate[1]) * terrain.height / (terrain.north - terrain.south));
      if (row * terrain.width + col !== cellIndex) throw new Error('Invalid terrain connector');
      if (coordinate[0] === cellPosition[0] && coordinate[1] === cellPosition[1]) return;
      const height = sample(terrain, ...coordinate);
      if (!Number.isFinite(height)) throw new Error('Missing terrain connector elevation');
      const a = before ? coordinate : cellPosition, b = before ? cellPosition : coordinate;
      const fromHeight = before ? height : terrain.values[cellIndex], toHeight = before ? terrain.values[cellIndex] : height;
      const metrics = segmentGrade([...a, fromHeight], [...b, toHeight]);
      if (!metrics) throw new Error('Invalid terrain connector');
      const weight = metrics.distanceKm * movementMultiplier({ ...metrics, fromElevation: fromHeight, toElevation: toHeight }, costOptions);
      if (before) { positions.unshift(coordinate); weights.unshift(weight); }
      else { positions.push(coordinate); weights.push(weight); }
    }
    addConnector(startEntry, start, result.coordinates[0], true);
    function finish() {
      if (!target || !weights.length) throw new Error('Invalid terrain route');
      const total = weights.reduce((sum, weight) => sum + weight, 0);
      const durationMs = Math.max(Math.ceil(minDurationMs), weights.length, Math.ceil(total * dayMs / (24 * speedKmPerGameHour)));
      if (!Number.isSafeInteger(durationMs) || !Number.isFinite(total) || total <= 0) throw new Error('Invalid terrain timing');
      let cumulative = 0;
      const waypoints = positions.map((point, index) => {
        if (index) cumulative += weights[index - 1];
        const offsetMs = index === weights.length ? durationMs : index + Math.floor((durationMs - weights.length) * cumulative / total);
        const projected = project(point);
        if (!projected || !Number.isFinite(projected.x) || !Number.isFinite(projected.y)) throw new Error('Invalid terrain projection');
        if (endpoint && legs.length === 0 && index === 0) return { x: endpoint.x, y: endpoint.y, offsetMs };
        return { x: projected.x, y: projected.y, offsetMs };
      });
      legs.push({ to: target, durationMs, waypoints });
    }
    for (let i = 1; i < result.path.length; i++) {
      const a = result.path[i - 1], b = result.path[i];
      const from = territories[a], to = territories[b];
      if (target && from !== to) {
        finish();
        positions = [result.coordinates[i - 1]];
        weights = [];
      }
      if (from !== to) target = to;
      const metrics = segmentGrade([...result.coordinates[i - 1], terrain.values[a]], [...result.coordinates[i], terrain.values[b]]);
      if (!metrics) throw new Error('Invalid terrain edge');
      weights.push(metrics.distanceKm * movementMultiplier({ ...metrics, fromElevation: terrain.values[a], toElevation: terrain.values[b] }, costOptions));
      positions.push(result.coordinates[i]);
    }
    addConnector(endEntry, end, result.coordinates[result.coordinates.length - 1], false);
    finish();
    return legs;
  };
}

module.exports = { createTerrainPlanner };
