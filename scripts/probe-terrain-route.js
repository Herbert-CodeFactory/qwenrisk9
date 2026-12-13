#!/usr/bin/env node
'use strict';

// Offline research only: this is not a game route or an approved speed rule.
const fs = require('fs');
const path = require('path');
const { routeGrid } = require('../src/terrain-grid');
const { segmentGrade } = require('../src/terrain-sampling');

function loadWindow(dir) {
  const metadata = JSON.parse(fs.readFileSync(path.join(dir, 'metadata.json'), 'utf8'));
  if (metadata.elevationEncoding !== 'float32-le' || metadata.landEncoding !== 'uint8' ||
      !Number.isSafeInteger(metadata.width) || !Number.isSafeInteger(metadata.height) ||
      metadata.width < 1 || metadata.height < 1 || !Array.isArray(metadata.bounds) || metadata.bounds.length !== 4) {
    throw new Error('Invalid terrain window metadata');
  }
  const size = metadata.width * metadata.height;
  if (!Number.isSafeInteger(size) || size > 5000000) throw new Error('Terrain window too large');
  const data = fs.readFileSync(path.join(dir, 'elevation.f32'));
  const land = fs.readFileSync(path.join(dir, 'land.u8'));
  if (data.length !== size * 4 || land.length !== size || land.some(value => value > 1)) throw new Error('Incomplete terrain window');
  const values = new Float32Array(size);
  for (let i = 0; i < size; i++) values[i] = data.readFloatLE(i * 4);
  let canCross;
  if (metadata.edgeEncoding !== undefined) {
    if (metadata.edgeEncoding !== 'uint8-east-south') throw new Error('Invalid terrain edge encoding');
    const east = fs.readFileSync(path.join(dir, 'east.u8'));
    const south = fs.readFileSync(path.join(dir, 'south.u8'));
    if (east.length !== size || south.length !== size || east.some(value => value > 1) || south.some(value => value > 1)) throw new Error('Invalid terrain edges');
    canCross = (a, b) => {
      if (Math.floor(a / metadata.width) === Math.floor(b / metadata.width) && Math.abs(a - b) === 1) return east[Math.min(a, b)] === 1;
      if (Math.abs(a - b) === metadata.width) return south[Math.min(a, b)] === 1;
      return false;
    };
  }
  let territories;
  if (metadata.territoryEncoding !== undefined) {
    if (metadata.territoryEncoding !== 'uint16-le-one-based' || !Array.isArray(metadata.territories) ||
        !metadata.territories.length || metadata.territories.length > 65535 ||
        metadata.territories.some(code => typeof code !== 'string' || !code) ||
        new Set(metadata.territories).size !== metadata.territories.length) throw new Error('Invalid terrain territories');
    const labels = fs.readFileSync(path.join(dir, 'territory.u16'));
    if (labels.length !== size * 2) throw new Error('Invalid terrain territories');
    territories = new Array(size);
    for (let i = 0; i < size; i++) {
      const label = labels.readUInt16LE(i * 2);
      if (label > metadata.territories.length || (land[i] === 1) !== (label > 0)) throw new Error('Invalid terrain territories');
      territories[i] = label ? metadata.territories[label - 1] : null;
    }
  }
  const [west, south, east, north] = metadata.bounds;
  const grid = { width: metadata.width, height: metadata.height, west, south, east, north, values, land, nodata: metadata.nodata, canCross, territories };
  if (metadata.anchorConnectors !== undefined) {
    if (metadata.anchorProjection !== 'EPSG:8857' || !territories || !metadata.anchorConnectors ||
        typeof metadata.anchorConnectors !== 'object' || Array.isArray(metadata.anchorConnectors)) throw new Error('Invalid terrain anchors');
    const anchors = Object.create(null);
    for (const [code, connector] of Object.entries(metadata.anchorConnectors)) {
      if (!connector || !Number.isSafeInteger(connector.index) || connector.index < 0 || connector.index >= size ||
          territories[connector.index] !== code || !Array.isArray(connector.geographic) || connector.geographic.length !== 2 ||
          !connector.geographic.every(Number.isFinite) || !Array.isArray(connector.projected) || connector.projected.length !== 2 ||
          !connector.projected.every(Number.isFinite) || indexAt(grid, ...connector.geographic) !== connector.index) {
        throw new Error('Invalid terrain anchors');
      }
      anchors[code] = connector;
    }
    grid.anchors = anchors;
  }
  return grid;
}

function indexAt(grid, longitude, latitude) {
  if (!Number.isFinite(longitude) || !Number.isFinite(latitude) || longitude < grid.west || longitude >= grid.east || latitude <= grid.south || latitude > grid.north) {
    throw new Error('Endpoint outside window');
  }
  return Math.floor((grid.north - latitude) * grid.height / (grid.north - grid.south)) * grid.width +
    Math.floor((longitude - grid.west) * grid.width / (grid.east - grid.west));
}

function probe(grid, start, end, slopeWeight) {
  if (!Number.isFinite(slopeWeight) || slopeWeight < 0) throw new Error('Invalid diagnostic slope weight');
  const result = routeGrid(grid, start, end, ({ grade }) => 1 + slopeWeight * Math.abs(grade));
  if (!result || result.error) return result;
  let distanceKm = 0, ascentM = 0, highestSampleM = -Infinity;
  for (let i = 0; i < result.path.length; i++) {
    const id = result.path[i], elevation = grid.values[id];
    highestSampleM = Math.max(highestSampleM, elevation);
    if (i > 0) {
      const previous = result.path[i - 1], previousElevation = grid.values[previous];
      const metrics = segmentGrade([...result.coordinates[i - 1], previousElevation], [...result.coordinates[i], elevation]);
      distanceKm += metrics.distanceKm;
      ascentM += Math.max(0, elevation - previousElevation);
    }
  }
  return { cells: result.path.length, distanceKm, ascentM, highestSampleM, weightedCostKm: result.costKm };
}

function main() {
  const [dir, ...args] = process.argv.slice(2);
  if (!dir || args.length !== 5) throw new Error('Usage: probe-terrain-route.js WINDOW START_LON START_LAT END_LON END_LAT DIAGNOSTIC_SLOPE_WEIGHT');
  const [startLon, startLat, endLon, endLat, weight] = args.map(Number);
  const grid = loadWindow(dir), start = indexAt(grid, startLon, startLat), end = indexAt(grid, endLon, endLat);
  console.log(JSON.stringify({ disclaimer: 'Diagnostic model only, not a validated route or approved game balance',
    distanceOnly: probe(grid, start, end, 0), illustrative: probe(grid, start, end, weight) }, null, 2));
}

if (require.main === module) main();
module.exports = { loadWindow, indexAt, probe };
