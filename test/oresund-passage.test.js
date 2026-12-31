'use strict';

const World = require('../src/world-operations');
const Routing = require('../public/js/unit-routing');
const Markers = require('../public/js/unit-markers');
const SeaPassages = require('../public/js/sea-passages');
const { createProvinceWorld } = require('../src/map/country-world');

function state() {
  return {
    revision: 1, economy: { lastDayAt: 0 }, players: [],
    provinces: {
      DNK: { countryId: 'DNK', ownerId: 'player', troops: 0, neighbors: [] },
      SWE: { countryId: 'SWE', ownerId: 'player', troops: 0, neighbors: [] }
    },
    units: [{ id: 'infantry', typeId: 'infantry', ownerId: 'player', provinceId: 'DNK', status: 'idle', hp: 10 }]
  };
}

function gotlandState(origin = 'SWE_gotland') {
  const provinces = createProvinceWorld();
  provinces.SWE_gotland.ownerId = 'player';
  provinces.SWE_kalmara.ownerId = 'player';
  return {
    revision: 1, economy: { lastDayAt: 0, dayLengthMs: 600000 }, players: [], provinces,
    units: [{ id: 'infantry', typeId: 'infantry', ownerId: 'player', provinceId: origin, status: 'idle', hp: 10 }]
  };
}

function pointInRing([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function geometryContainsPoint(geometry, point) {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  return polygons.some(rings => pointInRing(point, rings[0]) && !rings.slice(1).some(ring => pointInRing(point, ring)));
}

test('Øresund permits bidirectional land movement without changing land borders', () => {
  const game = state();
  expect(Routing.findRoute(game, 'player', 'infantry', 'DNK', 'SWE')).toEqual(['SWE']);
  expect(Routing.findRoute(game, 'player', 'infantry', 'SWE', 'DNK')).toEqual(['DNK']);
  expect(game.provinces.DNK.neighbors).toEqual([]);
  expect(World.orderMovement(game, 'player', 'infantry', 'SWE', 1000, 1000).unit.movement.to).toBe('SWE');
  World.advanceWorld(game, 2000, 600000);
  expect(game.units[0].provinceId).toBe('SWE');
});

test('hostile naval blockade prevents new orders and stops a crossing in progress', () => {
  const game = state();
  expect(World.orderMovement(game, 'player', 'infantry', 'SWE', 1000, 1000).unit).toBeDefined();
  game.units.push({ id: 'ship', typeId: 'destroyer', ownerId: 'enemy', hp: 5, status: 'idle', seaZoneId: 'oresund' });
  expect(World.setPassageBlockade(game, 'enemy', 'ship', 'oresund', true)).toEqual({ ok: true });
  expect(game.units[0]).toMatchObject({ provinceId: 'DNK', status: 'idle' });
  expect(Routing.findRoute(game, 'player', 'infantry', 'DNK', 'SWE')).toBeNull();
  World.advanceWorld(game, 2000, 600000);
  expect(game.units[0].provinceId).toBe('DNK');
  expect(game.units[0].status).toBe('idle');
  expect(World.orderMovement(game, 'player', 'infantry', 'SWE', 3000, 1000).error).toBeTruthy();
  expect(World.setPassageBlockade(game, 'enemy', 'ship', 'oresund', false)).toEqual({ ok: true });
  expect(World.orderMovement(game, 'player', 'infantry', 'SWE', 3000, 1000).unit).toBeDefined();
});

test('only owned, alive, idle naval units in the passage can establish a blockade', () => {
  const game = state();
  expect(World.setPassageBlockade(game, 'player', 'infantry', 'oresund', true).error).toBeTruthy();
  game.units.push({ id: 'ship', typeId: 'destroyer', ownerId: 'enemy', hp: 5, status: 'idle', seaZoneId: 'oresund' });
  expect(World.setPassageBlockade(game, 'player', 'ship', 'oresund', true).error).toBeTruthy();
  game.units[1].seaZoneId = 'other';
  expect(World.setPassageBlockade(game, 'enemy', 'ship', 'oresund', true).error).toBeTruthy();
  game.units[1].seaZoneId = 'oresund';
  game.units[1].hp = 0;
  expect(World.setPassageBlockade(game, 'enemy', 'ship', 'oresund', true).error).toBeTruthy();
});

test('friendly or departed ships do not block the route', () => {
  const game = state();
  game.units.push({ id: 'ship', typeId: 'corvette', ownerId: 'player', hp: 5, status: 'idle', seaZoneId: 'oresund' });
  expect(World.setPassageBlockade(game, 'player', 'ship', 'oresund', true)).toEqual({ ok: true });
  expect(Routing.findRoute(game, 'player', 'infantry', 'DNK', 'SWE')).toEqual(['SWE']);
  game.units[1].ownerId = 'enemy';
  game.units[1].seaZoneId = 'other';
  expect(Routing.findRoute(game, 'player', 'infantry', 'DNK', 'SWE')).toEqual(['SWE']);
});

test('Gibraltar provides a bidirectional blockadable special crossing without changing land borders', () => {
  const game = state();
  game.provinces.ESP = { countryId: 'ESP', ownerId: 'player', troops: 0, neighbors: [] };
  game.provinces.MAR = { countryId: 'MAR', ownerId: 'player', troops: 0, neighbors: [] };
  game.units[0].provinceId = 'ESP';
  expect(Routing.findRoute(game, 'player', 'infantry', 'ESP', 'MAR')).toEqual(['MAR']);
  expect(Routing.findRoute(game, 'player', 'infantry', 'MAR', 'ESP')).toEqual(['ESP']);
  expect(game.provinces.ESP.neighbors).toEqual([]);
  expect(World.orderMovement(game, 'player', 'infantry', 'MAR', 1000, 1000).unit.movement.to).toBe('MAR');
  game.units.push({ id: 'ship', typeId: 'destroyer', ownerId: 'enemy', hp: 5, status: 'idle', seaZoneId: 'gibraltar' });
  expect(World.setPassageBlockade(game, 'enemy', 'ship', 'gibraltar', true)).toEqual({ ok: true });
  expect(game.units[0]).toMatchObject({ provinceId: 'ESP', status: 'idle' });
  expect(Routing.findRoute(game, 'player', 'infantry', 'ESP', 'MAR')).toBeNull();
  expect(World.setPassageBlockade(game, 'enemy', 'ship', 'gibraltar', false)).toEqual({ ok: true });
  expect(Routing.findRoute(game, 'player', 'infantry', 'ESP', 'MAR')).toEqual(['MAR']);
});

test('moving markers and their drawn routes pass through the bridge waypoint', () => {
  const game = state();
  World.orderMovement(game, 'player', 'infantry', 'SWE', 1000, 1000);
  const anchor = id => ({ DNK: { x: 0, y: 0 }, SWE: { x: 20, y: 0 } })[id];
  const waypoint = () => ({ x: 10, y: 10 });
  const viewport = { x: 0, y: 0, scale: 1 };
  const before = Markers.layoutMarkers(game.units, anchor, viewport, 1000, 1, null, waypoint)[0];
  expect(Markers.movementPath(before, game.units[0], anchor, viewport, 1000, null, waypoint)).toEqual([
    { x: 0, y: 0 }, { x: 10, y: 10 }, { x: 20, y: 0 }
  ]);
  const midway = Markers.layoutMarkers(game.units, anchor, viewport, 1500, 1, null, waypoint)[0];
  expect(midway.x).toBeCloseTo(10);
  expect(midway.y).toBeCloseTo(10);
  const after = Markers.layoutMarkers(game.units, anchor, viewport, 1750, 1, null, waypoint)[0];
  expect(Markers.movementPath(after, game.units[0], anchor, viewport, 1750, null, waypoint)).toEqual([
    { x: 15, y: 5 }, { x: 20, y: 0 }
  ]);
});

test('Gotland crossing follows mapped shores and the Baltic zone in both directions', () => {
  const passage = SeaPassages.passages.gotland;
  const game = gotlandState();
  const features = new Map(require('../assets/provinces-8857.json').features.map(feature => [feature.code, feature]));
  const seaZones = require('../assets/sea-zones.json');
  const baltic = seaZones.find(zone => zone.id === 'baltic-3');

  expect(SeaPassages.exists(game, passage)).toBe(true);
  expect(SeaPassages.endpoints(game, passage)).toEqual(['SWE_gotland', 'SWE_kalmara']);
  expect(SeaPassages.between('SWE_gotland', 'SWE_kalmara')).toBe(passage);
  expect(SeaPassages.between('SWE_kalmara', 'SWE_gotland')).toBe(passage);
  expect(game.provinces.SWE_gotland.neighbors).not.toContain('SWE_kalmara');
  expect(geometryContainsPoint(features.get('SWE_gotland').geometry, passage.displayEndpoints[0])).toBe(true);
  expect(geometryContainsPoint(features.get('SWE_kalmara').geometry, passage.displayEndpoints[1])).toBe(true);
  expect(geometryContainsPoint(baltic.geometry, passage.projected)).toBe(true);

  const anchor = id => {
    const center = features.get(id).center;
    return { x: center[0] / 100000, y: center[1] / 100000 };
  };
  const getWaypoint = (from, to) => {
    const crossing = SeaPassages.between(from, to);
    return crossing ? { x: crossing.projected[0] / 100000, y: crossing.projected[1] / 100000 } : null;
  };
  const viewport = { x: 0, y: 0, scale: 1 };
  const unit = game.units[0];
  for (const [from, to] of [['SWE_gotland', 'SWE_kalmara'], ['SWE_kalmara', 'SWE_gotland']]) {
    unit.provinceId = from;
    unit.status = 'idle';
    unit.movement = null;
    expect(Routing.findRoute(game, 'player', 'infantry', from, to)).toEqual([to]);
    expect(World.orderMovement(game, 'player', 'infantry', to, 1000, 1000).unit.movement.to).toBe(to);
    const marker = Markers.layoutMarkers([unit], anchor, viewport, 1000, 1, null, getWaypoint)[0];
    expect(Markers.movementPath(marker, unit, anchor, viewport, 1000, null, getWaypoint)).toEqual([
      anchor(from), getWaypoint(from, to), anchor(to)
    ]);

    const start = anchor(from);
    const crossing = getWaypoint(from, to);
    const end = anchor(to);
    unit.status = 'moving';
    unit.movement = {
      from, to, startedAt: 0, arrivesAt: 2000, remaining: [],
      waypoints: [
        { ...start, at: 0 },
        { ...crossing, at: 1000 },
        { ...end, at: 2000 }
      ]
    };
    const projectWaypoint = point => ({ x: point.x, y: point.y });
    const beforeCrossing = Markers.layoutMarkers([unit], anchor, viewport, 500, 1, projectWaypoint)[0];
    expect(beforeCrossing.x).toBeCloseTo((start.x + crossing.x) / 2, 8);
    expect(beforeCrossing.y).toBeCloseTo((start.y + crossing.y) / 2, 8);
    const afterCrossing = Markers.layoutMarkers([unit], anchor, viewport, 1500, 1, projectWaypoint)[0];
    expect(afterCrossing.x).toBeCloseTo((crossing.x + end.x) / 2, 8);
    expect(afterCrossing.y).toBeCloseTo((crossing.y + end.y) / 2, 8);
  }

  game.units.push({ id: 'ship', typeId: 'destroyer', ownerId: 'enemy', hp: 5, status: 'idle', seaZoneId: 'baltic-3' });
  expect(World.setPassageBlockade(game, 'enemy', 'ship', 'gotland', true)).toEqual({ ok: true });
  expect(unit).toMatchObject({ provinceId: 'SWE_kalmara', status: 'idle' });
  expect(Routing.findRoute(game, 'player', 'infantry', 'SWE_gotland', 'SWE_kalmara')).toBeNull();
  expect(World.setPassageBlockade(game, 'enemy', 'ship', 'gotland', false)).toEqual({ ok: true });
  expect(Routing.findRoute(game, 'player', 'infantry', 'SWE_gotland', 'SWE_kalmara')).toEqual(['SWE_kalmara']);
});
