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

test('direct player attack still processes a valid hostile neighbor', () => {
  const random = jest.spyOn(Math, 'random').mockImplementation(() => { throw new Error('unexpected random combat'); });
  expect(engine.processPlayerAttack('a', 'enemy')).toMatchObject({ winner: 'a', conquered: true });
  expect(global.gameStateObj.provinces.enemy.ownerId.split('|')[0]).toBe('player1');
  expect(random).not.toHaveBeenCalled();
});
