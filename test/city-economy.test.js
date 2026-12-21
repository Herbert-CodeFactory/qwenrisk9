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
  expect(s.cities[id]).toMatchObject({ name: 'Hill', provinceId: 'B', population: 4 });
  expect(s.buildings).toEqual({});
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
  const first = upgrade('two');
  expect(first.level).toBe(1);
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
  expect(Object.values(reloaded.buildings)).toEqual([{ id: first.id, cityId: 'city:B', type: 'example', level: 2 }]);
  expect(reloaded.cities['city:B'].buildings).toBeUndefined();
  reloaded.buildings[first.id].cityId = 'city:missing';
  expect(() => world.initializeWorld(reloaded,1200)).toThrow('Invalid building');
  expect(reloaded.players[0].cash).toBe(2);
});

test('daily output goes to the pre-arrival controller at a tied boundary and catches up once', () => {
  const s = game();
  s.cities['city:B'].focus = 'fuel';
  s.units.pop();
  world.orderMovement(s,'one',s.units[0].id,'B',1000,1000);
  world.advanceWorld(s,1999,1000);
  expect(s.players[1].stockpile.fuel).toBe(0);
  world.advanceWorld(s,2000,1000);
  expect(s.players[1].stockpile.fuel).toBe(4);
  expect(s.provinces.B.ownerId).toBe('one');
  const copy = JSON.parse(JSON.stringify(s));
  world.initializeWorld(copy,4000);
  world.advanceWorld(copy,4000,1000);
  world.advanceWorld(copy,4000,1000);
  expect(copy.players[0].stockpile).toEqual({ supplies: 15, fuel: 8, manpower: 0, research: 0, components: 0 });
  expect(copy.players[1].stockpile.fuel).toBe(4);
});

test.each(['cash','manpower','components','research','supplies','fuel'])('focus %s replaces rather than duplicates daily output', focus => {
  const s = game();
  const cities = require('../src/cities');
  expect(cities.setFocus(s,'two','city:A',focus)).toEqual({ error: 'City not controlled' });
  cities.setFocus(s,'one','city:A',focus);
  expect(cities.setFocus(s,'one','city:A',focus).changed).toBe(false);
  world.advanceWorld(s,2000,1000);
  const player = s.players[0];
  expect(player.cash).toBe(focus === 'cash' ? 10 : 5);
  for (const [key, balance] of Object.entries(player.stockpile)) expect(balance).toBe(key === focus ? 5 : 0);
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
