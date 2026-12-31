'use strict';

const World = require('../src/world-operations');
const Routing = require('../public/js/unit-routing');
const SeaPassages = require('../public/js/sea-passages');
const districtData = require('../assets/city-districts.json');
const seaZones = require('../assets/sea-zones.json');

function state() {
  const provinces = {};
  for (const id of ['CAN_r36cf', 'CAN_5']) {
    const district = districtData[id];
    provinces[id] = {
      countryId: district.countryId,
      ownerId: 'player',
      troops: 0,
      neighbors: [...district.neighbors]
    };
  }
  return {
    revision: 1,
    economy: { lastDayAt: 0 },
    players: [],
    provinces,
    units: [{ id: 'infantry', typeId: 'infantry', ownerId: 'player', provinceId: 'CAN_r36cf', status: 'idle', hp: 10 }]
  };
}

test('the existing Åland–Turku passage keeps its registered blockade sea zone', () => {
  const passage = SeaPassages.passages.alandEast;

  expect(passage.seaZoneId).toBe('baltic-9');
  expect(seaZones.some(zone => zone.id === passage.seaZoneId)).toBe(true);
});

test('Saint-Augustin passage enables both district directions without changing land neighbors', () => {
  const passage = SeaPassages.passages.saintAugustin;
  expect(passage).toBeDefined();
  if (!passage) return;

  expect(passage).toMatchObject({
    id: 'saintAugustin',
    districtOnly: true,
    countries: ['CAN', 'CAN'],
    seaZoneId: 'sea-16-13'
  });

  const game = state();
  const originalNeighbors = Object.fromEntries(
    Object.entries(game.provinces).map(([id, province]) => [id, [...province.neighbors]])
  );
  expect(districtData.CAN_r36cf.neighbors).not.toContain('CAN_5');
  expect(districtData.CAN_5.neighbors).not.toContain('CAN_r36cf');
  expect(Routing.findRoute(game, 'player', 'infantry', 'CAN_r36cf', 'CAN_5')).toEqual(['CAN_5']);
  expect(Routing.findRoute(game, 'player', 'infantry', 'CAN_5', 'CAN_r36cf')).toEqual(['CAN_r36cf']);

  const result = World.orderMovement(game, 'player', 'infantry', 'CAN_5', 1000, 1000);
  expect(result.unit.movement).toMatchObject({ from: 'CAN_r36cf', to: 'CAN_5' });
  expect(Object.fromEntries(
    Object.entries(game.provinces).map(([id, province]) => [id, province.neighbors])
  )).toEqual(originalNeighbors);
});

test('a Saint-Augustin passage blockade stops an active crossing and releasing it restores routing', () => {
  const passage = SeaPassages.passages.saintAugustin;
  expect(passage).toBeDefined();
  if (!passage) return;

  const game = state();
  const order = World.orderMovement(game, 'player', 'infantry', 'CAN_5', 1000, 1000);
  expect(order.unit.movement).toMatchObject({ from: 'CAN_r36cf', to: 'CAN_5' });
  game.units.push({ id: 'ship', typeId: 'destroyer', ownerId: 'enemy', hp: 5, status: 'idle', seaZoneId: 'sea-16-13' });

  expect(World.setPassageBlockade(game, 'enemy', 'ship', passage.id, true)).toEqual({ ok: true });
  expect(game.units[0]).toMatchObject({ provinceId: 'CAN_r36cf', status: 'idle' });
  expect(game.units[0].movement).toBeUndefined();
  expect(Routing.findRoute(game, 'player', 'infantry', 'CAN_r36cf', 'CAN_5')).toBeNull();

  expect(World.setPassageBlockade(game, 'enemy', 'ship', passage.id, false)).toEqual({ ok: true });
  expect(Routing.findRoute(game, 'player', 'infantry', 'CAN_r36cf', 'CAN_5')).toEqual(['CAN_5']);
});
