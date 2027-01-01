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
test('existing national stockpiles gain an empty Electronics balance', () => {
  const state = { players: [{ country:'A', ownerId:'one', cash:4,
    stockpile: { manpower:0, supplies:0, components:0, fuel:0, research:0 } }],
  provinces: { A: { ownerId:'one', neighbors:[] } } };
  world.initializeWorld(state,1000);
  expect(state.players[0].stockpile.electronics).toBe(0);
});
test('new national stockpiles retain Research and add an Electronics balance', () => {
  const state = { players: [{ country: 'A', ownerId: 'one' }], provinces: { A: { ownerId: 'one', neighbors: [] } } };
  world.initializeWorld(state, 1000);
  expect(state.players[0].stockpile).toEqual({ manpower: 0, supplies: 0, components: 0, fuel: 0, research: 0, electronics: 0 });
});

test('city production has no player-selectable focus', () => {
  const s = game();
  const cities = require('../src/cities');

  expect(cities.setFocus).toBeUndefined();
  expect(Object.values(s.cities).every(city => !Object.hasOwn(city, 'focus'))).toBe(true);
});

test('equal populations and completed buildings produce equal city output', () => {
  const s = game();
  const economy = require('../src/city-economy');
  s.cities['city:B'].population = s.cities['city:A'].population;
  s.buildings = {
    industryA: { id: 'industryA', cityId: 'city:A', type: 'industry', level: 1 },
    industryB: { id: 'industryB', cityId: 'city:B', type: 'industry', level: 1 }
  };

  const bonuses = economy.bonuses(s);
  expect(economy.output(s.cities['city:A'], bonuses)).toEqual(economy.output(s.cities['city:B'], bonuses));
});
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
  const catalog = { example: { levels: [{ cost: { cash: 1 }, days: 0.1 }, { cost: { cash: 2 }, days: 1 }] } };
  const upgrade = (owner, level = 1) => cities.upgrade(s, owner, 'city:B', 'example', level, level === 1 ? 1000 : 1100, catalog);
  expect(upgrade('one').error).toBeDefined();
  const first = upgrade('two');
  expect(first.order).toMatchObject({ level: 1, readyAt: 1100 });
  expect(s.buildings).toEqual({});
  s.units.pop();
  expect(world.orderMovement(s,'one',s.units[0].id,'B',1000,100).unit).toBeDefined();
  world.advanceWorld(s,1100,1000);
  expect(s.provinces.B.ownerId).toBe('one');
  expect(s.units[0].cityId).toBe('city:B');
  expect(upgrade('two').error).toBeDefined();
  expect(upgrade('one', 2).order.level).toBe(2);
  expect(upgrade('one', 3).error).toBeDefined();
  const reloaded = structuredClone(s);
  world.initializeWorld(reloaded,1200);
  expect(reloaded.players[0].cash).toBe(2);
  world.advanceWorld(reloaded,2099,1000);
  expect(reloaded.buildings[first.order.id].level).toBe(1);
  world.advanceWorld(reloaded,2100,1000);
  expect(Object.values(reloaded.buildings)).toEqual([{ id: first.order.id, cityId: 'city:B', type: 'example', level: 2 }]);
  expect(reloaded.cities['city:B'].buildings).toBeUndefined();
  reloaded.buildings[first.order.id].cityId = 'city:missing';
  expect(() => world.initializeWorld(reloaded,1200)).toThrow('Invalid building');
});

test('daily output goes to the pre-arrival controller at a tied boundary and catches up once', () => {
  const s = game();

  s.units.pop();
  world.orderMovement(s,'one',s.units[0].id,'B',1000,1000);
  world.advanceWorld(s,1999,1000);
  expect(s.players[1].stockpile.manpower).toBe(0);
  world.advanceWorld(s,2000,1000);
  expect(s.players[1].stockpile.manpower).toBe(4);
  expect(s.provinces.B.ownerId).toBe('one');
  const copy = JSON.parse(JSON.stringify(s));
  world.initializeWorld(copy,4000);
  world.advanceWorld(copy,4000,1000);
  world.advanceWorld(copy,4000,1000);
  expect(copy.players[0].stockpile).toEqual({ supplies: 46, fuel: 0, manpower: 23, research: 0, components: 23, electronics: 0 });
  expect(copy.players[1].stockpile.manpower).toBe(4);
  expect(copy.players[0].cash).toBe(234);
});

test.each([['industry',1,55],['industry',2,62.5],['industry',3,75],['air',1,52.5],['air',3,57.5],['port',3,65]])('%s level %i boosts income', (type,level,money) => {
  const s = game();
  s.buildings.site={cityId:'city:A',type,level};
  world.advanceWorld(s,2000,1000);
  const player = s.players[0];
  expect(player.cash).toBe(4+money);
  expect(player.stockpile.manpower).toBe(5);
});

test('paid recruits wait in FIFO order across reload and cannot deploy after capture', () => {
  const s = game();
  s.players[0].cash = 1004;
  s.players[0].stockpile = { manpower: 200, supplies: 300, components: 200, fuel: 0, research: 0, electronics: 0 };
  require('../src/buildings').seed(s,{id:'city:A',capital:true});
  const first = world.recruitInfantry(s, 'one', 'A', 1100).unit;
  const second = world.recruitInfantry(s, 'one', 'A', 1400).unit;
  expect([first.readyAt, second.readyAt]).toEqual([2100,3100]);
  expect(s.players[0].cash).toBe(4);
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
