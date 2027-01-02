'use strict';

const zones = require('../assets/sea-zones.json');
const provinces = require('../assets/provinces-8857.json').features;
const MapGeometry = require('../public/js/map-geometry');
const SeaPassages = require('../public/js/sea-passages');
const UnitRouting = require('../public/js/unit-routing');
const { createTerrainPlanner } = require('../src/terrain-movement');
const { orderMovement, advanceWorld } = require('../src/world-operations');
const proj4 = require('proj4');
proj4.defs('EPSG:8857', '+proj=eqearth +lon_0=0 +datum=WGS84 +units=m +no_defs +type=crs');

const byId = new Map(provinces.map(feature => [feature.code, feature]));
const zoneById = new Map(zones.map(zone => [zone.id, zone]));
const project = ([lon, lat]) => {
  const [x, y] = proj4('EPSG:4326', 'EPSG:8857', [lon, lat]);
  return { x, y };
};
const unproject = ({ x, y }) => proj4('EPSG:8857', 'EPSG:4326', [x, y]);

test('Suez corridor is six connected rendered water tiles between distinct Mediterranean and Red Sea provinces', () => {
  const tiles = zones.filter(zone => zone.id.startsWith('suez-canal-'));
  expect(tiles.map(tile => tile.id)).toEqual([
    'suez-canal-1', 'suez-canal-2', 'suez-canal-3', 'suez-canal-4', 'suez-canal-5', 'suez-canal-6'
  ]);
  expect(zoneById.get('sea-14-20')?.name).toBe('Mediterranean · Suez approach');
  expect(zoneById.get('suez-red-sea')).toBeDefined();
  for (let i = 1; i < tiles.length; i++) expect(tiles[i - 1].neighbors).toContain(tiles[i].id);
  expect(tiles[0].neighbors).toContain('sea-14-20');
  expect(tiles.at(-1).neighbors).toContain('suez-red-sea');
  expect(tiles.every(tile => tile.region === 'Canal' && tile.navigable === true)).toBe(true);
  expect(tiles.every(tile => MapGeometry.geometryContains(tile.geometry, ...tile.anchor))).toBe(true);
});

test('existing passage graph connects Bur Said and Suez in both directions', () => {
  const passage = SeaPassages.passages.suezCanal;
  expect(passage).toBeDefined();
  expect(SeaPassages.endpoints({ provinces: { EGY_4: { countryId: 'EGY' }, EGY_7: { countryId: 'EGY' } } }, passage))
    .toEqual(['EGY_4', 'EGY_7']);
  expect(SeaPassages.between('EGY_4', 'EGY_7')).toBe(passage);
  expect(SeaPassages.between('EGY_7', 'EGY_4')).toBe(passage);
  const state = { provinces: {
    EGY_4: { countryId: 'EGY', ownerId: 'navy', troops: 0, neighbors: [] },
    EGY_7: { countryId: 'EGY', ownerId: 'navy', troops: 0, neighbors: [] }
  }, units: [{ id: 'ship', typeId: 'destroyer', ownerId: 'navy', hp: 5 }] };
  expect(UnitRouting.findRoute(state, 'navy', 'ship', 'EGY_4', 'EGY_7')).toEqual(['EGY_7']);
  expect(UnitRouting.findRoute(state, 'navy', 'ship', 'EGY_7', 'EGY_4')).toEqual(['EGY_4']);
});

test('the existing terrain planner follows the Suez waypoint chain and computes duration from route distance', () => {
  const passage = SeaPassages.passages.suezCanal;
  const start = project([32.29, 31.1]);
  const end = project([32.4, 30.2]);
  const state = { provinces: {
    EGY_4: { countryId: 'EGY', ownerId: 'navy', troops: 0, neighbors: [] },
    EGY_7: { countryId: 'EGY', ownerId: 'navy', troops: 0, neighbors: [] }
  }, units: [] };
  const planner = createTerrainPlanner({
    terrain: { width: 2, height: 1, west: 31, east: 34, north: 32, south: 29, values: [0, 0], canCross: () => true },
    territories: ['EGY_4', 'EGY_7'], anchors: {
      EGY_4: { index: 0, geographic: unproject(start) }, EGY_7: { index: 1, geographic: unproject(end) }
    }, project, unproject
  });
  const timing = { dayMs: 48000, speedKmPerGameHour: 2, minDurationMs: 1 };
  const forward = planner({ state, ownerId: 'navy', unitId: 'ship', origin: 'EGY_4', destinationId: 'EGY_7', timing });
  const backward = planner({ state, ownerId: 'navy', unitId: 'ship', origin: 'EGY_7', destinationId: 'EGY_4', timing });
  expect(forward).toHaveLength(1);
  expect(forward[0].to).toBe('EGY_7');
  expect(forward[0].waypoints.length).toBeGreaterThan(passage.displayEndpoints.length + 2);
  expect(forward[0].waypoints[0].x).toBeCloseTo(start.x, 1);
  expect(forward[0].waypoints[0].y).toBeCloseTo(start.y, 1);
  expect(forward[0].waypoints.at(-1).x).toBeCloseTo(end.x, 1);
  expect(forward[0].waypoints.at(-1).y).toBeCloseTo(end.y, 1);
  expect(forward[0].durationMs).toBeGreaterThan(timing.minDurationMs);
  const routePoints = [start, passage.displayEndpoints[0], ...passage.displayWaypoints,
    passage.displayEndpoints[1], end].map(point => Array.isArray(point) ? { x: point[0], y: point[1] } : point)
    .filter((point, index, points) => !index || Math.hypot(point.x - points[index - 1].x, point.y - points[index - 1].y) > 0.01);
  const rad = Math.PI / 180;
  const routeDistanceKm = routePoints.slice(1).reduce((total, point, index) => {
    const [lon1, lat1] = unproject(routePoints[index]);
    const [lon2, lat2] = unproject(point);
    const dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
    return total + 2 * 6371.0088 * Math.asin(Math.sqrt(a));
  }, 0);
  expect(forward[0].durationMs).toBe(Math.max(routePoints.length - 1,
    Math.ceil(routeDistanceKm * timing.dayMs / (24 * timing.speedKmPerGameHour))));
  const reversedWaypoints = [...forward[0].waypoints].reverse();
  expect(backward[0].waypoints).toHaveLength(reversedWaypoints.length);
  backward[0].waypoints.forEach((point, index) => {
    expect(point.x).toBeCloseTo(reversedWaypoints[index].x, 1);
    expect(point.y).toBeCloseTo(reversedWaypoints[index].y, 1);
  });
  expect(forward[0].durationMs).toBe(backward[0].durationMs);
});

test('naval movement orders complete through Suez in both directions using existing waypoint timing', () => {
  const state = {
    revision: 0, players: [], economy: { lastDayAt: 1000, day: 0 },
    provinces: {
      EGY_4: { countryId: 'EGY', ownerId: 'navy', troops: 0, neighbors: [] },
      EGY_7: { countryId: 'EGY', ownerId: 'navy', troops: 0, neighbors: [] }
    },
    units: [{ id: 'ship', typeId: 'destroyer', ownerId: 'navy', provinceId: 'EGY_4', hp: 5, status: 'idle' }]
  };
  const terrain = { width: 2, height: 1, west: 31, east: 34, north: 32, south: 29, values: [0, 0], canCross: () => true };
  const routePlanner = createTerrainPlanner({ terrain, territories: ['EGY_4', 'EGY_7'], anchors: {
    EGY_4: { index: 0, geographic: unproject(project([32.29, 31.1])) },
    EGY_7: { index: 1, geographic: unproject(project([32.4, 30.2])) }
  }, project, unproject });
  const timing = { dayMs: 48000, speedKmPerGameHour: 2, minDurationMs: 1, routePlanner };
  const ship = state.units[0];
  const northbound = orderMovement(state, 'navy', ship.id, 'EGY_7', 1000, timing);
  expect(northbound.unit).toBe(ship);
  const northboundWaypoints = ship.movement.waypoints;
  expect(northboundWaypoints.length).toBeGreaterThan(10);
  const firstArrival = ship.movement.arrivesAt;
  advanceWorld(state, firstArrival, timing.dayMs);
  expect(ship).toMatchObject({ provinceId: 'EGY_7', status: 'idle' });
  const southbound = orderMovement(state, 'navy', ship.id, 'EGY_4', firstArrival + 1, timing);
  expect(southbound.unit).toBe(ship);
  expect(ship.movement.waypoints.length).toBe(northboundWaypoints.length);
  const secondArrival = ship.movement.arrivesAt;
  advanceWorld(state, secondArrival, timing.dayMs);
  expect(ship).toMatchObject({ provinceId: 'EGY_4', status: 'idle' });
});

test('Suez crossing endpoints lie in Bur Said and Suez coastal gameplay provinces', () => {
  const passage = SeaPassages.passages.suezCanal;
  expect(byId.get('EGY_4')?.name).toBe('Bur Said');
  expect(byId.get('EGY_7')?.name).toBe('Suez');
  expect(MapGeometry.geometryContains(byId.get('EGY_4').geometry, ...passage.displayEndpoints[0])).toBe(true);
  expect(MapGeometry.geometryContains(byId.get('EGY_7').geometry, ...passage.displayEndpoints[1])).toBe(true);
  const canalTiles = zones.filter(zone => zone.region === 'Canal');
  for (const point of passage.displayWaypoints.slice(1, -1)) {
    expect(canalTiles.some(tile => MapGeometry.geometryContains(tile.geometry, ...point))).toBe(true);
  }
});
