'use strict';

const engine = require('../src/game-engine');

let previousState;
beforeEach(() => {
  previousState = global.gameStateObj;
  global.gameStateObj = {
    settings: { combatModifier: 0.8 },
    provinces: {
      attacker: { ownerId: 'player_a', troops: 2, terrain: 'plains' },
      defender: { ownerId: 'player_b', troops: 6, terrain: 'plains' }
    }
  };
});
afterEach(() => {
  global.gameStateObj = previousState;
  jest.restoreAllMocks();
});

test('deployed lowercase infantry contribute to attacking power', () => {
  const random = jest.spyOn(Math, 'random').mockImplementation(() => { throw new Error('unexpected random combat'); });
  expect(engine.resolveAttack('attacker', 'defender')).toMatchObject({ winner: 'defender', conquered: false });
  global.gameStateObj.provinces.attacker.ownerId = 'player_a|research:2|infantry:10';
  expect(engine.resolveAttack('attacker', 'defender')).toMatchObject({ winner: 'attacker', conquered: true });
  expect(random).not.toHaveBeenCalled();
});

test('malformed, negative and unsafe roster counts do not influence combat', () => {
  const random = jest.spyOn(Math, 'random').mockImplementation(() => { throw new Error('unexpected random combat'); });
  for (const count of ['-30', '9007199254740992', '8garbage', '8:garbage']) {
    global.gameStateObj.provinces.attacker.ownerId = `player_a|INFANTRY:${count}`;
    expect(engine.resolveAttack('attacker', 'defender')).toMatchObject({ winner: 'defender', conquered: false });
  }
  expect(random).not.toHaveBeenCalled();
});

test('jungle defense bonus depends on the defending province, not the attacker', () => {
  const random = jest.spyOn(Math, 'random').mockReturnValue(0.9);
  const attacker = global.gameStateObj.provinces.attacker;
  const defender = global.gameStateObj.provinces.defender;
  attacker.troops = 23;
  defender.troops = 8;
  attacker.terrain = 'jungle';
  defender.terrain = 'plains';
  expect(engine.resolveAttack('attacker', 'defender')).toMatchObject({ winner: 'attacker', conquered: true });
  attacker.terrain = 'plains';
  defender.terrain = 'jungle';
  expect(engine.resolveAttack('attacker', 'defender')).toMatchObject({ winner: 'defender', conquered: false });
  expect(random).toHaveBeenCalledTimes(1);
});

test('uppercase roster units contribute to defending power', () => {
  const random = jest.spyOn(Math, 'random').mockImplementation(() => { throw new Error('unexpected random combat'); });
  global.gameStateObj.provinces.attacker.troops = 20;
  global.gameStateObj.provinces.defender.troops = 2;
  expect(engine.resolveAttack('attacker', 'defender')).toMatchObject({ winner: 'attacker', conquered: true });
  global.gameStateObj.provinces.defender.ownerId = 'player_b|INFANTRY:20';
  expect(engine.resolveAttack('attacker', 'defender')).toMatchObject({ winner: 'defender', conquered: false });
  expect(random).not.toHaveBeenCalled();
});
