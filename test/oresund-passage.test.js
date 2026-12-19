'use strict';

const World = require('../src/world-operations');
const Routing = require('../public/js/unit-routing');
const Markers = require('../public/js/unit-markers');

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
