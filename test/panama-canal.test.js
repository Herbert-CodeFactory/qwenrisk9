/* global test, expect */
'use strict';

const SeaPassages = require('../public/js/sea-passages');
const Routing = require('../public/js/unit-routing');
const World = require('../src/world-operations');
const { createTerrainPlanner } = require('../src/terrain-movement');
const proj4 = require('proj4');
const MapGeometry = require('../public/js/map-geometry');
const districts = require('../assets/city-districts.json');
const provinceFeatures = require('../assets/provinces-8857.json').features;

test('Panama Canal is a reusable passage entity with grounded endpoints and corridor waypoint', () => {
  const passage = SeaPassages.passages.panamaCanal;
  expect(passage).toBeInstanceOf(SeaPassages.CanalPassage);
  expect(passage).toMatchObject({ id: 'panamaCanal', kind: 'canal', endpointIds: ['PAN_3', 'PAN'], countries: ['PAN', 'PAN'] });
  expect(Object.isFrozen(passage)).toBe(true);
  expect(passage.geographicEndpoints).toHaveLength(2);
  expect(passage.geographicEndpoints.flat().every(Number.isFinite)).toBe(true);
  expect(passage.projected.every(Number.isFinite)).toBe(true);

  const projection = '+proj=eqearth +datum=WGS84 +units=m +no_defs';
  passage.geographicEndpoints.forEach((point, index) => {
    const [x, y] = proj4('WGS84', projection, point);
    expect(Math.hypot(x - passage.displayEndpoints[index][0], y - passage.displayEndpoints[index][1])).toBeLessThan(0.01);
  });

  const featureById = new Map(provinceFeatures.map(feature => [feature.code, feature]));
  const first = featureById.get('PAN_3');
  const second = featureById.get('PAN');
  expect(first?.country).toBe('PAN');
  expect(second?.country).toBe('PAN');
  expect(MapGeometry.geometryContains(first.geometry, ...passage.displayEndpoints[0])).toBe(true);
  expect(MapGeometry.geometryContains(second.geometry, ...passage.displayEndpoints[1])).toBe(true);
  expect([first, second].some(feature => MapGeometry.geometryContains(feature.geometry, ...passage.projected))).toBe(true);
});

test('Panama Canal enables reversible route traversal without changing land adjacency', () => {
  const passage = SeaPassages.passages.panamaCanal;
  const provinces = Object.fromEntries(passage.endpointIds.map(id => [id, {
    countryId: 'PAN', ownerId: 'player', troops: 0, neighbors: [...districts[id].neighbors]
  }]));
  const state = { provinces, units: [{ id: 'infantry', typeId: 'infantry', ownerId: 'player', provinceId: 'PAN_3', status: 'idle', hp: 10 }] };
  const before = Object.fromEntries(Object.entries(provinces).map(([id, province]) => [id, [...province.neighbors]]));
  expect(SeaPassages.exists(state, passage)).toBe(true);
  expect(SeaPassages.endpoints(state, passage)).toEqual(['PAN_3', 'PAN']);
  expect(SeaPassages.between('PAN_3', 'PAN')).toBe(passage);
  expect(Routing.canTraverse(state, 'player', 'PAN_3', 'PAN')).toBe(true);
  expect(Routing.findRoute(state, 'player', 'infantry', 'PAN_3', 'PAN')).toEqual(['PAN']);
  expect(Routing.findRoute(state, 'player', 'infantry', 'PAN', 'PAN_3')).toEqual(['PAN_3']);
  const movement = World.orderMovement(state, 'player', 'infantry', 'PAN', 1000, 1000);
  expect(movement.unit.movement).toMatchObject({ from: 'PAN_3', to: 'PAN' });
  expect(Object.fromEntries(Object.entries(provinces).map(([id, province]) => [id, province.neighbors]))).toEqual(before);
});

test('terrain movement plans the canal route through its projected waypoint', () => {
  const passage = SeaPassages.passages.panamaCanal;
  const projection = '+proj=eqearth +datum=WGS84 +units=m +no_defs';
  const project = geographic => {
    const [x, y] = proj4('WGS84', projection, geographic);
    return { x, y };
  };
  const unproject = point => proj4(projection, 'WGS84', [point.x, point.y]);
  const width = 10, height = 10, west = -80, east = -79, north = 10, south = 8;
  const indexFor = ([lon, lat]) => Math.floor((north - lat) * height / (north - south)) * width +
    Math.floor((lon - west) * width / (east - west));
  const start = indexFor(passage.geographicEndpoints[0]);
  const end = indexFor(passage.geographicEndpoints[1]);
  const terrain = { width, height, west, east, north, south, values: new Float32Array(width * height), canCross: () => true };
  const territories = Array(width * height).fill('PAN_3');
  territories[end] = 'PAN';
  const planner = createTerrainPlanner({ terrain, territories, anchors: {
    PAN_3: { index: start, geographic: passage.geographicEndpoints[0] },
    PAN: { index: end, geographic: passage.geographicEndpoints[1] }
  }, project, unproject });
  const state = { provinces: {
    PAN_3: { countryId: 'PAN', ownerId: 'player', troops: 0, neighbors: [...districts.PAN_3.neighbors] },
    PAN: { countryId: 'PAN', ownerId: 'player', troops: 0, neighbors: [...districts.PAN.neighbors] }
  }, units: [{ id: 'infantry', typeId: 'infantry', ownerId: 'player', provinceId: 'PAN_3', status: 'idle', hp: 10 }] };
  const result = World.orderMovement(state, 'player', 'infantry', 'PAN', 1000,
    { dayMs: 48000, speedKmPerGameHour: 2, minDurationMs: 100, routePlanner: planner });
  expect(result.unit).toBe(state.units[0]);
  expect(result.unit.movement).toMatchObject({ from: 'PAN_3', to: 'PAN' });
  expect(result.unit.movement.waypoints.some(point => Math.hypot(point.x - passage.projected[0],
    point.y - passage.projected[1]) < 0.01)).toBe(true);
});

test('Canal passage rejects malformed identity or geometry', () => {
  expect(() => new SeaPassages.CanalPassage({ id: 'bad', name: 'Bad', countries: ['PAN', 'PAN'],
    endpointIds: ['PAN', 'PAN'], seaZoneId: 'x', geographicEndpoints: [[0, 0], [1, 1]],
    displayEndpoints: [[0, 0], [1, 1]], projected: [0, 0] })).toThrow('Invalid canal passage');
});

test('Panama Canal cannot be blockaded through generic passage controls', () => {
  const passage = SeaPassages.passages.panamaCanal;
  const state = { revision: 0, provinces: {
    PAN_3: { countryId: 'PAN', ownerId: 'player', troops: 0, neighbors: [...districts.PAN_3.neighbors] },
    PAN: { countryId: 'PAN', ownerId: 'player', troops: 0, neighbors: [...districts.PAN.neighbors] }
  }, units: [
    { id: 'ship', typeId: 'corvette', ownerId: 'enemy', provinceId: 'PAN_3', status: 'idle', hp: 50, seaZoneId: passage.seaZoneId },
    { id: 'infantry', typeId: 'infantry', ownerId: 'player', provinceId: 'PAN_3', status: 'idle', hp: 10 }
  ] };
  const before = structuredClone(state);

  expect(World.setPassageBlockade(state, 'enemy', 'ship', passage.id, true))
    .toEqual({ error: 'Invalid passage or blockade order' });
  expect(state).toEqual(before);

  state.units[0].blockadePassageId = passage.id;
  expect(Routing.canTraverse(state, 'player', 'PAN_3', 'PAN')).toBe(true);
});
