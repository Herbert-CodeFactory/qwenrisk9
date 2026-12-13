'use strict';

const { routeGrid } = require('./terrain-grid');
const { segmentGrade } = require('./terrain-sampling');
const { movementMultiplier } = require('./terrain-cost');
const { canEnter } = require('../public/js/unit-routing');

// Grid cells and crossing bits must be prepared from authoritative geometry.
// This adapter is not installed in the server until coverage and anchor
// connectors are validated; grid centres alone are not game-map anchors.
function createTerrainPlanner({ terrain, territories, anchors, project, costOptions = {} }) {
  if (!terrain || typeof terrain.canCross !== 'function' || !Array.isArray(territories) ||
      territories.length !== terrain.width * terrain.height || !anchors || typeof project !== 'function') {
    throw new Error('Invalid terrain planner data');
  }
  return ({ state, ownerId, unitId, origin, destinationId, timing }) => {
    const { dayMs, speedKmPerGameHour, minDurationMs } = timing || {};
    if (![dayMs, speedKmPerGameHour, minDurationMs].every(Number.isFinite) ||
        dayMs <= 0 || speedKmPerGameHour <= 0 || minDurationMs <= 0) throw new Error('Invalid movement timing');
    const start = Object.prototype.hasOwnProperty.call(anchors, origin) ? anchors[origin] : null;
    const end = Object.prototype.hasOwnProperty.call(anchors, destinationId) ? anchors[destinationId] : null;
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
    finish();
    return legs;
  };
}

module.exports = { createTerrainPlanner };
