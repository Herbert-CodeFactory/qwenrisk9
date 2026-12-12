'use strict';

const path = require('path');
const { spawnSync } = require('child_process');

test('AI ignores inherited neighbor keys and targets a real hostile neighbor', () => {
  // Run in a child so a regression that writes to Object.prototype is contained.
  const script = `
    const engine = require('./src/game-engine');
    engine.setGameState({ gameState: 'combat', settings: { maxTroopsPerDay: 5, combatModifier: 0.8 },
      provinces: {
        a: { provinceId: 'a', ownerId: 'ai_owner', troops: 30, terrain: 'plains', neighbors: ['__proto__', 'enemy'] },
        enemy: { provinceId: 'enemy', ownerId: 'player_owner', troops: 1, terrain: 'plains', neighbors: ['a'] }
      } });
    const result = engine.aiTurn();
    console.log(JSON.stringify({ targets: result.map(action => action.toProvince),
      polluted: Object.prototype.hasOwnProperty('ownerId') || Object.prototype.hasOwnProperty('troops') }));
  `;
  const result = spawnSync(process.execPath, ['-e', script], {
    cwd: path.join(__dirname, '..'), encoding: 'utf8', timeout: 5000
  });
  expect(result.status).toBe(0);
  expect(JSON.parse(result.stdout)).toEqual({ targets: ['enemy'], polluted: false });
});

test('AI retains its existing behavior of not attacking AI-owned neighbors', () => {
  const engine = require('../src/game-engine');
  const previous = global.gameStateObj;
  const state = { gameState: 'combat', settings: { maxTroopsPerDay: 5 }, provinces: {
    a: { provinceId: 'a', ownerId: 'ai_one', troops: 30, neighbors: ['b'] },
    b: { provinceId: 'b', ownerId: 'ai_two', troops: 1, neighbors: ['a'] }
  } };
  try {
    engine.setGameState(state);
    const before = structuredClone(state);
    expect(engine.aiTurn()).toEqual([]);
    expect(state).toEqual(before);
  } finally {
    global.gameStateObj = previous;
  }
});

test('AI skips enemies with malformed troop counts and chooses a valid neighbor', () => {
  const engine = require('../src/game-engine');
  const previous = global.gameStateObj;
  const state = { gameState: 'combat', settings: { maxTroopsPerDay: 5, combatModifier: 0.8 }, provinces: {
    a: { provinceId: 'a', ownerId: 'ai_owner', troops: 30, neighbors: ['bad', 'enemy'] },
    bad: { provinceId: 'bad', ownerId: 'bad_owner', troops: '0', neighbors: ['a'] },
    enemy: { provinceId: 'enemy', ownerId: 'player_owner', troops: 1, neighbors: ['a'] }
  } };
  try {
    engine.setGameState(state);
    expect(engine.aiTurn().map(action => action.toProvince)).toEqual(['enemy']);
    expect(state.provinces.bad).toMatchObject({ ownerId: 'bad_owner', troops: '0' });
  } finally {
    global.gameStateObj = previous;
  }
});

test('AI ignores malformed neighbor collections without changing state', () => {
  const engine = require('../src/game-engine');
  const previous = global.gameStateObj;
  const state = { gameState: 'combat', settings: { maxTroopsPerDay: 5 },
    provinces: { a: { provinceId: 'a', ownerId: 'ai_owner', troops: 30, neighbors: { first: 'enemy' } } } };
  try {
    engine.setGameState(state);
    const before = structuredClone(state);
    expect(engine.aiTurn()).toEqual([]);
    expect(state).toEqual(before);
  } finally {
    global.gameStateObj = previous;
  }
});

test.each(['a', 'legacy-id'])('AI attacks from map key and keeps troops nonnegative with embedded ID %s', embeddedId => {
  const engine = require('../src/game-engine');
  const previous = global.gameStateObj;
  const state = { gameState: 'combat', settings: { maxTroopsPerDay: 5, combatModifier: 0.8 }, provinces: {
    a: { provinceId: embeddedId, ownerId: 'ai_owner|infantry:100', troops: 6, neighbors: ['enemy'] },
    enemy: { provinceId: 'enemy', ownerId: 'player_owner', troops: 1, neighbors: ['a'] }
  } };
  try {
    engine.setGameState(state);
    const actions = engine.aiTurn();
    expect(actions).toHaveLength(1);
    expect(actions[0]).toMatchObject({ action: 'attack', fromProvince: 'a', toProvince: 'enemy', result: { conquered: true } });
    expect(actions[0].result.casualties).toBeGreaterThan(6);
    expect(state.provinces.a.troops).toBe(0);
    expect(state.provinces.enemy.ownerId).toBe('ai_owner|infantry:100');
  } finally {
    global.gameStateObj = previous;
  }
});

test('AI skips combat when its combat modifier is malformed', () => {
  const engine = require('../src/game-engine');
  const previous = global.gameStateObj;
  const state = { gameState: 'combat', settings: { maxTroopsPerDay: 5, combatModifier: 'broken' }, provinces: {
    a: { provinceId: 'a', ownerId: 'ai_owner', troops: 30, neighbors: ['enemy'] },
    enemy: { provinceId: 'enemy', ownerId: 'player_owner', troops: 1, neighbors: ['a'] }
  } };
  try {
    engine.setGameState(state);
    const before = structuredClone(state);
    expect(engine.aiTurn()).toEqual([]);
    expect(state).toEqual(before);
  } finally {
    global.gameStateObj = previous;
  }
});

test('AI skips unsafe calculated casualties without changing either province', () => {
  const engine = require('../src/game-engine');
  const previous = global.gameStateObj;
  const maximum = Number.MAX_SAFE_INTEGER;
  const state = { gameState: 'combat', settings: { maxTroopsPerDay: 5, combatModifier: 0.8 }, provinces: {
    a: { provinceId: 'a', ownerId: `ai_owner|infantry:${maximum},tank:${maximum},carrier:${maximum}`, troops: 30, neighbors: ['enemy'] },
    enemy: { provinceId: 'enemy', ownerId: 'player_owner', troops: 1, neighbors: ['a'] }
  } };
  try {
    engine.setGameState(state);
    const before = structuredClone(state);
    expect(engine.aiTurn()).toEqual([]);
    expect(state).toEqual(before);
  } finally {
    global.gameStateObj = previous;
  }
});

test('AI recruitment reports the map key when an embedded province ID differs', () => {
  const engine = require('../src/game-engine');
  const previous = global.gameStateObj;
  const state = { gameState: 'idle', settings: { maxTroopsPerDay: 5 }, provinces: {
    a: { provinceId: 'legacy-id', ownerId: 'ai_owner', troops: 2, neighbors: [] }
  } };
  try {
    engine.setGameState(state);
    expect(engine.aiTurn()).toEqual([{ action: 'recruit', provinceId: 'a', newTroopCount: 3 }]);
    expect(state.provinces.a.troops).toBe(3);
  } finally {
    global.gameStateObj = previous;
  }
});

test('AI ignores malformed owner identifiers without changing state', () => {
  const engine = require('../src/game-engine');
  const previous = global.gameStateObj;
  const state = { gameState: 'combat', settings: { maxTroopsPerDay: 5 },
    provinces: { bad: { provinceId: 'bad', ownerId: 42, troops: 30, neighbors: [] } } };
  try {
    engine.setGameState(state);
    const before = structuredClone(state);
    expect(engine.aiTurn()).toEqual([]);
    expect(state).toEqual(before);
  } finally {
    global.gameStateObj = previous;
  }
});
