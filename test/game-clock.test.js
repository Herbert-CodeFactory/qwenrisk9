'use strict';
const { clockConfig } = require('../src/game-clock');
const { initializeWorld, initializePlayer, changeDayLength, recruitInfantry, advanceWorld } = require('../src/world-operations');
const { legDurationMs } = require('../src/movement-distance');

test.each([[undefined,1,86400000],['1',1,86400000],['2',2,43200000],['4',4,21600000],['20',20,4320000],['40',40,2160000]])('speed %s controls production, income and movement', (input,speed,dayMs) => {
  const config = clockConfig({ GAME_SPEED: input });
  expect(config).toEqual({ speed, dayMs });
  const state = { players: [], provinces: { SWE: { ownerId:'a' } } };
  initializeWorld(state, 1000);
  const player = { country:'SWE', ownerId:'a' };
  state.players.push(player);
  initializePlayer(state, player);
  player.cash = 500;
  player.stockpile = { manpower: 100, supplies: 150, components: 100, fuel: 0, research: 0, electronics: 0 };
  changeDayLength(state,1000,config.dayMs);
  expect(recruitInfantry(state,'a','SWE',1000).unit.readyAt).toBe(1000+dayMs);
  expect(advanceWorld(state,999+dayMs,dayMs)).toBe(false);
  expect(player.cash).toBe(0);
  expect(advanceWorld(state,1000+dayMs,dayMs)).toBe(true);
  expect([state.units.length,player.cash,state.economy.day]).toEqual([2,1,1]);
  const duration = legDurationMs([0,0],[1,0],{ dayMs: config.dayMs, speedKmPerGameHour:2, minDurationMs:1 });
  expect(duration*speed/3600000).toBeCloseTo(55.598,2);
});
test('accepts every integer speed from 1x through 40x', () => {
  for (let speed = 1; speed <= 40; speed += 1) {
    expect(clockConfig({ GAME_SPEED: String(speed) })).toEqual({ speed, dayMs: 86400000 / speed });
  }
});
test.each([1.5, 39.5])('accepts fractional speed %s within the range', speed => {
  expect(clockConfig({ GAME_SPEED: String(speed) })).toEqual({ speed, dayMs: 86400000 / speed });
});
test('rejects invalid speeds and conflicting overrides', () => {
  for (const GAME_SPEED of ['-1','0','0.99','40.01','41','80','Infinity','NaN','20x','']) expect(() => clockConfig({ GAME_SPEED })).toThrow(/GAME_SPEED/);
  expect(() => clockConfig({ GAME_SPEED:'20', ECONOMY_DAY_MS:'1000' })).toThrow(/ECONOMY_DAY_MS/);
  expect(clockConfig({ ECONOMY_DAY_MS:'1000' }).dayMs).toBe(1000);
});
