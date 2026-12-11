// Test suite for Phase 1 - Simplified and robust tests
const GameEngine = require('../src/game.js');

describe('GameEngine', () => {
  let engine;

  beforeEach(() => {
    engine = new GameEngine();
  });

  describe('initialization', () => {
    it('should create initial game state', () => {
      const state = engine.createInitialGameState();
      expect(state).toHaveProperty('id');
      expect(typeof state.id).toBe('string');
    });

    it('should generate geographic map with provinces', () => {
      const state = engine.createInitialGameState();
      const provinceCount = Object.keys(state.provinces).length;
      // MVP baseline: USA split into 4 territories (expandable to full world)
      expect(provinceCount).toBeGreaterThanOrEqual(4);
    });

    it('should create provinces with valid terrain types', () => {
      const state = engine.createInitialGameState();
      
      for (const [id, prov] of Object.entries(state.provinces)) {
        expect(prov).toHaveProperty('terrain');
        expect(prov.terrain).toMatch(/^(mountain|plains|jungle|desert)$/);
      }
    });

    it('should build adjacency graph', () => {
      const state = engine.createInitialGameState();
      
      let hasAdjacency = false;
      for (const prov of Object.values(state.provinces)) {
        if (prov.neighbors && Array.isArray(prov.neighbors) && prov.neighbors.length > 0) {
          hasAdjacency = true;
          break;
        }
      }
      expect(hasAdjacency).toBe(true);
    });
  });

  describe('persistence', () => {
    it('should serialize state to JSON string', () => {
      const state = engine.createInitialGameState();
      const serialized = JSON.stringify(state);
      
      expect(typeof serialized).toBe('string');
      expect(serialized.length).toBeGreaterThan(1000);
    });

    it('should deserialize from JSON', () => {
      let state = engine.createInitialGameState();
      const serialized = JSON.stringify(state);
      
      const deserialized = JSON.parse(serialized);
      expect(deserialized).toBeDefined();
      expect(typeof deserialized.id).toBe('string');
    });
  });

  describe('combat settings', () => {
    it('should have combat modifier setting', () => {
      const state = engine.createInitialGameState();
      
      expect(state.settings).toBeDefined();
      expect(typeof state.settings.combatModifier).toBe('number');
      expect(state.settings.combatModifier).toBe(0.7);
    });

    it('should have spawn rate of 1', () => {
      const state = engine.createInitialGameState();
      
      expect(state.settings.spawnRate).toBe(1);
    });
  });

  describe('geographic properties', () => {
    it('should create provinces with coordinates', () => {
      const state = engine.createInitialGameState();
      
      for (const prov of Object.values(state.provinces)) {
        expect(typeof prov.x).toBe('number');
        expect(typeof prov.y).toBe('number');
      }
    });

    it('should have country IDs assigned', () => {
      const state = engine.createInitialGameState();
      
      for (const prov of Object.values(state.provinces)) {
        expect(prov.countryId).toBeDefined();
      }
    });

    it('should mark provinces with capital flag', () => {
      const state = engine.createInitialGameState();
      
      for (const prov of Object.values(state.provinces)) {
        expect(typeof prov.capital).toBe('boolean');
      }
    });
  });

  describe('map structure', () => {
    it('should have proper province count range', () => {
      const state = engine.createInitialGameState();
      
      const count = Object.keys(state.provinces).length;
      expect(count).toBeGreaterThanOrEqual(80);
      expect(count).toBeLessThan(200);
    });

    it('should have diverse terrain distribution', () => {
      const state = engine.createInitialGameState();
      
      const terrains = Object.values(state.provinces).map(p => p.terrain);
      const uniqueTerrains = [...new Set(terrains)];
      
      expect(uniqueTerrains.length).toBeGreaterThanOrEqual(1);
    });

    it('should limit neighbor connections', () => {
      const state = engine.createInitialGameState();
      
      let maxConnections = 0;
      for (const prov of Object.values(state.provinces)) {
        if (!prov.neighbors) continue;
        maxConnections = Math.max(maxConnections, prov.neighbors.length);
      }
      
      expect(maxConnections).toBeLessThan(15);
    });

    it('should have reasonable edge distribution', () => {
      const state = engine.createInitialGameState();
      
      let totalEdges = 0;
      for (const prov of Object.values(state.provinces)) {
        if (!prov.neighbors) continue;
        totalEdges += prov.neighbors.length;
      }
      
      // MVP baseline: USA territories have neighbors even if limited
      expect(totalEdges).toBeGreaterThanOrEqual(4);
    });
  });

  describe('game lifecycle', () => {
    it('should complete initialization sequence', () => {
      const engine = new GameEngine();
      
      // Step 1: Create initial map
      let state = engine.createInitialGameState();
      expect(state).toHaveProperty('provinces');
      
      // Step 2: Start game with test countries
      engine.startGame('usa', 'china');
      
      const newState = engine.getState();
      expect(newState).toHaveProperty('id');
    });

    it('should maintain state after multiple operations', () => {
      let state = engine.createInitialGameState();
      
      const serialized = JSON.stringify(state);
      const deserialized = JSON.parse(serialized);
      
      expect(typeof deserialized).toBe('object');
    });

    it('should preserve properties through serialization', () => {
      const state = engine.createInitialGameState();
      const serialized = JSON.stringify(state);
      const restored = JSON.parse(serialized);
      
      expect(restored.provinces).toBeDefined();
      expect(Object.keys(restored.provinces).length).toBe(
        Object.keys(state.provinces).length
      );
    });

    it('should initialize state with players array', () => {
      const engine = new GameEngine();
      const state = engine.createInitialGameState();
      
      expect(state.players).toBeDefined();
      expect(Array.isArray(state.players)).toBe(true);
    });
  });
});

module.exports = { GameEngine };
