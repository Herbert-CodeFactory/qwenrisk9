'use strict';
const world = require('../src/world-operations');
const cities = require('../src/cities');
const economy = require('../src/city-economy');
const catalog = require('../src/building-catalog.json');

beforeEach(() => {
  catalog.alpha = { name: 'Alpha', levels: [{ days: 2, cost: {cash: 1, supplies: 2}, money: 25 }] };
  catalog.beta = { name: 'Beta', levels: [{ days: 1, cost: {cash: 1} }] };
});
afterEach(() => { delete catalog.alpha; delete catalog.beta; });
function game() {
  const s = { players: [{ country:'A',ownerId:'one',cash:3 }, { country:'B',ownerId:'two',cash:3 }], provinces: {
    A: { city:'A',population:4,ownerId:'one',neighbors:['B'] }, B: { city:'B',population:5,ownerId:'two',neighbors:['A'] }
  } };
  world.initializeWorld(s,1000);
  s.economy.dayLengthMs = 1000;
  return s;
}
const build = (s,type,level=1) => cities.upgrade(s,'one','city:A',type,level,1000);

test('all costs check before debiting; queues serialize locally, run in parallel and survive restart', () => {
  const s = game();
  const before = structuredClone(s);
  expect(build(s,'alpha').error).toMatch(/supplies/);
  expect(build(s,'beta',2).error).toMatch(/unavailable/);
  expect(build(s,'__proto__').error).toMatch(/Unknown/);
  expect(s).toEqual(before);
  s.players[0].stockpile.supplies = 2;
  expect(build(s,'alpha').order.readyAt).toBe(3000);
  expect(build(s,'alpha').changed).toBe(false);
  expect(build(s,'beta').order).toMatchObject({startedAt:3000,readyAt:4000});
  expect(cities.upgrade(s,'two','city:B','beta',1,1000).order.readyAt).toBe(2000);
  expect(s.players[0]).toMatchObject({cash:1,stockpile:{supplies:0}});
  const copy = JSON.parse(JSON.stringify(s));
  world.initializeWorld(copy,2500);
  for (const t of [1999,2000,2999,3000,4000]) world.advanceWorld(s,t,1000);
  world.advanceWorld(copy,4000,1000);
  expect(copy.buildings).toEqual(s.buildings);
  expect(copy.players).toEqual(s.players);
  expect(copy.construction).toEqual([]);
  expect(copy.players[0].stockpile.supplies).toBe(0);
  expect(copy.players[0].cash).toBe(141);
  expect(economy.forecast(copy,cities.ownerOf).get('one').cash).toBe(50);
  expect(build(copy,'alpha').completed).toBe(true);
  expect(build(copy,'alpha',2).error).toMatch(/unavailable/);
  expect(copy.players).toEqual(s.players);
});

test('invalid resource bonuses fail before loading a game', () => {
  catalog.alpha.levels[0].money = '3';
  expect(game).toThrow('Invalid building definition');
});

test('capture interrupts unfinished work and invalid queue records fail closed', () => {
  const s = game();
  build(s,'beta');
  const invalid = structuredClone(s);
  invalid.construction[0].readyAt = 0;
  expect(() => world.initializeWorld(invalid,1001)).toThrow('Invalid construction');
  s.units.shift();
  world.orderMovement(s,'two',s.units[0].id,'A',1000,100);
  world.advanceWorld(s,3000,1000);
  expect(s.provinces.A.ownerId).toBe('two');
  expect(s.construction).toEqual([]);
  expect(s.buildings).toEqual({});
  expect(s.players[0].cash).toBe(2);
});
