'use strict';

const engine = require('../src/game-engine');
let previous;

beforeEach(() => {
  previous = global.gameStateObj;
  global.gameStateObj = { provinces: {
    current: { ownerId: 'player|unknown:7,research:3|infantry:0', troops: 2 },
    fresh: { ownerId: 'player|infantry:2', troops: 2 },
    cap: { ownerId: 'player|research:14|infantry:2', troops: 2 },
    duplicate: { ownerId: 'player|research:2|research:3', troops: 2 },
    malformed: { ownerId: 'player|research:broken,infantry:2', troops: 2 }
  } };
});
afterEach(() => { global.gameStateObj = previous; });

test('research reads and updates its field without rewriting owner or roster data', () => {
  expect(engine.getProvinceResearchLevel('current')).toBe(3);
  expect(engine.addProvinceResearch('current', 2)).toBe(5);
  expect(global.gameStateObj.provinces.current.ownerId).toBe('player|unknown:7,research:5|infantry:0');
});

test('new research and the existing engine cap preserve other roster entries', () => {
  expect(engine.addProvinceResearch('fresh', 2)).toBe(3);
  expect(global.gameStateObj.provinces.fresh.ownerId).toBe('player|infantry:2|research:3');
  expect(engine.addProvinceResearch('cap', 5)).toBe(15);
  expect(global.gameStateObj.provinces.cap.ownerId).toBe('player|research:15|infantry:2');
});

test('invalid targets, ambiguous metadata and invalid increments do not change state', () => {
  const before = structuredClone(global.gameStateObj);
  for (const id of ['__proto__', 'constructor', 'missing', 'duplicate', 'malformed']) {
    expect(engine.getProvinceResearchLevel(id)).toBe(0);
  }
  for (const [id, amount] of [['__proto__', 1], ['constructor', 1], ['missing', 1], ['duplicate', 1], ['malformed', 1], ['fresh', -1], ['fresh', 0.5], ['fresh', Number.MAX_SAFE_INTEGER + 1]]) {
    expect(engine.addProvinceResearch(id, amount)).toBe(false);
    expect(global.gameStateObj).toEqual(before);
  }
});
