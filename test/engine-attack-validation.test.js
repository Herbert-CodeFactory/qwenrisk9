'use strict';

const engine = require('../src/game-engine');

let previousState;
beforeEach(() => {
  previousState = global.gameStateObj;
  global.gameStateObj = {
    gameState: 'combat', settings: { combatModifier: 0.8 },
    provinces: {
      a: { provinceId: 'a', ownerId: 'player1|infantry:2', troops: 30, terrain: 'plains', neighbors: ['ally', 'enemy'] },
      ally: { provinceId: 'ally', ownerId: 'player1|artillery:1', troops: 1, terrain: 'plains', neighbors: ['a'] },
      enemy: { provinceId: 'enemy', ownerId: 'player2', troops: 1, terrain: 'plains', neighbors: ['a'] },
      far: { provinceId: 'far', ownerId: 'player3', troops: 1, terrain: 'plains', neighbors: [] },
      empty: { provinceId: 'empty', ownerId: null, troops: 5, terrain: 'plains', neighbors: ['a'] }
    }
  };
});
afterEach(() => { global.gameStateObj = previousState; jest.restoreAllMocks(); });

test('legacy end-turn mutation is not exposed by the engine', () => {
  expect(engine.endTurn).toBeUndefined();
});

test('direct player attack rejects friendly, unowned, non-neighbor and inherited targets without mutation', () => {
  const before = structuredClone(global.gameStateObj);
  for (const [from, to, error] of [
    ['a', 'ally', 'Cannot attack friendly territory'],
    ['a', 'far', 'Target is not a neighboring territory'],
    ['empty', 'a', 'Cannot attack from unowned territory'],
    ['a', '__proto__', 'Province not found'],
    ['a', 'a', 'Cannot attack friendly territory']
  ]) {
    expect(engine.processPlayerAttack(from, to)).toMatchObject({ success: false, error });
    expect(global.gameStateObj).toEqual(before);
  }
});

test('direct player attack rejects malformed troop counts on either side without mutation', () => {
  for (const id of ['a', 'enemy']) {
    for (const troops of ['2', -1, NaN, Infinity, undefined, Number.MAX_SAFE_INTEGER + 1]) {
      const province = global.gameStateObj.provinces[id];
      const original = province.troops;
      province.troops = troops;
      const before = structuredClone(global.gameStateObj);
      expect(engine.processPlayerAttack('a', 'enemy')).toMatchObject({ success: false, error: 'Invalid troop count in combat' });
      expect(global.gameStateObj).toEqual(before);
      province.troops = original;
    }
  }
});

test('combat accepts fractional survivors and an empty defending province', () => {
  global.gameStateObj.provinces.a.troops = 30.5;
  global.gameStateObj.provinces.enemy.troops = 0;
  expect(engine.processPlayerAttack('a', 'enemy')).toMatchObject({ winner: 'a', conquered: true });
});

test.each(['broken', -1, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])(
  'attack rejects invalid persisted combat modifier %s without changing state', modifier => {
    global.gameStateObj.settings.combatModifier = modifier;
    const before = structuredClone(global.gameStateObj);
    expect(engine.processPlayerAttack('a', 'enemy')).toMatchObject({ success: false, error: 'Invalid combat result' });
    expect(global.gameStateObj).toEqual(before);
  }
);

test.each([0, 0.8, null, undefined])('attack retains combat modifier or default %s', modifier => {
  global.gameStateObj.settings.combatModifier = modifier;
  expect(engine.processPlayerAttack('a', 'enemy')).toHaveProperty('winner');
});

test('attack rejects unsafe calculated casualties without changing either province', () => {
  const maximum = Number.MAX_SAFE_INTEGER;
  global.gameStateObj.provinces.a.ownerId = `player1|infantry:${maximum},tank:${maximum},carrier:${maximum}`;
  const before = structuredClone(global.gameStateObj);
  expect(engine.processPlayerAttack('a', 'enemy')).toMatchObject({ success: false, error: 'Invalid combat result' });
  expect(global.gameStateObj).toEqual(before);
});

test('direct player attack still processes a valid hostile neighbor', () => {
  const random = jest.spyOn(Math, 'random').mockImplementation(() => { throw new Error('unexpected random combat'); });
  expect(engine.processPlayerAttack('a', 'enemy')).toMatchObject({ winner: 'a', conquered: true });
  expect(global.gameStateObj.provinces.enemy.ownerId.split('|')[0]).toBe('player1');
  expect(random).not.toHaveBeenCalled();
});

test.each([['victory', 30, 1, true], ['defeat', 1, 1000, false]])(
  'combat applies attacker losses on %s using the province map key',
  (_label, attackingTroops, defendingTroops, conquered) => {
    const attacker = global.gameStateObj.provinces.a;
    attacker.provinceId = 'legacy-different-id';
    attacker.troops = attackingTroops;
    global.gameStateObj.provinces.enemy.troops = defendingTroops;
    const result = engine.processPlayerAttack('a', 'enemy');
    expect(result.conquered).toBe(conquered);
    expect(result.casualties).toBeGreaterThan(0);
    expect(attacker.troops).toBe(Math.max(0, attackingTroops - result.casualties));
  }
);
