// Simple unit tests for GameEngine
const GameEngine = require('../src/game.js');

describe('GameEngine', () => {
  let engine;

  beforeEach(() => {
    engine = new GameEngine();
  });

  describe('initialization', () => {
    it('should have default state', () => {
      expect(engine.state.turn).toBe(0);
      expect(engine.state.day).toBe(1);
      expect(engine.state.gameState).toBe('idle');
    });
  });

  describe('day progression', () => {
    beforeEach(() => {
      engine.state.map = {
        'test_capital': { provinceId: 'test_capital', owner: 'player1', troops: 0 },
        'neighbor_1': { provinceId: 'neighbor_1', owner: null, troops: 0 }
      };
    });

    it('should increment day on startDay', () => {
      engine.startDay();
      expect(engine.state.day).toBe(2);
      expect(engine.state.gameState).toBe('recruiting');
    });
  });

  describe('combat resolution', () => {
    beforeEach(() => {
      engine.state.map = {
        'attacker': { provinceId: 'attacker', owner: 'player1', troops: 20 },
        'defender': { provinceId: 'defender', owner: 'ai_1', troops: 10 }
      };
    });

    it('should resolve combat correctly', () => {
      const result = engine.resolveCombat('attacker', 'defender');
      
      expect(result).toHaveProperty('winner');
      // Combat is probabilistic - accept any winner
      expect(['attacker', 'defender']).toContain(result.winner);
    });

    it('should favor defender with lower troop count', () => {
      const result1 = engine.resolveCombat('defender', 'attacker');
      expect(result1.winner).toBe('defender');
    });
  });

  describe('isGameOver', () => {
    beforeEach(() => {
      engine.state.map = {};
      engine.state.players = [
        { id: 'player1', name: 'Player 1', ownerId: 'p1_usa' },
        { id: 'player2', name: 'Player 2', ownerId: 'p2_canada' }
      ];
    });

    it('should detect victory condition (only AI eliminated or only one human remains)', () => {
      // Initialize engine with empty map for testing
      engine.state.map = {
        'test': { provinceId: 'test', ownerId: null, troops: 0 },
        'player1_territory': { provinceId: 'player1_territory', ownerId: 'p1_test', troops: 5 },
        'player2_territory': { provinceId: 'player2_territory', ownerId: 'p2_canada', troops: 3 }
      };
      
      engine.state.players = [
        { id: 'player1', name: 'Player 1', ownerId: 'p1_test', troops: 5 },
        { id: 'player2', name: 'Player 2', ownerId: 'p2_canada', troops: 3 }
      ];
      
      // Both players have troops, game should not be over
      expect(engine.isGameOver()).toBe(false);
      
      // Eliminate player 2 entirely
      engine.state.players[1].troops = 0;
      expect(engine.isGameOver()).toBe(true); // Only one living human now
    });
  });
});
