const engine = require('../src/game-engine');

describe('combat strength', () => {
  afterEach(() => { delete global.gameStateObj; jest.restoreAllMocks(); });

  function resolve(attackerTroops, defenderTroops, defenderTerrain = 'plains') {
    engine.setGameState({ settings: { combatModifier: 0.8 }, provinces: {
      a: { ownerId: 'player-a', troops: attackerTroops, terrain: 'plains' },
      b: { ownerId: 'player-b', troops: defenderTroops, terrain: defenderTerrain }
    }});
    return engine.resolveAttack('a', 'b');
  }

  test('a much stronger attacker wins and a much weaker attacker loses', () => {
    jest.spyOn(Math, 'random').mockReturnValue(0.9);
    expect(resolve(20, 1).conquered).toBe(true);
    expect(resolve(1, 20).conquered).toBe(false);
  });

  test('defender mountain bonus can prevent an automatic attacker win', () => {
    jest.spyOn(Math, 'random').mockReturnValue(0.9);
    expect(resolve(8, 2, 'plains').conquered).toBe(true);
    expect(resolve(8, 2, 'mountain').conquered).toBe(false);
  });
});
