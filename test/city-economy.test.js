'use strict';
const world = require('../src/world-operations');
function game() {
  const state = { players: [{ country: 'A', ownerId: 'one', cash: 4 }, { country: 'B', ownerId: 'two' }], provinces: {
    A: { city: 'Port', population: 5, ownerId: 'one', neighbors: ['B'] },
    B: { city: 'Hill', population: 4, ownerId: 'two', neighbors: ['A'] }
  } };
  world.initializeWorld(state, 1000);
  state.economy.dayLengthMs = 1000;
  return state;
}
test('legacy cities acquire distinct stable identities and defend only garrisons', () => {
  const s = game();
  const id = s.provinces.B.cityId;
  expect(id).toBe('city:B');
  expect(s.cities[id]).toMatchObject({ name: 'Hill', provinceId: 'B', population: 4, buildings: {} });
  const [a,b] = s.units;
  expect(world.attackUnit(s,'one',a.id,b.id,1000).damage).toBeCloseTo(1 / 1.66);
  expect(world.setGarrison(s,'one',b.id,false).error).toBeDefined();
  expect(world.setGarrison(s,'two',b.id,false)).toEqual({ ok: true });
  expect(world.attackUnit(s,'one',a.id,b.id,6000).damage).toBe(1);
});
test('building levels persist across ownership transfer and upgrades require control', () => {
  const s = game();
  const cities = require('../src/cities');
  const catalog = { example: { costs: [1, 2] } };
  const upgrade = owner => cities.upgrade(s, owner, 'city:B', 'example', catalog);
  expect(upgrade('one').error).toBeDefined();
  expect(upgrade('two').level).toBe(1);
  s.units.pop();
  expect(world.orderMovement(s,'one',s.units[0].id,'B',1000,100).unit).toBeDefined();
  world.advanceWorld(s,1100,1000);
  expect(s.provinces.B.ownerId).toBe('one');
  expect(s.units[0].cityId).toBe('city:B');
  expect(upgrade('two').error).toBeDefined();
  expect(upgrade('one').level).toBe(2);
  expect(upgrade('one').error).toBeDefined();
  const reloaded = structuredClone(s);
  world.initializeWorld(reloaded,1200);
  expect(reloaded.cities['city:B'].buildings).toEqual({ example: 2 });
  expect(reloaded.players[0].cash).toBe(2);
});

test('paid recruits wait in FIFO order across reload and cannot deploy after capture', () => {
  const s = game();
  const first = world.recruitInfantry(s, 'one', 'A', 1100).unit;
  const second = world.recruitInfantry(s, 'one', 'A', 1400).unit;
  expect([first.readyAt, second.readyAt]).toEqual([2100,3100]);
  expect(s.players[0].cash).toBe(2);
  const copy = structuredClone(s);
  world.initializeWorld(copy, 1900);
  world.advanceWorld(copy,2099,1000);
  expect(copy.units).toHaveLength(2);
  world.advanceWorld(copy,2100,1000);
  expect(copy.units[2]).toMatchObject({ id: first.id, cityId: 'city:A', status: 'idle' });
  copy.provinces.A.ownerId = 'two';
  world.advanceWorld(copy,4000,1000);
  expect(copy.units).toHaveLength(3);
  expect(copy.recruitQueue).toEqual([]);
});
